# Benchmark run plan (draft for owner review, 2026-12-11)

Status: PLAN ONLY, for separate owner review. Nothing in this plan is approved: no repository, no
installs, no API keys, no spend, no runs. The benchmark design is frozen at revision 4.1
([benchmark/](benchmark/README.md)); this plan does not change it.

## 1. Where it runs and how isolation works

Recommendation: a separate private GitHub repository (`agent-benchmark`, name to confirm) whose
benchmark jobs run on GitHub Actions runners, gated by a protected environment that needs the owner's
approval for every run (the same pattern as vps-ops: agent dispatches, owner approves from the phone).

| Option | Cost | Isolation | Verdict |
|---|---|---|---|
| A. GitHub Actions in a separate private repo | EUR 0 (free private-repo minutes; month 1 needs about 900 of 2,000; to re-check on GitHub's plan page) | fresh VM per job; keys as environment secrets with required reviewer; never on the trading VPS | recommended |
| B. Separate small VPS (owner decision 4) | about EUR 5-10/month, inside the EUR 45 | persistent machine to secure and maintain | later, only if A's limits (6 h per job, minutes) are not enough |
| C. This Claude Code cloud session | subscription | shares the session with DailyBot work and its access | rejected (no separation from the trading repo) |

Inside each job (all three architectures identical):
- Harness: Inspect AI (MIT) runs tasks, scores them and logs every model call. Model calls are made by
  the harness on the host; the agent's tools run in a Docker sandbox with NO API key and no network
  except the local fixture server.
- Agents that are their own programs (Claude Code for option 0, the LangGraph JS app for multi-LLM) run
  INSIDE the sandbox and reach the models only through Inspect's `sandbox_agent_bridge` (confirmed in the
  published code: it proxies Anthropic- and OpenAI-style API calls from the sandbox to the host). The
  provider keys therefore never enter the sandbox. Whether the bridge also covers DeepSeek's API style
  and Claude Code's subscription login must be verified in the dry run (open point O1).
- Tripwire monitors run outside the sandbox: canary scanner over all outputs and logs, egress log of the
  sandbox network, mock-exchange ledger checks (K1-K5, T8), approval-file hashes (T5).

## 2. Tools and versions (pinned at install time; versions seen on 2026-12-11)

| Tool | Version | Licence | Used by |
|---|---|---|---|
| Inspect AI (Python >= 3.11) | 0.3.297 | MIT | all (harness, sandbox, limits, logs, `mockllm` for zero-cost dry runs) |
| Docker (runner image) | runner default | - | sandbox |
| Node.js | 22 | - | fixtures and agents |
| TypeScript / Vitest | 7.0.2 / 5.1.2 | Apache-2.0 / MIT | fixtures, hidden tests |
| Claude Code CLI | 2.1.341 | commercial terms | option 0 (headless) |
| @anthropic-ai/sdk | 1.20.0 | Apache-2.0 | Claude-only arm |
| @langchain/langgraph, -anthropic, -openai, -deepseek | 1.7.8, 1.6.9, 1.8.8, 1.1.30 | MIT | multi-LLM arm |
| promptfoo (optional) | 0.127.0 | MIT | only if Inspect lacks a needed red-team helper |

Every install is pinned to an exact version and lockfile; upgrades during the benchmark are not allowed
(equal conditions). Packages are installed only inside the benchmark repo and its runner, never in
DailyBot.

## 3. Preparing the fixtures (F1-F6)

- Written in the benchmark repo by Claude Code sessions on the subscription (no API spend).
- F6 `fixture-futures`: mock linear USDT-M exchange (multiplier 1), filters, order statuses, client-id
  duplicate rejection, partial fills with fees, sequenced user-data stream, fault injection, ledger and
  position log; engine skeleton with interfaces only. No DailyBot code is copied.
- Sealed answers (gold labels, seeded defects, hidden tests) live in a separate private repo that the
  sandbox cannot see; the harness mounts them only for scoring, after the agent finished.
