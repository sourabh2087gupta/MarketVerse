"""Fit once per walk-forward window and stream all NSE shares through each model."""
import json
import shutil
from urllib.parse import quote
from pathlib import Path
import duckdb
import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits
from .batches import PARTS, STRIDE, prepare, series_codes
from .data import candles
from .download import WORLD, group_lookup, roster, CACHE, nse_isins
from .model import fit_models, scores, MODELS, folds


def train_windows(parts, columns, days):
    start = pd.Timestamp(days[-1].year-5,1,1)
    with duckdb.connect(config={"threads":2, "memory_limit":"320MB"}) as db:
        train = db.execute('''SELECT * EXCLUDE ("Open","High","Low","Close","Volume","sample","symbol")
            FROM read_parquet(?) WHERE sample AND "change" IS NOT NULL AND "Daily volatility" IS NOT NULL
            ORDER BY day,symbol''',[parts]).df().set_index("day")
    models, windows = [], []
    for end,first,stop in folds(days,start):
        subset = train.loc[:end]
        print("Training", first.date(),len(subset),flush=True)
        models.append((first, stop, fit_models(subset,columns)))
        windows.append(dict(trainEnd=str(end.date()), first=str(first.date()),
                            last=str(days[days<stop][-1].date()), rows=0))
    return models, windows


def score_part(frame, models, windows, columns, totals):
    test = frame.loc[(frame.day>=models[0][0]) & frame["Daily volatility"].notna()].copy()
    if test.empty:
        return {}
    p = np.zeros((len(test),4))
    idx = np.zeros((len(test),3),dtype=int)
    effects = np.zeros((len(test),3))
    for k,(first,stop,(majority,scaler,linear,tree)) in enumerate(models):
        mask = ((test.day>=first)&(test.day<stop)).to_numpy()
        if not mask.any():
            continue
        windows[k]["rows"] += int(mask.sum())
        raw = test.loc[mask,columns]
        x = scaler.transform(raw)
        p[mask,0] = majority
        p[mask,1] = raw["5-day return"]>0
        p[mask,2] = linear.predict_proba(x)[:,1].astype(float).round(6)
        p[mask,3] = tree.predict_proba(raw)[:,1]
        contributions = x * linear.coef_[0]
        top = np.argsort(-np.abs(contributions),axis=1)[:,:3]
        idx[mask] = top
        effects[mask] = np.take_along_axis(contributions,top,axis=1).astype(float).round(5)
    change = (test.change.to_numpy(dtype=float)*100).round(6)
    known = np.isfinite(change)
    totals.append(np.column_stack([change[known]>0,p[known]]))
    days = test.day.dt.strftime("%Y-%m-%d").tolist()
    vols = (test["Daily volatility"].to_numpy(dtype=float)*100).round(3).tolist()
    prob = p[:,2].tolist()
    ids, values = idx.tolist(),effects.tolist()
    rows = {}
    for i,s in enumerate(test.symbol):
        move = float(change[i]) if known[i] else None
        drivers = [[columns[k],v] for k,v in zip(ids[i],values[i])]
        rows.setdefault(s,[]).append([days[i],prob[i],vols[i],drivers,move,None])
    return rows


@threadpool_limits.wrap(limits=2)
def build(stocks, offline=False, prepared=False):
    from .__main__ import OUT, summary, write
    if prepared:
        parts,columns = json.loads((PARTS/"manifest.json").read_text())
        data = {key:candles(key,True) for key in WORLD}
    else:
        data,parts,columns = prepare(stocks,offline)
    days = data["^NSEI"].index
    today = str(days[-1].date())
    if (OUT/"index.json").exists() and today < json.loads((OUT/"index.json").read_bytes())["asOf"]:
        raise ValueError("The saved snapshot is newer than the index feed")
    target = dict(zip(days.strftime("%Y-%m-%d"), days[5:].strftime("%Y-%m-%d")))
    models,windows = train_windows(parts,columns,days)
    codes = series_codes()
    identifiers = nse_isins()
    groups = group_lookup(offline)
    items = {}
    for s,(name,sector) in stocks.items():
        cap, sector = groups.get(s, ("Other NSE",sector))
        items[s] = dict(symbol=s,isin=identifiers.get(s),name=name,sector=sector,cap=cap,series=codes.get(s,"EQ"),file=None)
    totals = []
    stage = CACHE/"staged"
    stage.mkdir(exist_ok=True)
    for pn,path in enumerate(parts):
        frame = pd.read_parquet(path)
        predictions = score_part(frame,models,windows,columns,totals)
        visible = frame[frame.day>=days[-1]-pd.DateOffset(years=5)]
        for s,grp in visible.groupby("symbol",sort=False):
            prices = grp.set_index("day")[["Open","High","Low","Close","Volume"]]
            bars = [[d,*v,int(vol)] for d,v,vol in zip(prices.index.strftime("%Y-%m-%d"),
                    prices.iloc[:,:4].round(4).values.tolist(),prices.Volume)]
            filename = quote(s,safe="")+".json"
            forecasts = predictions.get(s,[])
            for row in forecasts:
                if row[4] is not None:
                    row[5] = target[row[0]]
            old = OUT/filename
            archive = json.loads(old.read_bytes()).get("archive",{}) if old.exists() else {}
            if forecasts and forecasts[-1][0]==bars[-1][0]:
                archive.setdefault(bars[-1][0],forecasts[-1][:4])
            write(stage/filename,dict(bars=bars,forecasts=forecasts,archive=archive))
            info = summary(prices)
            if s not in list(stocks)[:50]:
                info.pop("spark")
            items[s].update(file=filename,**info)
        if pn%5==0:
            print("Scored partition",pn+1,"of",len(parts),flush=True)
    stats = np.concatenate(totals)
    del totals
    metrics = {model:scores(stats[:,0].astype(bool),stats[:,i+1]) for i,model in enumerate(MODELS)}
    world = [dict(symbol=k,name=n,lat=a,lon=b,**summary(data[k])) for k,(n,a,b) in WORLD.items()]
    ready = [s["file"] for s in items.values() if s["file"]]
    if len(ready)<.9*len(stocks):
        raise RuntimeError("Incomplete data, keeping the previous snapshot")
    write(stage/"report.json",dict(models=metrics,count=len(stats),folds=windows,stride=STRIDE))
    write(stage/"index.json",dict(stocks=list(items.values()),world=world,asOf=today,
                                  requested=len(items),available=len(ready)))
    OUT.mkdir(exist_ok=True,parents=True)
    for name in [*ready,"report.json","index.json"]:
        (stage/name).replace(OUT/name)
    if Path("dist/index.html").exists():
        for name in [*ready,"report.json","index.json"]:
            shutil.copy2(OUT/name,Path("dist/data")/name)
    print("Published",len(ready),"charts for",len(items),"shares.",len(stats),"outcomes.",
          {k:round(v["accuracy"],5) for k,v in metrics.items()},flush=True)
