"""B262 component traceability: one row for each of the 805 canonical component IDs, built only from what this
repository records about it.

The ID set is the frozen roster in check-staar-component-receipts.py (the owner's 805 IDs; the same set as
02_Canonical_Roster.csv in the 30 November Guardian Trust Engineering evidence on Drive). For each ID the ledger lists the
repository documents that define or describe it (markdown tables whose first cell is the ID or a range containing it), the
files and tests those rows name that exist in the repository, and every other file that mentions the ID.

Nothing is inferred: a feature is never assigned to an ID because it looks related (the rule the Work reconciliation set),
a name is only filled when a document gives one, and no row is marked certified (no runtime receipts exist for any ID).

Usage: python3 scripts/build-component-traceability.py [--write]
"""
import csv
import importlib.util
import io
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_CSV = ROOT / "docs/release/b262-component-traceability.csv"
OUT_SUMMARY = ROOT / "docs/release/b262-component-traceability-summary.json"
COLUMNS = ["id", "name", "purpose_or_evidence", "defined_in", "implementation_files", "tests", "dependencies", "entry_point",
           "mentioned_in", "status", "certification"]

spec = importlib.util.spec_from_file_location("receipts", ROOT / "scripts/check-staar-component-receipts.py")
receipts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(receipts)
IDS = sorted(receipts.CANDIDATE_IDS, key=lambda i: (i.split("-")[0], int(i.split("-")[1]) if re.fullmatch(r"[A-Z0-9]+-\d+", i) else 0, i))

ID_CELL = re.compile(r"^(SH|G32)-(\d{2,3})(?:\s*[–-]\s*(?:(?:SH|G32)-)?(\d{2,3}))?$")
NAMED = sorted((i for i in IDS if not re.fullmatch(r"(SH|G32)-\d+", i)), key=len, reverse=True)
PATH = re.compile(r"`([A-Za-z0-9_./-]+\.(?:py|ts|tsx|mjs|js|json|md|yml|yaml|swift|sh))`")
PENDING = re.compile(r"name pending|not recovered|UNMAPPED|reserved|Needs reconciliation|pending", re.I)


def tracked_files():
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\n")
    return [f for f in out if f and not f.startswith(("frontend/generated/", "approved-assets/")) and f.endswith((".md", ".py", ".ts", ".tsx", ".mjs", ".js", ".json", ".yml", ".yaml", ".csv", ".swift"))
            and "b262-component-traceability" not in f and "node_modules" not in f]


def expand(cell):
    m = ID_CELL.match(cell.strip())
    if not m:
        return []
    prefix, start, end = m.group(1), m.group(2), m.group(3)
    width = 2 if prefix == "G32" else 3
    lo, hi = int(start), int(end or start)
    return [f"{prefix}-{n:0{width}d}" for n in range(lo, hi + 1)] if hi >= lo and hi - lo < 120 else []


def resolve(name, files):
    """A path named in a row, if the repository has it (exact, or a unique file with that name)."""
    if name in files:
        return name
    hits = [f for f in files if f.endswith("/" + name) or f == name]
    return hits[0] if len(hits) == 1 else None


def build():
    files = tracked_files()
    fileset = set(files)
    rows = {i: {"names": [], "texts": [], "defined": set(), "impl": set(), "tests": set(), "mentioned": set()} for i in IDS}
    pattern = re.compile(r"\b(?:SH-\d{3}|G32-\d{2})\b")
    for f in files:
        try:
            text = (ROOT / f).read_text(encoding="utf-8")
        except (UnicodeDecodeError, FileNotFoundError):
            continue
        for found in set(pattern.findall(text)):
            if found in rows:
                rows[found]["mentioned"].add(f)
        for name in NAMED:
            if re.search(r"(?<![A-Za-z0-9_-])" + re.escape(name) + r"(?![A-Za-z0-9_-])", text):
                rows[name]["mentioned"].add(f)
        if not f.endswith(".md"):
            continue
        header = None
        for line in text.splitlines():
            if not line.startswith("|"):
                header = None
                continue
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if header is None:
                header = cells
                continue
            if set("".join(cells)) <= set("-: "):
                continue
            ids = expand(cells[0])
            if not ids:
                continue
            named = next((cells[k] for k, h in enumerate(header) if k and re.search(r"name|title|requirement|recovered behavior|behaviou?r|capability", h, re.I) and not re.search(r"evidence|criteria", h, re.I) and k < len(cells)), "")
            rest = " ".join(c for k, c in enumerate(cells[1:], 1) if c and c != named)
            paths = [p for p in (resolve(p, fileset) for p in PATH.findall(line)) if p]
            for i in ids:
                if i not in rows:
                    continue
                r = rows[i]
                if named:
                    r["names"].append(named)
                if rest:
                    r["texts"].append(rest)
                r["defined"].add(f)
                for p in paths:
                    (r["tests"] if "/tests/" in p or Path(p).name.startswith("test") or ".test." in p else r["impl"]).add(p)
    ledger = []
    for i in IDS:
        r = rows[i]
        texts = " / ".join(dict.fromkeys(r["texts"]))
        name = " / ".join(dict.fromkeys(r["names"]))
        if r["defined"] and (r["impl"] or r["tests"]) and not PENDING.search(name):
            status = "documented with repository evidence"
        elif r["defined"] and PENDING.search(name + " " + texts) and not (r["impl"] or r["tests"]):
            status = "reserved: original definition not recovered"
        elif r["defined"]:
            status = "documented, no file named"
        elif r["mentioned"]:
            status = "mentioned only, no definition in the repository"
        else:
            status = "no repository record: original definition not recovered"
        ledger.append({"id": i, "name": name[:200], "purpose_or_evidence": texts[:600], "defined_in": "; ".join(sorted(r["defined"])),
                       "implementation_files": "; ".join(sorted(r["impl"])), "tests": "; ".join(sorted(r["tests"])),
                       "dependencies": "", "entry_point": "", "mentioned_in": "; ".join(sorted(r["mentioned"] - r["defined"]))[:800],
                       "status": status, "certification": "not certified: no runtime receipt"})
    summary = {"schema": "staar-component-traceability-v1", "ids": len(ledger), "roster": "scripts/check-staar-component-receipts.py CANDIDATE_IDS",
               "by_status": {s: sum(1 for r in ledger if r["status"] == s) for s in sorted({r["status"] for r in ledger})},
               "certified": 0,
               "note": "Built only from repository records. Names, dependencies and entry points are filled only where a document states them; "
                       "the owner's original per-ID definitions (the candidate CSV with names and purposes) are not in the repository or the Drive files searched."}
    return ledger, summary


def render(ledger):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=COLUMNS, lineterminator="\n")
    w.writeheader()
    w.writerows(ledger)
    return buf.getvalue()


if __name__ == "__main__":
    ledger, summary = build()
    if "--write" in sys.argv:
        OUT_CSV.write_text(render(ledger), encoding="utf-8")
        OUT_SUMMARY.write_text(json.dumps(summary, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=1))
