# Product discovery -> tickets flow: existing repos/methods and token efficiency (2026-12-10)

Research only. V = verified from the fetched primary page this session; U = unverified (search snippet or not fetched).
Hosts blocked in this session: arxiv.org, docs.bmad-method.org (need allowing to verify papers / BMAD docs).
Not repeated: Spec Kit, OpenSpec, Pocock to-spec/to-tickets, Superpowers, Context Mode, Claude-Mem (see benchmark README, skills.md).

## A. Role-based product-flow kits

| Item | License | Activity (V unless noted) | Roles | Decision / debate | Ticket output | Human gate | Hooks / network | Verdict |
|---|---|---|---|---|---|---|---|---|
| BMAD-METHOD v7 | MIT (name trademarked) | 56.5k stars; releases page empty, no date shown | Mary (analyst), John (PM), Sally (UX), Winston (architect), Sofia (slicing), Amelia (dev); optional Murat (test architect) | Party mode / adversarial review: NOT shown on page (U) | briefs, specs, architecture, "tickets" in `_bmad-output/` (files, not GitHub Issues) | only upgrade-migration approval stated | installer `npx bmad-method` (Node 22+, uv, git); telemetry not stated | REFERENCE (adapt role cards + artifact chain) |
| ccpm (automazeio) | MIT | 8.5k stars, 92 commits, no dates shown | no named roles; coordinator + parallel stream agents | none | PRD -> epic -> tasks -> GitHub epic issue + sub-issues (explicit sync); worktrees | agent asks "Ready to..." per phase, no formal gate | needs authed `gh` (token scopes not documented); 15 bash scripts; no telemetry stated; hooks not mentioned | ADAPT the file layout + explicit-sync idea only; do not install |
| Task Master AI | MIT + Commons Clause | 28.6k stars, releases empty | none (task parser + research command) | none | tasks.json from PRD; no GitHub Issues integration | none stated | needs provider API keys in `.env`/MCP config (keys near model context); 36 MCP tools | REJECT (key handling, Commons Clause, own store already planned) |
| MetaGPT | MIT | 71.6k stars; latest dated news 2025-03-10 (stale signal) | PM, architect, project manager, engineer | SOP-driven structured outputs (user stories, requirements, APIs) | documents, not issues | none | Python framework, own runtime | REFERENCE (SOP = typed artifact per role; validates our schema idea) |
| ChatDev 2.0 (DevAll) | Apache-2.0 | 35k stars; 2.0 announced 2026-01-07; 1.0 on branch | user-defined in YAML; 1.0 had CEO/CTO/programmer | configurable workflows, human-in-loop feedback in web UI | code output | UI feedback | FastAPI + Vue stack, needs API_KEY in `.env` | REJECT (different runtime, no Claude/TS fit) |
| Kiro specs (AWS) | proprietary IDE (license U) | docs live | none (single agent) | none | requirements.md (EARS "WHEN..SHALL"), design.md, tasks.md in `.kiro/specs/` | explicit review/approval at each of 3 phases; requirements-first or design-first | IDE product | REFERENCE (EARS acceptance criteria + 3-phase approval) |
| Anthropic feature-dev plugin | see skills.md | already covered | explorers, architects, reviewers | 2-3 architects propose options, user picks | none | user checkpoints | none seen | already ADAPT in skills.md |
| Debate / adversarial review (research) | papers | U (search snippets only) | advocates + judge | "Talk Isn't Always Cheap" (arXiv 2509.05396): debate can be WORSE than one agent; weak agent hurts strong one. D3 (2410.04663): advocates + judge + jury, cost-aware, beats majority vote | n/a | n/a | n/a | USE the narrow form: independent critiques + preserved dissent, judge = owner, not free-form debate rounds |

Sources:
- BMAD https://github.com/bmad-code-org/BMAD-METHOD (V)
- ccpm https://github.com/automazeio/ccpm (V)
- Task Master https://github.com/eyaltoledano/claude-task-master (V)
- MetaGPT https://github.com/FoundationAgents/MetaGPT (V)
- ChatDev https://github.com/OpenBMB/ChatDev (V)
- Kiro https://kiro.dev/docs/specs/concepts and https://kiro.dev/docs/specs/feature-specs/requirements-first/ (U: search snippets only)
- Debate: https://arxiv.org/pdf/2509.05396 , https://arxiv.org/html/2410.04663v4 , https://arxiv.org/pdf/2511.07784 (U)

