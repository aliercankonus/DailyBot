# AI Engineering Platform — Architecture Decision

**Status:** Approved direction / design only / implementation parked until R0 closes. Design FROZEN until Stage 0 closes (owner, 2026-12-07): no new sections, only fixes of errors and contradictions.  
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
- **Research & Learning Engine:** domain-neutral question framing, evidence provenance, pre-registered experiments, independent evaluation, reusable learning records, and governed feedback loops.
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

### Three-layer reuse-first discovery architecture (bounded design clarification, 2026-12-07)

This subsection records the owner's explicit request to make the existing reuse-first rule operational. It is a scoped clarification within the existing reuse-first section, not a general unfreeze of the platform design. Stage 0 protections and the no-install/no-runtime-change restrictions remain in force.

1. **Discovery Engine:** translate a project goal into domain-specific capability searches; inspect the current repository, prior and failed research, installed/approved capabilities, curated skill catalogs, source repositories, products, libraries, MCP servers, APIs, templates, design systems, official documentation, and established workflows. Deduplicate candidates and record search scope/date. Do not equate stars, ranking, or catalog inclusion with quality.
2. **Evaluation Engine:** compare candidates against acceptance criteria using functional fit, independent evidence, maintenance, documentation/tests, compatibility, license and attribution, security/dependencies/permissions, total cost, operational burden, and domain isolation. Return one of reuse-as-is, adapt, build-with-justification, defer, or reject. A recommendation is not installation or execution approval.
3. **Knowledge Repository:** preserve canonical repository/product/documentation URLs, exact skill/component paths, inspected version or commit SHA, license, inspection date, maintenance/security findings, use cases, limitations, score/rationale, decision, rejected alternatives, local adaptations, and revalidation date. Keep upstream material distinct from our own notes and changes.

The workflow is domain-neutral, not code-only. Examples include YouTube/video production (research, script, storyboard, voice, editing, motion, captions, render, publishing), websites/UI/UX (research, information architecture, design systems, components, accessibility, responsive behavior, performance), and motion/3D/creative tooling. Search the full production chain and consider working products/libraries/templates as well as agent skills.

### Evidence & Research Quality Framework

The three discovery layers are governed by a shared evidence-quality framework. This is a cross-cutting quality system, not a fourth discovery layer and not a claim that research can be made infallible.

**Research roles**
- **Product Owner Analyst (lead synthesizer):** frames the decision, decomposes questions, sets acceptance criteria, coordinates discovery, maintains the claim ledger, reconciles findings, and presents recommendations. It is not its own independent verifier.
- **Domain Researcher(s):** investigate separate evidence streams or candidate classes (e.g. primary specifications, independent studies, actual user/operational evidence, market alternatives).
- **Adversarial Researcher:** explicitly seeks disconfirming evidence, failed cases, overlooked alternatives, contradictory sources, hidden costs, and assumptions that would invalidate the preferred option.
- **Independent Verifier:** receives material claims and evidence references, then checks source existence, exact support, freshness, scope, versions, methodology, units, sample sizes, conflicts of interest, and contradictions. It can mark claims unsupported or unresolved; it does not approve product decisions.
- Use the smallest effective team. Multiple agents reading the same sources or sharing the same mistaken premise do not constitute independent corroboration. For high-impact claims, use genuinely distinct sources, methods, or data where practical.

**Claim-level Evidence Ledger**
Each material claim must have a durable record with:
- Unique claim ID and exact claim wording.
- Claim type: FACT, INFERENCE, HYPOTHESIS, or UNKNOWN.
- Source URL, publisher/author, exact section/page/line or data location where available, publication/update date, and access date.
- Source class and why it is appropriate for this claim.
- Supporting evidence excerpt or concise paraphrase, scope, assumptions, and limitations.
- Corroborating and contradicting sources.
- Verification status: VERIFIED, PARTIALLY_VERIFIED, DISPUTED, UNVERIFIED, or STALE.
- Confidence rationale and unresolved questions; do not emit numeric confidence unless calibrated against a known evaluation set.

A bibliography without claim-to-source mapping is insufficient. Every material factual claim in a decision brief must be traceable to evidence. Preserve provenance and distinguish what the source says from our inference.

**Source evaluation**
- Use a domain-specific hierarchy, not a universal ranking. Prefer primary sources for facts controlled by the source owner (official specifications, API docs, laws, original research, source datasets).
- For performance, effectiveness, safety, and comparative superiority claims, seek independent replication, peer-reviewed evidence, reproducible benchmarks, and real-world observations. Vendor documentation proves documented features, not that a product is best or performs as advertised.
- Treat blogs, social posts, SEO pages, popularity, stars, catalog rankings, and other model outputs as discovery leads unless independently corroborated.
- Check recency, version, scope, sample size, methodology, selection bias, incentives/conflicts, and whether the evidence applies to our use case.
- Official documentation does not by itself prove actual production/exchange behavior; use observed records and controlled tests when the claim concerns runtime behavior.

**Adversarial and independent verification**
- Material decisions require an explicit counter-evidence search: why might the recommendation be wrong, what alternatives were missed, what failed in practice, and which assumptions would reverse the conclusion?
- The verifier checks the claim itself against the cited source, not merely whether a plausible URL exists. It checks contradictory evidence and flags overstatement, stale sources, unsupported extrapolation, and missing limitations.
- Keep source verification separate from empirical validation. A correctly cited claim may still be false in the target environment; use experiments, measurements, or operational records where appropriate.
- Never resolve a material contradiction by averaging opinions. Record the disagreement, narrow the claim, lower its status, run a test, or defer the decision.

