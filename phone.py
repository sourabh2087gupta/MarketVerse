"""Opt-in phone access on a trusted local network. No router or firewall changes."""
import os
import ipaddress
import secrets
import socket
import threading
import webbrowser
from functools import partial
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import serve

if __name__=="__main__":
    serve.launch_in_venv(__file__)

import qrcode
import qrcode.image.svg


def local_address():
    # Choosing a UDP route does not send a packet.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.connect(("192.0.2.1", 80))
        ip = ipaddress.ip_address(sock.getsockname()[0])
    if not any(ip in ipaddress.ip_network(net) for net in ("192.168.0.0/16","10.0.0.0/8","172.16.0.0/12")):
        raise SystemExit("Connect the PC and phone to the same trusted home Wi-Fi first.")
    return str(ip)


class PhoneHandler(serve.Handler):
    def log_message(self,*args):
        pass  # Keep the pairing link out of request logs.

    def allowed(self):
        if self.headers.get("Host") != self.server.authority:
            self.send_error(403)
            return False
        token = self.server.token
        if urlsplit(self.path).path == "/pair/"+token:
            self.send_response(303)
            self.send_header("Set-Cookie","orbit_phone="+token+"; HttpOnly; SameSite=Lax; Path=/")
            self.send_header("Location","/")
            self.send_header("Referrer-Policy","no-referrer")
            self.end_headers()
            return False
        cookies=SimpleCookie()
        cookies.load(self.headers.get("Cookie",""))
        if "orbit_phone" in cookies and cookies["orbit_phone"].value == token:
            return True
        self.send_error(403,"Scan the MarketVerse QR code on your PC")
        return False

    def do_GET(self):
        if self.allowed():
            super().do_GET()

    def do_HEAD(self):
        if self.allowed():
            super().do_HEAD()


class PairingPage(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Host")!=f"127.0.0.1:{self.server.server_port}" or self.path!="/":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.end_headers()
        self.wfile.write(self.server.page)


def pairing_page(link):
    svg=qrcode.make(link,image_factory=qrcode.image.svg.SvgPathImage).to_string().decode()
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>MarketVerse · Connect your phone</title>
    <style>body{{margin:0;background:#050b12;color:#eff7fa;font:17px/1.5 system-ui;text-align:center;display:grid;place-items:center;min-height:100vh}}
    main{{max-width:680px;padding:24px}}b{{color:#53efc7}}h1{{margin:10px 0}}p{{color:#b8cbd8}}
    svg{{width:min(340px, 70vw);height:auto;display:block;margin:24px auto;background:white;border-radius:12px}}
    code{{display:block;background:#12212d;border-radius:8px;padding:12px;word-break:break-all;user-select:all}}</style>
    <main><b>MARKETVERSE &nbsp; / &nbsp; PHONE ACCESS</b><h1>Scan with your phone camera</h1>
    <p>Use the same trusted Wi-Fi on both devices. Keep the PC awake.</p>{svg}
    <details><summary>Show the private phone link</summary><code>{link}</code></details>
    <p>Anyone on the network with this link can open MarketVerse.<br>Close the phone launcher window to stop sharing.</p></main></html>""".encode()


def phone_server(host):
    server=serve.MarketVerseServer((host,0),partial(PhoneHandler,directory=str(serve.DIST)))
    server.authority=f"{host}:{server.server_port}"
    server.token=secrets.token_urlsafe(24)
    server.current=serve.version()
    return server


def main():
    if not (serve.DIST/"index.html").exists():
        raise SystemExit("MarketVerse needs a production build first.")
    os.chdir(serve.ROOT)
    serve.prepare_media()
    serve.tickers=serve.instruments()
    with phone_server(local_address()) as phone, ThreadingHTTPServer(("127.0.0.1",0),PairingPage) as pc:
        link=f"http://{phone.authority}/pair/{phone.token}"
        pc.page=pairing_page(link)
        local=f"http://127.0.0.1:{pc.server_port}/"
        print("Open this on the PC to display the QR code:",local,flush=True)
        print("Keep this window open. Press Ctrl+C to disconnect the phone.",flush=True)
        threading.Thread(target=pc.serve_forever,daemon=True).start()
        threading.Thread(target=serve.monitor,daemon=True).start()
        webbrowser.open(local)
        try:
            phone.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            pc.shutdown()


if __name__=="__main__":
    main()
