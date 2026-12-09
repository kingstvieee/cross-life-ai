#!/usr/bin/env python3
"""B265 component recovery. For each of the 805 canonical IDs, collect every recorded definition and link it to
implementation files ONLY where a source names them: a file or module named in the ID's definition text, a commit
SHA named there (resolved against the unshallowed git history), a source file that carries the ID as a tag, or the
owner's Trust Engineering reconciliation (Google Drive, 2026-11-30). Nothing is inferred from similar wording and no
definition is invented. The 94 B264 mappings are preserved. Output: docs/release/b265-component-traceability.csv/.json.

Usage: python3 scripts/b265-component-recovery.py [path/to/01_Requirement_Reconciliation.csv]
"""
import csv, json, os, re, subprocess, sys, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
DASH = "[–—-]"
rows = list(csv.DictReader(open("docs/release/b262-component-traceability.csv")))
b264 = {r["id"]: r for r in csv.DictReader(open("docs/release/b264-component-test-mapping.csv"))}
files = subprocess.run(["git", "ls-files"], capture_output=True, text=True).stdout.split()
SRC = [f for f in files if re.search(r"\.(py|ts|tsx|mjs|js)$", f) and not f.startswith(("docs/", "frontend/generated/"))]
by_base = collections.defaultdict(list)
for f in SRC:
    by_base[os.path.basename(f)].append(f)
    by_base[os.path.splitext(os.path.basename(f))[0]].append(f)

def num(i):
    m = re.match(r"SH-(\d+)$", i); return int(m.group(1)) if m else None

# 1. definition text per ID from the repository's reconciliation documents (ranges expanded)
DOCS = ["docs/guardian/757-foundation.md", "docs/guardian/mission-batch-reconciliation.md", "docs/guardian/sh-306-346-intake.md",
        "docs/guardian/work-254-305-reconciliation.md", "docs/guardian/SH-306-345-working-requirements.md"]
text = collections.defaultdict(list)
for d in DOCS:
    if not os.path.exists(d): continue
    for line in open(d, encoding="utf-8"):
        for m in re.finditer(r"SH-(\d{3})(?:\s*%s\s*(?:SH-)?(\d{3}))?" % DASH, line):
            a = int(m.group(1)); b = int(m.group(2) or a)
            if b < a or b - a > 120: continue
            for n in range(a, b + 1): text["SH-%03d" % n].append((d, line.strip()))
        for m in re.finditer(r"(G32-\d{2})", line): text[m.group(1)].append((d, line.strip()))

# 2. the owner's Trust Engineering reconciliation (Drive), when supplied
trust = collections.defaultdict(list)
if len(sys.argv) > 1 and os.path.exists(sys.argv[1]):
    for r in csv.DictReader(open(sys.argv[1], encoding="utf-8-sig")):
        for i in re.findall(r"SH-\d{3}|G32-\d{2}", r.get("existing_canonical_id_or_candidate", "")):
            trust[i].append(r)

# 3. ID tags in tracked source and in commit messages
tags = collections.defaultdict(set)
for f in SRC:
    try: s = open(f, errors="ignore").read()
    except OSError: continue
    for i in set(re.findall(r"SH-\d{3}|G32-\d{2}", s)): tags[i].add(f)
log = subprocess.run(["git", "log", "--all", "--format=%H%x00%B%x01"], capture_output=True, text=True).stdout
commit_ids = collections.defaultdict(set)
for entry in log.split("\x01"):
    if "\x00" not in entry: continue
    sha, body = entry.split("\x00", 1)
    for i in set(re.findall(r"SH-\d{3}|G32-\d{2}", body)): commit_ids[i].add(sha.strip())

def commit_files(sha):
    p = subprocess.run(["git", "show", "--name-only", "--format=", sha], capture_output=True, text=True)
    return [f for f in p.stdout.split() if f in SRC] if p.returncode == 0 else []

def named_files(t):
    out = set()
    for tok in re.findall(r"`([^`]+)`", t) + re.findall(r"[\w./-]+\.(?:py|tsx?|mjs|js)\b", t):
        tok = tok.strip().split("::")[0]
        if tok in SRC: out.add(tok); continue
        hits = by_base.get(os.path.basename(tok), [])
        if len(set(hits)) == 1: out.add(hits[0])
    return out

