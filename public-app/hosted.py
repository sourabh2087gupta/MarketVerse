"""Public, read-only deployment. Serve just the prepared browser bundle."""
from threading import BoundedSemaphore
from flask import Flask,request,abort,send_from_directory
import serve
import gzip
import hashlib
from daily_feed import DailyFeed
from close_check import ClosingCheck
from pipeline.benchmarks import MARKETS,intraday
from pipeline.statements import statements


def create_app():
    if not (serve.DATA/"benchmarks.json.gz").is_file():
        raise RuntimeError("Start from the prepared phone bundle only.")
    serve.tickers=serve.instruments()
    app=Flask(__name__,static_folder=None)
    version=hashlib.sha256((serve.DIST/"index.html").read_bytes()).hexdigest()[:12]
    daily=DailyFeed(serve.DATA)
    # Finish initial verification before a worker can expose its bundled prices.
    # Starting a background thread before worker fork can leave it permanently busy.
    daily.check(startup=True)
    closes=ClosingCheck(daily)

    def revision(info):
        return version+"-"+info.get("sha256","base")

    # Reserve two of the six server threads for charts, navigation and health checks.
    feed_slots=BoundedSemaphore(4)

    @app.get("/health")
    def health():
        return "ok"

    @app.after_request
    def headers(response):
        if request.path.startswith(("/data/","/api/")):
            response.headers["Access-Control-Allow-Origin"]="https://marketverse-daily-2087.onrender.com"
        if request.path.startswith("/api/") or response.status_code>=400:
            response.headers["Cache-Control"]="no-store"
        elif request.path.startswith("/assets/"):
            response.headers["Cache-Control"]="public, max-age=31536000, immutable"
        elif request.path.startswith("/media/"):
            response.headers["Cache-Control"]="public, max-age=86400"
        else:
            response.headers["Cache-Control"]="no-cache"
        response.headers["Referrer-Policy"]="same-origin"
        response.headers["X-Content-Type-Options"]="nosniff"
        response.headers["X-Frame-Options"]="DENY"
        return response

    @app.get("/api/status")
    def status():
        daily.check()
        overlay=closes.check()
        info=daily.info
        return dict(version=revision(info),shell=version,indiaClose=overlay[0] if overlay else info.get("india"),intraday=True,statements=True,
                    snapshot=not info,daily=info,feedFailed=daily.failed)

    @app.get("/api/closing-report")
    def closing_report():
        overlay=closes.check()
        if not overlay:
            return "",204
        return app.response_class(overlay[1],mimetype="application/json",headers={"Content-Encoding":"gzip"})

    @app.get("/api/<action>")
    def api(action):
        if not feed_slots.acquire(blocking=False):
            return {"unavailable":True},503,{"Retry-After":"60"}
        try:
            return feed(action)
        finally:
            feed_slots.release()

    def feed(action):
        key=request.args.get("symbol","")
        ticker=serve.tickers.get(key)
        if action=="intraday" and (key in MARKETS or ticker):
            return intraday(key if key in MARKETS else ticker)
        if (ticker or key in MARKETS) and action=="quote":
            return serve.snapshot(key,request.args.get("session")=="1")
        if ticker and action=="statements":
            return statements(ticker)
        abort(404)

    @app.get("/data/<name>")
    def data(name):
        if not name.endswith(".json") or name in {"report.json","exchange-report.json"}:
            abort(404)
        daily.check()
        body=daily.read(name)
        response=(app.response_class(gzip.compress(body,compresslevel=2),mimetype="application/json")
                  if body else send_from_directory(serve.DATA,name+".gz",mimetype="application/json"))
        response.headers["Content-Encoding"]="gzip"
        return response

    @app.get("/")
    @app.get("/<path:name>")
    def static_file(name="index.html"):
        if name=="index.html":
            tag='<meta name="marketverse-release" content="'+revision(daily.info)+'">'
            tag+='<meta name="marketverse-shell" content="'+version+'">'
            return (serve.DIST/name).read_text(encoding="utf-8").replace("</head>",tag+"</head>")
        if not (name in {"index.html","land.json","manifest.webmanifest","sw.js","offline.html",
                         "app-180.png","app-192.png","app-512.png","app-maskable.png"} or name.endswith(".svg") or
                name.startswith(("assets/","media/"))) or ".." in name:
            abort(404)
        return send_from_directory(serve.DIST,name)

    return app
