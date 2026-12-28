"""Build only the public daily changes, never the training files."""
import gzip
import hashlib
import json
from pathlib import Path
from collections import defaultdict
from zipfile import ZipFile, ZIP_DEFLATED


def build(root):
    output=root/"output"
    site=root/"site"
    site.mkdir(exist_ok=True)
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
            if path.name=="forecasts.json.gz":
                forecasts=json.loads(raw)
            else:
                z.writestr(path.stem,raw)
        for name in changes.keys()|forecasts.keys():
            z.writestr("charts/"+name,json.dumps(dict(extra=changes[name],forecasts=forecasts.get(name,[])),allow_nan=False))
    sha=hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.replace(site/(sha+".zip"))
    (site/"manifest.json").write_text(json.dumps(dict(status,sha256=sha)))


if __name__=="__main__":
    build(Path(__file__).resolve().parent)
