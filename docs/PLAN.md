# Plan

Hedef: önce güçlü, güvenilir ve tekrar kullanılabilir bir **Multi-Agent Engineering Foundation** kurmak; bunun ilk ve öncelikli ürün uygulaması olarak kurumsal seviyede bir **Quantitative Trading Platform** geliştirmek. Trading platformunun amacı sermayeyi korumak, riskleri sürekli ölçüp sınırlamak ve gerçekçi maliyetler sonrası pozitif risk-ayarlı getiri üretme olasılığını bilimsel olarak doğrulamaktır. Maksimum kâr veya kayıpsız işlem garanti edilemez. Her faz bir **geç/kal kapısıyla** biter; kriter tutmazsa sonraki faza geçilmez.

## Product Vision and Priority (2026-12-07)

1. **Multi-Agent Engineering Foundation (shared core):** projects are planned, researched, architected, implemented, tested, reviewed, secured, documented, and operated through a governed multi-agent workflow. Multi-agent orchestration is a foundational capability, not an optional add-on.
2. **Quantitative Trading Platform (first flagship product):** the first and highest-priority domain application. It combines market/data intelligence, research and strategy validation, portfolio construction, independent risk management, execution, accounting/reconciliation, and continuous monitoring.
3. **Reusable project factory (later validation):** after the trading application proves the foundation, validate reuse in unrelated domains. These are secondary adopters, not equal-priority products during the initial delivery.

## Product Discovery and Product Owner Analyst (CORE ROLE)

The platform must include a dedicated **Product Owner Analyst (PO Analyst)** capability. This is a strategic discovery and decision-support role, not a substitute for the human Product Owner.

- **Human Product Owner (owner):** sets the ultimate product vision, business priorities, acceptable trade-offs, budget/capital boundaries, and approves consequential product, deployment, and live-trading decisions.
- **PO Analyst agent:** continuously studies the full roadmap and current phase; researches relevant markets, users, domain practices, technical options, regulations/compliance considerations where relevant, competitor/alternative approaches, operational risks, and dependencies; turns evidence into options and recommendations.
- **Engineering Manager:** converts owner-approved product outcomes into technical architecture, task plans, implementation assignments, and engineering acceptance gates. It must not silently redefine product goals.
- **Domain specialists:** validate feasibility and domain correctness (for trading: quant research, data, risk, execution, accounting, security and operations).

The PO Analyst owns a repeatable product-discovery workflow:
1. Read the current roadmap, prior decisions/ADRs, progress, constraints, failed-research registry, and phase exit criteria.
2. Define the decision or problem, target users/actors, desired outcome, assumptions, decision deadline, and measurable success metrics.
3. Use the three-layer Reuse-First Discovery process in `docs/research/REUSE_FIRST_DISCOVERY.md`: discover existing products, systems, repositories, skills, libraries, MCP servers, APIs, templates, design systems, and workflows; evaluate candidates; preserve findings and provenance.
4. Build an **Evidence Ledger** for material claims. Each claim records its wording, claim type (fact / inference / hypothesis / unknown), source URL and exact supporting location where available, publisher/author, publication/update date, access date, source class, evidence excerpt or concise paraphrase, applicability/limitations, confidence rationale, and verification status. Keep evidence attached to the individual claim; a bibliography alone is insufficient.
5. Apply a domain-specific source hierarchy. Prefer primary evidence for what a source owner controls (official specifications, API docs, laws, source datasets, original research); seek independent replication, peer-reviewed work, reproducible benchmarks, and real-world evidence for performance claims. Treat vendor claims, SEO articles, social posts, popularity, stars, and other model outputs as discovery leads unless independently corroborated. No universal source ranking overrides domain-specific expertise.
6. Run **Adversarial Research** for material decisions: assign an independent researcher to search for disconfirming evidence, overlooked alternatives, failure cases, conflicting sources, hidden costs, and assumptions that would invalidate the preferred option. Give the verifier the claims and evidence, not merely the primary agent's persuasive narrative. Distinct agents reading the same sources are not independent corroboration.
7. Have an **Independent Verification** role check that cited sources exist, support the exact claim, are current enough for the decision, and are not misrepresented; check dates, versions, scope, units, sample sizes, methodology, conflicts of interest, and contradictory evidence. Distinguish source verification from real-world truth: official docs establish documented behavior, not necessarily observed production behavior.
8. Map dependencies, delivery sequence, build-vs-buy options, lifecycle cost, security/privacy/compliance, operational burden, and failure modes.
9. Produce a decision brief with evidence-backed claims, source-quality assessment, options, trade-offs, recommendation, counterarguments, risks, unknowns, measurable acceptance criteria, and a proposed experiment where uncertainty is material.
10. Reconcile disagreements without averaging away material contradictions. State what is known, disputed, inferred, and unknown; lower confidence or defer the decision if critical evidence remains unresolved.
11. Define a stopping rule: research is sufficient only when material claims meet their evidence requirements, meaningful alternatives and counterevidence have been examined, critical unknowns are disclosed, and additional search is no longer producing decision-relevant evidence. Do not invent numeric confidence percentages without a calibrated method.
12. Present the brief to the human Product Owner for decisions reserved to the owner; record the approved outcome in the roadmap/ADR before implementation.
13. Track outcomes and re-open decisions when material new evidence, changed versions, changed requirements, or invalidated assumptions appear.

