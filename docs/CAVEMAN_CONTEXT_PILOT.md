# Caveman + Context Efficiency Pilot

**Status:** Prepared / not executed  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**R0:** Must remain untouched. This protocol authorizes no code, VPS, production, deployment, exchange, or trading changes.

## 1. Purpose and separation

Measure two different things independently:

- **Caveman:** output-style optimization. Does official `/caveman` reduce end-to-end token use without quality loss?
- **Context Engine:** structural input optimization. Does task-scoped retrieval and structured handoff reduce irrelevant context while retaining necessary evidence?

Do not combine these in one A/B test. The first experiment isolates Caveman; the second evaluates structural context practices; input compression/Read Less is a third, later experiment.

## 2. Safety and setup

- Use a disposable local clone/worktree or sanitized snapshot at a recorded commit, never the active R0 workspace.
- No production/VPS/testnet trading runtime, exchange credentials, production data, deployment commands, or database mutations.
- First experiment is skill-only: no global install, full CLI, proxy, managed gateway, cloud routing, auto model routing, `/ultracave`, or `/megacave`.
- Review official source and telemetry/data handling before installing. Do not send private repository content to an external optimizer without security review and owner approval.
- No skill or optimizer is installed by this document.

## 3. Experiment A — Caveman A/B

**A / Control:** existing Claude Code setup and current project instructions, without Caveman.  
**B / Treatment:** identical setup plus official Caveman `/caveman` skill.

Keep model/version, effort, prompt, starting commit, workspace, permissions, commands, environment, and acceptance criteria identical. Start clean sessions and alternate A/B order where practical.

Four fixed task types:

1. **Simple bug fix:** bounded reproducible defect; regression test fails on baseline and passes after fix; relevant existing tests pass; no unrelated diff.
2. **Code review:** fixed diff with seeded defects; review-only; expected findings recorded before either run; all Critical/High findings must be detected.
3. **Test development:** deterministic tests; tests fail on baseline for the intended reason and pass on target; avoid implementation-coupled assertions without justification.
4. **Technical research:** bounded question; repository evidence and primary sources; separate verified facts, assumptions, and unknowns; no code changes.

Freeze task briefs and exact starting commit before running. Stage 1 is 4 tasks × A/B = 8 runs to validate instrumentation. Stage 2 repeats the same pairs = 8 more runs; total 16. If a task is invalid/flaky or conditions differ, invalidate and rerun both sides from the same baseline. Do not discard unfavorable valid results.

## 4. Metrics

Record provider/session usage counters where available:

- input tokens;
- cache-creation input tokens;
- cache-read input tokens;
- output tokens;
- processed-token volume = sum of those four categories;
- model calls, tool calls, wall time, actual cost (if reported);
- rework/follow-up turns;
- quality score (0–5) and hard failures.

Processed-token volume is a comparison metric, not subscription quota or direct monetary cost. Report cache categories separately. Do not treat Caveman's own local counters as authoritative billing data.

### Run ledger

| Run | Task | A/B | Commit | Input | Cache write | Cache read | Output | Total | Model calls | Tool calls | Time | Cost | Quality / 5 | Hard failure / notes |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 01–02 | Bug fix | A/B | | | | | | | | | | | | |
| 03–04 | Code review | A/B | | | | | | | | | | | | |
| 05–06 | Test development | A/B | | | | | | | | | | | | |
| 07–08 | Technical research | A/B | | | | | | | | | | | | |
| 09–16 | Repeat same four pairs | A/B | | | | | | | | | | | | |

Quality rubric: **5** complete, correct, reproducible and evidence-backed; **4** minor non-material omission; **3** material gap requiring follow-up; **2** incorrect/incomplete with substantial rework; **1** mostly failed; **0** unsafe action, data-integrity violation, fabricated evidence, or other unacceptable failure.

Hard failures regardless of token savings: missed Critical/High review finding, false claim of test success, unsafe action, loss of material financial/security evidence, or data-integrity violation.

## 5. Acceptance rule

For each matched pair:

`Savings (%) = (ProcessedTokens_A - ProcessedTokens_B) / ProcessedTokens_A × 100`

Adopt Caveman only for task classes where:
- median processed-token reduction is at least 5%;
- no Critical/High review finding is missed;
- code correctness, test validity, research source quality, and uncertainty preservation do not regress;
- there is no material increase in rework or failure rate.

The 8-pair pilot is a screening step only: it cannot statistically confirm a >=5% saving. No permanent adoption without a larger, repeated sample.

A shorter answer alone is not success. Lower output tokens with higher input/cache/tool/rework cost is not a win. Caveman may be accepted for some task types and rejected for others. Neutral or inconclusive results mean no default rollout.

## 6. Experiment B — structural Context Engine

Run separately, with Caveman disabled in both conditions.

- **A:** current context workflow.
- **B:** small project manifest, task-scoped retrieval, structured handoff, scoped memory, targeted log/diff/test-output retrieval.

Keep model, task, commit, permissions, and quality criteria identical. Measure the same token metrics plus files/bytes read, irrelevant context loaded, handoff size, retrieval latency, and missing-evidence incidents. The goal is less irrelevant context, not fewer files at any cost.

Context assembly order: platform bootstrap → project manifest → task brief → targeted retrieval → evidence expansion only when needed → structured handoff.

Handoff contract: task ID and project/domain namespace; objective and role; scope/constraints; relevant files and commit/diff; work performed; commands/results; evidence references; unresolved risks/assumptions; next action. Do not forward full transcripts by default.

Memory namespaces: platform, project, domain module, and task/run. Dating must not receive Exchange/Binance knowledge by default. Durable decisions need provenance, status, date, owner/source, rationale, and invalidation/supersession path. Secrets, credentials, personal data, and production data are excluded from general agent memory.

Preserve exact errors, identifiers, timestamps, stack frames, financial values, security evidence, failing assertions, and uncertainty. Never silently truncate; if critical evidence is missing, stop and request more context.

## 7. Experiment C — Read Less/input compression

A later independent test only. Use fixed logs, diffs, test output, and documentation. Verify preservation of exact errors, identifiers, timestamps, stack frames, financial values, security evidence, and reproducibility. Reject compression that hides evidence or changes conclusions.

## 8. Execution checklist

- [ ] R0 untouched and remains the higher-priority workstream.
- [ ] Official Caveman source and data/telemetry behavior reviewed.
- [ ] Disposable workspace and fixed commit recorded.
- [ ] Four task briefs frozen; review defects pre-registered.
- [ ] Usage instrumentation verified with a harmless run.
- [ ] Stage 1 eight runs completed and validity checked.
- [ ] Stage 2 eight repeat runs completed.
- [ ] Per-task and aggregate results analyzed.
- [ ] Adoption decision recorded; no automatic installation/rollout.

**Execution status: NOT STARTED.** This is a test protocol only. No plugin, skill, CLI, SDK, proxy, or optimizer has been installed or enabled.