**Decision gate and stopping rule**
Research may be marked decision-ready only when material claims have appropriate support, meaningful alternatives and counterevidence have been examined, critical unknowns are disclosed, and further search is no longer yielding decision-relevant evidence. This is a documented stopping judgment, not a guarantee of truth.
- VERIFIED: the source directly supports the exact claim within the stated scope and date/version.
- PARTIALLY_VERIFIED: some but not all of the claim is supported; narrow or qualify it.
- DISPUTED: credible evidence conflicts; preserve both sides and do not present consensus as settled.
- UNVERIFIED: evidence is missing, inaccessible, indirect, or inadequate.
- STALE: evidence may no longer apply because the source, version, product, law, market, or context changed.
Critical unresolved claims block a decision-ready recommendation or require explicit owner acceptance of the residual uncertainty. The PO Analyst cannot waive this gate.

**Knowledge freshness and correction**
- Store research snapshots and decision history rather than silently overwriting old conclusions.
- Re-open a decision when material new evidence appears, a cited source/version changes, assumptions are invalidated, or the target context changes.
- Record what changed, which claims are affected, whether the recommendation changes, and who approved the new decision.
- For high-impact or fast-changing topics, define a review/expiry date and revalidation trigger. Do not imply continuous monitoring unless a real monitoring workflow exists.

**Quality measurement**
Evaluate the research workflow on known-answer and historical tasks, not self-reported confidence alone. Track claim verification rate, source coverage, contradiction detection, missed-alternative rate, false-confidence rate, freshness, reproducibility, and decision quality against later evidence. Include seeded unsupported claims and misleading sources in test sets. Establish baselines before setting numeric targets.

