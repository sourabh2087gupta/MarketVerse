"""Official NSE and BSE daily trade files, cached by exchange date."""
import math
import gzip
import csv
import io
import json
import time
import threading
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
import requests
from .download import CACHE, raw_path

IST = timezone(timedelta(hours=5, minutes=30))
START = date(2024,7,9)
HISTORY = CACHE/"daily"
SME_URL = "https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv"
BSE_URL = "https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz"
BSE_GROUPS = {"A","B","T","TS","X","XT","P","Z","ZP","M","MT","MS"}
LOCAL = threading.local()


def request(url):
    if not hasattr(LOCAL,"session"):
        LOCAL.session = requests.Session()
        LOCAL.session.headers["User-Agent"]="Mozilla/5.0"
    timeout=(3,6) if "interval=1m&" in url or "interval=5m&" in url else (2,3) if "range=5d" in url else (8,22)
    r=LOCAL.session.get(url,timeout=timeout)
    r.raise_for_status()
    return r.content


def save(path, body):
    tmp=path.with_suffix(".part")
    tmp.write_bytes(body)
    tmp.replace(path)


def report_path(exchange, day):
    return HISTORY/f"{exchange}-{day}.csv.gz"


def nse_daily(day,host="nsearchives.nseindia.com"):
    """Normalize the NSE capital-market bhavcopy when the delivery report is late."""
    url=f"https://{host}/content/cm/BhavCopy_NSE_CM_0_0_0_{day:%Y%m%d}_F_0000.csv.zip"
    with zipfile.ZipFile(io.BytesIO(request(url))) as archive:
        files=archive.infolist()
        if len(files)!=1 or files[0].file_size>16_000_000:
            raise ValueError("Unexpected NSE archive")
        raw=archive.read(files[0]).decode("utf-8-sig")
    output=io.StringIO()
    writer=csv.writer(output,lineterminator="\n")
    writer.writerow("SYMBOL SERIES DATE1 PREV_CLOSE OPEN_PRICE HIGH_PRICE LOW_PRICE LAST_PRICE CLOSE_PRICE AVG_PRICE TTL_TRD_QNTY TURNOVER_LACS NO_OF_TRADES DELIV_QTY DELIV_PER".split())
    for row in csv.DictReader(io.StringIO(raw)):
        if row["TradDt"]!=day.isoformat() or row["Src"]!="NSE" or row["Sgmt"]!="CM":
            raise ValueError("Wrong exchange or session")
        writer.writerow([row["TckrSymb"],row["SctySrs"],day.strftime("%d-%b-%Y"),
                         row["PrvsClsgPric"],row["OpnPric"],row["HghPric"],row["LwPric"],
                         row["LastPric"],row["ClsPric"],"",row["TtlTradgVol"],"",row["TtlNbOfTxsExctd"],"",""])
    return output.getvalue().encode()


def fetch_report(args):
    exchange, day = args
    path=report_path(exchange,day)
    if path.exists():
        return True
    if exchange=="BSE":
        url=f"https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_{day:%Y%m%d}_F_0000.CSV"
        stamp=day.isoformat()
        header=b"TradDt,BizDt"
    else:
        url=f"https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{day:%d%m%Y}.csv"
        stamp=day.strftime("%d-%b-%Y")
        header=b"SYMBOL,"
    # An archive can lag or time out even when the other official copy is ready.
    sources=[lambda: request(url)]
    if exchange=="NSE":
        sources.extend([lambda: nse_daily(day),
                        lambda: request(url.replace("nsearchives.", "archives.")),
                        lambda: nse_daily(day,"archives.nseindia.com")])
    for source in sources:
        try:
            raw=source().lstrip(b"\xef\xbb\xbf")
            if (raw.startswith(header) and stamp.lower().encode() in raw[:1500].lower()
                    and raw.count(b"\n")>1500):
                save(path,gzip.compress(raw,compresslevel=2))
                return True
        except requests.RequestException as exc:
            if exc.response is not None and exc.response.status_code==429:
                return False
        except (zipfile.BadZipFile,KeyError,csv.Error,ValueError):
            continue
    return False


def exchange_bars(directory,day):
    result={}
    def key(s):
        return s.get("file") or "listing-"+s["symbol"]
    nse={(s.get("ticker",s["symbol"]),bool(s.get("sme"))):key(s) for s in directory
         if s.get("exchange")!="BSE"}
    bse={(s["code"],s["isin"]):key(s) for s in directory if s.get("exchange")=="BSE" and s.get("isin")}
    for exchange in ("NSE","BSE"):
        start=len(result)
        with gzip.open(report_path(exchange,day),"rt",encoding="utf-8-sig") as f:
            for row in csv.DictReader(f,skipinitialspace=True):
                if exchange=="NSE":
                    series=row["SERIES"].strip()
                    if series not in {"EQ","BE","BZ","SM","ST","SZ"} or row["DATE1"].strip().lower()!=day.strftime("%d-%b-%Y").lower():
                        continue
                    name=nse.get((row["SYMBOL"].strip(),series in {"SM","ST","SZ"}))
                    keys=("OPEN_PRICE","HIGH_PRICE","LOW_PRICE","CLOSE_PRICE","TTL_TRD_QNTY")
                else:
                    if row["TradDt"]!=day.isoformat():
                        continue
                    name=bse.get((row["FinInstrmId"],row["ISIN"]))
                    keys=("OpnPric","HghPric","LwPric","ClsPric","TtlTradgVol")
                if not name:
                    continue
                try:
                    o,h,l,c,v=[float(row[k]) for k in keys]
                except (ValueError,TypeError):
                    continue
                if 0<l<=min(o,c)<=max(o,c)<=h and math.isfinite(h) and 0<v and math.isfinite(v):
                    result[name]=[day.isoformat(),o,h,l,c,int(v)]
        print(day,exchange,len(result)-start)
        if len(result)-start<1500:
            # Do not keep serving an incomplete download from the local cache.
            report_path(exchange,day).unlink(missing_ok=True)
            raise ValueError("Incomplete "+exchange+" file")
    return result


def sessions():
    a=json.loads(raw_path("^NSEI").read_bytes())["chart"]["result"][0]
    today=(datetime.now(IST)-timedelta(hours=16)).date()
    return sorted({datetime.fromtimestamp(t,IST).date() for t in a["timestamp"]
                   if START<=datetime.fromtimestamp(t,IST).date()<=today})


def get_reports(days, exchanges=("NSE","BSE")):
    HISTORY.mkdir(parents=True,exist_ok=True)
    jobs=[(ex,d) for d in reversed(days) for ex in exchanges]
    with ThreadPoolExecutor(4) as pool:
        missing=[]
        for i,ok in enumerate(pool.map(fetch_report,jobs),1):
            if not ok:
                missing.append(jobs[i-1])
            if i%100==0:
                print("Trade files",i,"of",len(jobs),"missing",len(missing),flush=True)
    print("Available",len(jobs)-len(missing),"of",len(jobs),"missing",missing[:6],flush=True)
    return missing


if __name__=="__main__":
    get_reports(sessions())
