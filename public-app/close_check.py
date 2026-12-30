"""Read-only fallback for late training jobs. Never manufacture a trading date."""
import gzip
import json
import threading
import time
from datetime import date, datetime, timedelta
from concurrent.futures import ThreadPoolExecutor

from pipeline.benchmarks import download
from pipeline.cloud_tracker import eligible_snapshot, pair, INDICES
from pipeline.exchange import IST, get_reports, exchange_bars


def closing_report(feed, prior, today):
    reference = download("^NSEI")["bars"]
    dates = [r[0] for r in reference if r[0] <= today][-2:]
    if len(dates) != 2 or dates[-1] <= prior:
        return None
    previous, latest = dates
    if previous < prior or previous >= latest:
        raise ValueError("Incomplete benchmark calendar")
    directory = [s for name in ("index.json", "listings.json")
                 for s in json.loads(feed.read(name))["stocks"]]
    days = [date.fromisoformat(d) for d in dates if d > prior]
    if get_reports(days):
        raise ValueError("Waiting for both trade reports")
    daily = [exchange_bars(directory, d) for d in days]
    last = json.loads(feed.read("tracker-india.json"))
    if last["latest"] != prior:
        raise ValueError("Feed changed during closing check")

    def saved(name):
        if previous != prior:
            return {}
        docs = json.loads(feed.read("saved/"+name) or "[]")
        return eligible_snapshot(docs if isinstance(docs,list) else [docs], "india", previous, latest)

    forecast = saved("india")
    scores = forecast.get("rows", {})
    rows = {}
    for s in directory:
        symbol = s["symbol"]
        key = s.get("file") or "listing-"+symbol
        def prices(bars):
            bar = bars.get(key)
            return [bar[1],bar[4]] if bar else None
        before = last["rows"].get(symbol,[None,None])[1] if previous == prior else prices(daily[0])
        rows[symbol] = [before, prices(daily[-1]), scores.get(symbol)]

    def benchmark(ticker):
        try:
            return pair(reference if ticker == "^NSEI" else download(ticker)["bars"], dates)
        except (OSError, KeyError, TypeError, ValueError, IndexError):
            return [None,None]

    keys = INDICES["india"]
    with ThreadPoolExecutor(2) as pool:
        indices = dict(zip(keys, pool.map(benchmark, keys)))
    return dict(prior=previous,latest=latest,rows=rows,indices=indices,radar=saved("radar/india"),
                recordedAt=forecast.get("recordedAt"),version=forecast.get("version"),backup=True)


class ClosingCheck:
    """A single worker serves all visitors. Discard the overlay when training catches up."""
    def __init__(self, feed):
        self.feed = feed
        self.lock = threading.Lock()
        self.until = 0
        self.running = False
        self.result = None

    def check(self):
        now = datetime.now(IST)
        today = (now - timedelta(hours=16)).date().isoformat()
        prior = self.feed.info.get("india")
        with self.lock:
            if not prior:
                return None
            if self.result and self.result[0] <= prior:
                self.result = None
            if (prior < today and not self.running and
                    (not self.result or self.result[0] < today) and time.monotonic() >= self.until):
                self.running = True
                threading.Thread(target=self.refresh,args=(prior,today),daemon=True).start()
            return self.result

    def refresh(self, prior, today):
        try:
            report = closing_report(self.feed, prior, today)
            if report:
                body = gzip.compress(json.dumps(report,allow_nan=False,separators=(",",":")).encode(),compresslevel=2)
                with self.lock:
                    if self.feed.info.get("india") == prior:
                        self.result = report["latest"],body
        except Exception as exc:
            print("Closing check pending", type(exc).__name__, flush=True)
        finally:
            with self.lock:
                self.until = time.monotonic()+180
                self.running = False
