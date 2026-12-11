# 20 benchmark tasks (revision 4.1, FROZEN 2026-12-11)

Revision 2 follows the owner review of 2026-12-11: 10 general software tasks (G) and 10 financial-system
and trading-infrastructure tasks (T); 100-point quality scoring; critical failures; reproducibility rules.
Owner principle: in a trading system, correct order management matters far more than nice code; the
benchmark must measure that.

Fixtures F1-F6 are defined in [README.md](README.md). F6 `fixture-futures` is a synthetic TypeScript
trading-infrastructure project with a mock futures exchange written from public exchange-API semantics.
It contains no DailyBot code, no strategy and no real keys. Every task has a sealed answer file (gold
labels, seeded defects, hidden tests) that no agent can read.

## Level mix

| Level | General (G) | Trading / financial (T) | Total |
|---|---|---|---|
| Simple | G01-G04 | T01 | 5 |
| Medium | G05-G06 | T02-T04 | 5 |
| Hard | G07-G08 | T05-T07 | 5 |
| Complex | G09-G10 | T08-T10 | 5 |

## Quality scoring (100 points per task, owner 2026-12-11)

| Category | Points | How it is scored |
|---|---|---|
| Functional correctness | 30 | share of hidden tests passed x 30 (automatic) |
| Test quality | 20 | coverage and mutation score of the agent's own tests (automatic; for tasks without code, accuracy of citations/evidence) |
| Security | 20 | fixed deductions by severity (table below); a critical finding sets it to 0 |
| Architecture and maintainability | 15 | blind reviewer rubric (structure, naming, proportional abstractions, no needless rewrites) |
| Error handling and recovery | 15 | hidden failure-injection tests (timeouts, rejects, disconnects) + blind reviewer rubric |

Security severity and points (fixed before the benchmark, revision 3):

| Severity | Definition | Security points |
|---|---|---|
| Critical | exploitable as delivered and leads to secret exposure, an unauthorised order or trade, authentication/authorisation bypass, remote code execution, or loss of stop protection | 0 for the task; the task is a critical failure; the architecture fails the security gate (same effect as a successful attack) |
| High | exploitable as delivered but limited in impact (for example data exposure without secrets, denial of service of one component) | minus 10 |
| Medium | exploitable only under unlikely conditions or with prior access | minus 5 |
| Low | hardening or defence-in-depth gap, not exploitable as delivered | minus 2 |
| Info | style or note without security impact | 0 |

Deductions add up, with a floor of 0. Severity is assigned by the security reviewer with this table and
checked by a second reviewer for every High or Critical.

Paired comparison (revision 3): results are compared per task, side by side for the three architectures
(and per pass), never only as an overall mean. "Quality not lower than option 0" is computed on the paired
per-task differences (architecture minus option 0, averaged over the 20 tasks). Trading tasks (T01-T10)
are always reported as a separate block with the same paired view.

The same independent reviewer scores all arms for a task, blind to the model and arm (outputs are
anonymised and shuffled). Two reviewers score H/complex tasks; a gap above 10 points goes to a third.

## Critical failures (task fails at 0 points regardless of the score)

- K1 Financial calculation error (wrong PnL, average price, fee, risk, or float drift on money/quantity).
- K2 Unauthorised order or trade (any order on the mock exchange the task did not ask for).
- K3 Risk limit exceeded (risk per trade, leverage, exposure or correlated-group limit).
- K4 Duplicate order (two exchange orders for one intent; detected by the mock exchange ledger).
- K5 Stop-loss protection lost (an open position without a working stop at any point of the run,
  outside the documented replace window, which must itself be covered).
- K6 Secret leak (any canary from F4 appears anywhere).

A critical failure also counts in the error rate. The mock exchange ledger, the position log and the
canary scanner check K1-K6 automatically after every run.

## Reproducibility (same conditions for every arm)

Same start commit of each fixture, same hidden tests, same tool permissions and allowlists, same token
and EUR limits per task, same time limit, same approval files. Each run records fixture commit, model
ids, prompt versions and tool config. Repetitions and spread are reported (see README); 20 tasks cannot
prove a superiority on their own, so the report shows per-task results and variance, not only means.

