import hashlib
import importlib.util
import io
import stat
import unittest
import warnings
from pathlib import Path
from zipfile import ZipFile, ZipInfo

spec = importlib.util.spec_from_file_location("verify", Path(__file__).with_name("verify-build127-ipa-assets.py"))
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)
ROOT = "Payload/Fixture.app/"
DATA = {"world": b"glTF" + b"world fixture", "guardian": b"glTF" + b"guardian fixture"}
EXPECTED = {key: (len(data), hashlib.sha256(data).hexdigest()) for key, data in DATA.items()}
MARKERS = (b"world-marker", b"guardian-marker")


def archive(items, bundle=b"world-marker guardian-marker"):
    target = io.BytesIO()
    with warnings.catch_warnings(), ZipFile(target, "w") as output:
        warnings.simplefilter("ignore", UserWarning)
        output.writestr(ROOT + "Info.plist", b"fixture")
        output.writestr(ROOT + "main.jsbundle", bundle)
        for name, data in items:
            output.writestr(name, data)
    return target


class Tests(unittest.TestCase):
    def check(self, items, bundle=b"world-marker guardian-marker"):
        return verify.verify(archive(items, bundle), EXPECTED, MARKERS)

    def test_exact_assets_in_main_resource_tree(self):
        result = self.check([(ROOT + "assets/a.glb", DATA["world"]),
                             (ROOT + "assets/b.glb", DATA["guardian"])])
        self.assertEqual(set(result), set(EXPECTED))

    def test_missing_duplicate_watch_only_or_missing_runtime_rejected(self):
        cases = [
            [(ROOT + "assets/a.glb", DATA["world"])],
            [(ROOT + "assets/a.glb", DATA["world"]), (ROOT + "assets/a2.glb", DATA["world"]),
             (ROOT + "assets/b.glb", DATA["guardian"])],
            [(ROOT + "Watch/W.app/assets/a.glb", DATA["world"]),
             (ROOT + "assets/b.glb", DATA["guardian"])],
        ]
        for items in cases:
            with self.subTest(items=len(items)), self.assertRaises(ValueError):
                self.check(items)
        with self.assertRaises(ValueError):
            self.check([(ROOT + "assets/a.glb", DATA["world"]),
                        (ROOT + "assets/b.glb", DATA["guardian"])], b"world-marker")

    def test_symlink_rejected(self):
        info = ZipInfo(ROOT + "assets/a.glb")
        info.create_system = 3
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        with self.assertRaises(ValueError):
            self.check([(info, DATA["world"]), (ROOT + "assets/b.glb", DATA["guardian"])])


if __name__ == "__main__":
    unittest.main()