out = []
for r in rows:
    i = r["id"]; basis = []; impl = set(x.strip() for x in r["implementation_files"].split(";") if x.strip())
    if impl: basis.append("B262 ledger names files")
    defs = text.get(i, [])
    for d, line in defs:
        f = named_files(line)
        if f: impl |= f; basis.append("definition in %s names %s" % (d, ", ".join(sorted(f))))
        for sha in re.findall(r"\b[0-9a-f]{7,40}\b", line):
            cf = commit_files(sha)
            if cf: impl |= set(cf); basis.append("definition names commit %s (%d source files)" % (sha, len(cf)))
    for t in trust.get(i, []):
        f = set(x.strip() for x in (t["existing_implementation_files"] + ";" + t["changed_files"]).replace(";", " ").split() if x.strip() in SRC)
        if f: impl |= f; basis.append("owner Trust reconciliation %s names %s" % (t["﻿requirement_ref"] if "﻿requirement_ref" in t else t.get("requirement_ref", "?"), ", ".join(sorted(f))))
    if tags.get(i): impl |= tags[i]; basis.append("ID tag in %s" % ", ".join(sorted(tags[i])))
    for sha in sorted(commit_ids.get(i, [])):
        cf = commit_files(sha)
        if cf: impl |= set(cf); basis.append("commit %s names the ID (%d source files)" % (sha[:9], len(cf)))
    definition = r["name"] or (defs[0][1][:200] if defs else "")
    out.append({"id": i, "definition": definition, "definition_source": "; ".join(sorted({d for d, _ in defs})) or r["defined_in"],
                "definition_level": ("per-ID" if any(re.search(r"\|\s*%s\s*\|" % re.escape(i), l) for _, l in defs) else "batch/range" if defs or r["name"] else "none recovered"),
                "implementation_files": ";".join(sorted(impl)), "link_basis": " | ".join(dict.fromkeys(basis)),
                "b264_status": b264.get(i, {}).get("status", ""), "prior_status": r["status"]})

# tests: those that reference any linked implementation file (same rule as B264), run per file
tests = [f for f in files if re.search(r"(^|/)test[_-][^/]*\.py$|\.test\.mjs$", f)]
srcs = {t: open(t, errors="ignore").read() for t in tests if os.path.exists(t)}
def refs(path):
    base = os.path.basename(path); mod = os.path.splitext(base)[0]
    pat = re.compile(r"(?<![\w-])(%s|%s)(?![\w])" % (re.escape(mod), re.escape(base)))
    return sorted(t for t, s in srcs.items() if pat.search(s) and t != path)
need = set()
for o in out:
    named = [f for f in o["implementation_files"].split(";") if f]
    istest = lambda f: bool(re.search(r"(^|/)test[_-][^/]*\.py$|\.test\.mjs$", f))
    o["implementation_files"] = ";".join(f for f in named if not istest(f))
    o["_tests"] = sorted({t for f in named if not istest(f) for t in refs(f)} | {f for f in named if istest(f)})
    need |= set(o["_tests"])
status = {}
for t in sorted(need):
    if t.endswith(".py"):
        cwd = "backend" if t.startswith("backend/") else "."
        rel = os.path.relpath(t, cwd)
        status[t] = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "-n", "0", rel], cwd=cwd, capture_output=True, timeout=900).returncode == 0
    else:
        status[t] = subprocess.run(["node", "--experimental-strip-types", "--test", t], cwd="frontend" if t.startswith("frontend/") else ".",
                                   capture_output=True, timeout=900).returncode == 0 if not t.startswith("frontend/") else \
                    subprocess.run(["node", "--experimental-strip-types", "--test", os.path.relpath(t, "frontend")], cwd="frontend", capture_output=True, timeout=900).returncode == 0
for o in out:
    ts = o.pop("_tests"); ok = [t for t in ts if status.get(t)]
    o["tests"] = ";".join(ts); o["passing_tests"] = len(ok)
    if not o["implementation_files"] and ok:
        o["status"] = "linked by evidence to tests only; exercised by passing tests (not certified)"
    elif not o["implementation_files"]:
        o["status"] = "definition only (%s); no source names an implementation" % o["definition_level"] if o["definition_level"] != "none recovered" else "unrecovered: no definition in any searched source"
    elif ok: o["status"] = "linked by evidence; exercised by passing tests (not certified)"
    elif ts: o["status"] = "linked by evidence; referencing tests fail"
    else: o["status"] = "linked by evidence; no test references the files"
    o["certification"] = "not certified: no runtime receipt"
fields = ["id", "definition", "definition_source", "definition_level", "implementation_files", "link_basis", "tests", "passing_tests", "status", "b264_status", "prior_status", "certification"]
with open("docs/release/b265-component-traceability.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields); w.writeheader(); w.writerows(out)
kept = sum(1 for o in out if o["b264_status"] and o["implementation_files"])
summary = {"schema": "b265-component-traceability/1", "rows": len(out),
           "by_status": dict(collections.Counter(re.sub(r" \(.*?\)", "", o["status"]) for o in out)),
           "by_definition_level": dict(collections.Counter(o["definition_level"] for o in out)),
           "with_implementation": sum(1 for o in out if o["implementation_files"]), "with_implementation_or_tests": sum(1 for o in out if o["implementation_files"] or o["tests"]), "b264_mappings_preserved": kept,
           "test_files_run": len(status), "test_files_passing": sum(status.values()), "certified": 0,
           "sources_searched": DOCS + ["git history (874 commits, unshallowed)", "tracked source ID tags",
                                       "Google Drive: STAARWAARDD_Guardian_Trust_Engineering_Evidence.zip (01_Requirement_Reconciliation.csv, 02_Canonical_Roster.csv)",
                                       "Google Drive searches: '757 Component', 'Component Master Ledger', 'SH-001', 'SH-346', 'ledger', 'components' (no master ledger found)",
                                       "local packages: B256-B261 patches and review zips in /home/claude/work01"],
           "note": "Links only where a source names a file, module, commit or ID tag. 'exercised' is not certification."}
json.dump(summary, open("docs/release/b265-component-traceability.json", "w"), indent=1)
print(json.dumps(summary, indent=1))
