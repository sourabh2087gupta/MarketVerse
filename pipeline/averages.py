"""Simple moving averages over the same recorded closes as the chart."""
from math import fsum, isfinite

PERIODS = (10, 20, 50, 200)


def trend_stats(closes):
    sma = moving_averages(closes)
    if not sma:
        return {}
    tail = closes[-PERIODS[-1]:]
    up = sum(b > a for a, b in zip(tail, tail[1:]))
    return dict(sma=sma, upCount=up, trendClose=tail[-1])


def moving_averages(closes):
    if len(closes) < PERIODS[-1]:
        return None
    tail = closes[-PERIODS[-1]:]
    if not all(isfinite(c) and c > 0 for c in tail):
        return None
    return [round(fsum(tail[-n:]) / n, 8) for n in PERIODS]
