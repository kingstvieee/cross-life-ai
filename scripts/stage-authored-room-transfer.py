"""Read the authorized, expiring archive URL without printing it."""
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile

LIMIT = 20 * 1024 * 1024
EXPECTED_URL_ORIGIN = "quohtbuwaqlckeqswmix.supabase.co"
EXPECTED_URL_PATH = "/storage/v1/object/sign/staar-testflight-staging/staar-native-qa-80a94f9.zip"
STUDIO = (757337, "b5a55b64631127e657c50b898be5102f1cb8cce307d5296d156110ee67ac75aa")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def validate_url(url):
    p = urllib.parse.urlsplit(url)
    tokens = urllib.parse.parse_qs(p.query, strict_parsing=True)
    if (p.scheme != "https" or p.netloc != EXPECTED_URL_ORIGIN or
            p.path != EXPECTED_URL_PATH or p.fragment or
            set(tokens) != {"token"} or len(tokens["token"]) != 1):
        raise ValueError("unapproved signed asset URL")
    return url

def extract_verified(archive, output, root):
    expected = {k + ".glb": tuple(v) for k, v in json.loads(
        (root / "frontend/scene-src/authored-room-qa-manifest.json").read_text()).items()}
    expected["studio.jpeg"] = STUDIO
    output.mkdir(mode=0o700, exist_ok=False)
    with zipfile.ZipFile(archive) as pack:
        items = pack.infolist()
        if len(items) != len(expected) or {e.filename for e in items} != set(expected):
            raise ValueError("wrong asset archive contents")
        for ent in items:
            n = ent.filename
            length, digest = expected[n]
            if ent.file_size != length or stat.S_ISLNK(ent.external_attr >> 16):
                raise ValueError("invalid room archive member")
            data = pack.read(ent)
            if len(data) != length or hashlib.sha256(data).hexdigest() != digest:
                raise ValueError("asset checksum mismatch")
            (output / n).write_bytes(data)
            (output / n).chmod(0o600)

def main():
    url = validate_url(os.environ["STAAR_EPHEMERAL_ROOM_ASSET_URL"])
    with tempfile.TemporaryDirectory() as directory:
        archive = Path(directory) / "stage.zip"
        with urllib.request.build_opener(NoRedirect).open(url, timeout=60) as response:
            data = response.read(LIMIT + 1)
        if not data or len(data) > LIMIT:
            raise ValueError("asset archive size outside permitted limit")
        archive.write_bytes(data)
        extract_verified(archive, Path(sys.argv[1]), Path.cwd())
    print("Verified 11 room files and exact studio artwork from the private handoff.")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # urllib errors can contain the secret URL; never print details.
        print("Private room handoff failed (" + type(exc).__name__ + ")", file=sys.stderr)
        sys.exit(1)
