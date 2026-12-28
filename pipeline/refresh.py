"""Scheduled close checks for the local server or Windows Task Scheduler."""
import json
from datetime import datetime, timedelta, timezone
import os
import subprocess
import sys
import time
from pathlib import Path
from .exchange import IST, request, get_reports, CACHE
from .global_stocks import refresh_us


def schedule_cutoff(now,region):
    # Exclude currently forming daily candles.
    if region=="india":
        return (now.astimezone(IST)-timedelta(hours=16)).date()
    return (now.astimezone(timezone.utc)-timedelta(hours=22)).date()


def latest(region,now):
    ticker,zone=("%5ENSEI",IST) if region=="india" else ("AAPL",timezone.utc)
    raw=request(f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range=1mo&interval=1d")
    days=[datetime.fromtimestamp(t,zone).date() for t in json.loads(raw)["chart"]["result"][0]["timestamp"]]
    return max(day for day in days if day<=schedule_cutoff(now,region))


def asof(name):
    path=Path("public/data")/(name+".json")
    return json.loads(path.read_bytes())["asOf"] if path.exists() else ""


def refresh():
    CACHE.mkdir(exist_ok=True)
    lock=CACHE/"update.lock"
    if lock.exists() and time.time()-lock.stat().st_mtime>4*3600:
        lock.unlink(missing_ok=True)
    try:
        with lock.open("x") as f:
            f.write(str(os.getpid()))
    except FileExistsError:
        return
    try:
        now=datetime.now(IST)
        problems=[]
        for region in ("india","us"):
            try:
                keys=["index","listings","next-india"] if region=="india" else ["next-us"]
                last=min(asof(k) for k in keys)
                if last>=schedule_cutoff(now,region).isoformat():
                    continue
                day=latest(region,now)
                if day.isoformat()<=last:
                    continue
                if region=="india":
                    if get_reports([day]):
                        raise RuntimeError("Awaiting exchange close reports")
                    subprocess.run([sys.executable,"-u","-m","pipeline"],check=True)
                else:
                    from .next_session import publish
                    refresh_us()
                    publish(("us",))
                    from .radar import publish as publish_radar
                    publish_radar("us")
                if min(asof(k) for k in keys)<day.isoformat():
                    raise RuntimeError("New session not ready")
            except Exception as error:
                print(region,str(error),flush=True)
                problems.append(region)
        try:
            from .benchmarks import publish as publish_benchmarks
            publish_benchmarks()
        except Exception as error:
            print("indices",str(error),flush=True)
            problems.append("indices")
        from .cloud_tracker import local
        for region in ("india","us"):
            try:
                local(Path("public/data"),CACHE/"predictions",region)
            except (OSError,KeyError,ValueError) as error:
                print("Session tracker",region,str(error),flush=True)
                problems.append("tracker-"+region)
        status={"checked":datetime.now(IST).isoformat(),"retry":problems}
        (CACHE/"refresh-state.json").write_text(json.dumps(status))
        print(status,flush=True)
    finally:
        lock.unlink(missing_ok=True)


if __name__=="__main__":
    refresh()
