import base64
import hashlib
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile


def verify(ipa, room_directory):
    with ZipFile(ipa) as archive:
        bundles = [name for name in archive.namelist()
                   if re.fullmatch(r"Payload/[^/]+\.app/main\.jsbundle", name)]
        if len(bundles) != 1:
            raise ValueError("Expected one executable iOS JavaScript bundle")
        bundle = archive.read(bundles[0])
    for key in ("home-residence", "creativity-dream", "diggitstaar-workstation"):
        asset = (room_directory / f"{key}.glb").read_bytes()
        receipt = json.loads((room_directory / f"{key}.json").read_text())
        digest = hashlib.sha256(asset).hexdigest()
        if receipt["worldKey"] != key or digest != receipt["modelSha256"]:
            raise ValueError(f"Reviewed room digest does not match {key}")
        encoded = base64.b64encode(asset)
        count = bundle.count(encoded) + bundle.count(encoded.decode("ascii").encode("utf-16-le"))
        if count != 1:
            raise ValueError(f"Expected one exact executable bundle payload for {key}, found {count}")
        print(f"LOCKED_INTERIOR_IPA_VERIFIED {key} {digest}")


if __name__ == "__main__":
    here = Path(__file__).resolve().parents[1]
    verify(Path(sys.argv[1]), here / "scene-src/assets/locked-interior-review")
