"""Download unmodified Yahoo daily bars, with a local cache for repeat runs."""
import csv
import json
import time
import subprocess
import threading
import requests
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

CACHE = Path(".cache")
NIFTY = "https://nsearchives.nseindia.com/content/indices/ind_nifty50list.csv"
NSE = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"
GROUPS = {
    "Large cap": ("nifty100", "nifty100list", 100),
    "Mid cap": ("niftymidcap150", "niftymidcap150list", 150),
    "Small cap": ("niftysmallcap250", "niftysmallcap250list", 250),
    "Micro cap": ("niftymicrocap250_list", "niftymicrocap250_list", 250),
}


def group_lookup(offline):
    info = {}
    for label, (cache, source, count) in GROUPS.items():
        path = CACHE / (cache+".csv")
        if not offline:
            try:
                raw = fetch(f"https://nsearchives.nseindia.com/content/indices/ind_{source}.csv")
                if b"Industry,Symbol" in raw and len(raw.splitlines()) >= count:
                    path.write_bytes(raw)
            except subprocess.CalledProcessError:
                print("Could not refresh", label)
        if path.exists():
            with path.open(encoding="utf-8-sig") as f:
                for row in csv.DictReader(f):
                    info.setdefault(row["Symbol"].strip(), (label,row["Industry"].strip()))
    return info
WORLD = {
    "^NSEI": ("Nifty 50", 19.08, 72.88), "^GSPC": ("S&P 500", 40.71, -74),
    "^IXIC": ("Nasdaq", 40.76, -73.98), "^N225": ("Nikkei 225", 35.68, 139.69),
    "^HSI": ("Hang Seng", 22.32, 114.17), "CL=F": ("WTI crude", 35.98, -96.76),
    "INR=X": ("USD/INR", 28.61, 77.21),
}


def fetch(url):
    return subprocess.check_output(["curl", "-fsSL", "--max-time", "55", "-A", "Mozilla/5.0", url])


def roster(all_nse=False, offline=False):
    CACHE.mkdir(exist_ok=True)
    stocks = {}
    sources = [(Path("nifty.csv"), NIFTY)]
    if all_nse:
        sources.append((CACHE/"nse.csv", NSE))
    for path, url in sources:
        if not offline:
            try:
                raw = fetch(url)
                if b"ISIN" not in raw or len(raw.splitlines()) < 51:
                    raise ValueError("Incomplete roster")
                path.write_bytes(raw)
            except Exception as exc:
                print("Using cached roster", path, exc)
        with path.open(encoding="utf-8-sig") as file:
            for row in csv.reader(file):
                if len(row) < 4:
                    continue
                name, sector, symbol, series = (v.strip() for v in row[:4])
                if url == NSE:
                    symbol, name, series, sector = name, sector, symbol, "Other NSE"
                if series in {"EQ", "BE", "BZ"} and symbol:
                    stocks.setdefault(symbol, [name, sector])
        if url == NIFTY and len(stocks) < 50:
            raise ValueError("Incomplete Nifty 50 roster")
        if url == NSE and len(stocks) <= 50:
            raise ValueError("Incomplete NSE roster")
    return stocks


def nse_isins():
    with (CACHE/"nse.csv").open(encoding="utf-8-sig") as f:
        return {r[0].strip(): r[6].strip() for r in csv.reader(f)
                if len(r)>6 and len(r[6].strip())==12}


def raw_path(symbol):
    return CACHE / (quote(symbol, safe="") + ".json")


_local = threading.local()


def download(symbol, max_age=1800):
    path = raw_path(symbol)
    if path.exists() and time.time() - path.stat().st_mtime < max_age:
        return True
    if not hasattr(_local, "session"):
        _local.session = requests.Session()
        _local.session.headers["User-Agent"] = "Mozilla/5.0"
    for host in ("query1", "query2"):
        url = f"https://{host}.finance.yahoo.com/v8/finance/chart/{quote(symbol)}?interval=1d&range=10y"
        try:
            try:
                response = _local.session.get(url, timeout=(8,20))
                if response.status_code == 429:
                    time.sleep(30)
                    return False
                response.raise_for_status()
                body = response.content
            except requests.exceptions.SSLError:
                body = fetch(url)
            item = json.loads(body)["chart"]["result"][0]
            if item["timestamp"] and item["meta"]["symbol"].upper() == symbol.upper():
                tmp = path.with_suffix(".tmp")
                tmp.write_bytes(body)
                tmp.replace(path)
                return True
        except Exception as exc:
            if host == "query2":
                print(symbol, str(exc)[:100], flush=True)
    return False


def collect(stocks, threads=5, max_age=1800):
    with ThreadPoolExecutor(threads) as pool:
        symbols = [*WORLD, *(s+".NS" for s in stocks)]
        failed = set()
        for n, ok in enumerate(pool.map(lambda s: download(s, max_age), symbols), 1):
            if not ok:
                failed.add(symbols[n-1])
            if n % 100 == 0 or n == len(symbols):
                print(f"Downloaded {n-len(failed)} of {n}/{len(symbols)}", flush=True)
        return failed


if __name__ == "__main__":
    collect(roster(offline=True))