**Decision rights:** the PO Analyst may research, challenge, prioritize recommendations, and propose roadmap changes. Independent Verification may flag unsupported claims and block a research item from being marked verified, but neither role approves product scope or consequential action. They may not independently approve a change in product vision, capital allocation, trading risk appetite, live strategy activation, deployment, or real-money operation. Recommendations are not approvals. The owner remains the final product decision-maker.

**Required deliverables:** phase research dossier; claim-level Evidence Ledger; source-quality and freshness assessment; options/decision matrix; adversarial findings and unresolved contradictions; assumptions and risk register; product requirements and acceptance criteria; dependency map; success metrics; decision brief; stopping-rule disposition; and post-phase outcome review. Research must be phase-specific rather than a one-time generic market survey.

**Research quality metrics:** claim verification rate, source coverage, contradiction detection, missed-alternative rate, false-confidence rate, freshness, reproducibility, and decision quality measured against later evidence. These metrics must be evaluated on known-answer and historical tasks; do not treat self-reported confidence as accuracy.

**Multi-agent quality bar:** task decomposition; role-specialized agents; dependency-aware orchestration; parallel execution only for independent work; isolated write scopes; typed handoffs; shared durable task state; project/domain-scoped memory; independent verification; adversarial review for high-risk changes; bounded retries; failure recovery; traceable evidence; cost/latency/quality measurement; and least-privilege permissions. The orchestrator must choose the smallest effective team rather than maximize agent count. Every agent output is a proposal until validated against acceptance criteria and evidence.

**Trading safety principle:** strategy agents may propose signals and trades, but a separately implemented and independently governed Risk Engine has veto authority. Risk controls cover position sizing, exposure, leverage, liquidity, correlation, drawdown, liquidation distance, exchange constraints, execution uncertainty, and kill-switch conditions. No strategy, research agent, or orchestrator may bypass the risk gate. No loss-prevention or profit guarantee is assumed.

**Authority:** see `CLAUDE.md` → Authority (single source). Infrastructure execution permissions and approval gates are detailed in `docs/AI_ENGINEERING_PLATFORM.md` → Controlled Infrastructure Operations. In short: agents may recommend a merge; `main` merge, deploy, VPS change, strategy activation, risk-limit change and real-money use each need the owner's separate explicit approval.

**Success measure:** completing the platform is not evidence that a strategy works. Trading success is judged only by forward-test samples, predeclared statistical thresholds and independent risk validation.

Kararlar: TypeScript, Binance USDⓈ-M Futures (long + short, isolated margin, one-way mode), Hostinger VPS üzerinde Docker Compose, 4h zaman dilimi ile başlangıç.

