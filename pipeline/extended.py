"""Score BSE and SME exchange bars with the same frozen, dated NSE models."""
import json
import shutil
from pathlib import Path
from urllib.parse import quote
import pandas as pd
import numpy as np
import duckdb
from threadpoolctl import threadpool_limits
from .download import CACHE, WORLD
from .batches import PARTS
from .data import candles, market_features, price_features
from .exchange import START, sessions, get_reports, report_path
from .listings import instruments, aggregate, DAILY
from .universe import train_windows, score_part, scores, MODELS


def wide_features(frame,market):
    prices=frame.pivot(index="day",columns="symbol",values=["Open","High","Low","Close","Volume"]).reindex(market.index)
    inputs=price_features(c=prices.Close,o=prices.Open,h=prices.High,low=prices.Low,volume=prices.Volume)
    r=inputs["1-day return"]
    # Official files contain unadjusted prices. Quarantine large discontinuities.
    allowed=r.abs().rolling(60).max()<.25
    change=(prices.Close.shift(-5)/prices.Close-1).where(r.abs().rolling(5).max().shift(-5)<.25)
    di,si=np.nonzero(allowed.to_numpy())
    test=market.iloc[di].reset_index(drop=True)
    test["day"]=market.index[di]
    test["symbol"]=r.columns[si]
    for key,values in inputs.items():
        test[key]=values.to_numpy()[di,si].astype("float32")
    test["change"]=change.to_numpy()[di,si]
    return test.replace([np.inf,-np.inf],np.nan).dropna(subset=test.columns[:-1])


def read_frames():
    with duckdb.connect(config={"threads":2,"memory_limit":"450MB"}) as db:
        df=db.execute("SELECT * FROM read_parquet(?)",[str(DAILY)]).df()
    df["symbol"]=df.symbol.astype("category")
    df["day"]=pd.to_datetime(df.day).astype("datetime64[ns]")
    df=df.drop_duplicates(["symbol","day"]).sort_values(["symbol","day"])
    return df


@threadpool_limits.wrap(limits=2)
def extend(offline=False, prepared=False):
    from .__main__ import OUT, write, summary
    items=instruments(offline)
    dates=sessions()
    if not prepared:
        if not offline:
            get_reports(dates)
        aggregate(items,dates)
    world={k:candles(k,True) for k in WORLD}
    market=market_features(world)
    market=market.loc[market.index>=pd.Timestamp(START)]
    days=market.index
    target=dict(zip(days.strftime("%Y-%m-%d"),days[5:].strftime("%Y-%m-%d")))
    paths,cols=json.loads((PARTS/"manifest.json").read_bytes())
    models,windows=train_windows(paths,cols,world["^NSEI"].index)
    frame=read_frames()
    if frame.day.max()!=days[-1]:
        raise ValueError("Exchange data is behind the Nifty calendar")
    print("Price rows",len(frame),"listings",frame.symbol.nunique(),flush=True)
    totals=[]
    stage=CACHE/"extra-stage"
    stage.mkdir(exist_ok=True)
    files=[]
    symbols=list(frame.symbol.unique())
    for first in range(0,len(symbols),100):
        group=frame.loc[frame.symbol.isin(symbols[first:first+100])].copy()
        group["symbol"]=group.symbol.cat.remove_unused_categories()
        group=group[group.day.isin(days)]
        test=wide_features(group,market)
        preds=score_part(test,models,windows,cols,totals)
        for key,grp in group.groupby("symbol",observed=True,sort=False):
            info=items[key]
            file=("BSE-"+info["code"] if info["exchange"]=="BSE" else "SME-"+quote(key,safe=""))+".json"
            prices=grp.set_index("day")[["Open","High","Low","Close","Volume"]]
            bars=[[d,*v,int(vol)] for d,v,vol in zip(prices.index.strftime("%Y-%m-%d"),
                  prices.iloc[:,:4].round(4).values.tolist(),prices.Volume)]
            forecasts=preds.get(key,[])
            for row in forecasts:
                if row[4] is not None:
                    row[5]=target[row[0]]
            old=OUT/file
            existing=json.loads(old.read_bytes()) if old.exists() else {}
            # Only carry forward snapshots made with the validated exchange feature layout.
            archive=existing.get("archive",{}) if existing.get("featureVersion")==2 else {}
            if forecasts and forecasts[-1][0]==bars[-1][0]:
                archive.setdefault(bars[-1][0],forecasts[-1][:4])
            write(stage/file,dict(bars=bars,forecasts=forecasts,archive=archive,featureVersion=2))
            stats=summary(prices)
            stats.pop("spark")
            info.update(file=file,**stats)
            files.append(file)
        if first%500==0:
            print("Exchange charts built",len(files),flush=True)
    if len(files)<.8*len(items):
        raise ValueError("Insufficient chart coverage. Keeping prior data")
    test=np.concatenate(totals)
    del frame,totals
    metrics={name:scores(test[:,0].astype(bool),test[:,i+1]) for i,name in enumerate(MODELS)}
    report=dict(models=metrics,count=len(test),folds=[w for w in windows if w["rows"]],stride=16)
    write(stage/"exchange-report.json",report)
    write(stage/"listings.json",dict(stocks=list(items.values()),available=len(files),
          asOf=str(days[-1].date()),requested=len(items)))
    for name in files+["exchange-report.json","listings.json"]:
        (stage/name).replace(OUT/name)
    if Path("dist/index.html").exists():
        for name in files+["exchange-report.json","listings.json"]:
            shutil.copy2(OUT/name,Path("dist/data")/name)
    print("Published",len(files),"charts",len(test),"completed estimates",flush=True)


if __name__=="__main__":
    extend(offline=True,prepared=True)
