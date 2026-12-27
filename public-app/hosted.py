"""Public, read-only deployment. Serve just the prepared browser bundle."""
from threading import BoundedSemaphore
from flask import Flask,request,abort,send_from_directory
import serve
from pipeline.benchmarks import MARKETS,intraday
from pipeline.statements import statements


def create_app():
    if not (serve.DATA/"benchmarks.json.gz").is_file():
        raise RuntimeError("Start from the prepared phone bundle only.")
    serve.tickers=serve.instruments()
    app=Flask(__name__,static_folder=None)
    version=serve.version()

    # Reserve two of the six server threads for charts, navigation and health checks.
    feed_slots=BoundedSemaphore(4)

    @app.get("/health")
    def health():
        return "ok"

    @app.after_request
    def headers(response):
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
        return dict(version=version,intraday=True,statements=True,snapshot=True)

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
        if ticker and action=="quote":
            return serve.snapshot(key)
        if ticker and action=="statements":
            return statements(ticker)
        abort(404)

    @app.get("/data/<name>")
    def data(name):
        if not name.endswith(".json") or name in {"report.json","exchange-report.json"}:
            abort(404)
        response=send_from_directory(serve.DATA,name+".gz",mimetype="application/json")
        response.headers["Content-Encoding"]="gzip"
        return response

    @app.get("/")
    @app.get("/<path:name>")
    def static_file(name="index.html"):
        if not (name in {"index.html","land.json","manifest.webmanifest","sw.js","offline.html",
                         "app-180.png","app-192.png","app-512.png","app-maskable.png"} or name.endswith(".svg") or
                name.startswith(("assets/","media/"))) or ".." in name:
            abort(404)
        return send_from_directory(serve.DIST,name)

    return app