## Current Execution Roadmap — gated sequence

The historical phase plan below has been superseded by the current R0-first, multi-agent foundation and quantitative-trading product strategy. Do not interpret older references to a small-capital live launch as current authorization.

### Stage 0 — DailyBot reliability and R0 closure (ACTIVE; highest priority)
- Complete the R0 VPS probe and formally assess data finality, manifest integrity, and remaining unknowns.
- Resolve the final-candle correctness issue.
- Complete authoritative accounting/position reconciliation.
- Complete and verify an external backup/restore procedure.
- Complete required forward-validation and operational evidence.
- Preserve the existing production/VPS configuration during this stage; no unrelated platform work may interfere.

**Gate:** evidence-backed owner review of R0 and each reliability item. Passing code tests alone does not prove production data finality or operational readiness.

**Stage 0 status snapshot (2026-12-07):**
- R0 is ACTIVE: VPS run `20261206T195454Z-a0b5205a`, started 2026-12-06 19:54 UTC; planned end ~2026-12-08 20:05 UTC. Finality and manifest integrity remain unproven until the measured result is reviewed.
- Final-candle correctness is NEXT; not yet closed.
- Accounting is NOT complete: wallet reconciliation/correction safeguards have branch work and prior testnet evidence, but the PnL engine is not approved. 2026-12-07 BTC close (5ed7b81c, net +179.19): trade-evidence chain VERIFIED by the deployed (0496ae9-code) check in the report of 2026-12-07 12:31 UTC; open point: the stop row still shows NEW / no actualOrderId although the exit fill carries the stop's clientAlgoId (the old check cannot prove that link). Wallet reconciliation covering this close: PENDING (scheduled run ~22:55 UTC, no result yet).
- Each Stage 0 gate is tracked with its own evidence in `PROGRESS.md`; one passing gate does not close another.
- Backup code and isolated restore tests passed; the real VPS restore remains open pending owner-provided bucket/keys and explicit approval.
- The dashboard login-removal change was separately deployed on 2026-12-06; it did not include branch engine/backup changes and did not alter R0.
- The 3-ATR / 4h stop setting remains unchanged. The 4h/1h/15m stop-update-frequency study is pre-registered but parked until after R0, final-candle, and accounting work.


### Stage 1 — Multi-Agent Engineering Foundation (DESIGN RECORDED; implementation after Stage 0)
- Design freeze (owner, 2026-12-07): until Stage 0 closes, no new platform architecture sections; only fixes of errors and contradictions. A small platform-independent Trade Intelligence (closed-trade review template + failed-research registry) starts after the accounting package and proves the research discipline on real data first.
- Create a separate platform repository only after the Stage 0 gate.
- Build the governed multi-agent control plane: task DAG, specialist role contracts, durable state, structured handoffs, scoped memory/context, independent verification, auditability, bounded retries, and least-privilege permissions.
- Apply the mandatory three-layer Reuse-First Discovery system before selecting or building any platform capability: (1) Discovery Engine searches existing skills, repositories, products, libraries, MCP servers, APIs, templates, design systems, and workflows; (2) Evaluation Engine compares fit, independent evidence, maintenance, license, security, permissions, cost, and integration; (3) Knowledge Repository records canonical URLs, inspected versions/commits, provenance, findings, decisions, and revalidation dates. The domain-neutral playbook is `docs/research/REUSE_FIRST_DISCOVERY.md`.
- Keep discovery domain-aware: engineering/orchestration, research, YouTube/video production, UI/UX/websites, design/motion/3D, and future business workflows each require their own search vocabulary and evaluation criteria. Skills catalogs are discovery indexes, not the complete solution space.
- Benchmark existing agents, skills/plugins, and orchestration runtimes before selecting dependencies. Reuse an adequate solution, adapt it where necessary, and build only documented gaps.
- Validate on synthetic, non-production tasks across multiple task classes; compare against the existing single-agent/manual baseline. Measure quality, reproducibility, security, false positives/misses, latency, cost, and integration burden.
- This is a bounded documentation clarification to the reuse-first plan, not a general lift of the Stage 0 design freeze. No discovery tool, skill, plugin, MCP server, SDK, or service is installed or authorized by this plan.
- **Research & Learning is a shared Stage 1 capability:** complete discovery, requirements, and a benchmark of existing research/evidence, experiment-tracking, context, and memory approaches before choosing or building the platform core. Define domain-neutral contracts for question framing, evidence provenance, immutable pre-registration, reproducible runs, independent evaluation, negative-result retention, and governed learning. Implement only the minimum proven shared workflow after Stage 0 and the reliability gates.
- Validate the shared workflow with synthetic/sanitized tasks from more than one task class and prove project/domain isolation. Do not install tools or create a platform service during the active Stage 0 period.
- Design and validate **Controlled Infrastructure Operations** as a provider-neutral platform capability with project-specific infrastructure profiles and provider adapters. Hostinger is the first adapter/target for DailyBot only; other projects (for example Dating) may select different providers and deployment models. Start the automated read-only inspection pilot only after Stage 0 is complete and the real backup/restore gate has passed (owner-approved in-session report/log reads continue today). Deploys must be secret-safe: secret values never enter model context. No unrestricted agent SSH/root access or autonomous production mutation.

