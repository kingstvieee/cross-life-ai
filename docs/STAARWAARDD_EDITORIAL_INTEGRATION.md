# STAARWAARDD editorial architecture integration

Baseline: `57f576de59759af857ccc0701c6d05bb4a0b9907`, the verified `main` revision at the start of integration. The source is the 50-page *Architecture & Implementation Editorial Edition*, volumes 1 and 2, and its 32-entry `staar-hub-kit-0.1.0.zip`. The ZIP SHA-256 is `bf5172941d883f80b8c81bcb4ec76a02a8c0d4f75285cbc09d6e3df3188e975c`, matching the volume 2 evidence page. The November 30 canonical ledger has 805 IDs and requires criteria and runtime evidence for each. The mapping below proposes reuse at the function level. Existing milestones SH-751 through SH-757 have related requirements across room continuity, voice, arrival, approvals, authentication, recovery, and release. Their evidence gates still apply. No new ID or verification credit is assigned by this crosswalk.

## Architecture

Use the existing FastAPI backend and Expo app. Identity remains the authority for the account and session. Guardian Intelligence and the Life Map supply scoped context. Memory owns retained context and deletion. Nexus adapts provider capabilities. Missions owns durable execution and reconciliation. Spatial and Voice use the existing scene, audio and alignment interfaces. Creation owns asset lineage and delivery. StarCenttinel owns authorization and independent evidence. Ledger will own CAD quotes, reservations and settlement. Operations reports service evidence and build provenance.

The immediate collisions are the kit’s Supabase identity and data plane versus the existing Mongo-backed application, its Vercel cron and global tooling versus Codemagic and GitHub checks, its seven-domain classifier versus the frontend world registry, and its private application data versus public-by-default studio storage. Keep authorization and money decisions in server code. Derive classification and UI affordances independently of permission to execute.

## Function crosswalk

