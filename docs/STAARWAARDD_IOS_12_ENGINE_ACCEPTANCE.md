# STAARWAARDD iOS twelve-engine acceptance

Scope from the editorial architecture and 24-hour sprint. The six editorial foundation commits end at `1f0f11e7352c5dfc41be81f5e33fc45b89a3bab3`. The prior signed-room snapshot is `759e56e81151f6945c71e6442e571afbc009bcc8`. This integration carries the signed-room source delta over the common source baseline `57f576de59759af857ccc0701c6d05bb4a0b9907` and retains the foundation commits. The in-room and standalone Guardian conversations share the same request-key logic.

| Engine | Verified locally or in prior archive | Evidence required for completion |
| --- | --- | --- |
| Identity | Broker signature and claim validation, account ownership, one-use native grants | Apple and configured broker sign-in on physical iOS, revocation and production entitlements |
| Guardian Intelligence | Authenticated context checks, metered once/stream replies, duplicate suppression and audit evidence | Full on-device conversation trail, interrupted replies and live provider readback |
| Life Map | Existing account-scoped context and permission tests | Real provider events, consent revocation, cross-world freshness and correction readback |
| Memory | Private plain-text Vault, owner-only lexical search and idempotent deletion | Semantic retrieval with scoped embeddings, native workflow and backup deletion evidence |
| Nexus | Read-only MCP, account-scoped capabilities, provider connection fixtures | Authorized native and live connector readback, including Shopify |
| Missions | Owner-scoped proposals, approval, leases, cancellation, verification and preview | Paid action limits, scope enforcement at each provider boundary and recovery against real provider receipts |
| Spatial | Prior signed archive embeds the three exact reconstructed room GLBs; integrated source retains room and collision-loader controls | Fresh signed integrated candidate; physical entry, visible interior geometry, walking, collisions and in-room controls for all 11 protected variants |
| Voice | In-room conversation path, playback and speech/alignment fixtures | iOS interruption, route changes, reconnect, proactive audio and visible lip sync, plus owned real-time conversation |
| Creation | Reviewed draft and publication backend, existing studio interfaces | Private asset lineage, native workflow, complete production and delivery with approved provider/output verification |
| StarCenttinel | Tenant permissions, checked audit events, signed checkpoint verification | Independent live safety evidence, external checkpoint retention and rollback drill |
| Ledger | Atomic CAD limits, terminal usage settlement and unresolved charge holds | Approved production rates and budgets, provider invoice reconciliation and overrun evidence |
| Operations | Release archive workflow, exact asset checks, staging probe coverage and unknown/stale handling | Signed integrated archive, controlled TestFlight/device run, live monitoring, rollback evidence and release verdict |

The native import scope includes 11 GLB room variants, including both relationships variants. The landing hub is checked as a separate entry point. Archive build 129 verified the app and embedded Watch signatures and the exact Home residence, STAAR Dreams and DIGGITSTAAR assets. That archive predates this integration and the archive-only lane published its receipt. It supplies no physical rendering or live-provider evidence.

The current release status is open. Accept an engine only when its native journey, backend source or provider, evidence receipt and relevant failure/recovery path are tied to the same candidate. For controlled verification, identify the exact source and IPA digest, run archive-only signing, connect only approved test accounts, and record physical signed-in and guest journeys. Preserve the previously approved room artwork and decline a duplicate or uncertified fallback build. The integration branch is separate from the unchanged editorial branch and prior signed archive branch.

## Local integration results

489 focused backend tests passed with zero skips using disposable authenticated MongoDB. All 594 frontend tests passed with zero skips, including all 15 Work browser interactions and exact Work geometry validation. TypeScript checking passed. The local iOS Metro export bundled 1,865 modules. The export used offline local configuration and was not a signed IPA.
