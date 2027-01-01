"""Incremental weekday update for the hosted app. Run from the main checkout."""
import gzip
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .benchmarks import download
from .contest import VERSION
from .cloud_models import fit_region, update_summary, rescore
from .cloud_seed import stocks
from .cloud_tracker import publish, read, save
from .exchange import get_reports, exchange_bars


def prices(ticker):
    try:
        return download(ticker)["bars"]
    except Exception as error:
        print("No update for",ticker,type(error).__name__)
        return []


def cutoff(now,region):
    # Both files must also be final. Check from 15:30 IST and 22:00 UTC, respectively.
    lag=timedelta(hours=10) if region=="India" else timedelta(hours=22)
    return (now.astimezone(timezone.utc)-lag).date().isoformat()


def batch(region,docs,dates):
    if not dates:
        return {}
    directory=stocks(docs,region)
    if region=="india":
        days=[date.fromisoformat(d) for d in dates]
        if get_reports(days):
            raise RuntimeError("Waiting for both official trade files")
        return {d.isoformat():exchange_bars(directory,d) for d in days}
    result={d:{} for d in dates}
    with ThreadPoolExecutor(3) as pool:
        for stock,rows in zip(directory,pool.map(prices,[s["symbol"] for s in directory])):
            for row in rows:
                if row[0] in result and row[5] and row[5]>0:
                    result[row[0]][stock["file"]]=row
    if any(len(r)<.95*len(directory) for r in result.values()):
        raise RuntimeError("Incomplete US feed")
    return result


def refresh(root,now):
    output=root/"output"
    docs=read(root/"seed/catalog.gz")
    status=json.loads((output/"status.json").read_bytes())
    items=docs["benchmarks"]["items"]
    markets={s["symbol"]:s["bars"] for s in items}
    history=output/"history"
    def prior(region):
        return [read(path) for path in sorted(history.glob(region+"-*.gz"))]
    by_file={s["file"]:s for s in items}
    for daily in prior("markets"):
        for name,row in daily.items():
            by_file[name]["bars"].append(row)
    changes={}
    failed=[]
    with ThreadPoolExecutor(3) as pool:
        for s,rows in zip(items,pool.map(prices,markets)):
            if not rows and s["symbol"] in ("^NSEI","^GSPC"):
                failed.append(s["symbol"])
            bars=s["bars"]
            for row in rows:
                if bars[-1][0]<row[0]<=cutoff(now,s["region"]):
                    changes.setdefault(row[0],{})[s["file"]]=row
                    bars.append(row)
            update_summary(s,bars)
    for day,rows in changes.items():
        path=history/("markets-"+day+".gz")
        save(path,{**(read(path) if path.exists() else {}),**rows})
    if changes:
        save(output/"latest/benchmarks.json.gz",{"items":[{k:v for k,v in m.items() if k!="bars"} for m in items]})
    for entry in docs["index"]["world"]:
        update_summary(entry,markets[entry["symbol"]])
    for region,reference in (("india","^NSEI"),("us","^GSPC")):
        dates=[b[0] for b in markets[reference] if b[0]>status[region]]
        if not dates:
            path=output/"latest"/("next-"+region+".json.gz")
            existing=read(path) if path.exists() else {}
            if existing.get("modelVersion")!=VERSION:
                scores=rescore(root,docs,region,markets,prior(region),status[region])
                if region=="us":
                    scores["companies"]=existing.get("companies",docs["next-us"]["companies"])
                save(path,scores)
            continue
        try:
            additions=batch(region,docs,dates)
        except (RuntimeError,ValueError) as exc:
            print(region,exc)
            failed.append(region)
            continue
        results=fit_region(root,docs,region,dates[-1],markets,prior(region)+list(additions.values()))
        for day,rows in additions.items():
            save(history/(region+"-"+day+".gz"),rows)
        for name,obj in results.items():
            save(output/"latest"/(name+".json.gz"),obj)
        status[region]=dates[-1]
    # Bootstrap old deployments once. Subsequent fits export the same window.
    windows=output/"latest/windows.json.gz"
    if not windows.exists():
        directory={s["symbol"]:s["file"] for s in stocks(docs,"india") if s.get("file")}
        recent=prior("india")[-199:]
        closes={}
        for path in sorted((root/"seed").glob("india-*.gz")):
            with gzip.open(path) as stream:
                for line in stream:
                    symbol,_,bars=json.loads(line)
                    key=directory[symbol]
                    tail=[b[4] for b in bars[-199:]]
                    tail.extend(batch[key][4] for batch in recent if key in batch)
                    closes[key]=tail[-199:]
        save(windows,dict(asOf=status["india"],closes=closes))
    for region in ("india","us"):
        publish(root,docs,markets,region,status[region])
    # An unchanged poll should not redeploy the static site or reload installed apps.
    previous=json.loads((output/"status.json").read_bytes())
    status["retry"]=failed
    if status!=previous or changes:
        status["checked"]=now.isoformat()
        (output/"status.json").write_text(json.dumps(status)+"\n")
    print("Checked",now.isoformat(),status)


if __name__=="__main__":
    refresh(Path(sys.argv[1]),datetime.now(timezone.utc))
