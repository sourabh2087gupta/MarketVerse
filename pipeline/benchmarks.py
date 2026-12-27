"""Independent index catalogue and on-demand intraday prices for MarketVerse."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from functools import lru_cache
import json
import math
from pathlib import Path
import threading
import time
from urllib.parse import quote

from .exchange import request

MARKETS = {
    "^NSEI": ("Nifty 50", "India", "NSE"),
    "^BSESN": ("Sensex", "India", "BSE"),
    "^NSEBANK": ("Nifty Bank", "India", "NSE"),
    "^GSPC": ("S&P 500", "Global", "United States"),
    "^IXIC": ("Nasdaq Composite", "Global", "United States"),
    "^NSMIDCP": ("Nifty Next 50", "India", "NSE"),
    "^CNX100": ("Nifty 100", "India", "NSE"),
    "^CNXIT": ("Nifty IT", "India", "NSE"),
    "^CNXAUTO": ("Nifty Auto", "India", "NSE"),
    "^CNXPHARMA": ("Nifty Pharma", "India", "NSE"),
    "^DJI": ("Dow Jones Industrial Average", "Global", "United States"),
    "^N225": ("Nikkei 225", "Global", "Japan"),
    "^HSI": ("Hang Seng", "Global", "Hong Kong"),
    "^FTSE": ("FTSE 100", "Global", "United Kingdom"),
    "^GDAXI": ("DAX", "Global", "Germany"),
    "^FCHI": ("CAC 40", "Global", "France"),
    "^AXJO": ("S&P/ASX 200", "Global", "Australia"),
    "CL=F": ("WTI crude", "Commodity", "United States"),
    "INR=X": ("USD/INR", "Currency", "FX"),
}
OUT = Path("public/data")
LOCKS = [threading.Lock() for _ in range(5)]


def parse_chart(item, ticker, intraday):
    meta = item["meta"]
    if meta["symbol"] != ticker:
        raise ValueError("Unexpected market symbol")
    zone = timezone(timedelta(seconds=meta["gmtoffset"]))
    fields = item["indicators"]["quote"][0]
    rows = {}
    for i, stamp in enumerate(item["timestamp"]):
        prices = [fields[k][i] for k in ("open", "high", "low", "close")]
        if not all(isinstance(v, (int,float)) and math.isfinite(v) and v > 0 for v in prices):
            continue
        o,h,l,c = prices
        if h < max(o,c) or l > min(o,c):
            continue
        volumes = fields.get("volume") or []
        volume = volumes[i] if i < len(volumes) else None
        if not isinstance(volume,(float,int)) or not math.isfinite(volume) or volume < 0:
            volume = None
        date = datetime.fromtimestamp(stamp, zone).date().isoformat()
        key = stamp if intraday else date
        rows[key] = [key, *(round(v,4) for v in prices), volume]
    if not rows:
        raise ValueError("No price bars")
    bars = [rows[k] for k in sorted(rows)]
    if intraday:
        session = datetime.fromtimestamp(bars[-1][0],zone).date()
        bars = [r for r in bars if datetime.fromtimestamp(r[0],zone).date()==session]
    return dict(bars=bars, zone=meta["exchangeTimezoneName"], date=(
        session.isoformat() if intraday else bars[-1][0]))


def download(ticker, intraday=False):
    params = "interval=5m&range=1d" if intraday else "interval=1d&range=5y"
    url = "https://query1.finance.yahoo.com/v8/finance/chart/"+quote(ticker,safe="")+"?"+params
    item = json.loads(request(url))["chart"]["result"][0]
    return parse_chart(item,ticker,intraday)


@lru_cache(maxsize=128)
def _minute(ticker, minute):
    try:
        return download(ticker, True)
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return {"unavailable":True}


def intraday(ticker):
    with LOCKS[hash(ticker)%len(LOCKS)]:
        return _minute(ticker, int(time.time()//60))


def store(name, data):
    payload=json.dumps(data, separators=(",",":"), allow_nan=False).encode()
    for directory in [OUT, Path("dist/data")]:
        if directory!=OUT and not directory.is_dir():
            continue
        target=directory/name
        if target.exists() and target.read_bytes()==payload:
            continue
        temp=target.with_suffix(".tmp")
        temp.write_bytes(payload)
        temp.replace(target)


def update(ticker):
    name,region,market=MARKETS[ticker]
    file="market-"+ticker.lstrip("^").replace("=","-")+".json"
    path=OUT/file
    old=json.loads(path.read_bytes()) if path.exists() else None
    try:
        data=download(ticker)
        if len(data["bars"])<2 or (old and old["date"]>data["date"]):
            raise ValueError("Incomplete market history")
    except (OSError, ValueError, KeyError, TypeError, IndexError) as exc:
        print(ticker, "using saved history",type(exc).__name__,flush=True)
        if not old:
            return None
        data=old
    store(file,data)
    bars=data["bars"]
    price=bars[-1][4]
    return dict(symbol=ticker,name=name,region=region,market=market,date=data["date"],
                price=price,move=100*(price/bars[-2][4]-1),spark=[r[4] for r in bars[-30:]],file=file)


def publish(force=False):
    OUT.mkdir(exist_ok=True,parents=True)
    marker=Path(".cache/benchmark-check")
    if not force and (OUT/"benchmarks.json").exists() and marker.exists() and time.time()-marker.stat().st_mtime<3600:
        return
    with ThreadPoolExecutor(3) as pool:
        items=[m for m in pool.map(update,MARKETS) if m]
    if items:
        store("benchmarks.json",dict(items=items))
        marker.parent.mkdir(exist_ok=True,parents=True)
        marker.touch()
    print("Published",len(items),"market histories.",flush=True)


if __name__=="__main__":
    publish(True)
