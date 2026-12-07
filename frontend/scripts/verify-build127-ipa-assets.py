"""Verify Build 127 private room and Guardian GLBs are embedded in the main iPhone app.

This validates exact bytes, placement, and runtime markers. It does not certify visual
fidelity, physical-device behavior, founder approval, provider integrations, or Apple review.
"""
from __future__ import annotations

import hashlib
import re
import stat
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import BadZipFile, ZipFile

EXPECTED = {
    "guardian-b255-winged": (13245812, "15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa"),
    "home-residence": (209816, "5118f6c51b95025f512d042a96bec79955c3677a2f582b6733f80a7ac35a7596"),
    "work-command": (6037412, "c6570c2e4647b773b5b95686f9395ad7028a0e9380aa9aadcd0985dea227f911"),
    "creativity-dream": (5236332, "4d72018da0882d4d81a1af13845478c83f48d8e36d3ad1651f999ec9738a8591"),
    "wellbeing-health": (5907108, "4880bb06dcb625496521bb38d304a2a3ef451b1971c7bd4149d348df8b2014ec"),
    "relationships-realm": (6343016, "0ea6b86802d855f8c7fa9a4007867103b8c9554f719b00780428c3fac2c0d85d"),
    "relationships-singles": (5330248, "3ea4e3e144a1a8527db880bbf55239ab8da7bda7ef820076f9f488bcc086b577"),
    "events-village": (6400024, "f14ceb0f8a349d9e17eb23da530c711441505499fa9c7ef3249cbb585b0bff2d"),
    "style-closet": (6536284, "94a09808e43613fe11fcd63736def446cd16b05f2663c39920e89b02fa432cab"),
    "staarverse-universe": (6275652, "63f623723f6855509815cda95f875347237802a08dea39569dcadc55f977370a"),
    "staarsonic-studio": (5734192, "8f8028f5cb3b40dcfb70c1f88372b22bd0c84cfa81bf7ff52ec637e874014071"),
    "diggitstaar-workstation": (12729064, "b608e762a925510a8450746bc9cb9a38c2abea6817540fe2ca83049ff0d5dedd"),
}
RUNTIME_MARKERS = (
    b"staar-build127-world-review-v1",
    b"staar-build127-guardian-review-v1",
    b"staar-build127-native-review-enabled-v1",
)


def _regular_file(item) -> bool:
    return not item.is_dir() and stat.S_IFMT(item.external_attr >> 16) in (0, stat.S_IFREG)


def verify(ipa, expected=EXPECTED, runtime_markers=RUNTIME_MARKERS):
    with ZipFile(ipa) as archive:
        entries = archive.infolist()
        roots = [item.filename.removesuffix("Info.plist") for item in entries
                 if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", item.filename)]
        if len(roots) != 1:
            raise ValueError("expected one main iPhone app Info.plist")
        root = roots[0]
        bundle_entries = [item for item in entries
                          if item.filename.startswith(root) and "/Watch/" not in item.filename]
        sizes = {size for size, _ in expected.values()}
        matches = defaultdict(list)
        for item in bundle_entries:
            if item.file_size not in sizes:
                continue
            if not _regular_file(item):
                raise ValueError("Build 127 asset candidate must be a regular file")
            with archive.open(item) as stream:
                digest = hashlib.sha256(stream.read(item.file_size + 1)).hexdigest()
            for key, (size, expected_digest) in expected.items():
                if item.file_size == size and digest == expected_digest:
                    matches[key].append(item.filename)
        for key in expected:
            if len(matches[key]) != 1:
                raise ValueError(f"{key}: expected exactly one byte-identical main-app asset")
            if not matches[key][0].startswith(root + "assets/"):
                raise ValueError(f"{key}: asset is outside the main iPhone resource tree")

        bundles = [item for item in entries if item.filename == root + "main.jsbundle"]
        if len(bundles) != 1 or not _regular_file(bundles[0]):
            raise ValueError("main JavaScript bundle missing")
        with archive.open(bundles[0]) as stream:
            js = stream.read()
        for marker in runtime_markers:
            if marker not in js:
                raise ValueError("Build 127 runtime marker missing: " + marker.decode("ascii"))
        return {key: paths[0] for key, paths in sorted(matches.items())}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: verify-build127-ipa-assets.py <signed IPA>")
    try:
        result = verify(Path(sys.argv[1]))
        print("BUILD127_PRIVATE_ASSETS_VERIFIED=" + str(len(result)))
        for key, filename in result.items():
            print(f"BUILD127_ASSET_{key.upper().replace('-', '_')}={filename}")
        print("BUILD127_CERTIFICATION_BOUNDARY=embedded_bytes_only")
    except (BadZipFile, OSError, RuntimeError, ValueError) as exc:
        sys.exit("Build 127 IPA asset verification failed: " + str(exc))