Findings worth keeping:
- Nobody ships "PO analyst -> structured challenge -> owner decision -> planner" with kept dissent and owner gate as we need. BMAD is closest on roles; ccpm closest on GitHub Issues; Kiro closest on per-phase approval. None enforces least privilege or secret isolation; all rely on the host agent's permissions.
- Common chain across BMAD, MetaGPT, Kiro, ccpm: brief/PRD -> design -> task list, each a file in the repo, each with testable acceptance criteria. That chain is the reusable part; the personas are prompts.
- GitHub-Issues-as-store: ccpm keeps local files as working source and syncs explicitly. Fits us: our `gh` is REST-only here (GraphQL refused, `gh issue` porcelain fails), so sub-issue creation must use `gh api` REST; ccpm's `gh-sub-issue` extension is GraphQL-based (U) and should not be used.
- Reuse-first verdict (CLAUDE.md rule): no install. Vendor nothing now; copy ideas (role cards from BMAD, EARS criteria from Kiro, explicit sync from ccpm). Record "searched, not adopted" in PROGRESS.md.
- Re-verify before any POC: BMAD release/telemetry (page shows none), ccpm token scopes, debate papers (arxiv blocked).

## B. Context / token efficiency rules

1. Multi-agent costs ~15x chat tokens; a single agent with tools ~4x. Token usage alone explained ~80% of variance on BrowseComp. Use multi-agent only when value justifies it. V https://www.anthropic.com/engineering/multi-agent-research-system
2. Do NOT use multi-agent when agents need shared context, have many dependencies, or the task has few parallel parts (Anthropic names most coding tasks). So: parallelize discovery/critique (breadth), keep implementation of one ticket in a single agent. V same URL.
3. Scale effort to complexity: simple = 1 agent, 3-10 tool calls; comparison = 2-4 subagents, 10-15 calls each; complex = 10+ subagents. Early failure was 50 subagents for a simple query. Encode these caps in the PO Analyst brief. V same URL.
4. Model tiering: Opus lead + Sonnet workers beat single Opus by 90.2% on their internal research eval (their number, their task). Use opus for PO Analyst final brief and judgment, sonnet for critics/planner, haiku for search/extract. V same URL + CLAUDE.md tiers.
5. Delegation brief = objective, output format, tool/source guidance, task boundaries. Vague briefs cause duplicated work. V same URL.
6. Subagents explore in clean windows and return condensed summaries, "often 1,000-2,000 tokens". Set that as a hard cap on critic returns. V https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
7. File artifacts, not transcripts: subagents write outputs to storage and pass lightweight references (path + one-paragraph summary) to the coordinator. V multi-agent URL. Our handoff = path to brief.md + schema fields, never prior conversation.
8. Just-in-time retrieval: pass identifiers (paths, issue numbers), load content on demand; preload only small stable files (CLAUDE.md). V context-engineering URL.
9. Structured note-taking / memory: persist plan and progress outside the window (NOTES.md or memory tool); assume interruption. Memory tool is client-side, you own storage and must block path traversal; keep it to `/memories`. V https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool
10. Compaction + tool-result clearing: clear old raw tool results first (lightest compaction), compact whole history only near the limit; keep decisions, open bugs, constraints. Pair compaction with memory so key facts survive. V context-engineering URL and memory-tool page. Context-editing page itself not fetched (U for its numbers; do not cite "84% / 39%" figures).
11. Fresh subagent when the window nears the limit rather than dragging a bloated context: lead saves plan to memory first (window truncation beyond 200k tokens in their system). V multi-agent URL.
12. Prompt caching: order is tools -> system -> messages; a change at one level invalidates it and everything after. Put stable role card + schema + CLAUDE.md first, variable brief last. Read = 0.1x base input (0.05x on Opus 5.5 / Sonnet 5.5 per docs), 5-min write 1.25x, 1-hour write 2x, default TTL 5 min refreshed on each hit, up to 4 explicit breakpoints, min cacheable prefix 512 tokens on the 5.5 family (1,024-4,096 on older). Don't put timestamps before the breakpoint; changing `tool_choice` or toggling images invalidates system. For a critic fan-out, make the first call write the cache before parallel calls, otherwise each pays the write (inference from docs, U). V https://platform.claude.com/docs/en/build-with-claude/prompt-caching
13. Keep tool sets minimal and non-overlapping; ambiguous tools degrade agents. Tool-description rewrites cut task time 40% in Anthropic's test. V both Anthropic URLs.
14. Start with a minimal system prompt, add rules only after observed failures; few canonical examples over edge-case lists. V context-engineering URL.
15. Do not over-compress: cutting tokens per request too hard raised tokens per task (agent re-reads). Factory eval, secondary. U (from docs/agent-patterns/research.md; https://docs.factory.ai/guides/power-user/evaluating-context-compression.md).
16. Multisession pattern: initializer writes progress log + feature checklist; each session reads them first, works one feature at a time, marks done only after end-to-end verification. V memory-tool page; long form https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents (linked from docs, not fetched).
17. Evaluate cheaply: start with ~20 realistic tasks and an LLM-judge rubric (accuracy, completeness, tool efficiency, 0-1 score). Fits the platform doc 14.5 scorecard. V multi-agent URL.
18. Debate caveat: more rounds are not free accuracy; use one critique round with distinct lenses, keep disagreements verbatim (also cheaper). U (arXiv snippets above).

Cost guide for our flow (estimate, not measured): 1 PO Analyst + 3 critics + 1 revision + 1 planner is about 6 agent runs. Expect several times a single-agent brief, bounded by rules 3, 6 and 12. Measure it in POC 1 against a single-agent baseline.

## Proposed design for our PO -> ticket flow

Principle: roles are prompts + typed files; the repo (PR) is the record; GitHub Issues are an output, not the working store (ccpm lesson); owner gates between phases (Kiro lesson).

1. Intake: owner states the question. Manager creates `docs/product/<slug>/` (file-based artifacts; only paths pass between agents).
2. PO Analyst (opus, read + web, no write outside the folder) writes `brief.md`: problem, options (>=3 incl. "do nothing" and "reuse existing"), trade-offs, recommendation, risks, acceptance criteria in EARS form (Kiro/BMAD analyst idea). SkillFinder output is a required section (CLAUDE.md reuse-first).
3. Structured challenge, one round, parallel, sonnet, each read-only with a distinct lens: Reuse (SkillFinder), Feasibility/cost (Planner), Risk/Security, domain specialist if relevant. Each returns `critique-<role>.md` capped ~1,000 tokens: verdict, top 3 objections with evidence, what would change my mind. No agent sees another's critique (independence, avoids debate degradation).
4. PO Analyst writes `decision.md`: recommendation plus a "dissent" table copied verbatim from critiques (not averaged) and the open questions for the owner.
5. GATE 1: owner decides (approve / change / reject). Recorded in `decision.md` with date. Nothing downstream starts without it. Strategy, risk-limit, deploy, real-money items are flagged "needs separate approval".
6. Planner (sonnet, ticket/ADR write only) produces `design.md` (+ ADR if architectural) and `tickets.md`: each ticket = goal, EARS acceptance criteria, files/interfaces, dependencies, test plan, size cap (one agent, one worktree). Vertical slices (Pocock to-tickets / BMAD slicing idea).
7. GATE 2: owner reviews the ticket list (or a delegated plan-review agent reports to owner); then explicit sync: a small script/`gh api` REST call creates Issues from `tickets.md`, labels `agent-ready`, links the decision file. No GraphQL, no token in model context (the sync runs under the human/host credential).
8. Manager runs implementation per ticket (existing flow: developer worktree -> tester/reviewer/security/verifier -> merge recommendation -> owner main-merge approval). Single agent per ticket (rule 2).
9. Handoff schema between phases (<= ~300 tokens each): `{artifact_path, status, decisions[], open_questions[], risks[], next_owner, approvals_needed[]}`; never forward transcripts.
10. Efficiency: stable role cards + schema first for caching; haiku for search/extract; effort caps from rule 3; log tokens per phase to compare with a single-agent baseline.

Adopt-from list: BMAD (role card shapes, analyst/PM/architect/slicer split), Kiro (EARS criteria, per-phase approval), ccpm (local files as working source, explicit sync, worktrees), MetaGPT (typed artifact per role). Install nothing; revisit after the Stage 0 gate and POC 1.
