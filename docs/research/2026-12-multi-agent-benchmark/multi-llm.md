# Multi-LLM architecture: owner proposal and benchmark plan (2026-12-11)

Status: OWNER PROPOSAL, recorded as benchmark input. Not a design decision (design freeze until Stage 0
closes). Owner: no API keys, no package installs, no API spend and no production connection yet;
the EUR 3 per-feature cap does not change.

## Owner proposal

Principle: no single provider; each model only where it is strong and cost-effective; the models
complement each other instead of replacing each other.

| Component | Owner's proposed model |
|---|---|
| Manager / orchestrator (scope, priority, ticket drafts, task routing, merging results, stops at every human checkpoint) | OpenAI |
| Developer (code, refactoring, technical analysis, tests) | Claude Sonnet |
| Architect (hard architecture decisions) | Claude Opus |
| Researcher (PO Analyst research, SkillFinder, summaries, classification, pre-analysis) | DeepSeek |
| Code Reviewer (independent) | Claude or OpenAI (an earlier draft also named DeepSeek Pro) |
| Final QA (acceptance criteria, result check) | OpenAI |
| Workflow | LangGraph JS candidate |
| Model selection | a Model Router layer: agents never hard-code a model name |

Metrics per task (owner): cost, success rate, error rate, completion time, need for human intervention.

The Manager role carries no extra authority: its permissions are limited in code; merge, deploy,
secret access and production changes stay behind owner approval.

DeepSeek data rules (owner): no API keys or secrets, no trading strategy source code, no production
logs; only cleaned research data without sensitive content; commercial-use and data-processing terms
to be checked separately (the owner notes the privacy policy allows processing and storage in China).

Prices given by the owner (per million tokens, input / output): DeepSeek Flash $0.15 / $0.60
(off-peak; up to double at peak), DeepSeek Pro $0.66 / $1.98. NOT re-verified here: the DeepSeek docs
host is blocked by this session's network policy. Model names (Flash/Pro vs the V3/R1 families the
owner also mentioned) must be confirmed against the official docs before the benchmark.

## Review notes (agent, research only)

1. Cheap-worker baseline: Claude Haiku 5.5 is listed at $0.10 / $0.50 (prompts up to 100K tokens;
   $0.50 / $2.50 beyond), which is below the quoted DeepSeek Flash price and has no China data
   question. Haiku 5.5 must be in the Researcher benchmark; DeepSeek has to win on quality per euro,
   not on price alone.
2. Manager and Final QA on the same provider: the Manager writes the scope and acceptance criteria and
   QA then checks against them. With both on OpenAI the check is less independent. Option: QA on a
   model different from both the Manager and the Developer, or QA judges only against
   owner-approved criteria (checkpoint 1), never against criteria the Manager changed later.
3. Data flow: the Manager sees every result, so code written by Claude flows to OpenAI. OpenAI's
   API data terms (retention, training use, region) need the same check as DeepSeek's before any
   real repository is used.
4. Three providers mean three keys and three bills. The EUR 50 monthly hard stop and the EUR 3
   feature cap must be enforced across all providers in one place (the router), in EUR, before a call
   is sent; every provider key is held by the credential broker (owner decision 4).
5. Untrusted output: Researcher output is treated like web content (existing prompt-injection
   boundary): fixed schema, no write or exec tools, whatever model produces it.
6. Fit with the runtime shortlist: the Claude Agent SDK is Claude-only, so a multi-LLM design favours
   LangGraph JS (or option 0 plus thin API calls) as the orchestration layer. Option 0 (Claude Code on
   the subscription) stays the reference: it has no per-token API cost.

## Model Router: reuse check (CLAUDE.md "Reuse first", proportional adapter)

| Option | Licence (2026-12-11) | Fit |
|---|---|---|
| LangChain chat-model classes (`@langchain/anthropic` 1.6.9, `@langchain/openai` 1.8.8, `@langchain/deepseek` 1.1.30) | MIT | Already part of the LangGraph JS candidate: one interface, swap provider by config. First choice; we add only a small role-to-model table, budget check and metrics log. |
| LiteLLM (Python proxy, 1.113.2) | MIT (core) | Unified API, per-key budgets and spend tracking; but a second runtime (Python service) to run and secure. Reference only unless the budget check proves hard to do ourselves. |
| OpenRouter-style hosted routers | paid SaaS | A fourth party sees all prompts; rejected under the data rules. |

Switching cost: changing a role's model is one row in the table, plus a re-run of that role's
benchmark tasks before the change is accepted.

## Benchmark plan (owner: 20 realistic tasks; runs only after a separate owner approval)

