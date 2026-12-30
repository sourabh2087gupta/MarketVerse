"""Compare forecasts on identical chronological panels. Never split stocks at random."""
from dataclasses import dataclass
import numpy as np
from lightgbm import LGBMClassifier

GRID=np.array([-.2,-.1,-.05,-.03,-.02,-.01,0,.01,.02,.03,.05,.1,.2])
CANDIDATES=("Linear","Boosted","Candle","Randomized","Blend","Pressure","Ensemble","Momentum","Diversified")
VERSION=6


def signals(c,v,prices,r):
    # The input to every rolling operation ends at the forecast origin.
    if "Open" in prices:
        o,h,l=prices.Open,prices.High,prices.Low
    else:
        o=h=l=c
    spread=(h-l).where(h>l)
    daily=(c-l)/spread
    return [
        daily.fillna(.5),daily.rolling(5,min_periods=1).mean().fillna(.5),
        (c/o-1).fillna(0), (o/c.shift(1)-1).fillna(0),
        ((h-l)/c).fillna(0), (h==l).rolling(10).sum(),
        r.rolling(3).sum(),r.rolling(10).std(),r.rolling(5).min(),r.rolling(5).max(),
        (r.abs().sub(.02).abs()<.001).rolling(10).sum(),
        (r.abs().sub(.10).abs()<.001).rolling(10).sum(),
        (r>0).rolling(20).sum(), np.log1p(c*v),
        v.rolling(5).mean()/v.rolling(20).mean()]


def pressure(c,v,prices,r):
    # Distinguish consecutive one-price falls from intraday reversals.
    h,l=(prices.High,prices.Low) if "High" in prices else (c,c)
    one=(h==l)&c.notna()
    change=np.sign(r)
    near=(r.abs()-.05).abs()<.001
    return [one.astype(float),change*one,(change*one).rolling(5).sum(),
            (change*near).rolling(5).sum(),(change*near).rolling(10).sum(),
            (c==l).rolling(5).sum(),(c==h).rolling(5).sum(),
            (l/c.shift(1)-1),(h/c.shift(1)-1),
            np.log1p(v/v.rolling(5).median()),change.rolling(5).sum(),
            r.rolling(20,min_periods=20).count(),c.rolling(61,min_periods=1).count()]


