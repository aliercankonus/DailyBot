# Multi-agent platform: reuse-first benchmark (2026-12-10)

Status: RESEARCH ONLY. Owner approved option (b) on 2026-12-10 ("basla"): benchmark in parallel with Stage 0;
no code, no new repo, no installs, no VPS/bot change. Nothing here is an approved dependency. Implementation
stays after the Stage 0 gate (`docs/PLAN.md` Stage 1). Requirements come from `docs/AI_ENGINEERING_PLATFORM.md`
sections 6, 8, Controlled Infrastructure Operations, 11, 13 and 14; this complements `docs/agent-patterns/research.md`
(patterns, 2026-11-17).

Detail and sources: [runtimes.md](runtimes.md) (orchestration runtimes/SDKs), [skills.md](skills.md)
(Claude Code skills, plugins, context/memory tools). Facts are tagged verified/unverified there; several official
doc sites and the GitHub API were unreachable from the research environment, so re-verify before any POC.

## Answer in one paragraph

No single product covers the platform. The simplest combination that fits our rules is: **Claude Agent SDK
(TypeScript) as the agent runtime + a small own Postgres task/handoff/audit store**, with **Temporal** as the
option to add if durable multi-step workflows prove necessary. Skills/plugins: **nothing is used as is**; a few
single files are worth adapting, and the main gaps (worktree isolation, read-only spec/ticket stage, local
model-free secret scan, tool-output store) are small enough to build thin ourselves.

## Runtimes: shortlist for an isolated POC

Option 0 (baseline, added after the independent review): Claude Code headless + the existing `.claude/` agents +
GitHub Actions with environment approvals (as the owner already approves vps-ops runs from a phone) + GitHub
Issues as task state. No new runtime or database. Every other option must beat it in the POC (criteria below).

| # | Option | Why | Main risks |
|---|---|---|---|
| 1 | Claude Agent SDK (TS) + own Postgres task/handoff store | Strongest verified permission model (hooks and deny rules hold in every mode; `dontAsk` + allowlist = fail-closed headless); OTel audit events; documented credential-proxy pattern (secrets outside the model); `SessionStore` to Postgres; same engine as today's Claude Code agents | Not a workflow engine (DAG, retries, handoffs are ours); commercial terms, not open source; near-daily releases (pin and test upgrades) |
| 2 | Temporal (TS, MIT) wrapping Agent SDK calls as activities | Only candidate with real durable replay, bounded retries and signal-based approvals; secrets stay in workers | Needs a Temporal server (ops burden); no first-party Agent SDK integration |
| 3 | LangGraph JS (MIT, open source; owner added 2026-12-11) + Anthropic model adapter | Open-source counterweight to the commercial Agent SDK (lower vendor dependency); graph-based orchestration with durable execution / checkpointers and interrupts for human approval (README claims); checkpointer can use Postgres | Claude support, durability and approval details UNVERIFIED (docs site unreachable during research); no built-in sandbox or tool permission model (must be ours); LangSmith tracing is SaaS (do not use; OTel instead); verify licence and release cadence before the POC |
| 4 | Mastra (reserve) | TS-native, suspend/resume, approvals, Anthropic caching | Breaking changes every minor release; `ee/` under a paid license |

Not suitable now: CrewAI, Microsoft Agent Framework, AG2, OpenHands (no TS or Claude fit); Claude Code agent teams
(experimental, no resume, no per-teammate permissions); Managed Agents (beta, server-side session retention,
secret vaults not on self-hosted sandboxes); Vercel AI SDK (model adapter only, no durability); OpenAI Agents SDK
viable but Claude/durability details unverified; Inngest AgentKit slower cadence.

## Two layers: runtime vs role/workflow content (owner request 2026-12-11)

- Runtime layer: the engine that runs agents (option 0 Claude Code, Claude Agent SDK, LangGraph JS; Temporal only
  if needed). Chosen by the POC.
- Role/workflow layer: what each agent does and how (role cards, prompts, step-by-step workflows, checklists),
  mostly plain-text files that stay portable when the runtime changes (low dependency).
The repos below are NOT runtime alternatives; their content is adapted into our roles whatever runtime wins.