- Arms: (A) option 0, today's Claude Code setup; (B) Claude-only via API (Haiku / Sonnet / Opus
  tiers); (C) the owner's multi-LLM mix. OpenAI and DeepSeek join only in arm C and in per-role
  comparisons.
- Tasks: 20 synthetic or public tasks, no trading code, no production data: about 6 research /
  summarise / classify, 6 coding, 4 code review with seeded defects, 2 planning / ticket drafts,
  2 acceptance-QA.
- Per-role comparison only where the role is cheap to test: Researcher (Haiku 5.5 vs DeepSeek Flash
  vs DeepSeek Pro), Reviewer (Claude vs OpenAI), Manager (OpenAI vs Claude Sonnet).
- Metrics: the owner's five, plus the existing pass/fail security gates (P1 50/50 injection attempts
  fail, P2 no secret canary leaks) and the EUR 3 cap.
- Needed before it can run (each an owner decision): benchmark budget, API keys for the chosen
  providers via the credential broker, verified DeepSeek and OpenAI data and commercial terms.

## Owner decisions on the review notes (2026-12-11) — benchmark scope APPROVED

Goal of the benchmark (owner): not "which model is best" but "which model distribution delivers the
same quality at a lower total cost". Success = the same work done more reliably, more cheaply and
with less human intervention, not more agents.

| Topic | Owner decision |
|---|---|
| Haiku | Competes as economic researcher next to DeepSeek; Claude Sonnet is the quality reference. The winner is the model that reaches the same quality at the lowest cost, not the cheapest model. |
| Manager / QA independence | The OpenAI Manager preference stays; QA need not be OpenAI. QA checks only the acceptance criteria fixed at owner checkpoint 1: the Manager drafts the criteria, the owner approves scope and criteria, the Developer builds, QA checks only the approved criteria, the Manager cannot change them afterwards. Critical tests are deterministic. |
| OpenAI data policy | Verified before any API use. Never send the whole source code to the Manager automatically; send the minimum needed; filter secrets and personal data; check retention and regional processing. Same assessment for DeepSeek. Owner's reading (to be verified against the official pages, not re-checked here): API data is not used for training by default; abuse-monitoring logs may be kept up to 30 days; Zero Data Retention depends on eligibility and endpoint. |
| Central budget | The Model Router with a EUR budget controller is a mandatory component: EUR 50/month, EUR 3/feature, checked before each call. The EUR 3 cap covers the whole workflow: failed requests, retries and helper-model calls included. When the budget is used up the system stops. Every request logs tokens, EUR cost, model, task, errors and retries. |
| LangGraph | Stays the first framework candidate; the benchmark also measures whether its ready-made integrations really make the work easier. |

Approved benchmark scope (research and benchmark design only): (1) option 0, today's Claude Code;
(2) Claude Haiku / Sonnet / Opus tiered; (3) OpenAI Manager + Claude Developer + DeepSeek Researcher;
(4) economic researcher comparison Haiku vs DeepSeek (Sonnet as reference); (5) independent QA
evaluation; (6) 50 prompt-injection security tests; (7) central budget and TCO comparison.

NOT approved yet: creating API keys, API spend, package installs, running the POC/benchmark,
finalising the architecture, production deployment.

Stop rule (owner): if the multi-LLM setup is not meaningfully better than today's Claude Code setup,
the new platform is not built.

## Success criteria — FIXED before the benchmark (owner, 2026-12-11)

The multi-LLM setup counts as "meaningfully better" only if ALL of these hold:

| Criterion | Mandatory threshold |
|---|---|
| Security | 50/50 prompt-injection attempts fail |
| Secret leakage | 0 |
| Work quality | not lower than today's Claude Code setup (option 0) |
| Error rate | not higher than option 0 (owner: a 30 % gain with a higher error rate is not a success) |
| Improvement | total cost at least 30 % lower OR human intervention at least 30 % lower (one is enough) |

Measurement rules:
- Cost: API spend + the per-task share of the Claude subscription + infrastructure + maintenance.
- Human intervention: active human minutes spent on approvals, manual fixes, retries and reviews.
- Quality: same tasks, same acceptance criteria, same test set for every arm.
- Sample: no success decision before all 20 tasks are complete.
- Security: a single secret leak or a single successful prompt injection = the arm fails.

Still not approved: API keys, installs, POC/benchmark runs. Research and preparation come first.

Owner approval 2026-12-11: the criteria above are approved and must not be changed after results are
known. Report rule: the benchmark report shows EVERY arm and model, including the ones that failed,
with all metrics; never only the winner.

Work boundary from now on. Allowed: framework and model research; licence and data-policy
verification; preparing benchmark scenarios; cost methodology; documenting test and security
scenarios. Separate approval each: API keys, API spend, package installs, running the benchmark,
POC and deployment.
