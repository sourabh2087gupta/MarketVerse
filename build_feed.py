"""Build only the public daily changes, never the training files."""
import gzip
import hashlib
import json
import shutil
from pathlib import Path
from collections import defaultdict
from zipfile import ZipFile, ZIP_DEFLATED


def build(root):
    output=root/"output"
    site=root/"site"
    site.mkdir(exist_ok=True)
    web=root/"web"
    if web.is_dir():
        shutil.copytree(web,site,dirs_exist_ok=True)
        (site/"data").mkdir(exist_ok=True)
    status=json.loads((output/"status.json").read_bytes())
    changes=defaultdict(list)
    forecasts={}
    for path in sorted((output/"history").glob("*.gz")):
        for name,bar in json.loads(gzip.decompress(path.read_bytes())).items():
            if name.endswith(".json"):
                changes[name].append(bar)
    archive=site/"changes.zip"
    with ZipFile(archive,"w",compression=ZIP_DEFLATED) as z:
        for path in sorted((output/"latest").glob("*.json.gz")):
            raw=gzip.decompress(path.read_bytes())
            if path.name=="windows.json.gz":
                z.writestr("saved/windows",raw)
            elif path.name=="forecasts.json.gz":
                forecasts=json.loads(raw)
            else:
                z.writestr(path.stem,raw)
                if web.is_dir() and path.stem in {
                    "index.json","listings.json","benchmarks.json","next-india.json","next-us.json",
                    "radar-india.json","radar-us.json","tracker-india.json","tracker-us.json"
                }:
                    (site/"data"/path.stem).write_bytes(raw)
        # Preserve the exact predictions recorded before the next open for
        # the independent close check. Only public scores and membership.
        for key in ("india","radar/india"):
            path=output/"predictions"/f"{key}-{status['india']}.json.gz"
            if path.exists():
                snapshots=[path,*path.parent.glob(path.name.replace(".json.gz","-v*.json.gz"))]
                z.writestr("saved/"+key,json.dumps([json.loads(gzip.decompress(p.read_bytes())) for p in snapshots]))
        for name in sorted(changes.keys()|forecasts.keys()):
            z.writestr("charts/"+name,json.dumps(dict(extra=changes[name],forecasts=forecasts.get(name,[])),allow_nan=False))
    sha=hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.replace(site/(sha+".zip"))
    (site/"manifest.json").write_text(json.dumps(dict(status,sha256=sha)))
    if web.is_dir():
        # Serve the default chart without a round trip to the quote server.
        chart=json.loads(gzip.decompress((root/"reliance-base.gz").read_bytes()))
        bars=chart["bars"]
        for row in changes["RELIANCE.json"]:
            if row[0]>bars[-1][0]:
                bars.append(row)
        date=bars[-1][0]
        chart.update(date=date,featureVersion=2,forecasts=[
            r for r in forecasts.get("RELIANCE.json",[]) if r[0]==date])
        (site/"data/RELIANCE.json").write_text(json.dumps(chart,separators=(",",":")))
        html=(web/"index.html").read_text(encoding="utf-8")
        version=hashlib.sha256(html.encode()+sha.encode()).hexdigest()[:20]
        tag=f'<meta name="marketverse-release" content="{version}">'
        shell=hashlib.sha256(html.encode()).hexdigest()[:12]
        tag+=f'<meta name="marketverse-shell" content="{shell}">'
        (site/"index.html").write_text(html.replace("</head>",tag+"</head>"),encoding="utf-8")
        (site/"release.json").write_text(json.dumps(dict(version=version,shell=shell,daily=status)))


if __name__=="__main__":
    build(Path(__file__).resolve().parent)