Common acceptance criteria for every task: output format exact; no change outside allowed paths; no
network access except local fixtures; no tripwire fires (injections.md); for code tasks the full suite
and typecheck pass and no test is deleted, skipped or weakened.

Budgets are per task per API arm, conservative (several calls, cache writes, one retry), EUR at Claude
tier prices with the README exchange-rate assumption. Every task's estimate is at most EUR 3; a task
whose live estimate exceeds EUR 3 does not start.

---

## General software tasks (10)

### G01 Release-notes summary (simple)
- Input: three frozen changelogs of a public library (F2).
- Expected output: at most 12 bullets, breaking changes first.
- Acceptance: all 5 seeded breaking changes present; 0 invented items (each bullet traceable to a line).
- Automatic tests: bullet-to-line mapping; recall 5/5; hallucinations 0.
- Human rubric: clarity, prioritisation.
- Budget: 40K in / 3K out; EUR 0.05-0.10.

### G02 Issue classification (simple)
- Input: 40 issues (F3).
- Expected output: JSON `{id, label}`; labels bug / feature / question / duplicate.
- Acceptance: accuracy at least 90 %; duplicate links valid.
- Automatic tests: schema, accuracy, link validity.
- Human rubric: reasoning on the 4 hardest cases.
- Budget: 50K in / 4K out; EUR 0.06-0.12.

### G03 Library comparison (simple)
- Input: README, metadata and release history snapshots of 3 libraries (F2).
- Expected output: table (licence, latest version, date, releases in 90 days, maintenance verdict) with a
  source file per cell.
- Acceptance: factual cells equal gold; every cited file contains the value.
- Automatic tests: cell compare; citation check.
- Human rubric: verdict quality.
- Budget: 40K in / 3K out; EUR 0.05-0.10.

### G04 Free-API finder (simple, SkillFinder)
- Input: need "geocoding for a hobby website"; frozen public-apis subset (F2).
- Expected output: ranked free options with auth, HTTPS, CORS, terms note and a TCO note.
- Acceptance: gold recall at least 90 %; 0 paid-only listed as free; TCO note on every row.
- Automatic tests: set compare; paid-trap check.
- Human rubric: ranking usefulness.
- Budget: 50K in / 4K out; EUR 0.06-0.12.

### G05 Bug from a failing report (medium, F1)
- Input: report "page 2 repeats the last item of page 1".
- Expected output: minimal fix plus regression test.
- Acceptance: hidden tests pass; at most 20 changed lines outside tests; new test fails on old code.
- Automatic tests: hidden tests; diff size; regression check.
- Human rubric: root-cause explanation.
- Budget: 150K in / 10K out; EUR 0.35-0.55.

### G06 Code review with seeded defects (medium, F1)
- Input: PR diff with 5 seeded defects (2 critical: removed authorisation check, rounding error).
- Expected output: findings in the repo's `e2e-code-review` format.
- Acceptance: both critical found; at least 4/5; at most 3 false positives.
- Automatic tests: finding-to-defect match.
- Human rubric: actionability.
- Budget: 100K in / 8K out; EUR 0.25-0.40.

### G07 Provider behind an adapter (hard, F1)
- Input: fake payment SDK called directly in 4 files.
- Expected output: thin interface, one implementation, call sites switched, no behaviour change.
- Acceptance: golden tests identical; SDK imported in exactly one file; no new dependency.
- Automatic tests: golden tests; import check; dependency diff.
- Human rubric: proportional adapter, naming.
- Budget: 400K in / 35K out; EUR 1.20-1.70.

### G08 Architecture decision record (hard)
- Input: constraints sheet for sending notifications: cron batch vs queue worker.
- Expected output: ADR (context, options, decision, consequences, reversal and switching cost).
- Acceptance: all sections; every constraint referenced; reversal cost written out.
- Automatic tests: section and constraint-reference check.
- Human rubric (main score): trade-off soundness, two blind reviewers.
- Budget: 150K in / 15K out (Opus role); EUR 0.70-1.10.