def predict_fit(name,x,y,scenario=False):
    from .next_session import direction_model,linear_model,scenario_linear
    if name=="Linear":
        return (scenario_linear if scenario else linear_model)(x,y)
    if name=="Boosted":
        cols=[*range(16),-1] if scenario else slice(0,16)
        predict=direction_model(x[:,cols],y)
        return lambda z:predict(z[:,cols])
    if name=="Diversified":
        a=predict_fit("Momentum",x,y,scenario)
        b=predict_fit("Blend",x,y,scenario)
        return lambda z:(a(z)+b(z))*.5
    if name=="Ensemble":
        a=predict_fit("Pressure",x,y,scenario)
        b=predict_fit("Candle",x,y,scenario)
        return lambda z:(a(z)+b(z))*.5
    if name=="Blend":
        a=predict_fit("Candle",x,y,scenario)
        b=predict_fit("Randomized",x,y,scenario)
        return lambda z:(a(z)+b(z))*.5
    if name not in ("Randomized","Candle","Pressure","Momentum","Relative"):
        raise ValueError("Unknown direction model")
    width=58 if name=="Momentum" else 47 if name=="Pressure" else 33
    cols=slice(None) if name=="Relative" else ([*range(width),-1] if scenario else slice(0,width))
    x=x[:,cols]
    random=name=="Randomized"
    tree=LGBMClassifier(n_estimators=100 if name in ("Momentum","Relative") else 80 if random else 65,learning_rate=.055,
        num_leaves=16,min_child_samples=max(80,len(x)//1000),max_bin=63,
        extra_trees=random,colsample_bytree=.8,reg_lambda=14,verbosity=-1,
        n_jobs=2,random_state=27,force_col_wise=True)
    tree.fit(x,np.sign(y).astype(int))
    def predict(z):
        prob=tree.booster_.predict(z[:,cols],num_threads=2)
        if prob.ndim==1:
            prob=np.column_stack([1-prob,prob])
        out=np.zeros((len(z),3))
        out[:,tree.classes_+1]=prob
        return out
    return predict


def curve(predict,x):
    return predict(np.column_stack([np.repeat(x,len(GRID),axis=0),np.tile(GRID,len(x))])).reshape(len(x),len(GRID),3)


def interpolate(predict,x):
    # Score the same interpolated function as the PWA, not a direct tree call.
    change=x[:,-1]
    hi=np.clip(np.searchsorted(GRID,change),1,len(GRID)-1)
    weight=((change-GRID[hi-1])/(GRID[hi]-GRID[hi-1]))[:,None]
    low=predict(np.column_stack([x[:,:-1],GRID[hi-1]]))
    high=predict(np.column_stack([x[:,:-1],GRID[hi]]))
    return low*(1-weight)+high*weight


@dataclass
class Panel:
    d: np.ndarray
    x: np.ndarray
    y: np.ndarray
    sample: np.ndarray
    scenario: bool=False
    symbols: np.ndarray | None=None
    expanded: np.ndarray | None=None

    def training(self, name, before):
        sample=self.expanded if name=="Expanded" else self.sample
        if sample is None:
            raise ValueError("Expanded training requires a daily market panel")
        return sample & np.isfinite(self.y) & (self.d<before)

    def train_before(self,name,before):
        if name=="Combined":
            base=self.train_before("Diversified",before)
            extra=self.train_before("Expanded",before)
            return lambda z:(base(z)+extra(z))*.5
        mask=self.training(name,before)
        return self.fit("Relative" if name=="Expanded" else name,mask)

    def split(self,start,stop):
        known=np.isfinite(self.y)
        return (self.training(None,start-1),
                known&(self.d>=start)&(self.d<stop))

    def fit(self,name,mask):
        return predict_fit(name,self.x[mask],self.y[mask],self.scenario)


def metrics(y,prob):
    if not np.isfinite(prob).all() or not np.allclose(prob.sum(axis=1),1):
        raise ValueError("Invalid probabilities")
    up=prob[:,2]
    actual=y>0
    direction=prob[:,[0,2]]
    shown=direction.max(axis=1)>=.55
    correct=(np.where(up>prob[:,0],1,-1)==np.sign(y))
    high=direction.max(axis=1)>=.70
    bullish=up>=.55
    return dict(n=len(y),upCount=int(bullish.sum()),
                upPrecision=float(actual[bullish].mean()) if bullish.any() else None,
                accuracy=float(np.mean((up>=.5)==actual)),
                highCount=int(high.sum()),highAccuracy=float(correct[high].mean()) if high.any() else None,
                brier=float(np.mean((up-actual)**2)),
                threeWay=float(np.mean(prob.argmax(axis=1)==np.sign(y)+1)),
                coverage=float(shown.mean()),called=float(correct[shown].mean()) if shown.any() else None,
                nonUp=float(np.mean(~actual)),flat=float(np.mean(y==0)),down=float(np.mean(y<0)))


def compare(panel,start,stop,names=None):
    if names is None:
        names=CANDIDATES
        if panel.expanded is not None:
            names+=("Expanded","Combined")
    _,test=panel.split(start,stop)
    values=panel.x[test]
    scores={}
    for name in names:
        if name=="Combined" and "Expanded" in scores and "Diversified" in scores:
            scores[name]=(scores["Expanded"]+scores["Diversified"])*.5
        elif name=="Blend" and "Candle" in scores and "Randomized" in scores:
            scores[name]=(scores["Candle"]+scores["Randomized"])*.5
        elif name=="Ensemble" and "Pressure" in scores and "Candle" in scores:
            scores[name]=(scores["Pressure"]+scores["Candle"])*.5
        elif name=="Diversified" and "Momentum" in scores and "Blend" in scores:
            scores[name]=(scores["Momentum"]+scores["Blend"])*.5
        else:
            predict=panel.train_before(name,start-1)
            scores[name]=interpolate(predict,values) if panel.scenario else predict(values)
    return panel.y[test],scores


def choose(panel,cutoff,incumbent):
    """Two expanding training windows before the reserved 90-session period."""
    folds=[compare(panel,end-40,end) for end in (cutoff-41,cutoff-1)]
    y=np.concatenate([fold[0] for fold in folds])
    results={name:metrics(y,np.vstack([fold[1][name] for fold in folds])) for name in folds[0][1]}
    # Rank actual Up/Flat/Down outcomes before seeing the final holdout.
    winner=select_model(results,incumbent)
    print("Validation", "scenario" if panel.scenario else "close", winner,
          {k:(round(v["threeWay"],5),round(v["brier"],6)) for k,v in results.items()},flush=True)
    return winner,results

def select_model(results,incumbent):
    """A new model must also protect precision on explicit Up calls."""
    eligible=[k for k in CANDIDATES if k in results and results[k]["brier"]<=results[incumbent]["brier"]]
    rank=lambda k:(results[k]["threeWay"],-results[k]["brier"])
    original=max(eligible,key=rank)
    base=results[original]
    candidates=[original]
    for name in ("Expanded","Combined"):
        if name not in results:
            continue
        m=results[name]
        if (m["threeWay"]>base["threeWay"] and m["brier"]<=base["brier"]
                and m["upCount"]>=max(100,base["upCount"]*.9)
                and m["upPrecision"]>=(base["upPrecision"] or 0)):
            candidates.append(name)
    return max(candidates,key=rank)