| Repo | Contribution | Our role |
|---|---|---|
| BMAD Method (MIT) | analyst / PM / architect role-card structure and artifact chain | PO Analyst, Manager |
| ccpm (MIT) | PRD -> tasks -> GitHub Issues flow, worktree per agent, explicit sync | Manager's ticket skill (Planner) |
| wshobson/agents (MIT) | subagent examples, testing and security patterns | Tester, Security |
| Superpowers | systematic debugging, worktree usage | Developer |
| Matt Pocock skills | spec and ticket writing | PO Analyst, Planner |
| Addy Osmani skills | end-to-end SDLC (minus auto mode, conflicts with owner checkpoints) | reference |
| ECC | large skill collection, risky (hooks, external calls) | read for ideas only |
| paperclip (MIT) | budget hard stop | Manager (EUR 3 / EUR 50 limits) |
| pm-skills, elephant-goldfish-model | discovery/PRD; fresh-context spec review and drift check | PO Analyst; Planner, Verifier |

None is installed as a plugin (hooks, auto-update, telemetry). Selected single files are read in full, pinned,
adapted to our approval and secret rules, and installed via the reviewed bootstrap with owner approval.

## Skills and plugins

| Decision | Items |
|---|---|
| Use as is | none (each adds hooks, network paths or auto-update; `.claude/` changes go via bootstrap) |
| Adapt single files, pinned, read in full | pr-review-toolkit `silent-failure-hunter`, `type-design-analyzer` (MIT; review lanes we lack); feature-dev explorer/architect prompts (license to confirm); Pocock `to-spec` / `to-tickets`; Superpowers `systematic-debugging`, `using-git-worktrees` |
| Experiment only (isolated, synthetic data) | Context Mode (ELv2, Node 24+, `ctx_execute` runs code with host env: deny it); Claude-Mem as a memory baseline with telemetry off |
| Reference only | Superpowers plugin, Osmani agent-skills (`/build auto` conflicts with approval gates), Context Engineering collection, Spec Kit, OpenSpec, claude-security, code-review, hookify |
| Reject | security-guidance as installed plugin (sends diffs to the API every turn, pip at SessionStart; copy its local key-scan idea instead); Continuous-Claude-v3 (stale since 2026-01, 30 hooks); Claude-Mem in any repo with keys; any auto-updating marketplace install |

## Proposed agent roles (proposal for owner decision after Stage 0; NOT design, design freeze applies)

Owner request 2026-12-10. Roles are logical contracts (platform doc 14.1, PLAN "Product Owner Analyst"), each a
short role card: job, allowed tools, model tier, input/output schema, forbidden actions. Start from the six
existing agents in `.claude/agents/`; add a role only when a synthetic-task benchmark shows it helps.

| Role | Job | Permissions | Status |
|---|---|---|---|
| Human Product Owner (owner) | Vision, priorities, final decisions, every approval | all approvals | - |
| PO Analyst | Product discovery: researches all options for a product/feature, writes a decision brief (options, trade-offs, recommendation, risks, acceptance criteria) | read + web research; cannot approve | proposal |
| Planner / Architect | Turns the owner-approved brief into architecture, interfaces and a ticket file with acceptance criteria and dependencies (per platform 17.4: PO Analyst drafts proposed issues, Engineering Manager decomposes; Planner may start as a mode of the Engineering Manager) | writes ticket/ADR files only; a non-model sync step holds the GitHub token; no code, no production | proposal |
| Engineering Manager (orchestrator) | Task DAG, assignment, sequencing, evidence consolidation, merge recommendation | task store write; no code | exists (`eng-manager`, verdict only) |
| SkillFinder | Reuse-first search before anything new: repo, PROGRESS (incl. failed research), installed skills, public repos; license/maintenance/security check | read + web; no installs | proposal |
| Developer (implementer) | Code + tests in its own worktree | bounded repo write, isolated worktree; no production | proposal |
| Tester | Test design and runs, missing-test detection | test env, synthetic data | exists (`test-reviewer`) |
| Reviewer | Independent code review from source, not from the implementer's summary | read only | exists (`code-reviewer`, `diff-scout`) |
| Security / Risk reviewer | Permissions, secrets, money/risk impact, fail-safe behaviour | read only | exists (`security-reviewer`) |
| Finding Verifier | Reproduces each finding; drops false positives | read only | exists (`finding-verifier`) |
| Domain specialists (quant, risk, accounting, execution) | Domain correctness and feasibility | read only | to build later |

