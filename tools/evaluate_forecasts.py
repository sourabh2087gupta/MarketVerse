"""Reproduce the deployed comparison offline using a daily branch checkout."""
import json
import sys
from pathlib import Path
from pipeline.cloud_tracker import read, stocks
from pipeline.cloud_models import rescore


def evaluate(root,region,dest):
    docs=read(root/"seed/catalog.gz")
    items=docs["benchmarks"]["items"]
    history=root/"output/history"
    for path in sorted(history.glob("markets-*.gz")):
        extra=read(path)
        for item in items:
            if item["file"] in extra:
                item["bars"].append(extra[item["file"]])
    markets={s["symbol"]:s["bars"] for s in items}
    date=json.loads((root/"output/status.json").read_bytes())[region]
    prior=[read(path) for path in sorted(history.glob(region+"-*.gz"))]
    report={}
    scores=rescore(root,docs,region,markets,prior,date,report)
    report.update(asOf=date,listed=len(stocks(docs,region)),scored=len(scores["rows"]))
    dest.mkdir(exist_ok=True,parents=True)
    (dest/f"{region}.json").write_text(json.dumps(report,allow_nan=False,indent=2))
    print(region,report["asOf"],report["scored"],"of",report["listed"],flush=True)


if __name__=="__main__":
    for region in sys.argv[2:] or ("us","india"):
        evaluate(Path(sys.argv[1]),region,Path(".cache/forecast-audit"))
