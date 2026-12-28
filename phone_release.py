"""Seal a finished phone bundle for a separate deployment branch.

Only the files inside release/ belong in Git. Keep the keys outside it.
"""
from pathlib import Path
import os
import gzip
import shutil
import sys
import zipfile

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def seal(bundle):
    from tempfile import TemporaryFile
    from concurrent.futures import ThreadPoolExecutor
    if not (bundle/"dist/data/listings.json").is_file():
        raise SystemExit("Run phone_bundle.py and wait for it to finish first.")
    target=bundle.parent/(bundle.name+"-sealed")
    release=target/"release"
    release.mkdir(parents=True,exist_ok=False)
    key=AESGCM.generate_key(bit_length=256)
    (target/"snapshot.key").write_text(key.hex())
    shutil.copy2(__file__,release/"phone_release.py")
    (release/"requirements.txt").write_text((bundle/"requirements.txt").read_text()+"cryptography>=44\n")
    cipher=AESGCM(key)
    with TemporaryFile(dir=target) as file, ThreadPoolExecutor(max_workers=8) as readers:
        with zipfile.ZipFile(file,"w") as archive:
            files=[Path(base)/name for base,dirs,names in os.walk(bundle)
                   for name in names if not {"__pycache__",".cache"}.intersection(Path(base).relative_to(bundle).parts)]
            for i in range(0,len(files),64):
                batch=files[i:i+64]
                for path,data in zip(batch,readers.map(Path.read_bytes,batch)):
                    archive.writestr(path.relative_to(bundle).as_posix(),data)
        file.seek(0)
        i=0
        while chunk:=file.read(16*1024*1024):
            name=f"part-{i:04}.bin"
            nonce=os.urandom(12)
            (release/name).write_bytes(nonce+cipher.encrypt(nonce,chunk,name.encode()))
            i+=1
    print("Encrypted deployment directory",release)


def unpack():
    from tempfile import TemporaryFile
    cipher=AESGCM(bytes.fromhex(os.environ["SNAPSHOT_KEY"]))
    with TemporaryFile() as file:
        for part in sorted(Path.cwd().glob("part-*.bin")):
            payload=part.read_bytes()
            file.write(cipher.decrypt(payload[:12],payload[12:],part.name.encode()))
        with zipfile.ZipFile(file) as archive:
            archive.extractall("app")
    # Reuse the large encrypted data snapshot for interface-only updates.
    if Path("public-app").is_dir():
        shutil.copytree("public-app","app",dirs_exist_ok=True)
    for name in ("index.json","listings.json"):
        path=Path("app/dist/data")/name
        path.with_suffix(".json.gz").write_bytes(gzip.compress(path.read_bytes(),mtime=0))


if __name__=="__main__":
    if sys.argv[1:]==["unpack"]:
        unpack()
    elif len(sys.argv)==3 and sys.argv[1]=="seal":
        seal(Path(sys.argv[2]).resolve())
    else:
        raise SystemExit("Use seal <bundle-directory> locally or unpack on the host.")
