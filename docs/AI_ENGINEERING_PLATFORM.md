# AI Engineering Platform — Architecture Decision

**Status:** Approved direction / design only / implementation parked until R0 closes  
**Date:** 2026-12-07  
**First adopter:** DailyBot (Exchange domain)  
**Future adopters:** independent applications such as dating, e-commerce, and other SaaS products

## 1. Product boundary

The AI Engineering Platform is a standalone, domain-agnostic engineering platform for building and maintaining multiple software products with reusable AI-assisted engineering workflows.

DailyBot is not the platform. DailyBot is the first adopter and its Exchange domain module. Future applications must be able to use the same platform without inheriting Exchange or trading-specific context, dependencies, permissions, or business rules.

The platform is not a generic autonomous agent swarm. Prefer maintained, proven components and established patterns; implement only the integration and product-specific orchestration that is demonstrably missing.

## 2. Non-negotiable safety constraint

**Do not disturb the running DailyBot or the active R0 investigation.**

Until R0 is formally closed:
- No DailyBot production, VPS, container, trading engine, exchange adapter, database, strategy, risk, or deployment changes for this initiative.
- No new agent runtime, SDK, plugin, proxy, or global skill installation as part of this initiative.
- Architecture and migration documentation may be prepared on the existing non-production working branch.
- The separate platform repository is not created until the post-R0 implementation gate.

The existing owner-ordered reliability work remains ahead of this initiative.

## 3. Target architecture

The platform owns reusable engineering capabilities:

- **Agent orchestration:** task decomposition, delegation, handoffs, bounded retries, cancellation, and durable task state.
- **Agent roles and contracts:** manager, planner, implementer, test specialist, code reviewer, security reviewer, and independent finding verifier, selected according to task needs.
- **Context Engine:** scoped context assembly, progressive retrieval, context budgets, structured handoffs, summarization, and project-specific memory namespaces.
- **Workflow engine:** task lifecycle, dependencies, acceptance criteria, checkpoints, and resumability.
- **Quality system:** test evidence, review findings, verification, CI integration, and merge-readiness decision records.
- **Governance:** least-privilege tool access, explicit approvals, audit trail, secrets isolation, and default-deny sensitive capabilities.
- **Model/provider adapters:** interchangeable model/runtime integrations selected by measured quality, cost, reliability, and operational burden.
- **Observability and evaluation:** token accounting, latency, tool-call counts, task success, quality regressions, and cost attribution by project/task/agent.

Each application contributes an isolated domain module containing its domain knowledge, repository instructions, business rules, tests, integrations, and domain-specific agent capabilities.

## 4. Domain isolation

Target relationship:

- Platform core: reusable engineering infrastructure.
- Exchange module: DailyBot trading domain, Binance/Futures knowledge, strategy and execution code, risk/accounting rules.
- Dating module: future dating product's profiles, matching, messaging, privacy and safety domain.
- Other modules: independent domain-specific models, rules, integrations, and test suites.

The Context Engine must use explicit project and task namespaces. An agent working on Dating must not receive Exchange-specific context unless a task explicitly requires a cross-domain comparison. Shared platform instructions must not contain application-specific business logic.

Domain modules must not gain access to one another's secrets, production systems, or write capabilities by default.

## 5. Context and token-efficiency principles

Token reduction is subordinate to correctness, security, and engineering quality.

1. Load a small project/task manifest first; retrieve files and knowledge progressively.
2. Give each agent only the files, decisions, and evidence needed for its assigned role.
3. Pass structured handoffs (goal, scope, changed files, evidence, unresolved questions, next action) instead of full conversation transcripts.
4. Keep durable project decisions separate from transient task context.
5. Namespace memory by platform, project, domain, and task; define retention and invalidation rules.
6. Compress verbose logs, diffs, and test output only when critical evidence and error details are preserved.
7. Apply per-task and per-agent context/token budgets with escalation when a budget is exceeded.
8. Route models by task risk and capability; never use a cheaper model where it weakens required review or safety.
9. Measure input, cache creation, cache read, output, total processed tokens, model/tool calls, latency, and quality separately.
10. Evaluate Caveman and other optimizers through controlled A/B tests; do not assume vendor-reported savings transfer to our workloads.

## 6. Reuse-first technology selection

Before implementing orchestration, evaluate existing DailyBot agents and conventions plus maintained ready-made Claude Code plugins/skills and suitable agent runtimes.