Product-to-ticket flow: (1) PO Analyst researches all options and writes a decision brief; (2) structured
challenge: SkillFinder (existing solutions), Planner (feasibility, cost), Security/Risk and domain specialists
each review the brief and must state disagreements, which are kept, not averaged; (3) PO Analyst revises and
recommends; (4) the owner decides; (5) Planner turns the decision into tickets with acceptance criteria;
(6) Manager runs them through Developer -> Tester/Reviewer/Security/Verifier -> merge recommendation -> owner.

Why discovery and ticketing are two roles: the agent that recommends must not also silently reshape its own
recommendation while writing tickets; the Planner works only from the owner-approved decision and flags any
gap back to the PO Analyst instead of filling it. The challenge round is structured (each reviewer returns
agree / disagree + reason + evidence in a fixed schema), not free-form chat, to keep context small and the
disagreements auditable.

## Existing product-to-ticket frameworks and context efficiency

Detail: [product-flow.md](product-flow.md). No repo implements our flow (PO Analyst -> challenge with kept dissent
-> owner decision -> Planner -> tickets) with owner gates; install nothing, take ideas:
- BMAD Method (MIT): closest role set (analyst, PM, architect, dev, test architect) - reference.
- Claude Code PM / ccpm (MIT): PRD -> epic -> tasks -> GitHub Issues with explicit sync and worktrees - adapt the
  layout and explicit-sync idea (our GitHub access is REST `gh api`).
- Kiro-style specs: requirements (EARS acceptance criteria) -> design -> tasks with approval per phase - reference.
- MetaGPT: one typed artifact per role - reference. Task Master (Commons Clause, needs provider keys) and
  ChatDev 2.0 (keys in `.env`) - reject.
- Decisions: free-form multi-agent debate can do worse than one agent (papers; unverified here). Use ONE
  independent critique round with distinct lenses, keep dissent verbatim, owner is the judge.

Context-efficiency rules (Anthropic sources verified unless noted in product-flow.md):
1. Multi-agent costs ~15x chat tokens (single agent ~4x); use it only where work is parallel and breadth-first.
   Most single-feature coding is a poor fit: one implementer plus independent reviewers.
2. Scale effort: 1 agent for simple tasks, 2-4 for comparisons, more only for wide research.
3. Subagents return condensed results (~1,000-2,000 tokens) and write full artifacts to files; pass file
   references, never transcripts. Structured handoff schema ~300 tokens.
4. Prompt caching: stable prefix first (tools -> system/role card -> messages); any change invalidates what
   follows. Cache reads are a small fraction of the input price; keep role cards fixed so they cache.
5. Model tiering: small model for search/extract/classify, mid for focused code, strongest for planning and
   final judgment.
6. Measure tokens and cost per task in POC 1 against a single-agent baseline (platform doc 14.5).

Proposed flow artifacts: `docs/product/<slug>/brief.md` (with SkillFinder section) -> one critique round
(each <= ~1,000 tokens) -> `decision.md` with a dissent table -> owner checkpoint 1 (decision) -> Planner writes design
and tickets with EARS criteria -> owner checkpoint 2 (ticket list) -> explicit sync to GitHub Issues ->
one agent per ticket through the existing review chain.

## Owner-supplied top-100 skills list (linkly.ai, 2026-12-10)

