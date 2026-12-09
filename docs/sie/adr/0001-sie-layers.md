# ADR 0001 — SIE 2.0 layer map (L0–L7)

Status: **proposed** (needs founder approval). Date: 9 Dec 2026.

The SIE 2.0 runbook names six bands; this ADR splits them into eight layers so each component can sit in exactly one.

| Layer | Name | Runbook band | Covers |
|---|---|---|---|
| L0 | Governance | Governance | Founder authority, release approval, owner gates |
| L1 | Trust | Trust | SOVEREIGN / StarCenttinel: auth, sessions, policy, audit |
| L2 | Guardian | Guardian | Planner, tool router, mission engine, verifier, memory |
| L3 | Resilience | Resilience | SANCTUARY: local runtime, offline, recovery, checkpoints |
| L4 | Infrastructure | Infrastructure + Assurance | Shared services, data stores, provider connections, workflows |
| L5 | Experience | Experience + Commerce | Ten worlds, hub, portals, 3D scene, app screens |
| L6 | Commerce | Experience + Commerce | DIGGITSTAAR, payments, campaigns |
| L7 | Assurance | Infrastructure + Assurance | LABYRINTH: tests, receipts, regression, CI gates |

## Rules
- A component's layer is set **only from evidence**: an implementation file it is already linked to. Path rules are listed in `scripts/sie-registry.py`. With no linked file, or files in conflicting layers, the layer stays `unassigned`.
- Original component IDs are never renamed. Disposition starts at `unreviewed` for every component; only a person changes it.
- "Unknown" is not zero and not a pass.
