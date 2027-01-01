"""Read-only daily overlay. Keep the last verified release if the feed is down."""
import os
import gzip
import hashlib
import json
import re
import tempfile
import threading
import time
import sys
import zipfile
import requests

URL="https://marketverse-daily-2087.onrender.com/"


class DailyFeed:
    def __init__(self, folder):
        self.folder=folder
        self.lock=threading.Lock()
        self.running=None
        self.until=0
        self.info={}
        self.archive=None
        self.file=None
        self.failed=False

    def check(self,startup=False):
        with self.lock:
            if self.running and self.running!=os.getpid():
                self.running=None
                self.until=0
            if self.running or time.monotonic()<self.until:
                return
            self.running=os.getpid()
            self.until=time.monotonic()+60
        if startup:
            self.refresh()
        else:
            threading.Thread(target=self.refresh,daemon=True).start()

    def refresh(self):
        try:
            res=requests.get(URL+"manifest.json",timeout=(3,5))
            res.raise_for_status()
            info=res.json()
            sha=info["sha256"]
            if not re.fullmatch("[a-f0-9]{64}",sha):
                raise ValueError("Bad feed digest")
            if any(info[k]<self.info.get(k,"") for k in ("india","us")):
                raise ValueError("Outdated manifest")
            if self.info.get("sha256")!=sha:
                target=tempfile.TemporaryFile()
                try:
                    digest=hashlib.sha256()
                    with requests.get(URL+sha+".zip",stream=True,timeout=18) as response:
                        response.raise_for_status()
                        for block in response.iter_content(65536):
                            digest.update(block)
                            target.write(block)
                    if digest.hexdigest()!=sha:
                        raise ValueError("Incomplete daily update")
                    archive=zipfile.ZipFile(target)
                    if archive.testzip():
                        raise ValueError("Damaged daily update")
                except Exception:
                    target.close()
                    raise
                with self.lock:
                    if self.archive:
                        self.archive.close()
                        if self.file:
                            self.file.close()
                    self.archive,self.file=archive,target
                    self.info=info
            else:
                self.info=info
            print("Daily records loaded",info["india"],info["us"],flush=True,file=sys.stderr)
            self.failed=False
        except Exception as exc:
            if not self.info:
                self.restore()
            self.failed=True
            self.until=time.monotonic()+15
            print("Daily feed unavailable. Retrying.",type(exc).__name__,file=sys.stderr,flush=True)

        finally:
            with self.lock:
                self.running=None

    def restore(self):
        """Use the verified deployment snapshot if the feed is down on a cold start."""
        folder=self.folder.parent.parent
        try:
            info=json.loads((folder/"startup-feed.json").read_bytes())
            path=folder/"startup-feed.zip"
            if hashlib.sha256(path.read_bytes()).hexdigest()!=info["sha256"]:
                return
            archive=zipfile.ZipFile(path)
            with self.lock:
                self.archive=archive
                self.info=info
        except (OSError,ValueError,KeyError,zipfile.BadZipFile):
            return

    def read(self,name):
        with self.lock:
            if not self.archive:
                return None
            if name in self.archive.NameToInfo:
                return self.archive.read(name)
            key="charts/"+name
            if key not in self.archive.NameToInfo:
                return None
            changes=json.loads(self.archive.read(key))
        base=self.folder/(name+".gz")
        doc=json.loads(gzip.decompress(base.read_bytes())) if base.exists() else {"bars":[]}
        bars=doc["bars"]
        for row in changes["extra"]:
            if not bars or row[0]>bars[-1][0]:
                bars.append(row)
        if not bars:
            return None
        doc.update(forecasts=[r for r in changes["forecasts"] if r[0]==bars[-1][0]],featureVersion=2)
        if "date" in doc:
            doc["date"]=bars[-1][0]
        return json.dumps(doc,separators=(",",":")).encode()