| Source | Existing implementation to extend or gap to close |
| --- | --- |
| FL.1 | Local CAD ledger quotes a configured capability/model with a versioned rate and rejects unknown pricing. |
| FL.2 | Local ledger atomically settles integer micro-CAD and stores a trusted receipt reference. Invoice reconciliation remains open. |
| FL.3 | Local ledger returns held, available and spent amounts by account and calendar date. Production timezone and entitlement binding remain open. |
| FL.4 | Local ledger atomically reserves under an account/day ceiling. The existing mission worker rejects paid dispatch until a paid adapter is integrated. |
| F01.1 | Frontend native session integration in `frontend/src/auth.tsx` and the backend identity routes. |
| F01.2 | Existing identity routes own login and account binding. Email OTP is an additional provider flow requiring a verified integration. |
| F01.3 | Opt-in signed broker tokens verify issuer, audience, nonce and userinfo subject before issuing any session. A real Apple sign-in remains open. |
| F01.4 | Reuse `get_current_user` and `require_account_user` in `backend/server.py`, and existing session indexes in `identity_routes.py`. |
| F01.5 | Billing-owned entitlement writes and verified event history are open. |
| F02.1 | Extend `backend/conversation_history.py` and the authenticated history path in `server.py`. |
| F02.2 | Reuse `backend/chat_turn.py` and existing persistent conversation writes. Add request idempotency and settlement. |
| F02.3 | Existing authenticated Guardian chat supplies user and portal context. A separate owned conversation ID requires a compatible model and migration. |
| F02.4 | Authenticated `/guardian/chat-once` can reserve before dispatch and settle normalized provider usage. Enable only after approved pricing and account budgets have been provisioned. |
| F02.5 | Authenticated `/guardian/chat` uses the same accounting path. Reported terminal usage settles, a lost stream without usage retains its hold, and no duplicate dispatch follows a retry. |
| F03.1 | Reuse `frontend/lib/staarwardd/world-directory.ts` for scene identity and `backend/guardian_workflow.py` for scoped workflow routing. Verify the full protected room mapping before extending backend portal policy. |
| F03.2 | Extend existing input boundaries with an owned moderation contract and an explicit unavailable state. |
| F03.3 | Use deterministic authorization in `guardian_workflow.py` and the mission gate. Intent classification alone cannot grant permission. |
| F04.1 | Private plain-text uploads have a limited quarantine workflow and owner-bound access. |
| F04.2 | Bounded versioned lexical chunks are indexed idempotently. Embedding jobs remain open. |
| F04.3 | Owner-only lexical search is local and keeps the Vault out of Guardian’s automatic context. Semantic retrieval remains open. |
| F04.4 | Atomic removal of source content and lexical index returns an idempotent receipt. Future vector and backup cleanup needs separate proof. |
| F05.1 | Existing app voice dock and recorder are the entry points. Realtime transport, ephemeral ownership and mobile lifecycle are open. |
| F05.2 | Reuse `backend/companion_speech.py` and `backend/guardian_alignment_routes.py` for speech and authorized alignment. |
| F05.3 | Reuse `backend/voice_input.py` through the companion transcription API. |
| F06.1 | Extend the existing creativity studio UI with private asset creation, approval and accounting. |
| F06.2 | Reuse provider seams in `backend/style_swap_routes.py`. Add approval, lineage and metering for the studio workflow. |
| F06.3 | Add an owner-scoped asset catalogue behind the studio UI. |
| F07.1 | New scoped and versioned brief/shot-plan contract for DIGGITSTAAR. |
| F07.2 | Reuse mission admission, leases and idempotency for a separately authorized render-job adapter. |
| F07.3 | Reuse mission verification and reconciliation contracts for render result collection. Add private output and review receipts. |
| F08.1 | Reuse the five existing service checks in `backend/guardian_staging_sampler.py`. Product journeys still need their own probes. |
| F08.2 | Reuse the existing `sample` and append-only journal path in `backend/guardian_staging_capture.py`. Periodic scheduling is open. |
| F08.3 | Implemented as `guardian_staging_capture status JOURNAL`. Reports per-role state, missing coverage, stale observations, and recovered samples. |
| F08.4 | The new 30-minute rollup reports measured sample success and returns null for no measured samples. Durable 90-day coverage and availability math remain open. |
| F09.1 | Reuse the existing Guardian research controls and tool authorization. Add claim-level provenance through the approved provider adapter. |
| F09.2 | Reuse durable mission admission and owner scoping for research jobs. Add provider-specific lifecycle and budgets. |
| F09.3 | Reuse owner-scoped status and reconciliation. Add source-preserving outcomes and cancellation. |
| F10.1 | Reuse `guardian_mission_engine.py` and `guardian_mission_routes.py` for ownership and idempotency. Aggregate reservations remain open. |
| F10.2 | Existing mission status and evidence endpoints in `guardian_mission_routes.py`. |
| F10.3 | Reuse `guardian_scheduler.py` and `guardian_scheduler_service.py`. Verify timezone, approval and inherited budget together. |
| F10.4 | Extend the existing owner-scoped scheduling and cancellation controls for pause semantics. |
| F10.5 | Reuse cancellation and reconciliation. Provider-session teardown needs its own verified receipt where applicable. |
| F11.1 | New owner-scoped draft revisions independent of the locked world assets. |
| F11.2 | New brief-to-draft adapter behind a validated block schema. |
| F11.3 | New server-authorized publication of an immutable reviewed revision. |
| F11.4 | New public lookup that serves only the published revision. |
| F12.1 | Add a scoped read-only Shopify adapter through the existing provider capability boundary. |
| F12.2 | An opt-in authenticated MCP transport exposes a curated read-only set: `portal.list`, `portal.resolve` and `mission.status`. |
| F12.3 | Stateless HTTP tool listing and invocation verify each request and scope mission lookups to the owner. External client onboarding remains open. |
| F13.1 | Reuse existing mission, notice and release evidence writes. Add an append-only audit sequence and external checkpoint. |
| F13.2 | Authenticated owner-scoped CSV and JSON export. |
| F13.3 | Independent Ed25519 checkpoints detect changes to signed log prefixes, including truncated tails. |
| F15.1 | Deferred pending server-owned entitlement, active dates and explicit placement policy. |
| F15.2 | Deferred pending safe redirect validation and fraud-resistant attribution. |
| F15.3 | Deferred pending server-owned CAD prices and verified, replay-safe payment events. |
| F15.4 | Deferred pending tenant-scoped reporting and retention. |

C14 has no separate function alias in the source. This branch routes the release regression job through the existing `backend/.python-version` pin. The existing frontend Yarn lockfile and Codemagic workflows remain the build path. A fresh CI run and native archive are separate reproducibility evidence.

