"""Official NSE and BSE daily trade files, cached by exchange date."""
import gzip
import csv
import io
import json
import time
import threading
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
    try:
        raw=request(url).lstrip(b"\xef\xbb\xbf")
        if raw.startswith(header) and stamp.lower().encode() in raw[:1500].lower() and raw.count(b"\n")>1000:
            save(path,gzip.compress(raw,compresslevel=2))
            return True
    except requests.RequestException as exc:
        if exc.response is not None and exc.response.status_code==429:
            time.sleep(30)
    return False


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
