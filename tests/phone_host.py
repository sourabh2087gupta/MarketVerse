"""Run with Python from the project venv. Supply a prepared phone bundle path."""
import gzip
import json
from pathlib import Path
import sys

sys.path.insert(0,str(Path(sys.argv[1]).resolve()))
import hosted

client=hosted.create_app().test_client()
for path in ["/health","/marketverse.svg","/mv-meridian.svg","/mv-candles.svg","/mv-prism.svg","/","/data/index.json","/data/listings.json","/api/status","/manifest.webmanifest","/sw.js","/app-180.png","/app-192.png","/app-512.png","/app-maskable.png","/offline.html"]:
    response=client.get(path)
    assert response.status_code==200 and "WWW-Authenticate" not in response.headers,path
for path in ["/data/report.json","/data/exchange-report.json","/hosted.py","/data/","/assets/../hosted.py"]:
    assert client.get(path).status_code==404
assert "daily" in client.get("/api/status").json
assert client.get("/api/quote?symbol=UNKNOWN").status_code==404
assert client.get("/media/orbit-rise.mp4",headers={"Range":"bytes=0-9"}).status_code==206
for name in ["RELIANCE","next-india","radar-india","benchmarks"]:
    response=client.get("/data/"+name+".json")
    assert response.status_code==200 and response.headers["Content-Encoding"]=="gzip"
    data=json.loads(gzip.decompress(response.data))
    assert not set(data).intersection({"archive","accuracy","brier","baseline","topRate"})
    if name=="RELIANCE":
        assert data["bars"] and len(data["forecasts"])<=1
        assert all(len(row)==4 for row in data["forecasts"])
print("Public phone access, charts, video, and data filtering passed")
