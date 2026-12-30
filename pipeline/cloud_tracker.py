"""Archive close forecasts once and pair them with the next benchmark session."""
import gzip
import json
import shutil
from datetime import datetime, time, timezone
from zoneinfo import ZoneInfo

from .cloud_seed import stocks

INDICES = {"india": ("^NSEI", "^BSESN", "^NSEBANK"), "us": ("^GSPC", "^IXIC", "^DJI")}


def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def save(path, obj):
    body = json.dumps(obj, allow_nan=False, separators=(",", ":")).encode()
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_bytes(gzip.compress(body, mtime=0))


def freeze(folder, region, scores, recorded=None):
    date = scores["asOf"]
    path = folder / f"{region}-{date}.json.gz"
    if path.exists():
        # Keep the original and first snapshot of each subsequent model version.
        version = scores.get("modelVersion", 1)
        if version <= read(path)["version"]:
            return
        path = folder / f"{region}-{date}-v{version}.json.gz"
        if path.exists():
            return
    details = scores.get("details", {})
    rows = {symbol: [up, details.get(symbol, [None])[0]] for symbol, up in scores["rows"]}
    save(path, dict(asOf=date, recordedAt=(recorded or datetime.now(timezone.utc)).isoformat(),
                    version=scores.get("modelVersion", 1), rows=rows))


def freeze_radar(folder, region, scores, directory, recorded=None):
    """Save the original screen membership so falling stocks stay in the results."""
    date = scores["asOf"]
    path = folder / "radar" / f"{region}-{date}.json.gz"
    if path.exists():
        return
    probabilities = dict(scores["rows"])
    matches = {}
    for stock in directory:
        sma = stock.get("sma")
        close = stock.get("trendClose", stock.get("price"))
        if stock.get("date") != date or not sma or len(sma) != 4 or not close:
            continue
        if all(v and 0 < v < close for v in sma):
            symbol = stock["symbol"]
            matches[symbol] = [probabilities.get(symbol), all(a > b for a,b in zip(sma, sma[1:]))]
    save(path, dict(asOf=date, recordedAt=(recorded or datetime.now(timezone.utc)).isoformat(),
                    version=1, rows=matches))


def eligible(folder, region, prior, latest):
    path = folder / f"{region}-{prior}.json.gz"
    if not path.exists():
        return {}
    candidates = [read(path), *(read(p) for p in folder.glob(f"{region}-{prior}-v*.json.gz"))]
    return eligible_snapshot(candidates,region,prior,latest)


def eligible_snapshot(candidates,region,prior,latest):
    zone, start = ("Asia/Kolkata", time(9, 15)) if region == "india" else ("America/New_York", time(9, 30))
    for doc in sorted(candidates, key=lambda item: item["version"], reverse=True):
        recorded = datetime.fromisoformat(doc["recordedAt"]).astimezone(ZoneInfo(zone))
        if doc["asOf"] != prior or not prior <= recorded.date().isoformat() <= latest:
            continue
        if recorded.date().isoformat() == latest and recorded.time() >= start:
            continue
        return doc
    return {}


def pair(bars, dates):
    found = {row[0]: [row[1], row[4]] for row in bars if row[0] in dates}
    return [found.get(date) for date in dates]


def report(folder, region, dates, markets, directory, sessions):
    prior, latest = dates
    forecast = eligible(folder, region, prior, latest)
    radar = eligible(folder / "radar", region, prior, latest)
    scores = forecast.get("rows", {})
    indices = {key: pair(markets.get(key, []), dates) for key in INDICES[region]}
    rows = {s["symbol"]: [*sessions.get(s["symbol"], (None, None)), scores.get(s["symbol"])]
            for s in directory}
    return dict(prior=prior, latest=latest, recordedAt=forecast.get("recordedAt"),
                version=forecast.get("version"), radar=radar, indices=indices, rows=rows)


def publish(root, docs, markets, region, final):
    output = root / "output"
    folder = output / "predictions"
    scores = output / "latest" / f"next-{region}.json.gz"
    if scores.exists():
        freeze(folder, region, read(scores))
    dates = [b[0] for b in markets[INDICES[region][0]] if b[0] <= final][-2:]
    if len(dates) != 2 or dates[-1] != final:
        return
    directory = stocks(docs, region)
    radar = output / "latest" / f"radar-{region}.json.gz"
    if radar.exists():
        snapshot = read(radar)
        if snapshot["asOf"] == final:
            names = ["next-us"] if region == "us" else ["index", "listings"]
            listings = {key: read(output / "latest" / f"{key}.json.gz") for key in names}
            freeze_radar(folder, region, snapshot, stocks(listings, region))
    history = [output / "history" / f"{region}-{date}.gz" for date in dates]
    sessions = {}
    if not all(path.exists() for path in history):
        # Seed files cover the two sessions preceding the first cloud update.
        for path in sorted((root / "seed").glob(region + "-*.gz")):
            with gzip.open(path) as stream:
                for line in stream:
                    symbol, _, bars = json.loads(line)
                    sessions[symbol] = pair(bars, dates)
    for i, path in enumerate(history):
        if path.exists():
            daily = read(path)
            for s in directory:
                bar = daily.get(s.get("file") or "listing-" + s["symbol"])
                sessions.setdefault(s["symbol"], [None, None])[i] = (
                    [bar[1], bar[4]] if bar and bar[0] == dates[i] else None)
    doc = report(folder, region, dates, markets, directory, sessions)
    save(output / "latest" / f"tracker-{region}.json.gz", doc)


def local(folder, archive, region):
    def load(name):
        return json.loads((folder / name).read_bytes())
    scores = load(f"next-{region}.json")
    freeze(archive, region, scores)
    markets = {s["symbol"]: load(s["file"])["bars"] for s in load("benchmarks.json")["items"]
               if s["symbol"] in INDICES[region]}
    dates = [b[0] for b in markets.get(INDICES[region][0], []) if b[0] <= scores["asOf"]][-2:]
    path = folder / f"tracker-{region}.json"
    if len(dates) != 2 or dates[-1] != scores["asOf"]:
        return
    docs = {"next-us": scores} if region == "us" else {k: load(k+".json") for k in ("index", "listings")}
    directory = stocks(docs, region)
    radar = folder / f"radar-{region}.json"
    if radar.exists():
        snapshot = load(radar.name)
        if snapshot["asOf"] == dates[-1]:
            freeze_radar(archive, region, snapshot, directory)
    if path.exists() and load(path.name)["latest"] >= dates[-1]:
        return
    sessions = {s["symbol"]: pair(load(s["file"])["bars"], dates) for s in directory
                if s.get("file") and (folder / s["file"]).exists()}
    result = report(archive, region, dates, markets, directory, sessions)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(result, allow_nan=False, separators=(",", ":")))
    temp.replace(path)
    dist = folder.parent.parent / "dist" / "data"
    if dist.is_dir():
        shutil.copy2(path, dist)