Candidates already identified for evaluation include Anthropic Feature Development, Code Review, PR Review Toolkit, Security Guidance, and Superpowers. They are candidates only, not approved dependencies.

Compare Claude-native orchestration / Claude Agent SDK with OpenAI Agents SDK for TypeScript and other maintained options using a small isolated proof of concept. Score:
- task quality and repeatability;
- handoff and durable state support;
- tool permissions and isolation;
- traceability, retries, and failure recovery;
- model/provider flexibility;
- total token use and actual cost;
- maintenance, licensing, compatibility, and operational complexity.

Select the simplest proven combination. Avoid duplicating capabilities already provided by existing agents or selected plugins.

## 7. DailyBot migration strategy

Migration is post-R0 and incremental. Do not move the trading application wholesale.

1. Inventory existing DailyBot agent files, skills, hooks, repo instructions, CI and review conventions.
2. Classify each asset as platform-reusable, Exchange-specific, obsolete, or requiring an adapter.
3. Extract only generic engineering workflows and contracts into the platform.
4. Preserve Exchange-specific strategy, exchange, market-data, execution, accounting, risk, database, and operational code in DailyBot's Exchange module.
5. Integrate DailyBot as the first platform adopter through explicit adapters; keep its production runtime independent.
6. Run parity checks: same task inputs, tests, review expectations, and auditable outcomes before/after integration.
7. Keep a rollback path to the existing DailyBot engineering workflow until the platform integration is proven.

The platform must not become a runtime dependency of the live trading bot merely because it manages development work.

## 8. Authority model

- The AI Engineering Manager makes the final technical merge-readiness decision, subject to repository protections and mandatory CI.
- Merge permission, if ever enabled, is separate from deployment permission.
- Only the human owner may explicitly authorize each deployment.
- Only the human owner may authorize real-money trading, capital allocation, risk-limit changes, exchange permission changes, or real-money orders.
- Agents and CI receive no production or real-money credentials by default.
- No merge, test pass, previous approval, or roadmap entry implies deployment or real-money authorization.

## 9. Delivery gates

**Gate 0 — Current:** R0 and the owner-ordered DailyBot reliability work. This initiative is design-only.

**Gate 1 — Platform foundation:** after R0 closure and required reliability work, create a separate platform repository and run a non-production pilot. No production integration.

**Gate 2 — Exchange adopter:** migrate/reuse DailyBot engineering workflows behind adapters; prove parity and rollback.

**Gate 3 — Independent domain validation:** implement a second, unrelated application module (for example Dating) to prove domain isolation and reusability.

**Gate 4 — Broader adoption:** only after quality, security, context efficiency, operational reliability, and governance gates pass.

## 10. Definition of done for the platform foundation

- A new application can be onboarded using a documented module contract without copying the platform core.
- Project/domain context is isolated and demonstrably does not leak across modules.
- Tasks are resumable and handoffs are structured and auditable.
- Agent tool access is least-privilege and sensitive capabilities fail closed.
- Tests, review findings, verification, and merge-readiness decisions have durable evidence.
- Token and cost metrics are measured end-to-end, not inferred from shorter outputs.
- A failed agent, tool, model call, or workflow can stop/retry safely without unintended side effects.
- DailyBot can continue using its existing workflow if platform integration is rolled back.

**Current implementation status:** none. No platform repository, runtime, SDK, plugin, or new agent has been created or installed by this decision.


## 11. Context Engine — initial implementation decisions

These are the initial platform design decisions. Tune numerical budgets only after collecting real workload measurements.

### 11.1 Context assembly order

Every task starts with the smallest useful context and expands only when evidence requires it:

1. **Platform bootstrap:** global engineering rules, security boundaries, agent/tool contract, and the task's context budget.
2. **Project manifest:** project identity, stack, module/domain, current branch/commit, key entry points, test commands, and links to canonical project instructions.
3. **Task brief:** objective, explicit scope, acceptance criteria, constraints, relevant prior decisions, and expected output.
4. **Targeted retrieval:** only the files, symbols, tests, docs, and history relevant to the task. Prefer symbol/section/range retrieval over reading entire large files.
5. **Evidence expansion:** fetch additional context only when the current evidence is insufficient; record why it was needed.
6. **Structured handoff:** pass a compact, typed result to the next agent instead of forwarding the entire conversation.

Do not preload the whole repository, all project history, or every agent definition into every task.

### 11.2 Context namespaces and memory

Use separate namespaces for:
- platform-wide rules and reusable engineering knowledge;
- each project;
- each domain module within a project;
- each task/run and its temporary evidence.

