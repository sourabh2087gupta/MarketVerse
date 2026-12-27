"""One-session research scores. Keep the five-session backtest and its data separate."""
import json
import shutil
from pathlib import Path
import numpy as np
import pandas as pd
import duckdb
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits
from .data import candles
from .averages import trend_stats
from .download import CACHE, raw_path
from .global_stocks import US
from .batches import PARTS
from .listings import DAILY

OUT=Path("public/data")
N=420
EVAL=90


def examples(df,days):
    df=df.drop_duplicates(["day","symbol"])
    prices=df.pivot(index="day",columns="symbol",values=["Close","Volume"]).reindex(days)
    c,v=prices.Close,prices.Volume
    r=c.pct_change(fill_method=None)
    # All inputs end on the observation date. Require 61 consecutive trading sessions.
    valid=(r.abs().rolling(60).max()<.25)&(v.rolling(61).min()>0)
    i,j=np.nonzero(valid.to_numpy())
    x=np.column_stack([m.to_numpy()[i,j] for m in (
        r, c/c.shift(5)-1,c/c.shift(20)-1,c/c.shift(60)-1,
        c/c.rolling(10).mean()-1,r.rolling(20).std(),
        c/c.rolling(20).max()-1, np.log1p(v/v.rolling(20).mean()))])
    future=r.shift(-1).to_numpy()[i,j]
    future[(np.abs(future)>=.25)|~np.isfinite(future)]=np.nan
    return i,c.columns.to_numpy()[j],x.astype("float32"),future


def fit(x,y):
    scale=StandardScaler().fit(x)
    model=LogisticRegression(max_iter=200).fit(scale.transform(x),y>0)
    return lambda z:model.predict_proba(scale.transform(z))[:,1]


@threadpool_limits.wrap(limits=2)
def ranking(frame,days):
    # Stagger training for Indian shares. Hold out the last 90 completed sessions in full.
    batches=[]
    frame["symbol"]=frame.symbol.astype("category")
    symbols=frame.symbol.unique()
    stride=6 if len(symbols)>500 else 1
    for n in range(0,len(symbols),300):
        f=frame.loc[frame.symbol.isin(symbols[n:n+300])].copy()
        f["symbol"]=f.symbol.cat.remove_unused_categories()
        i,s,x,y=examples(f,days)
        offset=pd.Categorical(s).codes.astype(int)
        train=(i+offset)%stride==0
        keep=train|(i>=len(days)-EVAL-1)
        batches.append((i[keep],s[keep],x[keep],y[keep],train[keep]))
    d,s,x,y,sample=(np.concatenate(z) for z in zip(*batches))
    del batches
    last=len(days)-1
    cutoff=last-EVAL
    known=np.isfinite(y)
    train=sample&known&(d<cutoff-1)
    test=known&(d>=cutoff)&(d<last)
    prob=fit(x[train],y[train])(x[test])
    actual=y[test]>0
    hits=[]
    for k in np.unique(d[test]):
        idx=np.flatnonzero(d[test]==k)
        hits.extend(actual[idx[np.argsort(-prob[idx])[:10]]].tolist())
    final=known&sample&(d<last-1)
    mask=d==last
    pred=fit(x[final],y[final])(x[mask])
    order=np.argsort(-pred)
    keys=s[mask]
    return dict(asOf=str(days[-1].date()),start=str(days[cutoff].date()),end=str(days[last-1].date()),
                count=int(test.sum()),topCount=len(hits),topRate=float(np.mean(hits)),
                upRate=float(actual.mean()),accuracy=float(np.mean((prob>=.5)==actual)),
                baseline=float(np.mean((np.mean(y[train]>0)>=.5)==actual)),
                rows=[[str(keys[k]),round(float(pred[k]),6)] for k in order])


def india():
    days=candles("^NSEI",True).index[-N:]
    parts,_=json.loads((PARTS/"manifest.json").read_bytes())
    with duckdb.connect(config={"memory_limit":"490MB","threads":2}) as db:
        data=db.execute('''SELECT symbol,day,Close,Volume FROM read_parquet(?) WHERE day>=?
                        UNION ALL SELECT symbol,day,Close,Volume FROM read_parquet(?) WHERE day>=?''',
                        [parts,days[0],str(DAILY),days[0]]).df()
    return ranking(data,days)


def us_history(key, frame):
    from .__main__ import write
    file = OUT / f"US-{key}.json"
    bars = [[str(d.date()), round(o,4), round(h,4), round(l,4), round(c,4), int(v)]
            for d,o,h,l,c,v in frame.itertuples()]
    write(file, {"bars":bars})
    if Path("dist/data").is_dir():
        shutil.copy2(file,"dist/data")
    return file.name


def international(histories):
    frames,info={},{}
    for key in US:
        if not raw_path(key).exists():
            continue
        a=json.loads(raw_path(key).read_bytes())["chart"]["result"][0]
        df=candles(key,True).tail(1260)
        if df.empty:
            continue
        histories[key]=df
        frames[key]=df[["Close","Volume"]].tail(N)
        info[key]=dict(date=str(df.index[-1].date()),**trend_stats(df.Close.tail(200).round(4).tolist()),
            name=a["meta"].get("longName",key),price=round(float(df.Close.iloc[-1]),2),
            move=round(float(df.Close.pct_change().iloc[-1])*100,3),spark=df.Close.tail(30).round(2).tolist())
    if len(frames)<40:
        raise ValueError("US research sample too small")
    days=max((v.index for v in frames.values()),key=lambda a:a[-1])
    result=ranking(pd.concat(frames,names=["symbol","day"]).reset_index(),days)
    result["companies"]=info
    return result


def publish(regions=("india","us")):
    from .__main__ import write
    for region in regions:
        path=OUT/f"next-{region}.json"
        histories={}
        result=india() if region=="india" else international(histories)
        if path.exists() and json.loads(path.read_bytes())["asOf"]>result["asOf"]:
            raise ValueError("Existing ranking is newer")
        for key, frame in histories.items():
            result["companies"][key]["chartFile"]=us_history(key,frame)
        write(path,result)
        archive=CACHE/"daily-estimates"/region
        archive.mkdir(parents=True,exist_ok=True)
        first=archive/(result["asOf"]+".json")
        if not first.exists():
            write(first,result)
        if Path("dist/data").is_dir():
            shutil.copy2(path,"dist/data")
        print(region,result["asOf"],len(result["rows"]),result["accuracy"],result["topRate"],flush=True)


if __name__=="__main__":
    publish()
