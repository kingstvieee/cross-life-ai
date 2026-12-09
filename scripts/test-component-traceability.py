import csv
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("trace", HERE / "build-component-traceability.py")
trace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trace)


class Traceability(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ledger, cls.summary = trace.build()

    def test_one_row_for_each_of_the_805_frozen_ids(self):
        ids = [r["id"] for r in self.ledger]
        self.assertEqual(len(ids), 805)
        self.assertEqual(set(ids), set(trace.receipts.CANDIDATE_IDS))
        self.assertEqual(len(set(ids)), 805)

    def test_saved_ledger_is_current(self):
        saved = (HERE.parent / "docs/release/b262-component-traceability.csv").read_text(encoding="utf-8")
        self.assertEqual(saved, trace.render(self.ledger), "run: python3 scripts/build-component-traceability.py --write")
        self.assertEqual(json.loads((HERE.parent / "docs/release/b262-component-traceability-summary.json").read_text()), self.summary)

    def test_nothing_is_certified_or_inferred(self):
        self.assertEqual(self.summary["certified"], 0)
        for row in self.ledger:
            self.assertEqual(row["certification"], "not certified: no runtime receipt")
            if row["implementation_files"] or row["tests"]:
                self.assertTrue(row["defined_in"], row["id"])  # files come only from a document that names the ID
            for f in filter(None, (row["implementation_files"] + "; " + row["tests"]).split("; ")):
                self.assertTrue((HERE.parent / f).exists(), f)

    def test_every_column_is_present(self):
        rows = list(csv.DictReader(open(HERE.parent / "docs/release/b262-component-traceability.csv", encoding="utf-8")))
        self.assertEqual(list(rows[0].keys()), trace.COLUMNS)


if __name__ == "__main__":
    unittest.main()
