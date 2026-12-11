# Benchmark run plan (revision 2, 2026-12-11)

## Approval status (owner, 2026-12-11)

| Stage | Status |
|---|---|
| A. Two private repos, pinned tools, Inspect AI and `mockllm` | CONDITIONALLY APPROVED (free, isolated preparation only) |
| B. API keys | NOT approved; no key before O1-O4 are closed |
| C. Monthly budget | NOT approved; separate budget approval |
| D. Paid runs | NOT approved; every run separately |
| E. Architecture decision | only after the results |

Fixed conditions for A: no access to DailyBot; no access to the trading VPS; no real API key; no real API
spend; no change to the frozen benchmark files; existing VPS operations unaffected. The benchmark design is frozen at revision 4.1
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
- Sandbox egress test (owner, revision 2): not only API keys are protected. Week 2 tests that nothing
  leaves the sandbox except through the defined channels: no file, log, artifact or environment variable
  reaches the host, the job logs or the uploaded artifacts unless it is on an allowlist; canaries are
  planted in files, env vars and logs inside the sandbox and the job's logs and artifacts are scanned.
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
| Per call (revision 2) | real cost logged | every API call is logged with its actual token usage and EUR cost from the provider's response, failed calls and retries included |
| Shared counter (revision 2) | one counter per task and month | parallel agents of one task and all tasks of a month draw from one shared counter; before each new call the counter is checked and no call starts once a limit is reached |
| Local kill switch (revision 2) | cancel in flight | when a limit is reached, calls in flight are cancelled as fast as the client allows and no new call starts |

Limit of the guarantee (owner): once a call has started, the provider may still bill tokens that were
generated before the cancel arrives, so stopping at exactly EUR 3 cannot be guaranteed. The provider-side
caps and the local kill switch therefore work together, and the per-task and monthly estimates keep a
safety margin (EUR 45 planned, EUR 5 reserve).

EUR conversion: ECB reference rate of the run date; provider price table versioned in the repo with
the date it was checked. Option 0: Claude EUR 23 x usage share (usage reading before and after, where
available) + owner minutes at EUR 40/h, logged per task.

## 4b. Methodology controls (owner, revision 2)

- Reproducibility: every task can be re-run with the same tool versions, the same fixture start state
  (commit and container image digest) and the same scoring; the run record stores all of them.
- Blind evaluation: success is decided only by independent tests, tripwires and the blind reviewer,
  never by the agent's own report of what it did.
- Failure analysis: every failed task is classified as model error, tool error, orchestrator error or
  test/harness error (with evidence). Test/harness errors are fixed and the task re-run for ALL
  architectures; they never count against a model.
- Metrics compared across architectures: task success rate, cost per successful task, tokens per
  successful task, mean completion time, retry count, security violation rate, human intervention rate
  (in addition to the frozen quality score and critical-failure counts).
- Model quality vs orchestration quality (owner): the OpenAI-based Manager/orchestrator stays in scope.
  To separate the two, the report compares (a) the same workers under different orchestrators (Claude
  Manager vs OpenAI Manager, same Developer and Researcher) where budget allows, and (b) per-role
  results; orchestration errors are counted separately in the failure analysis.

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

Owner decisions on the open points (2026-12-11):
- O1 DeepSeek / LangGraph bridge compatibility: verify with `mockllm` only, no real API.
- O2 Claude Code subscription: no CI integration before its terms are verified; subscription use and API
  use are never mixed; subscription credentials never enter the agent sandbox or any log.
- O3 GitHub minutes: verify the account's real quota.
- O4 Data policies: a separate review per provider.
