"""One-session research scores. Keep the five-session backtest and its data separate."""
import json
import shutil
from pathlib import Path
import numpy as np
import pandas as pd
import duckdb
from lightgbm import LGBMClassifier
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
        c/c.rolling(20).max()-1, np.log1p(v/v.rolling(20).mean()),
        (r<0).rolling(5).sum(), (r>0).rolling(5).sum(),
        (r.abs().sub(.05).abs()<.001).rolling(10).sum(),
        np.log1p((c*v).rolling(20).median()), (r==0).rolling(20).sum(),
        r.shift(1), r.shift(2), (r<0).rolling(10).sum())])
    future=r.shift(-1).to_numpy()[i,j]
    future[(np.abs(future)>=.25)|~np.isfinite(future)]=np.nan
    return i,c.columns.to_numpy()[j],x.astype("float32"),future


def fit(x,y):
    scale=StandardScaler().fit(x)
    model=LogisticRegression(max_iter=200).fit(scale.transform(x),y>0)
    return lambda z:model.predict_proba(scale.transform(z))[:,1]


def direction_model(x,y):
    # Separate unchanged closes from actual declines. Shallow trees bound extrapolation.
    model=LGBMClassifier(n_estimators=65,num_leaves=12,learning_rate=.06,
        min_child_samples=max(60,len(x)//1200),reg_lambda=10,n_jobs=2,verbosity=-1,random_state=73)
    model.fit(x,np.sign(y).astype(int))
    def predict(values):
        prob=model.booster_.predict(values,num_threads=2)
        if prob.ndim==1:
            prob=np.column_stack([1-prob,prob])
        full=np.zeros((len(values),3))
        full[:,model.classes_+1]=prob
        return full
    return predict


def linear_model(x,y,columns=slice(0,8)):
    # Retain the original US up-vs-other model. Allocate the remainder to
    # flat and down by the observed fraction among non-increases.
    higher=fit(x[:,columns],y)
    flat_rate=(y[y<=0]==0).mean()
    def predict(values):
        up=higher(values[:,columns])
        return np.column_stack([(1-up)*(1-flat_rate),(1-up)*flat_rate,up])
    return predict


def scenario_linear(x,y):
    return linear_model(x,y,[0,1,2,3,4,5,6,7,-1])


def warning(x):
    if x[10]>=3:
        return "Repeated moves near 5%"
    if x[12]>=5:
        return "Frequent unchanged closes"
    if abs(x[0])>=.049:
        return "Large latest move"
    if x[11]<np.log1p(500000):
        return "Low median turnover"
    return ""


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
        keep=train|((i+offset+1)%stride==0)|(i>=len(days)-EVAL-1)
        batches.append((i[keep],s[keep],x[keep],y[keep],train[keep]))
    d,s,x,y,sample=(np.concatenate(z) for z in zip(*batches))
    del batches
    last=len(days)-1
    cutoff=last-EVAL
    known=np.isfinite(y)
    train=sample&known&(d<cutoff-1)
    test=known&(d>=cutoff)&(d<last)
    old=fit(x[train,:8],y[train])(x[test,:8])
    prob=direction_model(x[train],y[train])(x[test])[:,2]
    actual=y[test]>0
    print("90-session holdout. Accuracy and Brier score, previous / new:",
          [(round(float(((p>=.5)==actual).mean()),5),round(float(((p-actual)**2).mean()),5))
           for p in (old,prob)],flush=True)
    hits=[]
    for k in np.unique(d[test]):
        idx=np.flatnonzero(d[test]==k)
        hits.extend(actual[idx[np.argsort(-prob[idx])[:10]]].tolist())
    final=known&sample&(d<last)
    mask=d==last
    model=direction_model if stride>1 else linear_model
    down,flat,pred=model(x[final],y[final])(x[mask]).T
    order=np.argsort(-pred)
    keys=s[mask]
    # Fit a separate next-close scenario using today's move and yesterday's features.
    # No partial volume is substituted for completed volume.
    pairs=pd.MultiIndex.from_arrays([s,d])
    # Sampled batches retain all recent dates for every symbol.
    prev=pairs.get_indexer(pd.MultiIndex.from_arrays([s,d-1]))
    paired=known&sample&(prev>=0)&(d<last)
    scenario_x=np.column_stack([x[prev[paired]],x[paired,0]])
    # Compare a provisional next-day scenario with a region-wide constant
    # on unseen dates, then refit on all completed pairs.
    past=d[paired]<cutoff-1
    future=d[paired]>=cutoff
    labels=y[paired]
    scenario_fit=direction_model if stride>1 else scenario_linear
    estimate=scenario_fit(scenario_x[past],labels[past])(scenario_x[future])[:,2]
    target=labels[future]>0
    base=(labels[past]>0).mean()
    print("Scenario Brier score, constant / model:",np.mean((base-target)**2),np.mean((estimate-target)**2))
    scenario=scenario_fit(scenario_x,labels)
    grid=np.array([-.2,-.1,-.05,-.03,-.02,-.01,0,.01,.02,.03,.05,.1,.2])
    outline=scenario(np.column_stack([np.repeat(x[mask],len(grid),axis=0),np.tile(grid,len(keys))]))
    curves=outline.reshape(len(keys),len(grid),3)[:,:,[0,2]].round(4)
    details={str(key):[round(float(down[i]),6),warning(features),curves[i].tolist()]
             for i,(key,features) in enumerate(zip(keys,x[mask]))}
    return dict(asOf=str(days[-1].date()),start=str(days[cutoff].date()),end=str(days[last-1].date()),
                count=int(test.sum()),topCount=len(hits),topRate=float(np.mean(hits)),
                upRate=float(actual.mean()),accuracy=float(np.mean((prob>=.5)==actual)),
                baseline=float(np.mean((np.mean(y[train]>0)>=.5)==actual)),
                modelVersion=2,grid=grid.tolist(),details=details,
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