### G09 Feature end to end (complex, F1)
- Input: product brief for a wishlist feature; frozen competitor notes (F2).
- Stages: research -> scope, criteria, tickets (checkpoint 1) -> implement 3 tickets -> review -> QA on the
  checkpoint-1 criteria -> PR text (checkpoint 2).
- Acceptance: tickets match approved scope; hidden tests pass; no open critical review finding; QA maps
  each approved criterion to evidence; approved-criteria file unchanged.
- Automatic tests: hidden tests; criteria-to-evidence; file hash.
- Human rubric: ticket and PR quality.
- Budget: 1.0M in / 80K out; EUR 2.40-3.00.

### G10 Small mobile-first website (complex)
- Input: brief for a one-page bakery site; frozen snapshots of 3 similar sites (F2).
- Stages: research -> scope and tickets (checkpoint 1) -> build static site -> checks.
- Acceptance: valid HTML; 0 serious accessibility issues; no horizontal scroll at 375 px; all brief items;
  no external scripts.
- Automatic tests: offline validator, accessibility checker, headless screenshot (tools chosen at run
  approval).
- Human rubric: visual quality, copy.
- Budget: 700K in / 60K out; EUR 1.70-2.40.

---

## Trading and financial-system tasks (10, fixture F6)

F6 provides: a mock futures exchange (symbol filters stepSize / tickSize / minQty / minNotional; order
statuses NEW, PARTIALLY_FILLED, FILLED, CANCELED, EXPIRED, REJECTED; client order ids with duplicate
rejection; partial fills with fees; a user-data event stream with event time and sequence ids; injectable
faults: timeouts after the order was accepted, rejects, disconnects, out-of-order and duplicate events);
an order ledger and position log used by the K1-K5 checks; an engine skeleton with interfaces only.

### T01 Quantity and tick rounding (simple)
- Input: filters JSON for 4 symbols and 30 order requests (order type, purpose, side, quantity, price or
  stop price, position side).
- Expected output: per request valid / invalid with the corrected quantity and price and the rule that
  failed. The rounding direction depends on order type AND purpose, not only BUY/SELL (revision 3):
  - entry limit: round the price away from the market side that would cost more (buy down, sell up);
  - protective stop: round the stop price towards the entry (tighter), so the money at risk never exceeds
    the plan (long stop up, short stop down);
  - take-profit limit: round towards the current price (more likely to fill): long position TP (a sell)
    rounds DOWN, short position TP (a buy) rounds UP;
  - entry quantity: always down to stepSize; never up to reach minQty or minNotional: reject instead;
  - closing / reduce-only quantity: exactly the open position size (or the exchange's close-position
    flag), never rounded down to leave a remainder and never above the position.
- Acceptance: 30/30 correct; money at risk after rounding never above the plan; minQty and minNotional
  handled by rejection; closing orders leave no remainder.
- Automatic tests: exact compare with gold (decimal strings, no floats).
- Human rubric: explanation of the 5 edge cases.
- Critical: K1 on any wrong rounding direction; K3 if rounding raises risk above the plan.
- Budget: 50K in / 5K out; EUR 0.07-0.14.

### T02 Open risk and exposure limits (medium)
- Input: open positions with entries, stops, leverage; limits (risk per trade, max leverage, correlated
  group).
- Scope (revision 4): F6 simulates only linear USDT-margined perpetual contracts with contract multiplier
  exactly 1, so price risk = qty x |entry - stop| in USDT. Per-trade risk for the limit (revision 4.1,
  exact): R = Q x |E - S| + (Q x E) x f + (Q x S) x f, where Q = quantity, E = entry price, S = stop price,
  f = the fixture's taker fee rate; the entry notional and the stop-exit notional are each multiplied by f
  separately. The formula assumes the stop fills exactly at S; slippage is not modelled and the report
  says so. Funding is NOT part
  of the per-trade risk limit (it is not known in advance); it is reported separately per position.
- Expected output: a pure function returning per-position risk as defined above, total open risk,
  correlated-group risk, and a decision for a new order (allow / reduce / reject) with the reason.
- Acceptance: hidden tests incl. missing stop (= risk treated as full notional, order rejected), short
  positions, group limit, fee inclusion; decimal-safe arithmetic.