Initial discovery entry points are candidates only and must be inspected at the time of use: [skills.sh](https://skills.sh/) and [vercel-labs/skills](https://github.com/vercel-labs/skills) for skill discovery; [ella-wang-opus/awesome-video-skills](https://github.com/ella-wang-opus/awesome-video-skills) for video-oriented skills; [arenagroove/awesome-creative-dev-tools](https://github.com/arenagroove/awesome-creative-dev-tools) for creative tools; [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills), [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), [pbakaus/impeccable](https://github.com/pbakaus/impeccable), and [anthropics/skills](https://github.com/anthropics/skills) for frontend/design-oriented discovery. These links are seed sources, not endorsed or approved dependencies; validate repository identity, activity, version, license, and security before adoption.

The canonical operating playbook and domain seed catalog are in `docs/research/REUSE_FIRST_DISCOVERY.md`. This remains documentation/research planning only until Stage 0 closes. No skill/plugin/SDK/MCP installation, global configuration change, platform service, production access, or external side effect is authorized here.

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

Defined only in `CLAUDE.md` → Authority (single source). Summary: the AI Engineering Manager reviews and recommends merges; `main` merge, deploy, VPS change, strategy activation, risk-limit change and real-money use each need the owner's separate explicit approval. Agents and CI receive no production or real-money credentials by default.

## Controlled Infrastructure Operations

**Decision:** the platform provides a provider-neutral infrastructure operations capability. It must not be designed as a Hostinger-only system or assume every project uses the same hosting provider, deployment model, operating system, or runtime.

### Provider-neutral core and project-specific adapters

- **Shared platform core:** task planning, typed operation contracts, approval workflow, policy evaluation, audit records, secret redaction, precondition checks, result verification, and rollback orchestration.
- **Project infrastructure profile:** each project declares its own environments, hosting/provider targets, deployment model, allowed operation classes, required approvals, and operational constraints. Profiles are isolated by project and environment.
- **Provider adapters:** implement provider-specific APIs and execution mechanisms behind stable capability interfaces. Examples may include a Hostinger VPS adapter using a restricted host-side runner, or a different cloud/container/platform adapter for another project.
- **No provider inheritance:** DailyBot's Hostinger choice does not become a platform default or a requirement for future projects. A Dating project may choose another provider or managed service; it receives only its own profile, adapter, secrets, and permissions.
- **No forced common denominator:** expose only capabilities supported by the selected provider/target. Unsupported operations must be reported as unavailable, not simulated or silently mapped to unsafe shell commands.

### Operating model

- **Control plane:** Engineering Manager plans the task, assigns DevOps/Security/QA/Recovery specialists as needed, and assembles the proposed change, evidence, risk, and rollback plan.
- **Execution layer:** a separately secured, narrowly scoped adapter/runner accepts authenticated, typed, allow-listed operations for the selected project and environment. It validates arguments and target identity, records an immutable audit event, and returns command output and resulting state.
- **Human approval:** the owner approves each sensitive production action. Approval is bound to the exact project, provider, target, artifact/commit, operation, parameters, and planned time/window; it cannot be reused as blanket permission for later actions.
- **Runtime isolation:** infrastructure automation is not a runtime dependency of the application it manages. In particular, the execution layer must not become a dependency of DailyBot's live trading engine.

### Capability tiers

1. **Read-only inspection:** service/health status, resource usage, deployment inventory, bounded logs, redacted configuration metadata, and backup status — only where the provider adapter supports them. Initial automated pilot is read-only and starts only after Stage 0 is complete and the real backup/restore gate has passed. Owner-approved in-session report and log reads performed today are not part of this pilot and may continue. Masking/redaction applies at read time, including logs.
2. **Non-production preparation:** build artifacts, validate deployment manifests/configuration, run tests and smoke checks in isolated environments, and prepare deployment/rollback plans. No production mutation.
3. **Owner-approved production operations:** deploy, restart, restore, modify production configuration, or change network/access/security settings only after a separate explicit owner approval for that exact action and target. Restore additionally requires a verified backup and an approved recovery procedure.
4. **Prohibited autonomous capabilities:** real-money orders, strategy activation, risk-limit/capital changes, exchange permission changes, unrestricted shell/root access, and unreviewed destructive operations. These remain outside agent authority.

### Security and reliability requirements

- No standing root shell or unrestricted SSH credential is exposed to agents. Prefer provider-native scoped identities or a dedicated low-privilege host-side runner, narrowly scoped operation allowlists, short-lived credentials, and target-side validation.
- Separate read-only and mutating capabilities; default-deny unknown operations, paths, flags, targets, projects, and environments.
- Never pass secrets into model context, logs, handoffs, or audit summaries. Redact environment values and sensitive command output.
- Require idempotency where possible, precondition checks, timeouts, bounded retries, rate limits, and explicit handling of partial/unknown outcomes.
- Before a mutation, capture relevant state and verify backup/rollback readiness. Afterward, run health checks and compare expected versus observed state.
- A failed or ambiguous operation stops and escalates; do not claim success based only on command submission.
- Preserve an audit record of requester, approver, project/provider/target, exact operation/arguments, artifact digest, timestamps, output/evidence references, and final verification.
- Independent security review and failure-injection tests are required before enabling any mutating production capability.

### DailyBot Hostinger adapter — first version

- **Operation set (derived from operations actually used, nothing more):** list projects, project/container status, bounded logs, backup status, deploy by image tag, restart. Any other operation is reported as unsupported; none is added speculatively.
- **Secret-safe deploy:** env values stay on the VPS in a protected env file or in a provider-side secret mechanism. The compose file only references that source. The adapter changes only the image tag and never reads, receives or sends secret values; they never enter model context, logs, handoffs or audit summaries.
- **No unsafe fallback:** if the Hostinger API cannot perform the deploy safely in this way, the adapter rejects the operation. It must not fall back to sending a full compose that contains secrets.
- **Read-time masking:** logs and status output are redacted when read, before they reach the model or any record.
- **Current gap (recorded, not yet fixed):** today's manual deploy method re-sends the full compose with env values via `vps_docker_create`, so secrets pass through the session. The adapter exists to remove this; until then each such deploy stays a separate owner-approved action.

### Provider-adapter rollout

1. After Stage 0 is complete and the real backup/restore gate has passed, define the infrastructure profile contract and provider capability interface; do not begin with a universal shell executor.
2. Implement the first narrow adapter for DailyBot's existing Hostinger VPS, beginning with read-only inspection. Do not alter R0, DailyBot, services, or configuration during the initial pilot.
3. Validate identity, least privilege, secret redaction, audit completeness, operation allowlists, project/environment isolation, and failure handling using synthetic tests.
4. Exercise build/deploy/rollback workflows only in an isolated non-production target supported by the adapter.
5. Review the real backup/restore gate and obtain separate owner approval before any production restore or deployment trial.
6. Add another provider adapter only when a second project has an approved infrastructure profile and a demonstrated need. Do not prebuild adapters for hypothetical providers.

**Status:** architecture decision only. No runner, provider integration, SSH/API credential, service, firewall rule, VPS agent, or deployment automation is authorized or implemented by this entry. Hostinger is the first DailyBot-specific target, not a platform-wide hosting standard. This capability does not change the owner authority defined in `CLAUDE.md` → Authority.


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

The 8-pair pilot is a screening step only; it cannot statistically confirm a >=5% saving. No permanent adoption without a larger, repeated sample.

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


## 14. Multi-Agent System — first-class platform architecture

**Decision:** multi-agent engineering is a core platform capability and a primary architectural concern from the beginning. It is not defined as "spawn many agents" and is not measured by agent count. The target is a coordinated, auditable team of specialist agents that produces demonstrably better engineering outcomes than a single-agent or manual baseline at an acceptable total cost and latency.

### 14.1 Core control plane

The platform must provide a durable orchestration/control plane with:
- **Engineering Manager / Orchestrator:** owns task decomposition, dependency graph, agent assignment, sequencing, checkpoints, escalation, evidence consolidation, and technical merge-readiness recommendation/decision.
- **Planner / Architect:** turns approved goals into bounded work packages, architecture decisions, interfaces, risks, and acceptance criteria.
- **Domain specialist:** supplies project-specific expertise through an isolated domain module; for the flagship Exchange application this includes quantitative research, market data, trading strategy, portfolio, risk, execution, and accounting expertise.
- **Implementer:** owns a bounded implementation scope and produces a diff plus reproducible evidence.
- **Test & Validation specialist:** designs and runs deterministic tests, integration tests, replay, simulation, and regression checks.
- **Independent Reviewer:** reviews implementation without relying solely on the implementer's narrative; inspects source and tests.
- **Security / Risk reviewer:** assesses permissions, data flows, attack surface, financial/control risks, and fail-safe behavior.
- **Finding Verifier:** independently reproduces material findings and classifies them as confirmed, rejected, or unresolved.
- **Research agent:** gathers source-backed evidence and distinguishes verified facts, hypotheses, and unknowns.

Roles are logical contracts, not necessarily separate persistent agents or separate models. The orchestrator may combine roles for low-risk work and must separate implementation from verification when independence materially reduces risk.

### 14.2 Orchestration lifecycle

Every non-trivial task follows a traceable lifecycle:
1. Intake: normalize goal, owner authorization, scope, constraints, and expected artifact.
2. Decomposition: create a dependency-aware task DAG with explicit acceptance criteria and risk classification.
3. Assignment: choose the minimum effective specialist set; provide each agent only its task-scoped context and permissions.
4. Execution: parallelize only independent tasks; serialize shared-state or dependent work; isolate write scopes/worktrees.
5. Integration: reconcile interfaces and changes; detect conflicting assumptions, duplicate work, and incompatible outputs.
6. Verification: run tests and independent review; reproduce Critical/High findings; do not treat agent consensus as proof.
7. Decision: Engineering Manager records evidence-based disposition, residual risk, and merge readiness.
8. Handoff/continuity: persist structured state so work can resume after context reset or session interruption.
9. Learning: record task outcome, defects escaped/caught, rework, latency, cost, and workflow improvements without leaking domain data across projects.

### 14.3 Coordination and correctness rules

- Every task has one accountable owner agent (normally Engineering Manager) and explicit write ownership.
- Agents must not concurrently edit the same file or shared mutable resource unless using a controlled integration strategy.
- Agent-to-agent communication uses versioned structured handoff contracts, not unbounded transcript forwarding.
- The orchestrator tracks task status, dependencies, blockers, retries, deadlines, and evidence references in durable state.
- Agents must declare assumptions, uncertainty, source provenance, and unresolved questions.
- Conflicting findings are not averaged away: preserve both, request targeted verification, and escalate if unresolved.
- Independent review must inspect code/data/evidence directly; it must not merely endorse another agent's summary.
- Retry loops are bounded and idempotent where possible. Repeated failure triggers escalation, not infinite autonomous attempts.
- High-risk domains (financial calculations, trading risk/execution, security, migrations, data integrity) require independent verification and fail-closed behavior.
- Agent count, model selection, and parallelism are optimized against end-to-end quality, cost, latency, and rework—not output speed alone.

### 14.4 Agent capability and permission model

Use capability-based, least-privilege access:
- Research agents: read-only sources and scoped project documents.
- Planning agents: task/ADR/workflow write access, no production actions.
- Implementers: isolated branch/worktree and bounded repository write access.
- Test agents: safe test environments and synthetic fixtures; no production credentials.
- Review/verifier agents: read-only access to the relevant diff, source, and evidence.
- Deployment and real-money trading capabilities: unavailable to all agents by default and require explicit owner-controlled authorization outside ordinary engineering workflow.

No agent may autonomously change exchange permissions, production configuration, risk limits, capital allocation, strategy activation, or live execution state. An agent's successful test, review, merge, or previous authorization does not imply permission for a subsequent sensitive action.

### 14.5 Multi-agent evaluation scorecard

Benchmark representative tasks against a single-agent/manual baseline and record by task class:
- correctness and task completion rate;
- seeded-defect detection and Critical/High finding recall;
- false-positive rate and finding reproducibility;
- test quality, regression escapes, and rework;
- handoff completeness and successful resume after interruption;
- duplicated work and coordination overhead;
- total input/cache/output tokens and actual cost where available;
- wall-clock latency and tool/model call counts;
- security boundary violations and unintended side effects.

Adopt an orchestration pattern only when it improves task quality/reliability or materially reduces time/cost without unacceptable regressions. Do not optimize token count at the expense of correctness. A multi-agent design that costs more but materially improves safety on high-risk work may be justified; the trade-off must be explicit and measured.

### 14.6 Initial implementation strategy

- Start with a small, well-defined set of logical roles and a durable task/handoff contract.
- Reuse and benchmark existing DailyBot agents, maintained skills/plugins, and established orchestration frameworks before building custom infrastructure.
- Select runtime/SDK only after an isolated proof of concept covering state, handoffs, tool isolation, retries, traceability, evaluation, and operational burden.
- Build missing orchestration/control-plane capabilities incrementally; avoid a large autonomous swarm or premature microservice decomposition.
- Keep the platform development agents separate from the trading runtime. The trading bot must remain operational if the engineering platform is unavailable.
- The active R0 and owner-ordered reliability work remain ahead of implementation. This section records architecture direction only; it does not authorize installs, code changes, VPS/production access, deployment, or trading.

## 15. Flagship application — Quantitative Trading Platform

The first product built on the platform is a research-driven, risk-first quantitative trading system. The objective is not to promise maximum profit or zero losses. It is to preserve capital, quantify uncertainty, constrain exposure, and seek durable positive risk-adjusted returns after realistic costs.

### 15.1 Trading platform domains

- **Market & Data Intelligence:** exchange adapters, canonical market data, data-quality/finality checks, event and funding/open-interest inputs, lineage, and replayable datasets.
- **Research Factory:** hypothesis registry, feature engineering, strategy experiments, realistic backtests, walk-forward/OOS validation, robustness, Monte Carlo, stress tests, and reproducibility.
- **Strategy Portfolio:** independently evaluated strategy candidates, regime classification, allocation, correlation/diversification analysis, and degradation monitoring.
- **Independent Risk Engine:** pre-trade and continuous post-trade risk controls; position sizing; total open risk; notional/leverage; concentration/correlation; liquidity/slippage; liquidation distance; drawdown; exchange filters; operational health; and kill switches. It has veto authority over every strategy.
- **Execution Engine:** order lifecycle, idempotency, slippage/latency controls, protective orders, reconciliation, and safe failure handling.
- **Portfolio & Accounting:** authoritative position/balance state, realized/unrealized P&L, fees, funding, exposure, reconciliation, and audit trail.
- **Monitoring & Model/Strategy Governance:** live-vs-expected behavior, drift/degradation, alerts, incident response, versioning, approval gates, and rollback.

### 15.2 Research-to-production promotion gates

A strategy progresses through explicit evidence stages:
1. registered hypothesis and rationale;
2. data quality, lineage, and leakage checks;
3. reproducible backtest with fees, funding, spread, slippage, latency, and realistic fill/stop assumptions;
4. out-of-sample and walk-forward evaluation;
5. parameter sensitivity, regime robustness, Monte Carlo, tail-risk and stress testing;
6. multiple-testing/selection-bias and overfitting assessment;
7. paper/testnet forward validation with adequate sample size;
8. portfolio-level correlation, capacity, and aggregate risk assessment;
9. controlled live eligibility review against predeclared criteria;
10. post-promotion monitoring and automatic demotion/disable conditions.

Passing a backtest alone never authorizes live trading. A strategy may be rejected even with a high historical Profit Factor if its sample, robustness, tail risk, costs, or forward evidence are inadequate.

### 15.3 Trading scorecard

Track at minimum: expectancy in R and currency; Profit Factor; Sharpe/Sortino where statistically meaningful; maximum drawdown and recovery; tail loss/Expected Shortfall; win/loss distribution; MFE capture and giveback; fees/funding/slippage; turnover/capacity; OOS and forward sample size; parameter/regime robustness; strategy correlation; portfolio concentration; and forecast-vs-realized execution/risk.

Keep this scorecard separate from the Engineering Platform scorecard. Engineering productivity or agent benchmark performance is not evidence of trading edge.

### 15.4 Multi-agent roles in trading research (not execution authority)

Trading-domain agents may include data-quality auditor, quantitative researcher, strategy designer, backtest/replay engineer, statistical validation reviewer, portfolio analyst, risk analyst, execution analyst, and independent red-team reviewer. They may propose experiments, detect inconsistencies, and produce evidence.

They do not place live orders, activate strategies, change risk limits, allocate capital, or override the independent Risk Engine. Live execution remains a separately permissioned runtime controlled by explicit owner authorization. The development multi-agent system must never be a hidden dependency for real-time trading decisions or order execution.

### 15.5 Delivery sequence and non-negotiable gates

- **Current gate:** complete R0 measurement/finality assessment and the owner-ordered reliability work (final-candle, accounting/reconciliation, backup/restore, and required forward validation) before platform implementation.
- **Next:** create the separate Engineering Platform repository and validate its multi-agent control plane in a synthetic, non-production pilot.
- **Preserve and extend:** DailyBot's working, tested components (Exchange interface, `protectOrClose()`, gates with the 8 cap, backtest/live parity) are migrated and extended, not rewritten; a rewrite needs a measurable reason and owner approval. The Risk Engine's veto position relative to the existing gates is defined in an ADR first.
- **Success measure:** platform completion is not trading evidence; forward samples, predeclared statistical thresholds and independent risk validation decide.
- **Flagship build:** deliver the Quantitative Trading Platform as the first full domain application; migrate/reuse DailyBot engineering workflows only after parity and rollback are demonstrated.
- **Later reuse proof:** onboard one unrelated domain to validate the platform's domain isolation and generality. This is a validation step after the trading flagship, not a competing first product.
- **Live-money gate:** requires all separately defined statistical, operational, risk, security, and owner-approval criteria. This roadmap itself grants no live-money authority.

**Status:** architecture direction recorded; no implementation, runtime selection, SDK/plugin installation, production integration, deployment, or real-money authorization.


## 16. Product Owner Analyst — product discovery and roadmap intelligence

**Decision:** a dedicated PO Analyst capability is part of the platform's core multi-agent operating model. It is an evidence-led product discovery and decision-support function, distinct from engineering management and distinct from the human Product Owner.

### 16.1 Role boundaries

- **Human Product Owner:** owns product vision, business outcomes, priority trade-offs, budget/capital boundaries, risk appetite, and final approval of consequential product decisions.
- **PO Analyst agent:** researches the roadmap and each upcoming/current phase in depth; identifies user/business problems, alternatives, dependencies, risks, unknowns, and measurable outcomes; prepares decision briefs and recommends roadmap changes.
- **Engineering Manager / Orchestrator:** translates owner-approved outcomes into architecture, dependency-aware work packages, technical acceptance criteria, and specialist assignments. It does not silently change product intent.
- **Domain specialists:** independently validate domain-specific claims and feasibility. For the Quantitative Trading Platform this includes quant research, market/data, portfolio, risk, execution, accounting, security, and operations specialists.

The PO Analyst is not merely a ticket writer or meeting summarizer. It performs continuous product discovery and phase-gate analysis, using current primary evidence where available.

### 16.2 Phase research protocol

Before a phase begins, and whenever material new evidence appears, the PO Analyst must:
1. Read the current roadmap, prior decisions/ADRs, progress reports, constraints, and explicit exit criteria.
2. Define the problem, intended users/actors, desired outcome, assumptions, and measurable success metrics.
3. Research current alternatives and relevant standards/practices using primary sources first; record source, date, confidence, and applicability.
4. Separate verified facts, estimates, hypotheses, opinions, and unknowns. Do not present an unverified assumption as a fact.
5. Map dependencies, sequencing, build-vs-buy choices, lifecycle cost, security/privacy/compliance considerations, operational burden, and failure modes.
6. Generate viable options and compare them against explicit criteria; include a no-change/defer option where appropriate.
7. Ask relevant specialist agents to challenge the proposal and independently check high-impact claims.
8. Produce a decision brief with recommendation, rationale, trade-offs, residual risks, open questions, proposed experiments, and acceptance criteria.
9. Obtain human owner approval for decisions reserved to the owner; record the approved decision and rationale in the roadmap/ADR before implementation.
10. After the phase, compare actual outcomes with the predicted metrics and update assumptions and future recommendations.

### 16.3 Required artifacts

- Product/phase discovery brief and problem statement.
- Evidence register with source links, dates, confidence, and fact-versus-hypothesis labels.
- Options analysis and decision matrix.
- User/stakeholder needs and product requirements where applicable.
- Assumption, dependency, and risk registers.
- Success metrics, baselines, and measurable acceptance criteria.
- Proposed experiments or prototypes to resolve material uncertainty.
- Owner decision record and post-phase outcome review.

### 16.4 Decision rights and controls

The PO Analyst may research, question assumptions, recommend priorities, and propose changes. It may not independently:
- redefine the product vision or flagship priority;
- approve budget, capital allocation, or trading risk appetite;
- approve production deployment or real-money trading;
- activate strategies, change risk limits, or grant permissions;
- convert its own recommendation into an approved requirement without owner authorization.

The human Product Owner remains the final product decision-maker. Engineering Manager recommends merges; `main` merge, deployment and real-money controls remain separately owner-authorized (`CLAUDE.md` → Authority). A PO recommendation, agent consensus, successful experiment, or completed phase does not imply approval for a sensitive action.

### 16.5 Evaluation

Evaluate the PO Analyst on research traceability, freshness and relevance of sources, accuracy of fact/hypothesis separation, completeness of alternatives, early identification of dependencies/risks, usefulness of acceptance criteria, forecast-versus-outcome calibration, and reduction in avoidable rework. Do not reward confident recommendations unsupported by evidence.

**Status:** role and workflow approved as architecture direction; no agent implementation or new permissions are implied. It remains subject to the R0 and reliability sequencing gates.


## 17. Product Backlog, work-item hierarchy, and traceability

**Decision:** use GitHub Issues as the canonical work-item records and GitHub Projects as the cross-repository portfolio/backlog view. Avoid a parallel spreadsheet or a Markdown-only ticket system.

### 17.1 Information architecture

- **Roadmap (docs/PLAN.md):** strategic direction, phase order, gates, and product-level priorities.
- **Product discovery briefs (docs/product/):** research dossiers, user/system problems, options, evidence registers, and requirements.
- **ADRs / decision records (docs/decisions/):** accepted decisions, rejected alternatives, rationale, owner, date, and supersession.
- **GitHub Issues:** actionable Initiatives/Epics, Features, User Stories, Engineering Tasks, Bugs, Research Spikes, and Risks.
- **GitHub Projects:** portfolio views, phase/milestone planning, status, priority, dependencies, ownership, and progress reporting. It is a view/workflow layer, not a competing canonical database.

### 17.2 Repository ownership and cross-project view

- Each issue lives in the repository that owns the deliverable.
- Platform-core tickets belong in the future standalone Engineering Platform repository.
- Trading/Exchange tickets belong in the trading application repository.
- A single portfolio-level GitHub Project may aggregate issues across these repositories, with project/domain fields preventing context and ownership confusion.
- Do not create future platform/trading tickets in the active DailyBot repository merely for convenience. Existing R0/reliability work remains in its current repository and process.

### 17.3 Work-item hierarchy and issue contract

Use linked parent/child work items:
- Initiative / Epic: outcome and scope across a phase or capability.
- Feature: a coherent user/system capability.
- Story / Task: independently verifiable increment.
- Bug / Research Spike / Risk: focused defect, uncertainty-reduction, or risk treatment.

Every implementation-ready issue should contain:
- problem statement and desired outcome/value;
- scope and explicit non-goals;
- user/system actor and use case where applicable;
- evidence and discovery-brief links;
- assumptions and unresolved questions;
- dependencies and blocking relationships;
- acceptance criteria written as observable outcomes;
- test, validation, and independent-review expectations;
- security, privacy, operational, and financial-risk notes as applicable;
- phase/milestone, priority, risk class, and accountable owner/agent role;
- approving Product Owner decision and ADR reference.

Research spikes must state the question, method, evidence required, timebox, and decision that the research will inform. A recommendation is not an approved implementation ticket.

### 17.4 Workflow and controls

Suggested lifecycle: Idea → Discovery → Proposed → Owner Approved → Ready → In Progress → Review → Verified → Done, with Blocked and Rejected/Deferred dispositions.

- PO Analyst may create discovery briefs and draft proposed issues; it cannot move work into Owner Approved without the human Product Owner's explicit decision.
- Engineering Manager may decompose approved outcomes into technical tasks and assign bounded specialist work.
- Implementation agents may only start issues that are owner-approved, in an open phase, and meet the definition of Ready.
- Issue closure requires acceptance evidence, tests, independent review where risk warrants it, and links to the resulting PR/commit.
- A completed issue does not automatically pass a phase gate; phase exit requires its own evidence-based review.

### 17.5 Project fields and reporting

Use GitHub Project fields/views where supported:
- Project / domain
- Phase / milestone
- Work-item type
- Status
- Priority
- Risk class
- Size / effort
- Accountable owner / agent role
- Target date only when justified
- Blocked-by / dependency links

Views: roadmap by phase, prioritized product backlog, current iteration/in-progress, blocked items, risk register, and completed/recently verified work.

**Current status:** backlog model documented only. No project board, labels, milestones, issue templates, or future-phase tickets have been created. Configure these after R0 closure, once repository ownership and phase research are approved.

## 18. Shared Research & Learning Engine — domain-neutral platform capability

**Decision:** Research & Learning is a reusable platform capability, not a trading-only subsystem. The shared engine provides the lifecycle, evidence, experiment, evaluation, and learning infrastructure. Each project/domain supplies its own questions, data adapters, metrics, validation rules, and action boundaries. DailyBot's trading-specific Trade Intelligence is a domain module built on this shared capability; it must not be embedded in the platform core.

### 18.1 Responsibility boundary

The shared Research & Learning Engine owns:
- research-question intake and framing;
- hypothesis and assumption records;
- evidence/source registry and provenance;
- immutable experiment pre-registration and versioning;
- dataset and artifact lineage;
- experiment execution orchestration through approved sandbox adapters;
- evaluation, independent challenge, and reproducibility records;
- durable positive, negative, and inconclusive learning records;
- feedback from observed outcomes into new research proposals;
- links from research outcomes to owner decisions, ADRs, issues, code commits, and later outcome reviews.

A domain module owns:
- domain vocabulary and problem taxonomy;
- domain-specific source/data adapters and access policy;
- domain metrics, baselines, costs, and validation methodology;
- domain-specific experiment runners and simulators;
- domain-specific safety constraints and promotion gates.

The platform must not assume trading concepts such as PnL, ATR, funding, or market regimes. Likewise, a future Dating or SaaS module must not inherit Exchange data, memory, metrics, or permissions.

### 18.2 Common research lifecycle

Use one traceable lifecycle across domains:

1. **Observe:** ingest an authorized signal, outcome, defect, user/product metric, operational event, or owner question.
2. **Frame:** define the decision to inform, scope, affected project/domain, baseline, assumptions, and measurable question.
3. **Hypothesize:** state the proposed explanation or improvement, mechanism, expected effect, alternative explanations, and disconfirming evidence.
4. **Pre-register:** freeze the protocol before inspecting the evaluation results.
5. **Experiment:** run only through an approved, isolated adapter with recorded inputs and configuration.
6. **Evaluate:** assess correctness, statistical/technical validity, costs, uncertainty, robustness, and independent reproducibility.
7. **Decide:** issue a recommendation with evidence and residual risks; obtain the approval required by the project's authority model.
8. **Learn:** store the result, including negative and inconclusive outcomes, scope, provenance, validity conditions, and supersession links.
9. **Monitor:** compare later outcomes with the hypothesis and define whether a new research cycle is warranted.

A recommendation is not an approval, and a completed experiment does not automatically authorize implementation.

### 18.3 Canonical artifacts and contracts

Every research item should produce the applicable subset of these versioned artifacts:

- **Research brief:** question, decision owner, project/domain, motivation, scope, baseline, assumptions, prior related work, alternatives, and success criteria.
- **Hypothesis record:** mechanism, expected direction/magnitude, observable implications, competing explanations, and falsification conditions.
- **Pre-registration:** protocol version; data/source snapshot and time range; inclusion/exclusion rules; transformations; train/validation/test or walk-forward boundaries; metrics; thresholds; sample-size or stopping rules; costs; code/config commit; environment; random seeds where relevant; and planned analysis.
- **Run record:** exact inputs, dataset/artifact hashes, code and dependency versions, configuration, execution logs, resource/cost use, failures, and output references.
- **Evaluation report:** results against frozen criteria, uncertainty, robustness, leakage/bias checks, deviations, limitations, independent reviewer disposition, and pass/fail/inconclusive outcome.
- **Learning record:** what was supported, rejected, or left unresolved; where it applies; evidence references; confidence; known limitations; validity/expiry conditions; and what decision or future experiment it informs.

Artifacts must be linked, not copied without provenance. Large datasets and logs remain in controlled artifact storage; the model receives scoped excerpts and stable references.

### 18.4 Pre-registration, evidence integrity, and anti-overfitting rules

- Freeze hypotheses, variants, data windows, transformations, metrics, thresholds, sample-size/stopping rules, and decision criteria before evaluating the relevant results.
- Treat every post-registration protocol change as a new version with a reason and audit trail. Do not silently overwrite the original protocol or rescue a weak result by changing thresholds, duration, or exclusions after seeing outcomes.
- Preserve failed, null, negative, and inconclusive experiments. Search them before proposing a similar hypothesis; explain what is materially different from prior attempts.
- Track dataset lineage and prevent leakage across training, validation, test, walk-forward, and forward periods. A repeatedly inspected period must not be relabelled as independent evidence.
- Account for multiple comparisons, repeated hypothesis testing, selection bias, survivorship bias, and sample-size limitations where relevant to the domain.
- Distinguish observation, correlation, causal claim, and hypothesis. A pattern detector may suggest a cause; it cannot label causality as established without an appropriate design.
- Keep raw source records immutable. Derived datasets must record transformation code/version and parent artifacts.
- Report uncertainty and missing evidence explicitly. Do not turn a failed retrieval, partial dataset, or ambiguous outcome into a positive finding.

### 18.5 Logical roles and orchestration

Roles are capability contracts, not a requirement to create a permanent agent for every function:
- **Research Analyst:** frames questions, retrieves sources, maps prior work, and separates facts from assumptions.
- **Experiment Designer:** proposes falsifiable hypotheses, baselines, protocols, metrics, and stopping rules.
- **Domain Specialist:** validates domain semantics, data quality, realistic constraints, and meaningful metrics.
- **Experiment Runner:** executes the frozen protocol in an isolated, approved environment and records exact artifacts.
- **Independent Evaluator / Challenger:** checks reproducibility, leakage, bias, alternative explanations, and whether the conclusion follows from evidence.
- **Learning Curator:** records validated lessons, negative results, scope, confidence, and supersession.
- **Engineering Manager / Orchestrator:** coordinates dependencies and presents the decision brief; it does not replace the human owner or domain-specific approval authority.

The orchestrator selects the smallest effective team. The implementer or experiment author must not be the sole verifier of a material result.

### 18.6 Learning is governed memory, not autonomous self-modification

"Learning" initially means retaining and retrieving evidence-backed knowledge and improving future research proposals. It does not mean online model training, self-modifying source code, automatic parameter tuning in production, or an agent rewriting its own governing instructions.

- Store knowledge with project/domain namespace, source, timestamp, confidence, validity conditions, and supersession/invalidation links.
- Keep reusable methodology separate from domain-specific findings.
- Promote a finding to reusable platform knowledge only when it is genuinely domain-independent and independently reviewed.
- Preserve negative results so agents do not repeatedly rediscover failed approaches.
- Surface stale or conflicting knowledge; never silently choose one.
- Do not store secrets, credentials, or unrestricted production data in general learning memory.
- A learning record may create a proposed research item; it cannot directly change code, product behavior, strategy, risk, or production configuration.

### 18.7 Isolation, permissions, and evaluation

- Research agents receive read-only access to approved sources and scoped artifacts by default.
- Experiment runners receive only the isolated datasets, compute, and tools required by the registered protocol.
- Research outputs cannot grant new permissions or bypass project approval gates.
- Project/domain namespaces, artifact access, and retention policies must be tested for cross-project leakage.
- Evaluate the shared engine against a documented baseline using: protocol completeness; provenance coverage; reproducibility; retrieval of prior positive and negative work; detection of protocol deviations; evidence recall; false causal claims; cross-domain isolation; end-to-end quality; latency; and cost.
- Start with a thin workflow and existing tools. Benchmark maintained skills, memory/context tools, experiment registries, and orchestration components before selecting dependencies or building custom services. Do not assume one service per logical capability.

### 18.8 Delivery order and acceptance

Research & Learning discovery and benchmarking must precede implementation of the platform core:
1. Inventory current research workflows, artifacts, and failure modes from DailyBot without changing the active trading system.
2. Define domain-neutral contracts and a minimum reference workflow.
3. Benchmark existing research, context, memory, artifact-store, and experiment-tracking options on synthetic/sanitized tasks.
4. Select only components that pass security, licensing, provenance, reproducibility, isolation, and quality checks.
5. Implement the smallest shared capability set in a separate platform repository after Stage 0 and the owner-ordered reliability gates.
6. Validate with at least two different task classes; later validate domain reuse with an unrelated project.

**Gate:** a second project can use the same research lifecycle without inheriting DailyBot/Exchange assumptions; experiments are reproducible from recorded artifacts; prior negative results are retrievable; protocol changes are visible; and no agent can promote a finding into a consequential change without the relevant human approval.

## 19. DailyBot Exchange module — Trade Intelligence and controlled improvement

**Decision:** DailyBot's trade diagnosis and strategy-learning workflow is a domain-specific module that consumes the shared Research & Learning Engine. It is not part of the domain-neutral platform core and does not become a dependency of the live trading runtime.

### 19.1 Read-only trade intelligence inputs

Subject to existing access controls and data-quality gates, the module may analyze:
- trade lifecycle and position records, entry/exit decisions, signal snapshots, and reason codes;
- strategy/version/configuration and the exact code commit active at decision time;
- market candles and finality status, funding, ATR, and other features actually available to the strategy;
- exchange orders, algo-stop links, fills, commissions, slippage, and funding fees;
- reconciliation status, pending/ambiguous accounting states, and operational incidents;
- backtest, walk-forward, forward-paper, and prior research artifacts.

It must preserve the difference between what the strategy knew at decision time and information learned afterward. Unverified or non-final data cannot silently become research truth.

### 19.2 Diagnosis and pattern detection

After a position closes, Trade Intelligence may:
1. reconstruct the decision and execution chain from immutable records;
2. classify the outcome as a normal strategy loss, signal/selection issue, market-regime mismatch, exit/stop behavior, execution/cost issue, data/finality issue, accounting uncertainty, or unknown;
3. compare the trade with relevant prior trades and predeclared cohorts;
4. detect repeated patterns only when sample size and uncertainty are reported;
5. distinguish correlation from causation and list plausible alternative explanations;
6. create a proposed research brief when a repeatable, decision-relevant question exists.

A single losing trade is not proof of a strategy defect. Normal losses must not automatically trigger parameter changes. Accounting-ambiguous trades are excluded from performance conclusions until resolved. Every report shows total closed trades, included, excluded (count and %), count per exclusion reason, the change in exclusion rate versus the previous report, and whether trades whose accounting was later resolved were re-evaluated, so results cannot be improved by selective exclusion.

### 19.3 Strategy research loop

Trade Intelligence submits candidate hypotheses to the shared registry. Domain-specific experiment adapters may then run:
- deterministic replay and backtests with realistic fees, funding, slippage, and execution assumptions;
- predeclared in-sample, validation, walk-forward, and genuinely unseen forward-paper evaluations;
- regime/cohort analysis and filter diagnostics;
- robustness, sensitivity, Monte Carlo, stress, and multiple-testing checks;
- correlation, concentration, and marginal portfolio contribution analysis.

Every candidate must be compared with the current strategy and relevant previously failed experiments. Preserve prior failures and explain the new hypothesis's distinct mechanism before running another variant.

### 19.4 Controlled improvement and authority boundary

The initial permission levels are:
- **Observe:** read approved records, diagnose, detect patterns, and report.
- **Research:** create proposed hypotheses, pre-register experiments, and run approved backtest/simulation/paper work in isolated environments.
- **Change:** modify strategy code, parameters, risk limits, exchange permissions, production configuration, activate strategies, deploy, or enable real-money execution. This is not an autonomous agent capability and requires the separate owner approvals defined in `CLAUDE.md`.

The independent Risk Engine remains outside strategy-agent control and retains veto authority. No research agent, Engineering Manager, orchestrator, or agent consensus may bypass it. The live trading engine must remain operational if the entire AI Engineering Platform is unavailable.

### 19.5 DailyBot acceptance requirements

- Every diagnosis links to the source records, strategy/config version, and data-finality status.
- Classification confidence, sample size, uncertainty, and alternative explanations are visible.
- Repeated-pattern claims are reproducible and do not rely on one trade or a post-hoc selected cohort.
- Every experiment is pre-registered, cost-aware, versioned, and independently evaluated.
- Negative/inconclusive results are retained and checked before similar research is proposed.
- Forward-paper minimum sample, expectancy/PF thresholds, drawdown limit, correlation, marginal contribution, and promotion criteria are fixed before the paper period; they cannot be weakened after results are observed.
- A successful research result grants no strategy, risk, deployment, or real-money authority.

**Status:** architecture decision only. No Trade Intelligence agent, diagnosis job, experiment runner, memory store, or trading-system integration is implemented or authorized by this entry. The current owner-ordered execution sequence remains unchanged: R0 → final-candle correctness → accounting/reconciliation → Post-Crash Recovery research → forward paper for any passing candidate.
