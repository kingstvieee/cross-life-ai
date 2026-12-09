# SIE 2.0 migration ledger

| Window | Change | Branch / commit | Reversible | Evidence |
|---|---|---|---|---|
| H01 | Baseline frozen at `c190f00` | sie-2.0 | n/a | baseline.json |
| H02 | Asset manifest (41), rollback route | sie-2.0 | yes | asset-manifest.json, rollback.md, isolated restore: 0 drift |
| H03 | Component registry + layer ADR (proposed) + CI check | sie-2.0 | yes (docs/scripts only) | component-registry.json, sie-registry.test.mjs |

Component accounting (H03): historical IDs found 805 / 805 · missing 0 · new 0 · layer from evidence 50 · unassigned 755 · dispositions assigned 0 (all `unreviewed`) · migrated 0 · certified 0.
