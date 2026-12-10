# Worked example: a website request through the multi-agent flow

Owner request 2026-12-10. Illustrative only (no files, agents or tools are created by this document). Request:
"A website for a cafe with a menu and reservations; customers use it on their phones."

| # | Step | Who | Output | Owner gate |
|---|---|---|---|---|
| 1 | Intake | Owner -> Engineering Manager | work item `docs/product/cafe-site/` | - |
| 2 | Product discovery | PO Analyst | `brief.md` | - |
| 3 | Reuse search | SkillFinder | reuse section in `brief.md` | - |
| 4 | One challenge round | Planner, Security, design/domain specialist | fixed-schema critiques (agree/disagree + reason + evidence, <= ~1,000 tokens each) | - |
| 5 | Decision | Owner | `decision.md` with dissent table | owner checkpoint 1 |
| 6 | Tickets | Planner | design + 5-8 tickets with EARS acceptance criteria | - |
| 7 | Ticket review | Owner | approved list, synced to GitHub Issues | owner checkpoint 2 |
| 8 | Build | Manager -> Developer; Tester, Reviewer, Security, Verifier | diffs + evidence per ticket; merge recommendation | - |
| 9 | Preview, merge, publish | Owner; agent executes the deploy through a controlled channel (secrets never in model context) | preview link, merge, deploy | owner checkpoints 3 and 4 |
| 10 | Outcome review | PO Analyst | metrics vs success criteria; lessons recorded | - |

## Step 2: discovery (where "mobile" and similar sites are handled)

Clarifying questions resolve what "mobile" means, because it changes the options:
- (a) responsive website: cheapest, fastest;
- (b) installable web app (PWA): app-like, can notify, no store;
- (c) native store app: store review, two platforms, ongoing maintenance.
Example questions: "Should customers install an app or open a link?", "Are reservation reminders needed?".
For a cafe the likely recommendation is (a) or (b); (c) only with a real need (e.g. loyalty programme).

Research of similar products is done here, by the PO Analyst, in two parts:
- Competitor / similar sites: 10-15 cafe and restaurant sites and apps, checked on a phone. Extract the
  must-haves (menu, hours, map, tap-to-call), differentiators (online ordering, loyalty, QR menu) and
  common complaints (slow pages, PDF menus, long reservation forms).
- Existing platforms: reservation and menu services, and whether building our own site is justified.
Result: a "similar products and lessons" section in `brief.md` (e.g. "9 of 12 sites use a PDF menu that is
unreadable on a phone; ours must be an in-page menu"), plus 2-3 options with cost, trade-offs, recommendation
and measurable success criteria (e.g. "opens in 2 s on 4G", "reservation in 3 taps").

## Step 3: SkillFinder (how to build it, not what to build)

Searches technical building blocks only: earlier own projects, mobile-friendly templates, PWA tooling,
reservation components, design skills. Vets licence, maintenance, provenance, hooks/scripts/URLs and fit with
the safety rules; recommends use / adapt / reference / reject. Never installs anything.
Split of responsibility: PO Analyst = what (product, competitors); SkillFinder = with what (code, tools).

## Step 4: challenge round (example)

- Planner: custom code ~3 weeks; WordPress ~3 days but harder to maintain; PWA notifications limited on iPhone.
- Security: the reservation form collects personal data -> privacy notice (KVKK/GDPR) and spam protection.
- Design: menu as an in-page list, not a PDF.

## Step 6: example tickets

1. Page skeleton and design tokens.
2. Menu page: menu read from a data file, price change needs no code change.
3. Reservation form + spam protection + privacy notice.
4. Map and contact (tap-to-call).
5. Mobile and speed checks.
6. Publish.
Mobile is part of every ticket's acceptance criteria: no horizontal scroll at 375 px, touch-size buttons,
loads in 2 s on 4G.

## Step 8: build

- Independent tickets run in parallel (2 and 4); dependent ones in order (1 first).
- Developer works in an isolated worktree; then Tester (tests, phone-size screenshots, speed), Reviewer,
  Security (form, personal data, secrets) and Verifier (reproduces findings) run in parallel.
- Bounded rework (2-3 loops), then escalate to the owner. A ticket that fails its mobile criteria is not done.

## Efficiency rules applied

- Each agent sees only its ticket and the files it needs, never the whole conversation.
- Handoffs are short structured notes (~300 tokens) with file references.
- Simple tickets (map) use one agent; heavy review only on risky work (personal-data form).
- Small model for search/extract, mid for focused code, strongest for planning and final judgment.
