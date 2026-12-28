"""Prepare compact training history from the same charts served to visitors."""
import gzip
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def read(folder, name):
    path=folder/name
    return json.loads(path.read_bytes() if path.exists() else gzip.decompress(path.with_suffix(".json.gz").read_bytes()))


def stocks(docs,region):
    if region=="india":
        return docs["index"]["stocks"]+docs["listings"]["stocks"]
    return [dict(symbol=k,file=v["chartFile"],**v) for k,v in docs["next-us"]["companies"].items()]


def prepare(folder,root):
    seed=root/"seed"
    seed.mkdir(parents=True,exist_ok=True)
    docs={k:read(folder,k+".json") for k in ("index","listings","next-us","benchmarks")}
    docs["next-us"]={k:docs["next-us"][k] for k in ("companies","asOf")}
    for m in docs["benchmarks"]["items"]:
        m["bars"]=read(folder,m["file"])["bars"][-650:]
    (seed/"catalog.gz").write_bytes(gzip.compress(json.dumps(docs,separators=(",",":")).encode(),mtime=0))

    def history(s):
        bars=read(folder,s["file"])["bars"]
        # Radar needs all prior closes. The shorter models use the latest 420 sessions.
        return [s["symbol"],[[b[0],b[4]] for b in bars[:-430]],bars[-430:]]

    with ThreadPoolExecutor(8) as pool:
        for region in ("us","india"):
            rows=[s for s in stocks(docs,region) if s.get("file")]
            for i in range(0,len(rows),400):
                path=seed/f"{region}-{i:05d}.gz"
                if "--resume" in sys.argv and path.exists():
                    try:
                        with gzip.open(path) as prior:
                            if sum(1 for _ in prior)==len(rows[i:i+400]):
                                continue
                    except (EOFError,OSError):
                        pass
                with gzip.GzipFile(path,"wb",compresslevel=4,mtime=0) as stream:
                    for row in pool.map(history,rows[i:i+400]):
                        stream.write(json.dumps(row,separators=(",",":")).encode()+b"\n")
                print(region,i+len(rows[i:i+400]),flush=True)


if __name__=="__main__":
    prepare(Path(sys.argv[1]),Path(sys.argv[2]))
