import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, precision_score, roc_auc_score, brier_score_loss
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from lightgbm import LGBMClassifier
from threadpoolctl import threadpool_limits

MODELS = ["Majority", "Trend", "Logistic", "LightGBM"]


def scores(truth, p):
    bins = np.clip(np.floor(p*10), 0, 9)
    calibration = []
    for n in np.unique(bins):
        i = bins == n
        calibration.append([float(p[i].mean()), float(truth[i].mean()), int(i.sum())])
    return dict(accuracy=accuracy_score(truth, p >= .5),
                precision=precision_score(truth, p >= .5, zero_division=0),
                auc=roc_auc_score(truth, p) if len(np.unique(truth)) > 1 else None,
                brier=brier_score_loss(truth, p), calibration=calibration)


def folds(days, start):
    # Calendar half-years keep the training boundary fixed between refreshes.
    for period in pd.date_range(start, days[-1], freq="6MS"):
        pos = days.searchsorted(period)
        if pos > 260:
            yield days[pos-6], days[pos], period + pd.DateOffset(months=6)


def fit_models(train, columns):
    y = (train.change > 0).astype(int)
    scaler = StandardScaler().fit(train[columns])
    logistic = LogisticRegression(max_iter=300).fit(scaler.transform(train[columns]), y)
    tree = LGBMClassifier(n_estimators=65, num_leaves=12, learning_rate=.04,
                          min_child_samples=100, random_state=31, verbosity=-1,
                          n_jobs=2, deterministic=True, force_col_wise=True)
    tree.fit(train[columns], y)
    return y.mean(), scaler, logistic, tree


@threadpool_limits.wrap(limits=2)
def evaluate(panel, days):
    columns = panel.columns.drop(["symbol", "change"])
    start = pd.Timestamp(days[-1].year-5, 1, 1)
    predictions, periods = [], []
    for end, first, stop in folds(days, start):
        train = panel.loc[:end].dropna(subset=["change"])
        test = panel.loc[(panel.index >= first) & (panel.index < stop)].copy()
        if test.empty:
            continue
        majority, scaler, logistic, tree = fit_models(train, columns)
        b = scaler.transform(test[columns])
        test["Majority"] = majority
        test["Trend"] = (test["5-day return"] > 0).astype(float)
        test["Logistic"] = logistic.predict_proba(b)[:, 1]
        test["LightGBM"] = tree.predict_proba(test[columns])[:, 1]
        weights = b*logistic.coef_[0]
        top = np.argsort(-abs(weights), axis=1)[:, :3]
        test["drivers"] = [list(zip(columns.take(idx).tolist(), row[idx].round(5).tolist()))
                           for row, idx in zip(weights, top)]
        predictions.append(test[["symbol","change","drivers","Daily volatility",*MODELS]])
        periods.append(dict(trainEnd=str(end.date()), first=str(first.date()),
                            last=str(test.index.max().date()), rows=len(test)))
    result = pd.concat(predictions)
    known = result.dropna(subset=["change"])
    truth = (known.change > 0).to_numpy()
    metrics = {model: scores(truth, known[model].to_numpy()) for model in MODELS}
    return result, dict(models=metrics, count=len(known), folds=periods)
