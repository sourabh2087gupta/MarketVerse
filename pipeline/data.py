import json
from datetime import datetime, timezone, timedelta
import duckdb
import pandas as pd
import numpy as np
from .download import CACHE, WORLD, raw_path, collect


def clean(frame):
    prices = frame[["Open", "High", "Low", "Close"]]
    valid = (np.isfinite(frame).all(axis=1) & (prices.min(axis=1) > 0)
             & (prices.max(axis=1) == frame.High) & (prices.min(axis=1) == frame.Low)
             & (frame.Volume >= 0))
    frame = frame.loc[valid].sort_index()
    return frame[~frame.index.duplicated(keep="last")]


def candles(ticker, offline, failed=False):
    try:
        if failed:
            raise OSError("Try alternate provider client")
        raw = json.loads(raw_path(ticker).read_bytes())["chart"]["result"][0]
        dates = pd.to_datetime(raw["timestamp"], unit="s", utc=True)
        zone = raw["meta"]["exchangeTimezoneName"]
        days = dates.tz_convert(zone).tz_localize(None).normalize()
        frame = pd.DataFrame(raw["indicators"]["quote"][0], index=days)
        frame.columns = frame.columns.str.title()
        adjustment = np.array(raw["indicators"]["adjclose"][0]["adjclose"], dtype=float) / frame.Close
        cols = ["Open", "High", "Low", "Close"]
        frame[cols] = frame[cols].mul(adjustment, axis=0)
    except (OSError, KeyError, ValueError, TypeError, IndexError):
        if offline:
            raise
        import yfinance as yf
        yf.set_tz_cache_location(str(CACHE / "yf"))
        frame = yf.Ticker(ticker).history(period="10y", auto_adjust=True, actions=False)
        frame.index = frame.index.tz_localize(None)
    frame = clean(frame[["Open", "High", "Low", "Close", "Volume"]])
    # India after 16:00 IST. For other venues wait until the next UTC date.
    utc = datetime.now(timezone.utc)
    cutoff = (utc - timedelta(hours=10, minutes=30)).date() if ticker.endswith(".NS") or ticker == "^NSEI" else utc.date() - timedelta(days=1)
    return frame.loc[:str(cutoff)]


def load(stocks, offline):
    failed = set() if offline else collect(stocks)
    frames = {}
    for ticker in [*WORLD, *(s+".NS" for s in stocks)]:
        try:
            frame = candles(ticker, offline, ticker in failed)
            if len(frame) < 2:
                raise ValueError("Insufficient data")
            frames[ticker] = frame
        except Exception as exc:
            if ticker in WORLD or ticker.removesuffix(".NS") in list(stocks)[:50]:
                raise
            print("Skipped", ticker, exc)
    file = CACHE / "market.parquet"
    pd.concat(frames, names=["ticker", "day"]).reset_index().to_parquet(file, index=False)
    df = duckdb.sql("SELECT * FROM read_parquet(?) ORDER BY ticker, day", params=[str(file)]).df()
    return {key: group.drop(columns="ticker").set_index("day")
            for key, group in df.groupby("ticker")}


def market_features(data):
    nifty = data["^NSEI"].Close
    market = pd.DataFrame({"Nifty 50 return": nifty.pct_change()})
    for key, (name, *_) in list(WORLD.items())[1:]:
        # Strictly prior calendar dates. Same-day overseas closes can be in the future.
        returns = data[key].Close.pct_change()
        market[name+" return"] = returns.reindex(nifty.index - pd.Timedelta(days=1),
                                                 method="ffill", tolerance="7D").values
    return market


def features(frame, market):
    f = frame.reindex(market.index)
    c, o, h, low = f.Close, f.Open, f.High, f.Low
    x = market.copy()
    for name, values in price_features(c,o,h,low,f.Volume).items():
        x[name] = values
    r = x["1-day return"]
    x = x.where(r.abs().rolling(60).max() < .45, axis=0)
    x["change"] = (c.shift(-5)/c-1).where(r.abs().rolling(5).max().shift(-5) < .45)
    return x.replace([np.inf, -np.inf], np.nan).dropna(subset=x.columns[:-1])


def price_features(c,o,h,low,volume):
    """Works on a single Series or a whole batch of columns on the same calendar."""
    x = {}
    x["Candle body"] = (c-o)/o
    x["Upper wick"] = (h-np.maximum(c, o))/o
    x["Lower wick"] = (np.minimum(c, o)-low)/o
    x["Opening gap"] = o/c.shift()-1
    x["Prior high distance"] = c/h.shift()-1
    x["Prior low distance"] = c/low.shift()-1
    for n in (1, 5, 20, 60):
        x[f"{n}-day return"] = c.pct_change(n, fill_method=None)
    for n in (10, 50):
        x[f"{n}-day average distance"] = c/c.rolling(n).mean()-1
    r = x["1-day return"]
    gains = c.diff().clip(lower=0).rolling(14).mean()
    x["RSI momentum"] = gains / c.diff().abs().rolling(14).mean().clip(lower=1e-9)
    x["MACD trend"] = (c.ewm(span=12).mean()-c.ewm(span=26).mean())/c
    x["Daily volatility"] = r.rolling(20).std()
    x["Fall from 20-day high"] = c/c.rolling(20).max()-1
    x["Relative volume"] = volume/volume.rolling(20).mean()
    return x