Project/domain memory is opt-in to a task through retrieval, not automatically appended wholesale. Dating tasks must not receive Exchange/Binance/trading knowledge by default. Secrets, credentials, personal data, and production data are not eligible for general agent memory.

Store durable decisions with status, date, owner/source, rationale, scope, and supersession links. Keep transient logs, raw tool output, and task scratch data out of durable memory unless explicitly justified. Every memory item needs provenance and an invalidation/update path; stale or conflicting memory must be surfaced, not silently preferred.

### 11.3 Structured handoff contract

Agent-to-agent handoffs should contain only:
- task ID and project/domain namespace;
- objective and assigned role;
- scope and constraints;
- relevant files/symbols and exact commit/diff reference;
- work performed;
- test/review commands and observed results;
- evidence references;
- unresolved questions, risks, and assumptions;
- recommended next action.

Do not copy the full transcript by default. Preserve exact error messages, failing assertions, security evidence, financial calculations, and other details needed to reproduce or verify a finding.

### 11.4 Retrieval and output rules

- Search before broad file reads; use exact file/line/symbol reads when known.
- Prefer concise summaries with links/references to source evidence.
- For logs, filter by time window, component, correlation/task ID, and severity before summarizing.
- For diffs, inspect changed files first; expand to surrounding code and callers only as needed.
- Never summarize away numeric values, timestamps, identifiers, stack frames, or evidence that affects correctness.
- Keep final responses short when appropriate, but do not suppress caveats, test failures, uncertainty, or required explanations.
- Use progressive disclosure: summary first, details and raw evidence available on demand.

### 11.5 Agent count and model selection

- Do not spawn a multi-agent team by default. The Engineering Manager chooses the minimum number of agents required.
- Use one agent for bounded independent tasks; add specialist reviewers for high-risk changes or when review independence materially improves quality.
- Parallelize only genuinely independent work. Parallel agents must have disjoint write scopes or isolated worktrees.
- Measure whether subagents reduce total end-to-end context/cost; they can increase token use through duplicated context and coordination.
- Select model capability by task risk. Cheap/small models may summarize, classify, or perform bounded mechanical work; high-impact implementation, financial logic, security, and final review require an appropriately capable model and independent evidence.
- Never let model routing bypass required human approval or quality gates.

### 11.6 Context budgets and escalation

Start with per-task budgets as configurable policy, not arbitrary fixed token numbers. Establish baseline distributions by task type (bug fix, review, test development, research). Then set budgets using observed median and upper-percentile consumption.

When a budget is approached, the agent must:
1. stop loading unrelated context;
2. summarize completed work and evidence in the handoff contract;
3. retrieve only the next required information;
4. request a larger budget or human decision if correctness requires it.

Do not truncate context silently. Security, accounting, trading, and data-integrity work must fail closed rather than omit required evidence to meet a token target.

## 12. Caveman and context-optimization decisions

### 12.1 Caveman scope

- Treat the current official Caveman `/caveman` skill as an optional output-style optimization candidate. Do not assume a separate official "Caveman Lite" mode exists.
- Start with the skill-only approach in an isolated, disposable workspace. No global installation and no full CLI.
- The initial pilot excludes `/ultracave`, `/megacave`, proxy, managed gateway/cloud routing, auto model routing, and Read Less. These introduce additional variables and/or data-handling considerations.
- Keep code, commands, errors, diffs, financial figures, identifiers, and evidence verbatim. Concision must not change code or technical meaning.
- Review telemetry and data-handling settings before installing/running any component. Do not send private repository content to an external optimizer or gateway without an explicit security review and owner approval.

### 12.2 Controlled A/B pilot

Compare:
- **A (control):** current Claude Code setup and existing DailyBot instructions.
- **B (treatment):** identical setup plus the official `/caveman` skill.

Use four representative task types: simple bug fix, code review, test development, and technical research. Run each task in both modes, initially once (8 runs) to validate instrumentation, then repeat once (16 runs total). Use the same model, effort, task prompt, starting commit, tool permissions, commands, and isolated workspace conditions. Alternate run order to reduce order effects.

Record for each run:
- input tokens;
- cache-creation input tokens;
- cache-read input tokens;
- output tokens;
- processed-token volume (sum of the four categories, reported as a workload metric—not subscription quota or direct monetary cost);
- model calls, tool calls, wall-clock time, and actual cost where available;
- test outcome, review findings/false positives, research source quality, and a 0–5 quality score.

