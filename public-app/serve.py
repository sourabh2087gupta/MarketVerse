"""MarketVerse's loopback-only app server. No public write endpoints or arbitrary proxying."""
import json
import io
import math
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlsplit, parse_qs

ROOT=Path(__file__).resolve().parent
DIST=ROOT/"dist"
DATA=DIST/"data"
CACHE=ROOT/".cache"
PY=ROOT/".venv"/"Scripts"/"python.exe"
PYTHON=str(PY if PY.exists() else Path(sys.executable))
cache={}
tickers={}
quote_lock=threading.BoundedSemaphore(5)


def launch_in_venv(script):
    """Hand off to the local Python environment, including when run from VS Code."""
    if PY.exists() and Path(sys.executable).resolve()!=PY.resolve():
        try:
            result=subprocess.call([str(PY),str(Path(script).resolve()),*sys.argv[1:]],cwd=ROOT)
        except KeyboardInterrupt:
            result=0
        raise SystemExit(result)


def prepare_media():
    """Restore the four background assets after a partial interface build."""
    for stem in ("orbit-rise","tidal-flow"):
        for ext in (".mp4",".jpg"):
            src=ROOT/"public"/"media"/(stem+ext)
            dest=DIST/"media"/src.name
            if not src.is_file():
                if not dest.is_file():
                    print("Missing background asset:",src.name,flush=True)
                continue
            if not dest.is_file() or dest.stat().st_size!=src.stat().st_size or dest.stat().st_mtime_ns<src.stat().st_mtime_ns:
                dest.parent.mkdir(exist_ok=True)
                tmp=dest.with_suffix(ext+f".{os.getpid()}.tmp")
                shutil.copy2(src,tmp)
                tmp.replace(dest)


def version():
    return "-".join(str((DATA/(key+".json")).stat().st_mtime_ns) if (DATA/(key+".json")).exists() else "-"
                    for key in ("index","listings","next-india","next-us","benchmarks","radar-india","radar-us","tracker-india","tracker-us"))


def instruments():
    symbols={}
    for file in ["index.json","listings.json"]:
        if not (DATA/file).exists():
            continue
        for s in json.loads((DATA/file).read_bytes())["stocks"]:
            key=s["symbol"]
            symbols[key]=s.get("ticker",key)+(".BO" if s.get("exchange")=="BSE" else "-SM.NS" if s.get("sme") else ".NS")
    us=DATA/"next-us.json"
    if not us.exists() and (DATA/"next-us.json.gz").exists():
        import gzip
        sample=json.loads(gzip.decompress((DATA/"next-us.json.gz").read_bytes()))
    else:
        sample=json.loads(us.read_bytes()) if us.exists() else {}
    symbols.update({"US:"+key:key for key in sample.get("companies",{})})
    return symbols


from functools import lru_cache


@lru_cache(maxsize=512)
def daily_open(ticker,session,zone):
    """Read the daily open, which can differ from the first intraday trade."""
    from pipeline.exchange import request
    raw=request("https://query1.finance.yahoo.com/v8/finance/chart/"+quote(ticker,safe="")+"?interval=1d&range=5d")
    item=json.loads(raw)["chart"]["result"][0]
    if item["meta"]["symbol"].upper()!=ticker.upper():
        raise ValueError("Unexpected daily symbol")
    stamp=datetime.fromtimestamp(item["timestamp"][-1],zone)
    value=item["indicators"]["quote"][0]["open"][-1]
    if stamp.date().isoformat()!=session or not value or not math.isfinite(value) or value<=0:
        raise ValueError("No matching session open")
    return round(value,4)


