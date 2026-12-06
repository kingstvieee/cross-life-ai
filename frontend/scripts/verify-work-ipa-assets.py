import base64, hashlib, sys, zipfile
from pathlib import Path
# Hermes may encode string literals in ASCII or UTF-16LE; require exact payload bytes in executable bundle.
assets=[("STAAR_LOCAL_WORK_ARCHITECTURE_GLB","e39f0ebed46c6cbc1523bc2fdd99cc542f866033badc18fb8e048b333d1ab258"),("STAAR_LOCAL_WORK_COLLISION_GLB","e9e009932675a1e4f4b95942ae69bbd89c0f41a7f5191135c51bce187b400667")]
import os
with zipfile.ZipFile(sys.argv[1]) as z:
    bundles=[n for n in z.namelist() if n.startswith("Payload/") and n.endswith(".jsbundle")]
    if not bundles: raise SystemExit("No executable JS bundle in IPA")
    for key,pin in assets:
        raw=Path(os.environ[key]).read_bytes()
        if hashlib.sha256(raw).hexdigest()!=pin: raise SystemExit("Source hash mismatch")
        encoded=base64.b64encode(raw)
        if not any(encoded in (b:=z.read(n)) or encoded.decode().encode("utf-16le") in b for n in bundles): raise SystemExit("Exact Work asset missing from executable bundle: "+key)
        print("IPA_ASSET_VERIFIED",key,pin)
