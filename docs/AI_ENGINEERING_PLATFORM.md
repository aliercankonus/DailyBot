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
