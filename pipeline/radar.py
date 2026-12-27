"""Extend saved daily candles and fit the separate next-session Trend Radar models."""
import argparse
import json
import re
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from lightgbm import LGBMClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from .averages import PERIODS, trend_stats
from .exchange import save
from .history import DATA, FIRST, STORE, item, path_for, ticker
from .download import raw_path

DIST = Path("dist/data")
EPOCH = date(1970, 1, 1)
DATES = [(EPOCH + timedelta(days=i)).isoformat() for i in range(40000)]
ORDINAL = {d:i for i,d in enumerate(DATES)}
HOLDOUT = 90


def write(name, obj):
    body = json.dumps(obj, allow_nan=False, separators=(",",":")).encode()
    save(DATA/name, body)
    if DIST.is_dir():
        save(DIST/name, body)


def older_prices(source, bars, adjusted):
    """Require consistent overlapping closes before prepending any earlier prices."""
    quote = source["indicators"]["quote"][0]
    prices = np.array([quote[k] for k in ("open","high","low","close","volume")],dtype=float).T
    offset = source["meta"]["gmtoffset"]
    days = (np.asarray(source["timestamp"], dtype=np.int64)+offset)//86400
    if days.min()>=ORDINAL[bars[0][0]]:
        return [], "covered"
    if adjusted:
        adj = source["indicators"]["adjclose"][0]["adjclose"]
        with np.errstate(invalid="ignore",divide="ignore"):
            prices[:,:4] *= (np.array(adj,dtype=float)/prices[:,3])[:,None]
    valid = (np.isfinite(prices).all(axis=1) & (prices[:,:4].min(axis=1)>0) &
             (prices[:,1]>=prices[:,:4].max(axis=1)) & (prices[:,2]<=prices[:,:4].min(axis=1)) &
             (prices[:,4]>=0) & (days>=ORDINAL[FIRST]))
    days,prices = days[valid],prices[valid]
    days, indices = np.unique(days,return_index=True)
    prices = prices[indices]
    boundary = np.searchsorted(days,ORDINAL[bars[0][0]])
    if not boundary:
        return [], "covered"
    overlap = dict(zip(days[boundary:],prices[boundary:,3]))
    ratios = [b[4]/overlap[ORDINAL[b[0]]] for b in bars[:35] if ORDINAL[b[0]] in overlap]
    if len(ratios)<3:
        return [], "no overlap"
    scale = float(np.median(ratios))
    if np.median(np.abs(np.asarray(ratios)/scale-1))>.005 or abs(ratios[0]/scale-1)>.035:
        return [], "inconsistent overlap"
    if abs(scale-1)<.0005:
        scale=1.
    prefix = []
    values=(prices[:boundary,:4]*scale).round(4).tolist()
    for d,ohlc,v in zip(days[:boundary],values,prices[:boundary,4]):
        if min(ohlc)>0 and (adjusted or v>0):
            prefix.append([DATES[d],*ohlc,int(v)])
    return prefix, "extended" if prefix else "covered"


def extend(stock, data):
    key = ticker(stock)
    path = path_for(key)
    if not path.exists() and key.endswith("-SM.NS"):
        key = stock["symbol"]+".NS"
        path = path_for(key)
    adjusted = stock.get("exchange") in (None,"US")
    if not path.exists() and adjusted:
        path = raw_path(key)
    if not path.exists():
        return "unavailable"
    try:
        prefix, status = older_prices(item(path.read_bytes(),key),data["bars"],adjusted)
    except (KeyError, IndexError, ValueError, TypeError):
        return "invalid"
    if prefix:
        data["bars"] = prefix + data["bars"]
        write(stock.get("chartFile") or stock["file"], data)
    return status


def features(closes, days):
    # At row t, every input uses only information through close t.
    c = np.asarray(closes,dtype=float)
    end = np.arange(199,len(c))
    sums = np.r_[0.,c.cumsum()]
    r = np.r_[0.,np.diff(np.log(c))]
    squares = np.r_[0.,np.cumsum(r*r)]
    values = [np.log(c[end]/c[end-k]) for k in (1,5,20,60)]
    values.extend(np.log(c[end]*n/(sums[end+1]-sums[end+1-n])) for n in PERIODS)
    values.extend([np.sqrt(np.maximum(0,(squares[end+1]-squares[end-19])/20)),
                   np.log1p(days[end]-days[end-20])])
    return np.column_stack(values).astype("float32")


def fit(x, y, predict):
    scaler = StandardScaler().fit(x)
    logistic = LogisticRegression(max_iter=150).fit(scaler.transform(x),y)
    tree = LGBMClassifier(n_estimators=55,num_leaves=12,learning_rate=.06,
                          min_child_samples=80,random_state=31,n_jobs=2,verbosity=-1)
    tree.fit(x,y)
    return (logistic.predict_proba(scaler.transform(predict))[:,1] +
            tree.booster_.predict(predict,num_threads=2)) / 2