### 12.3 Acceptance and rejection

Adopt Caveman only for task types where measured results justify it:
- target at least 5% median reduction in processed-token volume across the pilot;
- no Critical/High finding missed;
- no regression in code correctness, test validity, security, source quality, or preservation of uncertainty;
- no silent loss of evidence or material increase in failure/rework.

A shorter output alone is not success. If Caveman is neutral or net-negative, do not force adoption. It may be accepted for one task class and rejected for another. Vendor benchmarks are hypotheses, not DailyBot evidence.

### 12.4 Separate input-compression experiment

Only after the skill-only A/B pilot is complete, consider a separate Read Less/input-compression experiment. Do not combine it with Caveman in the first experiment. Use fixed, representative logs, diffs, test output, and documentation; compare original versus compressed context for token reduction and preservation of critical facts, errors, identifiers, and reproducibility. Reject any compression that hides evidence or changes technical conclusions.

### 12.5 Broader optimization order

Prioritize structural context savings before stylistic output savings:
1. task-scoped retrieval and small project manifests;
2. structured handoffs instead of transcript forwarding;
3. project/domain memory namespaces with provenance and invalidation;
4. log/diff/test-output filtering with evidence preservation;
5. minimum necessary agent count and measured parallelism;
6. model routing based on risk and quality;
7. optional output-style skill such as Caveman;
8. separately validated input compression.

**Current status:** decisions recorded; no Caveman skill, CLI, proxy, plugin, SDK, or model router installed or enabled. The isolated pilot is planned and must not modify the active DailyBot/R0 environment.


## 13. Research backlog — context, memory, skills, and caching (2026-12-07)

**Status:** research candidates and hypotheses only. Star counts and popularity are discovery signals, not evidence of suitability. No candidate below is an approved dependency or installed component. Re-check current maintenance, release activity, license, security posture, compatibility, and exact repository metrics before the POC.

### 13.1 Candidate projects to evaluate