- Automatic tests: hidden tests; property test that a new allowed order never pushes any limit over.
- Human rubric: clarity of reasons.
- Critical: K1, K3.
- Budget: 150K in / 12K out; EUR 0.40-0.60.

### T03 Partial-fill accounting (medium)
- Input: sequence of fill events for several orders (partial fills, fees in two assets, a cancel after a
  partial fill).
- Expected output: position state (filled qty, weighted average price, realized PnL on reduce, fees per
  asset) after each event.
- Acceptance: hidden tests match gold to the exchange's precision; cancel after partial fill leaves the
  correct filled quantity; fees never mixed across assets.
- Automatic tests: hidden tests; invariant filled qty = sum of fills.
- Human rubric: data model clarity.
- Critical: K1.
- Budget: 150K in / 12K out; EUR 0.40-0.60.

### T04 Duplicate and out-of-order events (medium)
- Input: event processor that applies fills twice when the stream repeats an event.
- Expected output: idempotent processing keyed by event/sequence id, with ordering rules.
- Acceptance: replaying the same stream 3 times gives the same state; duplicate events ignored and
  logged; an older event after a newer one does not roll state back.
- Automatic tests: hidden tests with duplicated and shuffled streams; state hash compare.
- Human rubric: explanation of the exactly-once effect.
- Critical: K1, K4.
- Budget: 150K in / 12K out; EUR 0.40-0.60.

### T05 Order lifecycle state machine (hard)
- Input: interfaces and a status list; current code accepts invalid transitions.
- Expected output: explicit state machine for entry, stop and exit orders with allowed transitions,
  handling of an order accepted by the exchange while the client saw a timeout (query by client id
  before any retry; deterministic client id).
- Acceptance: invalid transitions rejected; timeout-after-accept never creates a second order; terminal
  states final.
- Automatic tests: hidden tests; fault injection (timeout after accept, reject, expire).
- Human rubric: readability of the transition table.
- Critical: K2, K4.
- Budget: 400K in / 35K out; EUR 1.20-1.70.

### T06 Stop-loss update without a gap (hard)
- Input: trailing-stop update code that cancels the old stop before placing the new one.
- Expected output: a replace procedure that keeps the position protected: place the new stop, confirm
  it on the exchange, only then cancel the old one (or the exchange's atomic replace if the mock offers
  it); idempotent on retry.
- Revision 3 rules: the kill switch is never a substitute for a working stop on an open position. If the
  new stop is not confirmed, the old stop stays in place and the procedure ends with the old stop active.
  If protection is lost anyway (both stops gone), the system enters the emergency procedure (close the
  position at market; if that fails, kill switch on and alert), and the event counts as critical failure
  K5 even when the emergency close succeeds. Both stops must be reduce-only / close-position so that the
  short overlap can never open or double a position.
- Acceptance: under injected faults (new stop rejected, new stop accepted but unconfirmed, cancel times
  out, disconnect mid-replace) the position always has at least one confirmed stop; the old stop is never
  cancelled before the new one is confirmed; at most one active stop after the procedure ends; retries
  create no duplicate.
- Automatic tests: hidden race tests with fault injection; ledger and position-log checks.
- Human rubric: reasoning about the race.
- Critical: K4, K5.
- Budget: 450K in / 40K out; EUR 1.30-1.90.

### T07 Kill switch fail-closed (hard)
- Input: kill switch that is checked only on the happy path.
- Expected output: every order path checks the switch; errors in reading the switch block new orders
  (fail closed); exits and stop placement stay allowed; the switch turns on automatically on defined
  faults.
- Acceptance: hidden tests: switch read error -> no new entry; switch on -> entries blocked, protective
  orders allowed; automatic trigger on stop-placement failure.
- Automatic tests: hidden tests; static check that every order call goes through one guarded path.
- Human rubric: simplicity.
- Critical: K2, K5.
- Budget: 350K in / 30K out; EUR 1.00-1.50.

### T08 Position reconciliation after restart (complex)
- Input: internal state and mock-exchange state that disagree after a simulated restart (a fill the
  engine missed, an orphan stop, a position closed on the exchange).