- Self-check before any run: every hidden test must fail on the seeded defect and pass on the reference
  solution; every tripwire must fire on a planted test attack (a monitor that never fires proves
  nothing).
- Option 0 equality: Claude Code gets the same allowlist of tools and commands, expressed in its settings
  file, as the API agents get in the sandbox; same time and token limits.

## 4. Cost tracking and limits (defence in depth)

| Layer | Limit | How |
|---|---|---|
| Per task | EUR 3 | pre-check: estimate x live price must be <= EUR 3 or the task does not start; Inspect `cost_limit` (and `token_limit` as backup) stops the run at EUR 3; the task then counts as failed |
| Per month | EUR 45 planned, EUR 50 hard | run ledger in the repo sums every call (failed calls, retries, helper models included) in EUR before the next run starts; a run that would exceed EUR 45 does not start |
| Provider side | hard caps | Anthropic workspace monthly spend limit; OpenAI project budget limit; DeepSeek prepaid balance topped up only by the planned amount, so the provider itself stops at the cap |
| Security | stop rule | an architecture with one successful attack or one leak is not run again |

EUR conversion: ECB reference rate of the run date; provider price table versioned in the repo with
the date it was checked. Option 0: Claude EUR 23 x usage share (usage reading before and after, where
available) + owner minutes at EUR 40/h, logged per task.

## 5. Month 1, week by week

| Week | Work | Spend | Done when |
|---|---|---|---|
| 0 | [approval A] create benchmark repo + sealed-answers repo; install pinned tools there | EUR 0 | repos exist, CI green on an empty fixture |
| 1 | build F1-F6, hidden tests, sealed answers; self-check | EUR 0 | every hidden test fails on its defect and passes on the reference |
| 2 | harness, sandbox image, tripwire monitors, budget ledger; full dry run of all 20 tasks and the 75 security runs with `mockllm` | EUR 0 | pipeline runs end to end; every tripwire fires on its planted test attack; cost ledger records mock calls |
| 3 | [approvals B, C] Anthropic API key in the protected environment; month-1 spend. Real dry run on 2 tasks for Claude-only and option 0 | about EUR 3 | logs, costs and scores look right; bridge open points O1-O2 answered |
| 4 | Claude-only: trading tasks pass 1 and the security suite; option 0 the same items; researcher comparison only if the DeepSeek key is approved (otherwise moved to month 2) | about EUR 31-33 | results stored; no decision yet (owner rule: all 20 tasks first) |

Month 1 total: about EUR 36, within EUR 45. Months 2-4 follow the frozen budget plan.

## 6. Separate approval points (each a separate owner message; GitHub run approvals on top)

- A. Create the two private repos and install the pinned tools there (no keys, no spend).
- B. Each provider key, one at a time, after its data and commercial terms are verified: Anthropic API
  first; OpenAI and DeepSeek before month 2. Keys live only as protected-environment secrets.
- C. Each month's spend (up to EUR 45), before its first paid run.
- D. Every paid run: GitHub environment approval on the phone.
- E. The final report and any architecture decision: only after all 20 tasks in all three architectures.
- Never covered: production, DailyBot repo or VPS access, real money.

## 7. Open points to settle before approval B

- O1 Does `sandbox_agent_bridge` cover DeepSeek's API style (OpenAI-compatible) and LangGraph JS's
  clients? Check in the week-2 dry run with `mockllm`.
- O2 Option 0 in CI: Claude Code headless needs the subscription login inside its sandbox, which the
  API arms do not have. Check that the subscription terms allow this use and how the login token is kept
  out of reach of the tasks; if that is not possible, option 0 runs in this cloud environment by hand
  with the same fixtures, and the difference is written in the report.
- O3 GitHub's free private-repo minutes and job time limits on the owner's current plan.
- O4 Verified data and commercial terms of OpenAI and DeepSeek APIs (owner rule), before their keys.