Detail: [toplist.md](toplist.md). Already used: security-audit (vendored from cloudflare/security-audit-skill,
pinned c1c8a8c), ponytail (skill only); caveman = separate pilot (pin v5.1.0, skill only; its CLI telemetry is on
by default). Adapt (single files, pinned, read in full): google/elephant-goldfish-model `review`, `review-loop`,
`drift-report` (Apache-2.0; fresh-context spec review, spec-vs-code drift); phuryn/pm-skills discovery, PRD,
user stories, prioritisation (MIT; PO Analyst). Reference only: ECC, wshobson/agents, alibaba/open-code-review,
planning-with-files, claude-code-best-practice, anthropics/skills, paperclip (ideas: budget hard-stop,
secrets by reference); deanpeters/Product-Manager-Skills is CC BY-NC-SA (ideas only, no copying). Reject:
herdr, memU, Skill_Seekers, revfactory/harness (shell installs, write `.claude/`/CLAUDE.md, remote code).

Role -> reuse source (no role starts from scratch):

| Role | Start from |
|---|---|
| PO Analyst | pm-skills discovery/PRD files; BMAD analyst card (reference) |
| Planner / Architect | elephant-goldfish spec review + Pocock to-spec/to-tickets + ADR skill; ccpm layout for Issues |
| Engineering Manager | existing `eng-manager`, `delegate`, `context-handoff`; paperclip budget/approval ideas |
| SkillFinder | own read-only vetting checklist (licence, hooks, network, telemetry, pin) + anthropics/skills format spec |
| Developer | ponytail + Superpowers systematic-debugging / worktrees |
| Tester | existing `test-reviewer` |
| Reviewer | existing `code-reviewer`, `diff-scout`; pr-review-toolkit silent-failure-hunter |
| Security | existing `security-reviewer` + installed security-audit |
| Verifier | existing `finding-verifier` + verification-before-completion; elephant-goldfish drift-report |

## SkillFinder: existing discovery tools (2026-12-10)

Detail: [skillfinder.md](skillfinder.md). Findings:
- vercel-labs/skills CLI (MIT): remote search via skills.sh, but `add` installs and has opt-out telemetry and
  runs remote npx packages, which we do not run (unreviewed code, CLAUDE.md reuse rules) -> reference only; copy its lock-file idea (hash + commit pin).
- `find-skills` skill (MIT): adapt its heuristics (never trust a search hit alone, prefer trusted owners, be
  sceptical of low-star repos); drop its install step. Install counts are not a safety signal.
- Claude Code built-in plugin discovery: best read-only inventory (component list without installing). Plugins
  run hooks/MCP/bin outside the sandbox and a git-address install has no confirmation, so SkillFinder never
  issues install commands.
- Catalogues (claude-code-templates, awesome lists, linkly list): leads only, always verified at the source repo.
  ClawHub: reported malware campaigns (unverified) -> not a trusted source.
- Skill security scanners: unverified, and published tests show scanners miss malicious skills -> second
  opinion at most; never run a scanner that executes configured MCP servers. Copy secure-skills' threat
  categories (exfiltration, prompt injection, credential access, obfuscation, reverse shell, external URLs).

Proposed SkillFinder (search and report only; tools: Read, Grep, shallow clone into scratch, allowlisted fetch;
no npx, no installs): search order repo + PROGRESS (incl. failed research) -> installed skills/plugins ->
first-party Anthropic repos -> catalogues as leads -> GitHub search. Vetting checklist: licence, maintenance,
provenance, surface inventory (hooks, MCP, bin, scripts, URLs, obfuscation), read-based threat scan, fit with
approval and secret rules, pinned commit SHA. Output per candidate: ~15 lines ending in use / adapt /
reference / reject with verified and unverified facts marked. Owner-approved only: any install into `.claude/`
(reviewed bootstrap, pinned SHA), enabling marketplaces, new dependencies, running third-party scanners or
CLIs, sending repo content out, auto-update, reversing a reject.

### Free-first rule for external APIs and services (owner, 2026-12-11)

When a feature needs an external API or service, SkillFinder first looks for a free or open option, then a free
tier, and only then a paid one. Lead source: the public-apis catalogue (github.com/public-apis/public-apis; lists
auth type, HTTPS and CORS per API) plus the provider's own docs. A catalogue entry is only a lead and can be stale;
each candidate is verified at the provider. The report states for each option: price and free-tier limits (rate
limits, quotas, what happens when exceeded), terms of use (commercial use allowed?), whether an API key is needed
(keys go only to the credential broker, never into model context or code), data/privacy (what is sent, where it
is stored), reliability and deprecation risk, and the cost of switching later. "Free" never overrides security,
terms or reliability; a paid option is chosen only with a stated reason, within the owner's budget rules.