**Gate:** repeatable task completion, safe isolation, independent review, reproducible evidence, recoverability, and measured quality/cost/latency. The Research & Learning workflow must preserve provenance, reproduce registered experiments, retain negative results, detect protocol deviations, and demonstrate cross-project isolation. No production integration.

### Stage 2 — Quantitative Trading Platform (FIRST FLAGSHIP APPLICATION)
- PRESERVE AND EXTEND, NOT REWRITE: DailyBot's working, tested components are kept, migrated and extended by default — the `Exchange` interface and current integrations, `protectOrClose()`, the gate mechanism (`src/risk/gates.ts`, hard cap 8) and backtest/live parity. A rewrite needs a measurable technical reason and separate owner approval.
- The independent Risk Engine must not become an uncontrolled ninth gate: its relation to the existing gates and the exact technical position of its veto are to be defined (ADR) before implementation.
- Build the Exchange domain module on the platform foundation by migrating the existing DailyBot exchange layer.
- Establish market-data quality/finality, replayable research datasets, and reproducible research workflows.
- Add a DailyBot-only **Trade Intelligence** domain module on top of the shared Research & Learning Engine: read-only trade diagnosis, recurring-pattern detection, pre-registered strategy experiments, independent validation, and forward-paper evaluation. It consumes trade/decision/execution/accounting evidence but does not become part of the live trading runtime.
- Trade Intelligence may recommend strategy improvements; it may not change strategy code/parameters, risk limits, exchange permissions, production configuration, strategy activation, deployment, or real-money behavior. Existing Risk Engine veto and owner approval boundaries remain authoritative.
- Implement the strategy research factory and independent Risk Engine before any live-trading consideration.
- Integrate portfolio construction, execution, accounting/reconciliation, monitoring, and strategy lifecycle governance.
- Keep the trading runtime independent of the development-time multi-agent platform.

**Gate:** each subsystem has deterministic tests, independent review, operational controls, and auditable evidence. Backtest success alone is insufficient.

### Stage 3 — Strategy Research and Portfolio Validation
- Promote strategies only through predeclared data, leakage, realistic-cost, OOS/walk-forward, robustness, Monte Carlo, stress, sample-size, and forward-validation gates.
- Evaluate strategy correlation, concentration, aggregate open risk, notional exposure, tail risk, capacity, and degradation.
- Reject candidates that fail any mandatory criterion; do not weaken thresholds to force a launch.

**Gate:** strategy × instrument and portfolio-level criteria pass with sufficient forward evidence and no unresolved critical operational or risk findings.

