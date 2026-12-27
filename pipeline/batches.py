"""Bounded-memory all-NSE preprocessing. Parquet partitions keep symbols together."""
from pathlib import Path
import csv
import numpy as np
import pandas as pd
from .data import candles, features, market_features
from .download import CACHE, WORLD, collect, roster

BATCH = 64
PARTS = CACHE / "parts"
STRIDE = 16


def prepare(stocks, offline):
    failed = set() if offline else collect(stocks)
    data = {key: candles(key, offline, key in failed) for key in WORLD}
    market = market_features(data)
    dates = market.index
    PARTS.mkdir(parents=True, exist_ok=True)
    names = list(stocks)
    parts = []
    for start in range(0, len(names), BATCH):
        blocks = []
        for i, symbol in enumerate(names[start:start+BATCH], start):
            key = symbol+".NS"
            try:
                frame = candles(key, True, key in failed).loc[:dates[-1]]
            except (ValueError, KeyError, OSError, TypeError, IndexError) as exc:
                if i < 50:
                    raise
                print("No chart", symbol, str(exc)[:80])
                continue
            frame = frame[frame.index.isin(dates)]
            if frame.empty or frame.index[-1]<dates[-1]-pd.DateOffset(years=5):
                if i < 50:
                    raise ValueError("Incomplete Nifty history for "+symbol)
                continue
            x = features(frame,market)
            # Stagger sampling across symbols on the exchange calendar, never on future labels.
            block = frame.join(x.astype("float32"))
            block["sample"] = (dates.get_indexer(frame.index)+i) % STRIDE == 0
            block["symbol"] = symbol
            blocks.append(block)
        if not blocks:
            continue
        path = PARTS / f"prices-{start:04d}.parquet"
        pd.concat(blocks).rename_axis("day").reset_index().to_parquet(path,index=False)
        parts.append(str(path))
        if start%256==0:
            print("Prepared",min(start+BATCH,len(names)), "of",len(names),flush=True)
    import json
    columns=list(x.columns[:-1])
    (PARTS/"manifest.json").write_text(json.dumps([parts,columns]))
    return data, parts, columns


def series_codes():
    with (CACHE/"nse.csv").open(encoding="utf-8-sig") as f:
        return {row[0].strip():row[2].strip() for row in csv.reader(f) if len(row)>=3}


if __name__ == "__main__":
    import json
    stocks = roster(True,True)
    _, paths, columns = prepare(stocks, True)
    (PARTS/"manifest.json").write_text(json.dumps([paths,columns]))
