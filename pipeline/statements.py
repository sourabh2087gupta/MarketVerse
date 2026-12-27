"""Company statements for a validated MarketVerse ticker. Amounts stay in their reported currency."""
import json
import math
import threading
import time
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlencode, quote

from .exchange import IST, request

CACHE = Path(".cache/statements")
FIELDS = {
    "OperatingRevenue": "sales", "NetIncome": "profit", "OperatingIncome": "operating",
    "OperatingCashFlow": "cashFlow", "TotalDebt": "debt", "StockholdersEquity": "equity",
    "CashAndCashEquivalents": "cash",
}
SERIES = {prefix + field: (prefix, duration, key)
          for prefix, duration in (("annual", "12M"), ("quarterly", "3M"))
          for field, key in FIELDS.items()}
# Limit parallel requests and share one cache fill between tabs.
LOCKS = [threading.Lock() for _ in range(4)]
RETRY = {}


def normalize(raw, ticker, today):
    """Keep only matching reports in one currency, excluding TTM, forecasts and mixed periods."""
    by_currency = {}
    for series in raw["timeseries"]["result"]:
        meta = series.get("meta", {})
        if meta.get("symbol") != [ticker] or len(meta.get("type", [])) != 1:
            continue
        name = meta["type"][0]
        if name not in SERIES:
            continue
        period, duration, field = SERIES[name]
        for entry in series.get(name) or []:
            if not entry or entry.get("currencyCode") not in ("INR","USD") or entry.get("periodType") != duration:
                continue
            try:
                end = date.fromisoformat(entry["asOfDate"])
                value = entry["reportedValue"]["raw"]
            except (KeyError, TypeError, ValueError):
                continue
            if end > today or type(value) not in (float, int) or not math.isfinite(value):
                continue
            output = by_currency.setdefault(entry["currencyCode"], {"annual": {}, "quarterly": {}})
            output[period].setdefault(end.isoformat(), {})[field] = value
    if not by_currency:
        return {}
    currency = max(by_currency, key=lambda c: (len(by_currency[c]["annual"]), c == "INR"))
    data = {key: [dict(date=d, **row) for d, row in sorted(items.items())]
            for key, items in by_currency[currency].items()}
    return dict(data, currency=currency)


def statements(ticker):
    path = CACHE / (quote(ticker, safe="") + ".json")
    with LOCKS[hash(ticker) % len(LOCKS)]:
        today = datetime.now(IST).date()
        fallback = {"unavailable": True}
        try:
            cached = json.loads(path.read_bytes())
            if cached["ticker"] == ticker:
                if cached["checked"] == today.isoformat():
                    return cached
                fallback = dict(cached, stale=True)
        except (OSError, KeyError, ValueError, TypeError):
            pass
        if RETRY.get(ticker, 0) > time.monotonic():
            return fallback
        now = int(time.time())
        params = urlencode(dict(symbol=ticker, type=",".join(SERIES),
                                period1=now-6*366*86400, period2=now), safe=",")
        url = "https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/"
        try:
            raw = json.loads(request(url + quote(ticker, safe="") + "?" + params))
            result = normalize(raw, ticker, today)
            if not any(result.values()):
                RETRY[ticker] = time.monotonic() + 3600
                return fallback
        except (OSError, KeyError, TypeError, ValueError, AttributeError):
            RETRY[ticker] = time.monotonic() + 300
            return fallback
        result.update(ticker=ticker, checked=today.isoformat())
        try:
            CACHE.mkdir(exist_ok=True, parents=True)
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(result), encoding="utf-8")
            tmp.replace(path)
        except OSError:
            pass
        return result