## Data crosswalk

| Proposed table | Existing boundary or integration needed |
| --- | --- |
| `profiles` | Existing Mongo account, identity routes and sessions. Keep entitlements in a server-owned billing boundary. |
| `usage_ledger` | Local owner/day MongoDB documents hold quotes, reservations and settlements in integer micro-CAD. Provider wiring is open. |
| `conversations` | Existing user/portal chat contract. A persistent conversation key needs a backward-compatible migration. |
| `messages` | Existing stored history and turn persistence. Add idempotent turn identifiers and owner checks wherever a new lookup path is introduced. |
| `documents` | New private owner-scoped Vault storage and lifecycle. |
| `document_chunks` | New data plane with enforced document ownership, embedding version and expiry. |
| `studio_items` | New private production catalogue, preserving uploaded originals and version lineage. |
| `probe_runs` | Reuse staging health collections and the validated poll journal for this slice. A durable long-term series can follow. |
| `missions` | Existing `guardian_missions` collection, owner scope, leases and idempotent execution. |
| `pages` | New immutable publication revisions. Keep the protected room registry outside this data model. |
| `trust_log` | Existing evidence collection and sealing are inputs. A tenant-scoped append-only log with independently verifiable checkpoints is open. |
| `placements` | Deferred billing-backed catalogue. |
| `placement_events` | Deferred attribution with deduplication and retention. |

## Run the staging status summary

From `backend`, run `python -m guardian_staging_capture status PATH_TO_POLL_JOURNAL`. It reads the existing service journal without provider calls or writes. An empty journal reports all five roles as unknown. A known failure stays visible until recovery or staleness. Unknown and stale observations do not count as definitive outcomes. Inspect the measured count alongside the recorded frame count. Fixture results are local software evidence.

## CAD ledger foundation

`backend/guardian_cad_ledger.py` stores usage in integer micro-CAD. The server establishes a fixed owner/day ceiling, binds that day and owner to the durable request, and quotes the maximum input and output from a versioned capability/model rate. Reservation and balance updates are atomic. Only the first claimant receives dispatch permission from the ledger. A retry returns the stored reservation and price after a rate change. Verified settlement frees the unused balance and charges the persisted price. Unknown outcomes and usage beyond quoted bounds retain the hold for investigation.

The account/day document is limited to 2,048 reservations to keep atomic updates within MongoDB's document limit. Application identity, pricing configuration and receipt verification must come from trusted server code. Production pricing, provider dispatch, public billing endpoints and automatic release of uncertain charges remain outside this slice.

## Authenticated chat accounting

The two existing Guardian chat endpoints default to their current transport behavior. For an isolated integration environment, set `GUARDIAN_CHAT_CAD_RATE` to a JSON object containing `model`, `version`, `max_input_tokens`, `input_microcad_per_million`, and `output_microcad_per_million`. Select the exact direct-provider model with `OPENAI_CHAT_MODEL` so the requested and reported model identifiers match. Provision the authorized owner/UTC-day limit in `guardian_cad_budgets` through the server-side ledger API before sending a turn.

The metered endpoints accept an `Idempotency-Key` in the form `YYYY-MM-DD:<32 lowercase hex digits>` for the current UTC day. The app reuses the key on retries within a chat screen. The server scopes it to the authenticated account and binds it to the submitted turn and its mode. A replay confirms the request was accepted and never starts the provider again. The once endpoint preserves completed history through the existing history route. Streaming does not write history in this slice. Budgets reserve the configured input ceiling and the server's output ceiling. The byte limit is a conservative input check. Observed usage outside the reservation or a lost terminal receipt needs reconciliation. The provider path has no fallback when metering is configured.

The integration fixture uses MongoDB, the production handler functions, fake account authentication and a mock provider transport. Production pricing, account budget provisioning, live billing evidence and invoice reconciliation remain open. Paid missions remain disabled. Recover the authoritative per-ID acceptance criteria for unresolved aliases before reconciling them into the 805 ledger. Keep the protected scene assets in the existing native review workflow and require physical-device evidence for visual and voice acceptance.

## Editorial delivery register

