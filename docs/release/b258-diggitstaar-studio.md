# B258: DIGGITSTAAR AI Content Studio tools and the rebuilt studio room

**Status:** prototype on a local branch. It is not owner-approved, not device-tested and not released. STAAR Work (Room 01) stays open alongside it.

## What changed

**Every control on the locked DIGGITSTAAR studio artwork is now a working tool**, with the artwork's exact names:

- **Gmail Connect.** This is a read-only Gmail label connection.
  - It uses Google's non-sensitive `gmail.labels` scope, shares the Google app (`CONNECT_GOOGLE_*`) and has its own callback (`/api/connections/gmail/callback`).
  - It reads message counts for Inbox, Client Requests, Projects & Briefs, Collaborations and Opportunities. Each row is a Gmail label the person keeps, or one nested under a parent.
  - It never reads a message, subject, sender or attachment, and never reads any other label.
- **AI Content Creation:**
  - Generate Video and Generate Images save production specs: exact sizes, 4K, frame rate, a shot list from the script, and the brand palette. No render provider is connected, so nothing is rendered.
  - Write Scripts lays out short-form beats with timings and word budgets at 150 wpm. It also downloads SubRip captions.
  - Voice & Narration shows the narration timing at a chosen pace and plays a preview in the device's own voice.
  - Design & Brand holds the brand kit (colours, fonts, an https-only website) and runs WCAG contrast checks.
  - Campaign Builder plans a posting schedule and the cost per video in CAD. Nothing is posted.
- **Production:**
  - Edit & Animate shows projects in the edit stage and each script on a timeline.
  - Project Workflow covers the five stages: Brief & Prep, Content Creation, Edit & Animate, Client Review, Deliver & Archive.
  - Leads & Opportunities tracks New Leads, Active Opportunities, Proposals Sent, In Negotiation, then won or lost. Values are in CAD, and a lead can be converted into a project.
  - Tools & Integrations shows the honest status of each tool: connected, file export, or not connected.
- **Studio:** Dashboard, Projects, Workload (hours against capacity), Calendar (due dates and posts), Assets (12 MB files, checked by their content, always downloaded), Analytics, Team, and Visit DIGGITSTAAR.com (the saved website).

**Under the hood:**

- `backend/studio_modules.py` serves `/api/studio`. It needs a signed-in account; money is integer cents in CAD; nothing calls an AI, render, social or mail provider; `ai_generated` is always false.
- `backend/provider_connections.py` adds `gmail`, with read-back before a connection counts as connected and with revocation handling.

**The 3D DIGGITSTAAR room is rebuilt after the artwork:**

- The panel arc, the 4K editor in the centre, the nav bar on the desk, the wordmark and clapperboard under the halo, and the CN Tower through the glass.
- 20 live controls.
- On a phone, two tile columns, with the nav and desk controls in the control bar.
- The artwork's counts and third-party logos are not painted.

**Unchanged:** the private studio master is still never bundled in web or ordinary builds.

## Verified (local Chrome, real backend)

- **Studio end to end, through the real app UI and backend: 27 of 27.** This covers every tool, and:
  - A second account sees nothing, and its downloads are refused (404).
  - Signed-out requests are refused (401).
  - No provider token is stored in the clear.
- **Gmail:** the consent URL passes all 11 checks. Counts are read through the label API (GET only), and the private "Receipts" label is never read.
- **Room:** the Guardian check passes 11 of 11 in landscape and on the phone. On-screen taps pass 12 of 12 in landscape and 5 of 5 on the phone. The hub plus 11 rooms pass 132 of 132, and only the DIGGITSTAAR spot moved.
- **Pixels against the artwork:** SSIM 0.064, ΔE2000 30.2. For scale, a different room scores 0.024 and the same picture 0.999. The layout matches; a pixel-exact match is not met.
- **Tests:** backend 500 passed (9 new: 7 studio, 2 Gmail); frontend 451 of 451 (5 new); tsc clean.

## Not run, and owner actions

- **Live Google.** On the Google app:
  - add the Gmail callback as a redirect URI;
  - add `gmail.labels` to the consent screen;
  - set `CONNECT_GOOGLE_*` and `PROVIDER_TOKEN_ENCRYPTION_KEY` on Render.
- **`OPENAI_API_KEY` on Render**, for Guardian conversations.
- **The spoken preview** could not be heard here: headless Chrome has no voice. It needs checking on a device.
- **Walking:** there is no DIGGITSTAAR world file among the pinned worlds, so there is no floor to walk on yet. The B257 walk-proxy path is ready if one exists.
- **Physical iPhone run** and the **owner's visual acceptance.**
