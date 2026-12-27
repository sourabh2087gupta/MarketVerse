"""Resumable, local daily history backfill for MarketVerse's current roster."""
import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import quote

import requests
from .download import CACHE, raw_path
from .exchange import request, save

DATA = Path("public/data")
STORE = CACHE / "history"
FIRST = "2000-01-01"
START = 946684800


def directory():
    for file in ["index", "listings"]:
        yield from json.loads((DATA / (file+".json")).read_bytes())["stocks"]
    for symbol, info in json.loads((DATA/"next-us.json").read_bytes())["companies"].items():
        yield dict(info, symbol=symbol, exchange="US", file=info.get("chartFile"))


def ticker(stock):
    if stock.get("exchange") == "US":
        return stock["symbol"]
    suffix = ".BO" if stock.get("exchange") == "BSE" else "-SM.NS" if stock.get("sme") else ".NS"
    return stock.get("ticker",stock["symbol"]) + suffix


def path_for(key):
    return STORE / (quote(key, safe="")+".json")


def item(body, key):
    a = json.loads(body)["chart"]["result"][0]
    expected = "INR" if key.endswith((".NS",".BO")) else "USD"
    if a["meta"]["symbol"].upper()!=key.upper() or a["meta"]["currency"]!=expected or not a["timestamp"]:
        raise ValueError("Wrong instrument or empty history")
    return a


def fetch(key):
    path = path_for(key)
    if path.exists():
        return "cached"
    local = raw_path(key)
    if local.exists():
        try:
            body = local.read_bytes()
            a = item(body, key)
            if a["meta"]["firstTradeDate"] >= a["timestamp"][0]-86400:
                save(path, body)
                return "since listing"
        except (KeyError, TypeError, IndexError, ValueError):
            pass
    tomorrow = datetime.now(timezone.utc).date()+timedelta(days=1)
    end = (tomorrow-date(1970,1,1)).days*86400
    url = "https://query1.finance.yahoo.com/v8/finance/chart/"+quote(key,safe="")
    for attempt in range(3):
        try:
            body = request(f"{url}?period1={START}&period2={end}&interval=1d")
            item(body, key)
            save(path, body)
            return "downloaded"
        except requests.RequestException as exc:
            status = exc.response.status_code if exc.response is not None else 0
            if status in (400,404,422):
                return str(status)
            if status == 429:
                time.sleep(45)
            else:
                time.sleep(2**attempt)
        except (ValueError,KeyError,TypeError,IndexError):
            return "invalid"
    return "unavailable"


def download(workers=6):
    from collections import Counter
    STORE.mkdir(parents=True, exist_ok=True)
    stocks = list(directory())
    keys = list(dict.fromkeys(ticker(s) for s in sorted(stocks,key=lambda s: s.get("exchange")!="US")))
    counts, errors = Counter(), {}
    with ThreadPoolExecutor(workers) as pool:
        for i,(key,status) in enumerate(zip(keys,pool.map(fetch,keys)),1):
            counts[status]+=1
            if status not in ("downloaded","cached","since listing"):
                errors[key]=status
            if i%200==0 or i==len(keys):
                print(i,len(keys),dict(counts),flush=True)
    for s in stocks:
        key = ticker(s)
        if key in errors and key.endswith("-SM.NS"):
            # Some earlier SME records use the regular NSE suffix. The importer
            # still requires multiple matching dates before joining any rows.
            fetch(s["symbol"]+".NS")
    save(STORE/"missing.json",json.dumps(errors).encode())


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--workers",type=int,default=6)
    args=parser.parse_args()
    download(max(1,min(8,args.workers)))