class Samples:
    def __init__(self, as_of, stride):
        self.today = ORDINAL[as_of]
        self.stride = stride
        self.counts = np.zeros(len(DATES),dtype=int)
        self.parts, self.latest, self.symbols = [], [], []

    def add(self,symbol,bars,offset):
        days = np.fromiter((ORDINAL[b[0]] for b in bars),dtype=np.int32)
        if np.any(np.diff(days)<=0) or days[-1]>self.today:
            raise ValueError("Invalid calendar for "+symbol)
        self.counts[days]+=1
        if len(days)<200:
            return
        c = np.fromiter((b[4] for b in bars),dtype=float)
        x = features(c,days)
        if days[-1]==self.today:
            self.latest.append(x[-1])
            self.symbols.append(symbol)
        # Keep all recent pairs for evaluation, stagger older observations across listings.
        start,end = days[199:-1],days[200:]
        take = ((start+offset)%self.stride==0)|(start>=self.today-210)
        self.parts.append((start[take],end[take],x[:-1][take],(c[200:]>c[199:-1])[take],
                           ((start[take]+offset)%self.stride==0)))

    @threadpool_limits.wrap(limits=2)
    def train(self):
        # Exclude changes over skipped trading days. Infer sessions from multiple listings.
        calendar = np.flatnonzero(self.counts>=3)
        session = np.full(len(DATES),-1,dtype=int)
        session[calendar] = np.arange(len(calendar))
        cut = calendar[-HOLDOUT-1]
        d,e,x,y,sampled = [np.concatenate(parts) for parts in zip(*self.parts)]
        self.parts.clear()
        valid = (session[d]>=0)&(session[e]==session[d]+1)
        train = sampled&valid&(e<cut)
        test = valid&(d>=cut)
        held = fit(x[train],y[train],x[test])
        # Refit only after evaluating the untouched interval.
        final = valid&sampled
        probs = fit(x[final],y[final],np.stack(self.latest))
        results = sorted(zip(self.symbols,probs.round(6).tolist()),key=lambda r:-r[1])
        return dict(asOf=DATES[self.today],rows=results,firstInput=DATES[calendar[0]],
                    trainFrom=DATES[d[final].min()],trainThrough=DATES[e[final].max()],
                    trainCount=int(final.sum()),testFrom=DATES[cut],testCount=int(test.sum()),
                    brier=round(float(np.mean((held-y[test])**2)),6),
                    baseline=round(float(np.mean((y[train].mean()-y[test])**2)),6))


def restore_archived(stock, as_of):
    """Offer a historical-only chart when no recent exchange trades exist."""
    key = ticker(stock)
    path = path_for(key)
    if stock.get("exchange")!="BSE" or not path.exists():
        return None
    source = item(path.read_bytes(),key)
    def compact(value):
        return re.sub("[^A-Z0-9]","",value.upper())
    name = compact(source["meta"].get("shortName",""))
    if len(name)<8 or not compact(stock["name"]).startswith(name):
        return None
    from .benchmarks import parse_chart
    try:
        bars = [b for b in parse_chart(source,key,False)["bars"]
                if FIRST<=b[0]<=as_of and b[4]>0 and b[5] and b[5]>0]
    except ValueError:
        return None
    if not bars or bars[-1][0]>="2024-07-09":
        return None
    stock.update(file="BSE-"+stock["code"]+".json",date=bars[-1][0],price=bars[-1][4],
                 move=round(100*(bars[-1][4]/bars[-2][4]-1),3) if len(bars)>1 else None,
                 archiveOnly=True)
    data=dict(bars=bars,forecasts=[],archive={},featureVersion=2)
    write(stock["file"], data)
    return data


def publish(region,refit=False):
    us = region=="us"
    names = ["next-us"] if us else ["index","listings"]
    docs = {key:json.loads((DATA/(key+".json")).read_bytes()) for key in names}
    as_of = docs[names[0]]["asOf"]
    if any(doc["asOf"]!=as_of for doc in docs.values()):
        raise ValueError("Incomplete snapshot")
    stocks = [dict(symbol=k,exchange="US",**v) for k,v in docs["next-us"]["companies"].items()] if us else [
        s for doc in docs.values() for s in doc["stocks"]]
    samples = Samples(as_of,1 if us else 16)
    statuses = Counter()
    coverage = {}
    previous = STORE/("coverage-"+region+".json")
    prior = json.loads(previous.read_bytes()) if refit and previous.exists() else {}
    for i,stock in enumerate(stocks):
        file = stock.get("chartFile") or stock.get("file")
        if not file:
            data = restore_archived(stock,as_of)
            if not data:
                statuses["no exchange chart"]+=1
                continue
            status = "historical only"
        else:
            data = json.loads((DATA/file).read_bytes())
            old = prior.get(stock["symbol"])
            if old and old[3]!="unavailable" and old[:3]==[data["bars"][0][0],data["bars"][-1][0],len(data["bars"])]:
                status = old[3]
            else:
                status = extend(stock,data)
        bars = data["bars"]
        if bars[-1][0]!=stock["date"]:
            raise ValueError("Different snapshot for "+file)
        statuses[status]+=1
        symbol = stock["symbol"]
        coverage[symbol] = [bars[0][0],bars[-1][0],len(bars),status]
        target = docs["next-us"]["companies"][symbol] if us else stock
        target.update(trend_stats([b[4] for b in bars[-200:]]))
        samples.add(symbol,bars,i)
        if (i+1)%500==0:
            print(region,i+1,dict(statuses),flush=True)
    if "listings" in docs:
        docs["listings"]["available"]=sum(bool(s.get("file")) for s in docs["listings"]["stocks"])
    result = samples.train()
    result.update(total=len(stocks),charts=len(coverage),records=sum(r[2] for r in coverage.values()),
                  since2000=sum(r[0][:4]=="2000" for r in coverage.values()))
    STORE.mkdir(parents=True,exist_ok=True)
    save(STORE/("coverage-"+region+".json"),json.dumps(coverage).encode())
    for key,doc in docs.items():
        write(key+".json",doc)
    write("radar-"+region+".json",result)
    print(region,dict(statuses),len(result.pop("rows")),result,flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--region",choices=["india","us","both"],default="both")
    parser.add_argument("--refit",action="store_true",help="Reuse already joined charts on a repeat fit")
    args=parser.parse_args()
    region=args.region
    for name in (["us","india"] if region=="both" else [region]):
        publish(name,args.refit)
