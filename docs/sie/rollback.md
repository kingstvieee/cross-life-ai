# SIE 2.0 rollback (H02)

Frozen baseline: `integration/b271-ios` @ `c190f00c3d58b698631604b6c7319ae78cf145e2` (recorded 9 Dec 2026).
All SIE work happens on branch `sie-2.0`. Nothing on `main`, `integration/b271-ios` or the production backend is changed by SIE.

## Verified
- Isolated clone checked out at the frozen SHA; all 41 assets in `asset-manifest.json` matched their SHA-256 (no drift).
- Guardian v2 plain SHA-256 `d57d05c0…f491` is checked again in Codemagic every build.

## Roll back the app
1. Stop using `sie-2.0` builds. Start a Codemagic build of `integration/b271-ios` at `c190f00` (workflow `staar-home-reconciliation-preflight`).
2. Or revert a single SIE commit on its own branch: `git revert <sha>` — never force-push or reset a shared branch.
3. Feature flags added by SIE are off by default; turning a flag off disables its path without a rebuild where the flag is read at runtime.

## Backend and data — NOT yet covered (G0 open item)
- No Render or database access from this session, so no staging data snapshot or restore test was possible.
- Production backend `staarwardd-guardian-production.onrender.com` is used by TestFlight builds; SIE must not deploy to it.
- Until a snapshot exists, SIE makes **no backend schema or data changes**.
