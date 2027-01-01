"""Fit daily predictions with the existing chart features and completed outcomes."""
import gzip
import json
from collections import defaultdict

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from .averages import trend_stats
from .cloud_seed import stocks
from .data import market_features
from .download import WORLD
from .extended import wide_features
from .next_session import ranking
from .radar import Samples


def update_summary(s, bars):
    date,_,_,_,c,*_=bars[-1]
    s.update(date=date,price=c,move=round((c/bars[-2][4]-1)*100,3) if len(bars)>1 else None)
    if "spark" in s:
        s["spark"]=[r[4] for r in bars[-30:]]


def five_session(train, latest, directory, date):
    fit=pd.concat(train,ignore_index=True)
    current=pd.concat(latest,ignore_index=True)
    cols=fit.columns.drop(["symbol","day","change"])
    scale=StandardScaler()
    model=LogisticRegression(max_iter=200).fit(scale.fit_transform(fit[cols]),fit.change>0)
    x=scale.transform(current[cols])
    probabilities=model.predict_proba(x)[:,1]
    weights=x*model.coef_[0]
    result={}
    for i,symbol in enumerate(current.symbol):
        top=np.argsort(-np.abs(weights[i]))[:3]
        drivers=[[cols[j],round(float(weights[i,j]),5)] for j in top]
        vol=round(float(current["Daily volatility"][i])*100,3)
        result[directory[symbol]["file"]]=[[date,round(float(probabilities[i]),6),vol,drivers]]
    return result


@threadpool_limits.wrap(limits=2)
def fit_region(root,docs,region,date,market_bars,history):
    us=region=="us"
    calendar=market_bars["^GSPC" if us else "^NSEI"]
    days=pd.to_datetime([b[0] for b in calendar if b[0]<=date][-420:])
    if days[-1].date().isoformat()!=date:
        raise ValueError("Missing benchmark for "+date)
    if not us:
        prices={t:pd.DataFrame({"Close":[b[4] for b in market_bars[t]]},
                  index=pd.to_datetime([b[0] for b in market_bars[t]])) for t in WORLD}
        market=market_features(prices).reindex(days)
    directory={s["symbol"]:s for s in stocks(docs,region)}
    samples=Samples(date,1 if us else 16)
    extra=defaultdict(list)
    for daily in history:
        for name,bar in daily.items():
            extra[name].append(bar)
    windows={}
    records=since=charts=0
    frames,train,latest=[],[],[]
    for path in sorted((root/"seed").glob(region+"-*.gz")):
        batch=[]
        with gzip.open(path) as stream:
            for line in stream:
                symbol,prior,bars=json.loads(line)
                s=directory[symbol]
                bars.extend(extra[s["file"]])
                update_summary(s,bars)
                if not us:
                    windows[s["file"]]=[b[4] for b in bars[-199:]]
                s.update(trend_stats([b[4] for b in bars[-200:]]))
                if us:
                    docs["next-us"]["companies"][symbol].update({k:v for k,v in s.items() if k not in ("symbol","file")})
                if bars[-1][0]==date:
                    s.pop("archiveOnly",None)
                full=[[d,0,0,0,c] for d,c in prior]+bars
                samples.add(symbol,full,charts)
                records+=len(full)
                since+=int(full[0][0][:4]=="2000")
                charts+=1
                batch.extend((symbol,*bar[:6]) for bar in bars[-420:])
        frame=pd.DataFrame.from_records(batch,columns=["symbol","day","Open","High","Low","Close","Volume"])
        frame["day"]=pd.to_datetime(frame.day)
        frames.append(frame)
        if not us:
            features=wide_features(frame,market)
            complete=features[features.change.notna()]
            train.append(complete.iloc[::6].copy())
            latest.append(features[features.day==days[-1]])
        print(region,charts,"charts processed",flush=True)
    radar=samples.train()
    for key in ("testCount","testFrom","brier","baseline"):
        radar.pop(key,None)
    radar.update(total=len(directory),charts=charts,records=records,since2000=since)
    scores=ranking(pd.concat(frames,ignore_index=True),days)
    results={"radar-"+region:radar, "next-"+region:public_scores(scores)}
    if us:
        results["next-us"]["companies"]=docs["next-us"]["companies"]
    else:
        results["windows"]=dict(asOf=date,closes=windows)
        results["forecasts"]=five_session(train,latest,directory,date)
        for key in ("listings","index"):
            docs[key]["asOf"]=date
            results[key]=docs[key]
    print("Trained",region,date,len(radar["rows"]),len(scores["rows"]),flush=True)
    return results


def public_scores(scores):
    return {k:scores[k] for k in ("asOf","rows","details","grid","modelVersion","models")}


def rescore(root,docs,region,markets,history,date,report=None):
    """Upgrade the model on a closed day without altering unrelated daily charts."""
    directory={s["symbol"]:s for s in stocks(docs,region)}
    added=defaultdict(list)
    for daily in history:
        for name,row in daily.items():
            added[name].append(row)
    batches=[]
    for path in sorted((root/"seed").glob(region+"-*.gz")):
        batch=[]
        with gzip.open(path) as stream:
            for line in stream:
                key,_,bars=json.loads(line)
                bars.extend(added[directory[key]["file"]])
                batch.extend((key,*b[:6]) for b in bars[-420:])
        batches.append(pd.DataFrame(batch,columns=["symbol","day","Open","High","Low","Close","Volume"]))
    frame=pd.concat(batches,ignore_index=True)
    frame["day"]=pd.to_datetime(frame.day)
    bars=markets["^NSEI" if region=="india" else "^GSPC"]
    days=pd.to_datetime([b[0] for b in bars if b[0]<=date][-420:])
    if days[-1].date().isoformat()!=date:
        raise ValueError("Calendar mismatch")
    return public_scores(ranking(frame,days,report))