### Stage 4 — Controlled Live Eligibility (NOT AUTHORIZED)
- A formal readiness package must cover statistical edge, production data integrity, execution quality, reconciliation, backup/restore, security, monitoring, incident response, and portfolio risk.
- Only the human owner may authorize real-money mode, capital, risk budget, exchange permissions, and each deployment.
- No roadmap milestone, merge, CI pass, paper result, or agent recommendation constitutes authorization.

### Stage 5 — Reusable Project Factory (AFTER THE TRADING FLAGSHIP)
- Validate the platform with an unrelated domain module to prove context, memory, permissions, and business-rule isolation.
- Generalize only capabilities proven across real projects; avoid premature abstraction.

## Future Phase: AI Engineering Manager / Multi-Agent Workflow (PARKED — AFTER R0)
This phase is deliberately outside the current execution scope. Start only after R0 is formally closed and the owner-ordered reliability work has been addressed.

### Design decisions
- **Reuse before build:** evaluate maintained, ready-made Claude Code plugins/skills/agents and established orchestration frameworks. Initial candidates: Anthropic Feature Development, Code Review, PR Review Toolkit, Security Guidance, and Superpowers. These are evaluation candidates, not dependencies already installed or selected. Verify permissions, maintenance, compatibility, licensing, and overlap before adoption.
- **Preserve DailyBot assets:** inspect and reuse the existing eng-manager, code-reviewer, test-reviewer, security-reviewer, finding-verifier, and diff-scout agents and their delegation, context-handoff, review, and security skills. Follow the existing agent-patterns bootstrap conventions. Add agents only for demonstrated gaps.
- **Choose the runtime after a small benchmark:** compare Claude-native orchestration/Claude Agent SDK with OpenAI Agents SDK for TypeScript and other suitable maintained options. Evaluate persistence/state, tool access and permission boundaries, handoffs, retries, traceability, cost, and operational complexity. Do not pre-commit to a runtime before this evaluation.
- **Minimal custom layer:** build only DailyBot-specific Engineering Manager workflow, repository integration, state/approval handling, and missing adapters that ready-made components do not provide.

### Proposed responsibilities
1. Engineering Manager: break down approved engineering goals, plan and delegate tasks, coordinate specialists, track dependencies and acceptance criteria, consolidate evidence, and make a merge-readiness recommendation (the `main` merge itself needs owner approval, see `CLAUDE.md` → Authority).
2. Specialist agents, selected from existing and verified ready-made components: planning, implementation, test authoring/execution, code review, security review, and independent finding verification. Avoid redundant roles and duplicate reviews.
3. All work must be auditable: task brief, branch/diff, test evidence, review findings, verifier disposition, and Engineering Manager merge decision.

### Authority and approval model (OWNER DECISION)
- Authority is defined only in `CLAUDE.md` → Authority. The Engineering Manager reviews and recommends merges; it does not merge to `main`, deploy, change VPS/production, or touch real-money execution without the owner's explicit approval for that action.
- **Default-deny controls:** no production/deploy credentials or real-money trading credentials available to coding agents; separate capabilities and approvals; no autonomous changes to risk limits, strategy parameters, exchange permissions, or capital allocation; fail closed on ambiguous or conflicting evidence.

### Sequence and acceptance gates
1. Close R0 with its measured VPS result, finality assessment, and documented disposition.
2. Complete/resolve the existing owner-ordered final-candle, accounting, backup/restore, and forward-validation gates before broadening scope.
3. Run a small non-production pilot on an isolated branch/repository using synthetic or otherwise safe test tasks.
4. Compare the ready-made plugins/skills and orchestration candidates against a written scorecard; adopt only maintained, compatible components with acceptable permissions.
5. Demonstrate reliable task handoff, bounded tool permissions, reproducible tests, independent review, finding verification, durable audit records, and safe failure/retry behavior.
6. Demonstrate that the Engineering Manager's merge recommendations are reliable while merge, deploy and real-money actions remain technically inaccessible without explicit owner approval (any change to that model is a separate owner decision).
7. Only then consider wider rollout. No production deployment or real-money operation is authorized by this plan.

