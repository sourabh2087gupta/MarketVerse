import argparse
import json
import shutil
from pathlib import Path
from urllib.parse import quote
import pandas as pd
from .download import WORLD, roster
from .data import load, features, market_features
from .model import evaluate
from .averages import trend_stats

OUT = Path("public/data")


def write(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")), encoding="utf8")
    tmp.replace(path)


def summary(frame):
    closes = frame.Close.tail(30)
    return dict(**trend_stats(frame.Close.tail(200).round(4).tolist()),
                price=round(float(closes.iloc[-1]), 3),
                move=round(100*float(closes.iloc[-1]/closes.iloc[-2]-1), 3) if len(closes)>1 else None,
                date=str(closes.index[-1].date()), spark=closes.round(3).tolist())


def export(stocks, data):
    market = market_features(data)
    days = market.index
    # Avoid replacing the working snapshot if a feed failed or fell behind.
    if (OUT/"index.json").exists():
        previous = json.loads((OUT/"index.json").read_text(encoding="utf8"))["asOf"]
        if days[-1] < pd.Timestamp(previous):
            raise RuntimeError("Benchmark history is older than the saved snapshot")
    panels = []
    for symbol in stocks:
        if symbol+".NS" in data:
            frame = data[symbol+".NS"]
            panels.append(features(frame, market).assign(symbol=symbol))
    panel = pd.concat(panels).sort_index()
    results, report = evaluate(panel, days)
    print("Scored", report["count"], {k:round(v["accuracy"],4) for k,v in report["models"].items()})
    OUT.mkdir(exist_ok=True, parents=True)
    world = [dict(symbol=k, name=name, lat=lat, lon=lon, **summary(data[k]))
             for k, (name, lat, lon) in WORLD.items()]
    records = {}
    for symbol, group in results.groupby("symbol"):
        rows = []
        for day, row in group.iterrows():
            move = None if pd.isna(row.change) else round(100*row.change, 6)
            target = None if move is None else str(days[days.get_loc(day)+5].date())
            rows.append([str(day.date()), round(row.Logistic, 6), round(row["Daily volatility"]*100, 3),
                         row.drivers, move, target])
        records[symbol] = rows
    listings = []
    for symbol, (name, sector) in stocks.items():
        if symbol+".NS" not in data:
            continue
        frame = data[symbol+".NS"].loc[:days[-1]]
        if len(frame) < 2:
            continue
        bars = [[str(d.date()), round(o,4), round(h,4), round(l,4), round(c,4), int(v)]
                for d,o,h,l,c,v in frame.loc[days[-1]-pd.DateOffset(years=5):].itertuples()]
        path = OUT / (quote(symbol, safe="") + ".json")
        forecasts = records.get(symbol, [])
        # Keep dated end-of-day estimates unchanged across vendor revisions.
        archive = {}
        if path.exists():
            archive = json.loads(path.read_text(encoding="utf8")).get("archive", {})
        if forecasts and forecasts[-1][0] == bars[-1][0]:
            archive.setdefault(bars[-1][0], forecasts[-1][:4])
        write(path, dict(bars=bars, forecasts=forecasts, archive=archive))
        listings.append(dict(symbol=symbol, name=name, sector=sector, file=path.name, **summary(frame)))
    write(OUT/"report.json", report)
    write(OUT/"index.json", dict(stocks=listings, world=world, requested=len(stocks),
                                 asOf=str(days[-1].date())))
    if Path("dist/index.html").exists():
        shutil.copytree(OUT, "dist/data", dirs_exist_ok=True)
    print(f"Published {len(listings)}/{len(stocks)} shares on {days[-1].date()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true")
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--all-nse", action="store_true", help="Default. Include all NSE equity series")
    scope.add_argument("--nifty-only", action="store_true", help="Build a smaller Nifty-only snapshot")
    args = parser.parse_args()
    stocks = roster(not args.nifty_only, args.offline)
    if args.nifty_only:
        export(stocks, load(stocks, args.offline))
    else:
        from .universe import build
        build(stocks,args.offline)
        from .extended import extend
        from .next_session import publish
        from .global_stocks import refresh_us
        extend(args.offline)
        publish(("india",))
        if not args.offline:
            refresh_us()
        publish(("us",))
        from .history import download
        from .radar import publish as publish_radar
        if not args.offline:
            download()
        for region in ("india","us"):
            publish_radar(region)
    if not args.offline:
        from .benchmarks import publish as publish_benchmarks
        publish_benchmarks()
    if not args.nifty_only and (OUT/"benchmarks.json").exists():
        from .cloud_tracker import local
        from .download import CACHE
        for region in ("india","us"):
            local(OUT,CACHE/"predictions",region)