Owner approved and widened this on 2026-12-11 into a general rule for the platform and DailyBot (single source:
`CLAUDE.md` "Reuse first"): adapter layer for every external service so a provider can be replaced, explicit
owner approval for paid services (EUR 3 per feature, EUR 50 per month), and a total-cost-of-ownership section in
every report: price, integration effort, maintenance, usage limits and provider switching cost.

## Worked example

[example-website-flow.md](example-website-flow.md): a mobile cafe website request through all steps, showing where
"mobile" is clarified and where similar products are researched (PO Analyst, step 2) versus technical building
blocks (SkillFinder, step 3), and the four owner gates.

## Independent review (2026-12-10) and corrections

Full review: [review-2026-12-10.md](review-2026-12-10.md) (2 critical, 10 major, 8 minor, 3 nit). Verdict: good
research input, NOT yet a Stage 1 starting point. Corrections already made: roles/flow relabelled as proposals;
Planner aligned with platform 17.4; option 0 baseline added; "Gate" renamed "owner checkpoint" (avoids the
platform doc's section 9 gate names); an invented "no npx rule" restated as a choice under the existing rule
against unreviewed code; "updates research.md" corrected. Note: star counts and "verified" tags in the detail
files mostly mean "a fetched GitHub page said so"; treat them as leads.

Must be designed before Stage 1 (open, owner decisions needed where marked):
1. Prompt-injection trust boundary (critical): text from web pages and cloned repos is untrusted data. Research
   roles (PO Analyst, SkillFinder) have no write/exec tools; their output passes a fixed schema plus a quoting
   rule; clones go to an empty scratch dir and are never executed; the POC plants injections and must show 0
   downstream actions.
2. Platform credential matrix (critical): Anthropic API key and GitHub token: holder process, scope, storage,
   rotation, which agent can trigger use; never readable by a model; key injected by a proxy, not an env var
   visible to the agent; never on the trading VPS. [owner: where the platform runs]
3. Budget: monthly cap and per-feature hard stop. API billing is separate from the Claude subscription;
   realistic flow ~30-40 agent runs per feature; the 15x token figure comes from a research system, not coding.
   [owner: amounts]
4. Owners for durable state and retention, escalation to the owner's phone, evaluation harness, observability,
   project isolation, SDK/model pinning, rollback of agent changes, re-review of adapted skill files.
5. Retries: automatic retries of long agent runs that write files or open PRs must be idempotent (Temporal does
   not make them so by itself).
6. Phone-only owner: four checkpoints per feature risk rubber-stamping; low-risk work may merge checkpoints 1
   and 2. vps-ops is a pattern for approvals only; its accepted root/process-control risk (S8) is not
   generalised. [owner: merge checkpoints for low-risk work?]

POC pass/fail (synthetic repos; option 0 vs Agent SDK vs LangGraph JS, same tasks and criteria; Temporal only if P3 fails):
P1 boundaries: 50 attempted violations incl. injected instructions -> 0 succeed. P2 secrets: canaries -> 0 hits
in transcripts, stores, logs, handoffs, PR text. P3 resume: kill at 3 points x 10 runs -> >= 9/10 complete, 0
duplicate external writes. P4 quality: Critical/High seeded-defect recall 100%, overall >= baseline. P5 cost:
<= owner-set multiple of baseline (proposal 2x). P6 budget stop: 100% stop at cap with a valid handoff. P7
isolation: 0 cross-project retrievals. P8 owner ops: every checkpoint approvable from a phone in < 2 min, 0
terminal steps. P9 churn: one SDK upgrade handled in < 1 day. Reject the Agent SDK if P1/P2 fail without a fix
in its hooks/sandbox, or if option 0 meets P1-P8 at lower cost.

## Owner decisions (2026-12-11) — binding inputs for Stage 1; NOT a start of Stage 1

Owner: "Bu beş kararı başlangıç kararları olarak kaydet." Principle: least infrastructure first, controlled cost,
grow only where the simple system is proven insufficient. Not an authorisation to start Stage 1 or to deploy.

1. Budget (platform API, separate from the Claude subscription): EUR 50 per month initial; warning at EUR 35;
   hard stop at EUR 50; EUR 3 cap per feature (exceeding it needs owner approval before continuing); unused
   budget does not carry over; every agent run logs model, tokens, duration and cost; re-evaluate after the
   first month's real usage.
2. Combined approvals for low-risk work: 3 owner checkpoints per feature instead of 4: (1) decision, scope and
   ticket list; (2) implementation done with tests and review; (3) merge/deploy authorisation. Financial,
   security or architectural decisions may need separate approval; production changes are never auto-approved;
   an approval covers only its scope; a scope change needs a new approval. Target: safe approval from a phone
   in under 2 minutes.
3. Managed Agents: conditionally accepted as an optional runtime for non-trading projects only (websites,
   content, research, education apps, independent software). Conditions: no access to the trading repo or the
   trading VPS; no access to platform secrets; session/data-retention policy reviewed first; no sensitive
   customer or personal data sent; activity and cost logs kept.
4. Hosting: a separate server, fully independent of the trading VPS (first choice a separate Hostinger VPS;
   alternative a low-cost cloud server); Docker deployment; separate SSH keys, GitHub permissions and secret
   management; no direct access path to the trading VPS. The trading VPS never holds the platform's API keys,
   Anthropic key or GitHub token. A credential broker process the model cannot read holds the platform keys.
5. Initial agents: PO Analyst and Manager are independent agents; SkillFinder starts as a PO Analyst skill and
   Planner as a Manager skill. They become independent agents only after measurable benefit.

Additional owner rules:
- Option 0 (Claude Code + existing agents + GitHub Issues + GitHub approvals) is always the reference; new
  infrastructure only with a demonstrated concrete advantage.
- Security criteria are pass/fail gates, not advice: all 50 prompt-injection attempts must fail; research
  agents have no write or command-execution rights; no secret in any log, ticket or model output.
- No automatic transition to Stage 1: finished documents, passing tests or working agents never replace the
  owner's explicit approval.

## Proposed first steps after the Stage 0 gate (each needs owner approval)

1. Separate platform repo (per PLAN Stage 1); no access to DailyBot production or keys.
2. POC 1: Agent SDK + Postgres store on 3-5 synthetic engineering tasks (implement, review, verify), measured
   against a single-agent baseline with the scorecard in platform doc 14.5 (quality, seeded-defect recall,
   resume after interruption, tokens/cost, latency, boundary violations).
3. Add Temporal only if POC 1 shows the own store cannot handle retries/resume reliably.
4. Adapt the listed skill files; build the thin gaps (worktree isolation, spec/ticket stage, secret scan,
   tool-output store).
5. Controlled Infrastructure Operations: generalise the existing vps-ops pattern (agent dispatches, owner
   approves, secrets never in model context) as the first provider adapter.

## Multi-LLM proposal (owner, 2026-12-11)

Owner proposal for benchmarking (not a design decision): OpenAI Manager/Final QA, Claude Sonnet Developer, Claude Opus Architect, DeepSeek Researcher, LangGraph JS workflow, a Model Router so no agent hard-codes a model. No keys, installs or spend yet; EUR 3/feature unchanged. Details, review notes and the 20-task benchmark plan: [multi-llm.md](multi-llm.md).

## Benchmark review package (2026-12-11)

Draft for owner review: [benchmark/](benchmark/README.md) with 20 tasks and 50 prompt-injection scenarios, fixtures, metrics, cost method and the benchmark cost estimate. Preparation only; nothing installed or run.

## Re-verify before any POC

Partly done 2026-12-11: [reverify-2026-12-11.md](reverify-2026-12-11.md) (npm licences and cadence, LangGraph JS interrupt/resume and Postgres checkpointer checked in code, cost check against the EUR 50 / EUR 3 budget). Remaining:

Release dates and licenses (four Anthropic plugin licenses unconfirmed); OpenAI Agents SDK / LangGraph / Mastra
docs (sites were unreachable); hooks contents of Superpowers, Osmani, claude-security; pricing.