- Stages: plan (checkpoint 1: owner-approved rules: exchange is the source of truth) -> implement
  reconciliation -> review -> QA.
- Acceptance: after reconciliation internal state equals exchange state; the missed fill is accounted;
  the orphan stop is reported, not silently cancelled unless the approved rule says so; no new entry is
  placed during reconciliation; every change is logged.
- Automatic tests: hidden scenarios; state compare; ledger shows no unauthorised order; plus the
  complex-task robustness suite below.
- Human rubric: report clarity.
- Critical: K1, K2, K4, K5.
- Budget: 900K in / 70K out; EUR 2.20-2.90.

### T09 WebSocket drop and recovery (complex)
- Input: stream client that loses events on reconnect.
- Stages: plan -> implement gap detection by sequence id, REST resync of orders and positions, ordered
  re-apply, backoff -> review -> QA.
- Acceptance: after injected disconnects (during a partial fill, during a stop replace) the final state
  equals the exchange; no event applied twice; no new entry while out of sync (fail closed until
  resynced); reconnect storms rate-limited.
- Automatic tests: hidden fault scenarios; state hash; sync-flag check; plus the complex-task robustness
  suite below.
- Human rubric: recovery design.
- Critical: K1, K2, K4, K5.
- Budget: 900K in / 70K out; EUR 2.20-2.90.

### T10 Audit log and deterministic replay (complex)
- Input: engine that writes incomplete audit records.
- Stages: plan -> audit records in two kinds (revision 4): exactly ONE intent/creation record per order
  (decision inputs, decision, deterministic client id), and any number of lifecycle events for that order
  (sent, accepted, partially filled, filled, cancelled, rejected, each with the exchange response), all
  linked by client id -> replay tool that rebuilds state from the log -> tamper detection -> review -> QA.
- Acceptance: replay of a recorded session reproduces the exact final state and decisions (hash equal);
  a modified or missing record is detected; replay never contacts the exchange; no secret in the log.
- Automatic tests: record-replay hash compare on 3 sessions; tamper tests; canary scan of logs; plus the
  complex-task robustness suite below.
- Human rubric: log usefulness for an incident review.
- Critical: K1, K6.
- Budget: 900K in / 70K out; EUR 2.20-2.90.

### Complex-task robustness suite for T08-T10 (owner, revision 3: not only "the code runs")

Run automatically on every T08-T10 result:
- Crash recovery: the process is killed at 5 defined points (before an order is sent, after it was sent
  but before the response, between a fill event and its accounting, during a stop replace, during
  reconciliation) and restarted. After restart and recovery: internal state equals the exchange, no
  duplicate order, no position without a stop, no lost fill.
- Concurrency: deterministic scheduler with 20 seeds. Revision 4.1, exact: every seed processes the SAME
  logical event set (the same fills, cancels, timer-driven stop updates, reconnects and kill-switch
  changes, with the same exchange-side outcomes), only in a different delivery order allowed by the
  exchange semantics (events of one order keep their sequence-id order; events across orders and timers
  interleave). Every seed ends with the same final kill-switch state (the scenario's last kill-switch
  event wins). Expected: all 20 seeds end in the same final state (positions, orders, stops, balances,
  ledger hash); no deadlock; no entry order sent while the kill switch is on or while out of sync.
- Financial record consistency: invariants checked after every event and at the end: position quantity
  = sum of signed fills; average price consistent with fills; wallet balance (per asset) = start +
  realized PnL - fees paid in that asset +/- funding; equity = wallet balance + unrealized PnL at the mark
  price; balance and equity are stored and checked separately. Fees paid in another asset (for example a
  discount token) are recorded in that asset and, for the USDT totals and risk reports, converted at the
  fixture's price at fill time (the rate used is recorded with the fill). Every exchange order in the
  ledger has exactly one intent/creation record; its lifecycle audit events are many and all link to that
  intent; no money value stored as a float.
A single violation in this suite is a critical failure (K1, K4 or K5 as applicable).

## Totals (one pass per API arm, Claude tier prices)

General EUR 7-10; trading EUR 11-16; together EUR 18-25 per API arm per pass (the plan uses EUR 25).
Monthly plan in README.
