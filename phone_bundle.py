"""Build a public web app from the filtered browser files."""
import gzip
from pathlib import Path
import shutil
import subprocess
import tempfile

import serve


def package():
    root=serve.ROOT
    source=serve.DIST
    for file in ("index.html","data/index.json","data/listings.json","data/benchmarks.json"):
        if not (source/file).is_file():
            raise SystemExit("Build the site and market data first.")
    serve.CACHE.mkdir(exist_ok=True)
    bundle=Path(tempfile.mkdtemp(prefix="phone-",dir=serve.CACHE))
    print("Building",bundle,flush=True)
    for name in ("serve.py","hosted.py","pipeline/__init__.py","pipeline/download.py",
                 "pipeline/exchange.py","pipeline/benchmarks.py","pipeline/statements.py"):
        (bundle/name).parent.mkdir(exist_ok=True)
        shutil.copy2(root/name,bundle/name)
    (bundle/"requirements.txt").write_text("Flask>=3.1,<4\ngunicorn>=23,<27\nrequests>=2.32,<3\n")
    dist=bundle/"dist"
    (dist/"data").mkdir(parents=True)
    subprocess.run(["node","tools/phone-ui.mjs",str(bundle)],cwd=root,check=True)
    for file in [source/"land.json",*source.glob("*.svg")]:
        shutil.copy2(file,dist/file.name)
    shutil.copytree(source/"media",dist/"media")
    for path in serve.DATA.glob("*.json"):
        if path.name.lower() in {"report.json","exchange-report.json"}:
            continue
        body=serve.browser_data(path)
        target=dist/"data"/path.name
        if path.name in {"index.json","listings.json"}:
            target.write_bytes(body)
        target.with_suffix(".json.gz").write_bytes(gzip.compress(body,compresslevel=3,mtime=0))
    print("Ready for hosting:",bundle)


if __name__=="__main__":
    package()
