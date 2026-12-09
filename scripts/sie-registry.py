#!/usr/bin/env python3
"""SIE 2.0 component registry: built from the B265 traceability ledger, validated in CI.

  python3 scripts/sie-registry.py build     # (re)writes docs/sie/component-registry.json
  python3 scripts/sie-registry.py validate  # exit 1 on any schema violation
"""
import csv, json, sys, pathlib, collections
ROOT = pathlib.Path(__file__).resolve().parent.parent
LEDGER = ROOT / 'docs/release/b265-component-traceability.csv'
OUT = ROOT / 'docs/sie/component-registry.json'
LAYERS = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'unassigned']
DISPOSITIONS = ['unreviewed', 'keep', 'migrate', 'replace', 'retire', 'blocked']
# path -> layer, evidence only (ADR 0001). First match wins.
RULES = [
    ('backend/guardian_security', 'L1'), ('backend/auth', 'L1'), ('frontend/src/auth', 'L1'), ('backend/policy', 'L1'),
    ('backend/guardian_', 'L2'), ('frontend/src/guardian', 'L2'),
    ('backend/offline', 'L3'), ('frontend/src/offline', 'L3'),
    ('backend/provider_', 'L4'), ('backend/server.py', 'L4'), ('frontend/src/backend', 'L4'),
    ('frontend/app/diggit', 'L6'), ('frontend/lib/staarwardd/studio', 'L6'),
    ('frontend/app', 'L5'), ('frontend/components', 'L5'), ('frontend/lib', 'L5'), ('frontend/scene-src', 'L5'), ('frontend/src', 'L5'),
    ('scripts/check-', 'L7'),
]
def layer_of(path):
    for prefix, layer in RULES:
        if path.startswith(prefix): return layer
    return None

def build():
    rows = list(csv.DictReader(open(LEDGER)))
    out = []
    for r in rows:
        files = [f.strip() for f in r['implementation_files'].split(';') if f.strip()]
        layers = {layer_of(f) for f in files} - {None}
        layer = layers.pop() if len(layers) == 1 else 'unassigned'
        out.append({'id': r['id'], 'layer': layer,
                    'layer_basis': 'implementation path (ADR 0001)' if layer != 'unassigned' else ('conflicting layers: ' + ','.join(sorted(layers | {layer}))) if files and len(layers) else 'no linked implementation',
                    'disposition': 'unreviewed', 'dependencies': [], 'implementation_files': files,
                    'status': r['status'], 'certification': r['certification']})
    reg = {'schema': 'staar-sie2-component-registry-v1', 'source': str(LEDGER.relative_to(ROOT)), 'components': out,
           'counts': {'total': len(out), 'by_layer': dict(collections.Counter(c['layer'] for c in out)),
                      'by_disposition': dict(collections.Counter(c['disposition'] for c in out)), 'certified': 0}}
    OUT.write_text(json.dumps(reg, indent=1) + '\n'); return reg

def validate():
    reg = json.loads(OUT.read_text()); errs = []
    ledger_ids = [r['id'] for r in csv.DictReader(open(LEDGER))]
    ids = [c['id'] for c in reg['components']]
    if reg.get('schema') != 'staar-sie2-component-registry-v1': errs.append('schema')
    if ids != ledger_ids: errs.append('component IDs differ from the ledger (renamed, dropped or reordered)')
    for k, v in collections.Counter(ids).items():
        if v > 1: errs.append(f'duplicate id {k}')
    for c in reg['components']:
        if c['layer'] not in LAYERS: errs.append(f"{c['id']}: bad layer {c['layer']}")
        if c['disposition'] not in DISPOSITIONS: errs.append(f"{c['id']}: bad disposition {c['disposition']}")
        if c['layer'] != 'unassigned' and not c['implementation_files']: errs.append(f"{c['id']}: layer without evidence")
        if 'certified' in c['certification'].lower() and not c['certification'].lower().startswith('not certified'): errs.append(f"{c['id']}: certification claimed")
    print(json.dumps({'components': len(ids), 'errors': len(errs), 'by_layer': reg['counts']['by_layer']}))
    for e in errs[:20]: print('ERROR', e)
    return not errs

if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'validate'
    if cmd == 'build': build()
    sys.exit(0 if validate() else 1)