| PDF lane | Current implementation evidence | Open acceptance work |
| --- | --- | --- |
| L | Atomic account/day CAD quotes, holds and verified settlements. Native chat integration is opt-in. | Provisioning, approved rate catalogue, durable reconciliation and live invoice evidence. |
| C01 | Existing session broker and native exchange. Optional strict broker token validation binds signature, issuer, audience, expiry, nonce and subject before session issuance. | Apple and OTP verification on approved accounts, billing-only entitlement writes and broader lifecycle evidence. |
| C02 | Authenticated once and stream paths reserve budget and deduplicate. The metered path also records Trust Log events. | Stream history parity, live-provider billing and interrupted outcome reconciliation. |
| C03 | Read-only resolver covers the hub and all ten destinations, checked against frontend mappings. Ambiguity is returned as candidates and never grants authority. | Semantic intent and moderation policy, plus product UI use of the endpoint. |
| C04 | Opt-in private plain-text Vault with quarantine, bounded lexical chunks, owner-only access and an atomic deletion receipt. | Approved file scanning, semantic vectors, retention and backup deletion verification. |
| C05 | Existing speech, transcription, authorized alignment and voice UI. | Owned realtime sessions, iPhone interruption and in-room lip-sync evidence. |
| C06 | Existing creativity UI and provider adapter seams. | Private asset catalogue, generation and editing lineage, reservations and review. |
| C07 | Existing durable job primitives. | Validated storyboard contract, rendering, retry, review and delivery. |
| C08 | Staging service journal with unknown/stale states and observed coverage. | SLO windows, automatic scheduling and full product-journey monitoring. |
| C09 | Existing authenticated research controls. | Owned jobs, cited results, durable quotas, cancellation and provider evidence. |
| C10 | Existing mission approval, scheduling, worker, verifier and recovery. | Cap-bearing provider execution, external effects reconciliation and release evidence. |
| C11 | Opt-in private drafts with owner submission, independent review, URL allowlist and immutable published snapshots. | Generated drafts, browser renderer, review operations and release approval. |
| C12 | Opt-in authenticated MCP with three first-party read-only tools and per-call identity. | External client onboarding, scoped Shopify and other provider readbacks. |
| C13 | Owner-only exports, serialized append, Ed25519 checkpoints and metered-chat evidence. | Secure external checkpoint retention, additional event producers and archival policy. |
| C14 | Existing Codemagic path and locked dependencies, with the release job reading the Python version pin. | Clean hosted build replay and release evidence for this branch. |
| C15 | No placement or billing operation enabled. | Verified payment events, server catalogue, placement windows, privacy, fraud controls and reporting. |

### Local staging switches

- Set `AUTH_OIDC_JWKS_URL` to the approved broker's HTTPS key endpoint to require signed tokens in the existing login flow. A login started in strict mode cannot complete through the legacy userinfo-only path if the setting disappears mid-flow. Existing installed app handoff and session scopes use the same protocol.

- Portal intent is available at `POST /api/guardian/portal-intent` for a signed-in account. It performs deterministic matching without provider calls.
- `GUARDIAN_MCP_ENABLED=true` enables the private stateless JSON-RPC endpoint `POST /api/guardian/mcp`. It uses existing Guardian account authentication, applies the portal privacy policy to each request and rejects foreign mission IDs. External app onboarding and OAuth discovery are outside this implementation.
- `GUARDIAN_VAULT_ENABLED=true` enables the Vault API for plain text. A quarantine check limits the accepted text format and rejects unsafe control characters. The storage limit is 24 active documents and 512 retained records per account. A deletion receipt confirms removal from the live Vault document. Backup retention needs independent evidence.
- `GUARDIAN_PORTAL_BUILDER_ENABLED=true` enables the builder API. Configure separate authenticated reviewers via `GUARDIAN_PAGE_REVIEWERS` and approved HTTPS origins via `GUARDIAN_PAGE_ASSET_ORIGINS`. No renderer or outbound media fetch is part of the API.
- `GET /api/guardian/trust-log?day=YYYY-MM-DD` returns an authenticated owner's snapshot. A checkpoint operator can use `python -m guardian_trust_log sign SNAPSHOT PRIVATE_KEY` on an independent host and retain the checkpoint separately. Use `python -m guardian_trust_log verify SNAPSHOT CHECKPOINT PUBLIC_KEY` with a trusted pinned public key. Tail removal is detectable up to the newest retained checkpoint.