def snapshot(key,with_open=False):
    from pipeline.exchange import request,IST
    from pipeline.benchmarks import MARKETS
    ticker=key if key in MARKETS else tickers[key]
    now=time.monotonic()
    cached=cache.get(ticker)
    if cached and now-cached[0]<14:
        if not with_open or not cached[1].get("price") or "open" in cached[1]:
            return cached[1]
    if not quote_lock.acquire(timeout=2):
        return {"unavailable":True}
    try:
        raw=request("https://query1.finance.yahoo.com/v8/finance/chart/"+quote(ticker,safe="")+"?interval=1m&range=1d")
        item=json.loads(raw)["chart"]["result"][0]
        meta=item["meta"]
        if meta["symbol"].upper()!=ticker.upper():
            raise ValueError("Unmatched quote")
        if key not in MARKETS and meta["currency"]!=("USD" if key.startswith("US:") else "INR"):
            raise ValueError("Unmatched quote")
        price=float(meta["regularMarketPrice"])
        if not math.isfinite(price) or price<=0:
            raise ValueError("Invalid quote")
        stamp=datetime.fromtimestamp(meta["regularMarketTime"],IST)
        result=dict(price=price,asOf=stamp.isoformat(),source="Yahoo Finance")
        from datetime import timezone,timedelta
        zone=timezone(timedelta(seconds=meta.get("gmtoffset",19800)))
        result["sessionDate"]=stamp.astimezone(zone).date().isoformat()
        hours=meta.get("currentTradingPeriod",{}).get("regular",{})
        if hours.get("start") and hours.get("end"):
            result["sessionOpen"]=hours["start"]<=time.time()<hours["end"]
            result["sessionEnd"]=hours["end"]
            result["sessionStart"]=hours["start"]
        if key in MARKETS:
            values=item.get("indicators",{}).get("quote",[{}])[0].get("close",[])
            closes=[v for v in values if isinstance(v,(int,float)) and math.isfinite(v) and v>0]
            result["spark"]=closes[::max(1,len(closes)//40)][-45:]+[price] if closes else []
        previous=meta.get("chartPreviousClose")
        if isinstance(previous,(int,float)) and math.isfinite(previous) and previous>0:
            result["previousClose"]=previous
        low,high=meta.get("regularMarketDayLow"),meta.get("regularMarketDayHigh")
        if all(isinstance(v,(float,int)) and math.isfinite(v) for v in (low,high)) and 0<low<=price<=high:
            result.update(low=low,high=high)
        if with_open:
            opening=meta.get("regularMarketOpen")
            try:
                if not opening:
                    opening=daily_open(ticker,result["sessionDate"],zone)
                if math.isfinite(opening) and 0<opening and result.get("low",0)<=opening<=result.get("high",math.inf):
                    result["open"]=opening
            except (OSError,ValueError,KeyError,IndexError,TypeError):
                pass
    except Exception:
        result={"unavailable":True}
    finally:
        quote_lock.release()
    cache[ticker]=(now,result)
    return result


def monitor():
    CACHE.mkdir(exist_ok=True)
    while True:
        with (CACHE/"updates.log").open("a",encoding="utf8") as log:
            subprocess.run([PYTHON,"-u","-m","pipeline.refresh"],stdout=log,stderr=log,cwd=ROOT)
        time.sleep(900)


class MarketVerseServer(ThreadingHTTPServer):
    # Several dashboard tabs can request styles, movies and exchange data together.
    request_queue_size = 64
    # Windows SO_REUSEADDR can allow two processes to serve the same port.
    allow_reuse_address = os.name != "nt"


def browser_data(path):
    """Keep evaluation files and historical forecast outcomes on the server."""
    if path.name.lower() in {"report.json","exchange-report.json"}:
        raise FileNotFoundError
    data=json.loads(path.read_bytes())
    if "forecasts" in data:
        last=data["bars"][-1][0] if data.get("bars") else None
        data["forecasts"]=[row[:4] for row in data["forecasts"] if row[0]==last][-1:]
    for key in ("archive","accuracy","baseline","brier","testCount","testFrom",
                "upRate","topRate","topCount"):
        data.pop(key,None)
    return json.dumps(data,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()


class Handler(SimpleHTTPRequestHandler):
    def log_request(self,code="-",size="-"):
        if str(code) not in {"200","206","304"}:
            super().log_request(code,size)

    # Mobile Safari requests byte ranges, including a short probe before playback.
    # The phone server inherits this only after checking its pairing cookie.
    def send_head(self):
        self.remaining=None
        path=Path(self.translate_path(self.path))
        if path.parent==DATA:
            try:
                if path.suffix.lower()!=".json":
                    raise FileNotFoundError
                body=browser_data(path)
            except (OSError,ValueError):
                self.send_error(404)
                return None
            self.send_response(200)
            self.send_header("Content-Type","application/json")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            return io.BytesIO(body)
        if path.is_dir() and path!=DIST:
            self.send_error(404)
            return None
        header=self.headers.get("Range","")
        if path.suffix.lower()!=".mp4" or not header or not path.is_file():
            return super().send_head()
        size=path.stat().st_size
        match=re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})",header.strip())
        start,end=match.groups() if match else ("","")
        if start:
            first=int(start)
            last=min(int(end),size-1) if end else size-1
        else:
            first=max(0,size-int(end or 0))
            last=size-1
        if first>last:
            self.send_response(416)
            self.send_header("Content-Range",f"bytes */{size}")
            self.send_header("Content-Length","0")
            self.end_headers()
            return None
        self.remaining=last-first+1
        self.send_response(206)
        self.send_header("Content-Type","video/mp4")
        self.send_header("Content-Range",f"bytes {first}-{last}/{size}")
        self.send_header("Content-Length",str(self.remaining))
        self.end_headers()
        stream=path.open("rb")
        stream.seek(first)
        return stream

    def copyfile(self,source,outputfile):
        try:
            if self.remaining is None:
                return super().copyfile(source,outputfile)
            while self.remaining:
                chunk=source.read(min(self.remaining,131072))
                if not chunk:
                    break
                outputfile.write(chunk)
                self.remaining-=len(chunk)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):
            # Navigating away normally cancels a background video mid-stream.
            pass

    def end_headers(self):
        if urlsplit(self.path).path.endswith(".mp4"):
            self.send_header("Accept-Ranges","bytes")
            self.send_header("Cache-Control","private, max-age=3600")
        else:
            self.send_header("Cache-Control","no-cache")
        super().end_headers()

    def do_GET(self):
        global tickers
        url=urlsplit(self.path)
        if url.path=="/api/status":
            current=version()
            if self.server.current!=current:
                tickers=instruments()
                self.server.current=current
            state=CACHE/"refresh-state.json"
            try:
                details=json.loads(state.read_bytes())
            except (OSError,ValueError):
                details={}
            data=dict(version=current,statements=True,intraday=True,updating=(CACHE/"update.lock").exists(),**details)
        elif url.path=="/api/intraday":
            from pipeline.benchmarks import MARKETS, intraday
            key=parse_qs(url.query).get("symbol",[""])[0]
            ticker=key if key in MARKETS else tickers.get(key)
            if not ticker:
                self.send_error(404)
                return
            data=intraday(ticker)
        elif url.path in ("/api/quote", "/api/statements"):
            from pipeline.benchmarks import MARKETS
            key=parse_qs(url.query).get("symbol",[""])[0]
            if key not in tickers and not (url.path=="/api/quote" and key in MARKETS):
                self.send_error(404)
                return
            if url.path=="/api/statements":
                from pipeline.statements import statements
                data=statements(tickers[key])
            else:
                data=snapshot(key,parse_qs(url.query).get("session")==["1"])
        else:
            return super().do_GET()
        body=json.dumps(data,allow_nan=False).encode()
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):
            pass


def main():
    global tickers
    launch_in_venv(__file__)
    os.chdir(ROOT)
    if not (DIST/"index.html").exists():
        raise SystemExit("Run pnpm build first.")
    prepare_media()
    tickers=instruments()
    address=("127.0.0.1",int(os.getenv("MARKETVERSE_PORT",os.getenv("ORBIT_PORT","4180"))))
    try:
        server=MarketVerseServer(address,partial(Handler,directory=str(DIST)))
    except OSError:
        server=MarketVerseServer(("127.0.0.1",0),partial(Handler,directory=str(DIST)))
    with server:
        server.current=version()
        threading.Thread(target=monitor,daemon=True).start()
        url=f"http://127.0.0.1:{server.server_port}/"
        print("MarketVerse is running at",url,"- press Ctrl+C to stop.",flush=True)
        if "--no-browser" not in sys.argv:
            webbrowser.open(url)
        server.serve_forever()


if __name__=="__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nMarketVerse stopped.")
