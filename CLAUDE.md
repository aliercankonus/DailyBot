# trading-engine

<!-- Installed by agent-patterns bootstrap. Keep this file lean: everything here is loaded into every agent's context. -->

## Project
- Purpose: Binance USDⓈ-M futures trading bot (long + short) whose backtest and live engine run the same strategy code.
- Stack: TypeScript (Node 22, ESM), PostgreSQL 16, Fastify, Vitest, Docker Compose on a Hostinger VPS.
- Default branch: main
- Plan and phase gates: `docs/PLAN.md`. Why this rewrite exists: `docs/legacy-review.md`.

## Commands
- Install: `npm ci`
- Test (all): `npm test` (Postgres tests also run when `TEST_DATABASE_URL` is set)
- Test (single file): `npx vitest run test/engine.test.ts`
- Lint / typecheck: `npm run typecheck`
- Download data: `npm run download -- --interval 4h --from 2021-01-01` (and `--interval 1h` for B/C)
- Backtest: `npm run backtest -- --strategy trend|pullback|meanrev --split 2025-01-01 --robustness` (strategies in `src/strategy/registry.ts`; each declares its interval)
- Run locally: `npm run migrate && npm run engine` (MODE=paper by default), `npm run api`

## Code conventions
- `src/strategy/*` are pure functions of CLOSED candles. The backtester and `src/engine/engine.ts` call the same object. Never give a strategy a forming candle.
- Indicators return arrays aligned with input; `out[i]` may use only `input[0..i]`. Add a no-look-ahead test for every new indicator.
- The exchange is the source of truth. Every order goes through the `Exchange` interface (`src/exchange/types.ts`); Binance and paper both implement it.
- Every order uses a deterministic client id from `clientId()` so retries never double-enter.
- A position must never be left without a stop: `protectOrClose()` either places the stop or closes at market; if both fail it turns the kill switch on.
- Gates live only in `src/risk/gates.ts`. **Hard cap: 8 strategy/risk gates. A new gate requires removing one.** The execution-safety invariant `EXECUTION_UNSAFE` is not a strategy filter and is outside the cap (owner, 2026-11-30). No symbol- or side-specific special cases, no "probe/bypass/override" exceptions.
- A strategy or parameter change is not done until `npm run backtest` has been re-run and the out-of-sample result is recorded in `PROGRESS.md`.
- Quantities and prices sent to Binance go through `src/risk/precision.ts`.

## Do not touch
- `.env`, API keys, `data/` (downloaded candles). `src/db/schema.sql` must stay idempotent (`IF NOT EXISTS`).
- `.claude/` (installed from agent-patterns; update via bootstrap, not by hand).
- Risk limits in `src/config.ts` (max 2% risk/trade, max 5x leverage) are deliberate; do not raise them.

## Authority (owner, 2026-12-07; single source — other files link here)
- Branch work, commit and push to the working branch: allowed.
- AI Engineering Manager / agents: technical review and merge RECOMMENDATION only.
- `main` merge: needs the owner's separate explicit approval. A merge approval is not a deploy approval.
- Deploy, VPS/container change, strategy activation, risk-limit change, real-money use: each needs its own explicit owner approval.
- This model stays until the multi-agent platform has been built and its reliability proven.
- Infrastructure operations are project- and provider-specific adapters behind a provider-neutral, capability-based execution layer; agents get no unrestricted SSH/root or standing production credentials. Each project declares its own infrastructure targets and allowed capabilities. The future automated platform's read-only inspection pilot may start only after Stage 0 is complete and the real backup/restore gate has passed; this prerequisite does not apply to the owner-approved, in-session report and log reads done today, which may continue. Any production mutation, deployment, restart, restore, firewall/SSH/security change, or trading-impacting action requires the owner's separate explicit approval. Deploys must keep secret values out of model context (no fallback to sending a full compose with secrets). See `docs/AI_ENGINEERING_PLATFORM.md` → Controlled Infrastructure Operations.

## Records (single source of truth)
| Record | Owns |
|---|---|
| `CLAUDE.md` | authority, working rules, safety limits |
| `docs/PLAN.md` | strategic direction, stages, priorities |
| `PROGRESS.md` | current state, evidence, next work |
| `handoff.md` | operational hand-over between sessions |
| ADRs | rationale of accepted architecture/technical decisions |
| GitHub Issues | individual trackable work items |
Other files reference these instead of copying their rules.

## Reuse first (owner rule, 2026-12-07)
- Before building anything new (code, tool, skill, agent, workflow, research method, UI, media pipeline, or business process), first check whether it already exists: in this repo and `PROGRESS.md` (including failed research), in installed skills/plugins, and in public skills, repositories, products, libraries, MCP servers, APIs, templates, design systems, and established workflows.
- Use the three-layer process: **Discovery Engine** finds and deduplicates candidates; **Evaluation Engine** checks fit, evidence, maintenance, license, security, cost, and integration; **Knowledge Repository** records canonical sources, inspected versions, findings, decisions, and provenance. Apply the **Evidence & Research Quality Protocol**: material claims need claim-level source mapping, fact/inference/hypothesis/unknown labels, source suitability and freshness checks, adversarial counter-evidence search, and independent verification. Preserve contradictions and uncertainty; do not treat multiple agents repeating the same source as independent corroboration. The domain-neutral playbook is `docs/research/REUSE_FIRST_DISCOVERY.md`.
- Prefer, in this order: use an existing solution as-is -> adapt a proven solution -> build only when no suitable solution exists or documented gaps justify it. Record search scope, queries, candidates, and why the choice was made.
- Apply this to every domain, not only software: e.g. YouTube/video production, UI/UX, visual design, motion, marketing, analytics, and business workflows. Search the actual delivery chain, not only agent skills.
- Before adopting outside code or skills: check license, maintenance, security, permissions, dependencies, and compatibility with our safety rules. Pin a version/commit; never run unreviewed code against keys, funds, production, or the active R0 environment. Popularity and catalog ranking are discovery signals, not quality proof.
- Proportionality: scale the process to the decision. Small, reversible tasks (bug fix, small refactor, routine check) need only a quick check of the repo, `PROGRESS.md` and installed skills, noted in one line. The full three-layer process, evidence ledger and adversarial search are for material decisions (new dependency, architecture, strategy, security, cost or vendor choice).
- A recommendation is not authorization to install, execute, pay for, or connect a service. Explicit approval and the project-specific authority rules still apply.
- Reuse does not bypass approvals: installing into `.claude/` goes via bootstrap; deploy, VPS, strategy, risk and real-money rules above still apply.

## Agent workflow
- Large or parallel tasks: use `/delegate`. Read-heavy work goes to subagents, which return summaries, not file dumps.
- Before merging: run `/e2e-code-review`. Changes under `src/exchange/`, `src/engine/` or `src/risk/` always get the security reviewer.
- When the context is ~75% full, or before switching sessions: run `/context-handoff`, then resume from `handoff.md`.
- Keep durable progress in `PROGRESS.md` (goal, decisions, done/next).
- Model tiers: haiku for search/extract/classify, sonnet for focused code work, opus for planning and final judgment.