**Current status:** planned/parked; no plugin installed, no orchestration SDK selected, no multi-agent implementation started, and no deployment or real-money authority delegated.


## Future Platform: Reusable AI Engineering Platform (DESIGN RECORDED — IMPLEMENTATION AFTER R0)

The long-term target is a **standalone, domain-agnostic AI Engineering Platform**, not a DailyBot-only agent system. DailyBot will be its first adopter and Exchange domain module; future unrelated products (for example Dating or e-commerce) will use the same platform core with isolated domain modules and context.

- Shared platform capabilities: agent orchestration, reusable agent contracts, workflow/task state, Context Engine, project-scoped memory, structured handoffs, token/cost measurement, quality gates, audit, permissions, model/provider adapters, and observability.
- Domain modules own their business rules, domain knowledge, application code, tests, integrations, secrets, and domain-specific capabilities. Exchange context must not leak into unrelated projects.
- Context optimization is a quality-preserving engineering capability: progressive retrieval, scoped context, structured handoffs, context budgets, careful log/diff compression, and measured model routing. Token reduction never overrides correctness, security, or review quality.
- Reuse-first: evaluate existing DailyBot agents/conventions, maintained ready-made plugins/skills, and established orchestration runtimes. Select components only after a small benchmark; build only missing integration. No runtime, SDK, plugin, or optimizer is selected or installed yet.
- **R0 protection:** until R0 and the owner-ordered reliability work are closed, this remains design/documentation only. Do not change DailyBot production, VPS, containers, trading engine, exchange integration, database, strategies, risk, or deployment for this initiative. Do not create the separate platform repository before the post-R0 gate.
- **Migration:** after R0, create the separate platform repository; inventory and classify DailyBot assets; extract only generic engineering workflows; keep trading/exchange/business code in the Exchange module; integrate through adapters; prove parity and rollback. The live trading bot must not become runtime-dependent on the development platform.
- **Validation:** use a second unrelated domain (e.g. Dating) to prove reuse and context isolation before broader adoption.
- **Authority remains unchanged:** Engineering Manager decides technical merge readiness; only the owner authorizes every deploy and real-money operation/capital/risk decision. Merge is not deploy approval.

Detailed target architecture, context/token principles, migration strategy, authority model, delivery gates, and definition of done: `docs/AI_ENGINEERING_PLATFORM.md`.

**Current status:** design recorded only; no platform repository, implementation, plugin installation, SDK selection, production integration, or authority delegation.


## Context Efficiency / Caveman Decisions (DESIGN RECORDED; PILOT ISOLATED FROM R0)

- Structural context reduction is the primary strategy: small platform bootstrap and project manifest, task-scoped retrieval, project/domain/task memory namespaces, structured agent handoffs, filtered logs/diffs/test output, and minimum necessary agent count. Never preload the whole repository or forward full transcripts by default.
- Context compression must preserve exact errors, identifiers, timestamps, financial/security evidence, test failures, assumptions, and uncertainty. No silent truncation; fail closed when critical evidence is missing.
- Caveman is an optional output-style candidate, not the Context Engine. Test only the official skill-only `/caveman` in an isolated disposable workspace; no global installation or full CLI. Exclude ultracave/megacave, proxy, cloud routing, auto model routing, and Read Less from the first experiment.
- A/B: normal Claude setup vs same setup plus Caveman; four task types (bug fix, code review, test development, technical research); 8-run instrumentation check followed by a second repeat (16 total). Hold model, effort, prompt, starting commit, permissions, and environment constant.
- Measure input, cache-creation, cache-read, output, total processed tokens, model/tool calls, time, cost where available, and task-specific quality. Target >=5% median processed-token reduction with no Critical/High review misses or quality regression. Output brevity alone is not success; decide per task type.
- The 8-pair (16-run) pilot is a SCREENING step only: it cannot statistically confirm a >=5% saving. No permanent adoption without a larger, repeated sample.
- Read Less/input compression is a separate second experiment, only after the Caveman pilot, with explicit evidence-preservation tests.
- No optimizer or skill has been installed. The pilot must not touch the active DailyBot/R0 environment. Detailed protocol and Context Engine decisions: `docs/AI_ENGINEERING_PLATFORM.md`.


