#!/usr/bin/env python3
"""B264: for every component row that names implementation files, find the tests that import or reference them,
run those tests, and record the outcome. Definitions are never invented: rows without a recovered definition stay as they are.
Output: docs/release/b264-component-test-mapping.csv and .json. 'exercised' means a passing test references the file; it is NOT certification."""
import csv, json, os, re, subprocess, sys, collections
rows = list(csv.DictReader(open("docs/release/b262-component-traceability.csv")))
tests = [os.path.join(d, f) for d in ("backend", "backend/tests", "frontend/tests", "scripts") if os.path.isdir(d) for f in os.listdir(d) if re.match(r"test[_-].*\.(py|mjs)$|.*\.test\.mjs$", f)]
src = {t: open(t, errors="ignore").read() for t in tests}
def refs(path):
    base = os.path.basename(path); mod = os.path.splitext(base)[0]
    pat = re.compile(r"(?<![\w-])(%s|%s)(?![\w])" % (re.escape(mod), re.escape(base)))
    return sorted(t for t, s in src.items() if pat.search(s) and t != path)
by_row = {}; all_tests = set()
for r in rows:
    imp = [x.strip() for x in r["implementation_files"].split(";") if x.strip()]
    if not imp: continue
    t = sorted({x for f in imp for x in refs(f)} | {x.strip() for x in r["tests"].split(";") if x.strip()})
    by_row[r["id"]] = {"implementation_files": imp, "tests": t}; all_tests.update(t)
result = {}
py = sorted(t for t in all_tests if t.endswith(".py")); mjs = sorted(t for t in all_tests if t.endswith(".mjs"))
def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=900); return p.returncode, (p.stdout + p.stderr)[-400:]
rc_py, out_py = run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider"] + py) if py else (0, "")
rc_js, out_js = run(["node", "--test"] + mjs) if mjs else (0, "")
# per-file status needs per-file runs for honesty
status = {}
for t in py: status[t] = run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", t])[0] == 0
for t in mjs: status[t] = run(["node", "--test", t])[0] == 0
out = []
for i, v in by_row.items():
    ts = v["tests"]; ok = [t for t in ts if status.get(t)]
    st = "exercised by passing tests (not certified)" if ok else ("tests reference it but fail" if ts else "implementation present, no test references it")
    out.append({"id": i, "implementation_files": ";".join(v["implementation_files"]), "tests": ";".join(ts), "passing_tests": len(ok), "status": st})
with open("docs/release/b264-component-test-mapping.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)
cnt = collections.Counter(o["status"] for o in out)
summary = {"schema": "b264-component-test-mapping/1", "rows_with_implementation": len(out), "by_status": dict(cnt), "test_files_run": len(status), "test_files_passing": sum(status.values()), "certified": 0,
           "note": "Rows with no recovered definition (%d without implementation files) are unchanged. 'exercised' is not certification." % (805 - len(out))}
json.dump(summary, open("docs/release/b264-component-test-mapping.json", "w"), indent=1); print(json.dumps(summary, indent=1))