| Candidate | Intended evaluation | Initial disposition |
|---|---|---|
| [Context Mode](https://github.com/mksglu/context-mode) | Externalize verbose tool output; local searchable storage; return concise evidence references | Highest-priority context POC |
| [Claude-Mem](https://github.com/thedotmack/claude-mem) | Cross-session observations, retrieval, memory lifecycle and provenance | High-priority memory POC; security/data-flow review first |
| [Agent Skills for Context Engineering](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering) | Context compression, optimization, memory, evaluation and multi-agent patterns | Architecture/reference material; test selected methods |
| [Continuous-Claude-v3](https://github.com/parcadei/Continuous-Claude-v3) | Continuity ledger, handoff and isolated agent context | Handoff/continuity reference |
| [Matt Pocock Skills](https://github.com/mattpocock/skills) | Spec-first work, task graphs, delegation, TDD, review and handoff | Engineering workflow benchmark |
| [Superpowers](https://github.com/obra/superpowers) | Brainstorming, planning, subagent-driven development and TDD discipline | Engineering workflow benchmark |
| [Addy Osmani Agent Skills](https://github.com/addyosmani/agent-skills) | End-to-end SDLC, source-driven work, verification, security and ADR workflows | SDLC/workflow benchmark |
| Anthropic official Claude Code plugins | Feature Development, Code Review, PR Review Toolkit, Security Guidance and setup recommendations | Reuse candidates; inspect overlap with existing DailyBot agents |

Popularity observations from the research snapshot are approximate and time-sensitive: Matt Pocock Skills (~340K), Superpowers (~334K), Addy Osmani Agent Skills (~123K), Claude-Mem (~122K), Context Engineering collection (~18.5K), and Continuous-Claude-v3 (~3.9K). These are not verified live counts and must be refreshed before selection. Do not rank tools solely by stars.

### 13.2 Keep four context mechanisms distinct

1. **Prompt caching:** reuses stable prompt prefixes to reduce repeated processing/cost/latency where the provider supports it. It does not shrink the active context window.
2. **Context compression:** summarizes or compacts conversation/task state. It must preserve decision-critical facts and evidence.
3. **Persistent memory:** stores durable, provenance-bearing project knowledge for retrieval across sessions. It needs namespacing, invalidation, supersession, retention, and privacy controls.
4. **Tool-output externalization:** stores large logs, test output, diffs, and structured data outside the model's active context and exposes searchable excerpts/references.

These are complementary capabilities, not interchangeable product labels. Prompt-cache economics and subscription quota usage must be reported separately. API token metrics must not be presented as a direct proxy for Claude Code or ChatGPT subscription limits.

### 13.3 Proposed Context Engine decomposition

- **Live Context Manager:** assembles the smallest sufficient context for the current task/agent.
- **Context Store:** stores verbose tool output and artifacts with stable IDs, provenance, access controls, and search.
- **Persistent Project Memory:** stores durable decisions, facts, lessons, and supersession relationships in isolated project/domain namespaces.
- **Context Optimizer:** chooses retrieval, compression, cache-friendly prompt layout, and model/context strategy based on task risk and measured results.

This is a target decomposition to validate, not a commitment to four separate services or databases. Prefer a simple implementation until measurements justify additional components.

### 13.4 Research and experiment sequence

**E1 — Tool-output externalization (Context Mode candidate)**
- Compare baseline tool output against externalized/searchable output on large test logs, lint output, JSON, GitHub issue/PR lists, and debugging logs.
- Measure input tokens, output retained, retrieval accuracy, critical-evidence recall, repeated reads, latency, and task success.
- Verify local storage, sandboxing, data retention, telemetry, and license. Treat vendor-published compression percentages as hypotheses, not our results.

**E2 — Long-session compression**
- Compare native Claude Code compaction, anchored iterative summaries, and structured ledger + handoff.
- After each compaction, test recall of exact changed files, commit references, decisions/rationale, failing tests/error strings, unresolved risks, and next actions.
- Preserve exact identifiers, timestamps, numeric/financial values, security evidence, errors, and uncertainty. Any loss of critical evidence is a hard failure.

**E3 — Persistent memory**
- Compare no memory, Claude-Mem, and a project-scoped memory prototype/reference design using SQLite FTS5 and optional semantic retrieval.
- Test cross-session recall, provenance, stale-memory invalidation, superseded decisions, conflicting facts, project/domain isolation, secret filtering, and deletion/retention behavior.
- Inspect all network/API/telemetry flows before any use with private repository content. Use synthetic data for initial tests.

**E4 — Engineering workflow skills**
- Compare current DailyBot agents/workflows with selected workflows from Matt Pocock Skills, Superpowers, and Addy Osmani Agent Skills.
- Use identical tasks for spec/plan, bug fix, test authoring, code review, security review, and technical research.
- Score correctness, seeded-defect recall, false positives, test quality, rework, duplicate agent effort, handoff completeness, total token use, and elapsed time.
- Reuse individual proven patterns; do not install overlapping full systems wholesale.

**E5 — Prompt caching**
- Where a supported API/runtime exposes reliable counters, compare uncached requests with stable-prefix caching and applicable TTLs.
- Record cache writes, cache reads, uncached input, output, latency, and actual API cost separately.
- Keep provider-specific prompt caching separate from context compression and subscription quota claims.

### 13.5 Common experiment controls and acceptance

- Use an isolated, non-production workspace and synthetic or sanitized fixtures. Do not run these experiments in the active R0/VPS environment.
- Hold model/version, reasoning effort, task prompt, starting commit, tool permissions, and environment constant within each A/B comparison.
- Use a first instrumentation/sanity run, then repeat representative tasks. Record versions, configuration, raw measurements, and scoring rationale.
- Score task-specific quality, not just output brevity: deterministic tests and regression checks for code; seeded defect recall and false-positive rate for review; source traceability and uncertainty for research; exact-fact recall for compression/memory.
- Initial target: at least 5% median end-to-end processed-token reduction for a candidate to justify adoption, with no Critical/High finding missed and no regression in correctness, security, test validity, source fidelity, or evidence preservation. Treat this as a screening threshold, not an automatic approval.
- A candidate may be adopted for selected task classes and rejected for others. If it increases total agent-chain tokens, rework, or risk, reject it even if individual outputs are shorter.
- Record measured outcomes and decisions in ADRs. Keep vendor benchmarks clearly labeled as vendor-reported.

### 13.6 Security and adoption constraints

- No global skill/plugin/CLI installation during research.
- No proxy, managed gateway, external cloud routing, or third-party transcript forwarding without a separate data-flow and security review and explicit owner approval.
- No production secrets, credentials, personal data, or live trading data in memory or experiment fixtures.
- Confirm license terms and maintenance status before adoption; popularity does not replace due diligence.
- R0 and owner-ordered reliability work remain the gating priority. This research backlog does not authorize implementation, installation, production integration, deployment, or trading changes.

**Current status:** candidates catalogued; experiments not yet executed; no new dependencies installed or selected.