### Research & Experimentation Backlog (2026-12-07; BEFORE PLATFORM IMPLEMENTATION)

This is a research gate, not an implementation authorization. Candidate tools are not selected dependencies.

- **Context/tool-output:** evaluate Context Mode for large test logs, lint output, JSON, GitHub lists, and debugging artifacts.
- **Long-session continuity:** compare native compaction, anchored iterative summaries, and structured ledger/handoff.
- **Persistent memory:** compare no memory, Claude-Mem, and project-scoped memory with provenance, invalidation, retention, and domain isolation.
- **Engineering workflows:** benchmark selected patterns from Matt Pocock Skills, Superpowers, and Addy Osmani Agent Skills against the existing DailyBot agent system.
- **Prompt caching:** measure provider-supported stable-prefix caching separately from context compression and subscription usage.
- **Context Engine hypothesis:** evaluate four logical capabilities—Live Context Manager, Context Store, Persistent Project Memory, and Context Optimizer. Do not assume they require four separate services.

**Experiment gates:** isolated non-production workspace; synthetic/sanitized data; controlled A/B conditions; measure end-to-end processed tokens, cache read/write, latency, tool/model calls, correctness, test quality, seeded-defect recall, false positives, evidence recall, and security. Initial screening target is >=5% median end-to-end processed-token reduction with no Critical/High miss or quality/security regression. Vendor benchmarks and GitHub stars are discovery signals only.

**Safety/order:** no global installs, plugins, SDKs, proxies, or production integrations for this research. R0 and owner-ordered DailyBot reliability work remain ahead. Full candidate list, experiment protocols, security constraints, and four-part Context Engine hypothesis are recorded in `docs/AI_ENGINEERING_PLATFORM.md`, section 13.


## Product Backlog System of Record

**Decision:** Product Owner Analyst outputs become structured backlog items in GitHub Issues, organized and viewed through GitHub Projects. The roadmap remains the strategic phase-level source; ADRs remain the source for accepted architectural/product decisions; Issues are the actionable work-item source of truth.

- Use one cross-repository GitHub Project for the overall product portfolio once the platform repository and project structure are established.
- Keep each actionable issue in the repository that owns the implementation: platform-foundation work in the platform repository; Exchange/trading work in the trading application repository. Do not mix domain implementation tickets into the platform repository.
- Represent hierarchy with Initiative/Epic issues linked to Feature and Story/Task issues. Use GitHub issue relationships/links and explicit parent references in issue templates; avoid duplicating the full content of child tickets.
- Organize work with phase milestones and consistent labels for type, domain, priority, risk, and status. Project fields should include phase, priority, status, size/effort estimate, owner/agent role, risk class, and target milestone where supported.
- Every implementation-ready issue must include problem/outcome, user or system value, scope and non-goals, evidence/source links, assumptions, dependencies, acceptance criteria, test/verification expectations, risk/security notes, and the approving decision/ADR reference.
- PO Analyst may draft issues and maintain research links; Engineering Manager may split approved work into technical tasks. Work does not become authorized for implementation until the human Product Owner approves the relevant scope/priority and the phase gate is open.
- Keep research dossiers and decision briefs versioned in the relevant repository under docs/product/ or docs/decisions/; the Issue links to these documents rather than embedding large research reports.
- GitHub Projects is a planning/visibility layer, not a second source of truth. Do not maintain a separate spreadsheet or duplicate backlog in Markdown.
- The active R0 and reliability work remain in their current execution process. Do not create or bulk-import future platform/trading tickets before R0 closes and the phase research is approved.

**Current status:** storage model decided; no GitHub Project board, labels, milestones, issue templates, or future-phase tickets have been created as part of this decision.
