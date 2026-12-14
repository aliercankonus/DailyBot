# Stage 1 kick-off prompt (for a new session on aliercankonus/agent-platform)

Paste everything below the line into the new session as the first message.

---

You are starting **Stage 1: the multi-agent engineering platform**. It is a separate, domain-neutral project. DailyBot (a Binance futures bot) is one project that will later run on this platform, like a Dating app or a web UI. Owner decision 2026-12-14: Stage 1 does not wait for DailyBot's Stage 0 and runs in its own repository and sessions.

## Owner and working style
- Answer the owner in short, plain Turkish. They work from an iPhone.
- They want speed and parallel agent work. Do technical work yourself and report: what was done, why, and the evidence.
- Ask for an approval with one question per item, naming the action and its target. Put the question in its own final paragraph. An ambiguous reply is not an approval.

## Repositories
- **This repo:** `aliercankonus/agent-platform` (private, new). All Stage 1 work goes here.
- **`aliercankonus/DailyBot`:** public; read only, never push. Clone it read-only to read these files:
  - `CLAUDE.md`: the owner's authority policy and the reuse-first rule.
  - `docs/PLAN.md` → "Stage 1": goal and gate.
  - `docs/AI_ENGINEERING_PLATFORM.md`: the recorded platform design.
  - Use branch `claude/final-candle-confirm` for the newest PLAN text.
  - `docs/research/2026-12-multi-agent-benchmark/` and `PROGRESS.md`: earlier multi-agent research and its conclusion (one implementer plus independent reviewers). Read these first; do not redo them.
- **`aliercankonus/agent-benchmark`:** private, Stage A of the benchmark. The Claude App has no access to it.
  - Read its state through `aliercankonus/agent-benchmark-work`, refs `bot/status` (status.txt) and `mirror/stage-a`.
  - Agents deliver by pushing `ready/<name>` to the work repo. The bot imports it to `bot/import/<name>`. The owner approves by creating `approved/<name>`, and the bot then merges it.
  - The scheduled import does not fire reliably; the owner presses "Run workflow" on bot-import.
- **`aliercankonus/agent-benchmark-sealed`:** NEVER access it. Do not `add_repo` it, do not read it, and do not try to.
  - The barrier is that the Claude App is installed on "Only select repositories" without it, and it is private.
  - A direct read from a session was refused with 403 on 2026-12-14.
  - If the App is ever switched to "All repositories", the barrier is gone: warn the owner.

## Authority (from DailyBot CLAUDE.md, applies here too)
- **You decide alone:** code, tests, reviews, refactors, architecture choices among technical options, docs, CI fixes, security fixes.
- **Owner approval required, separately, per item:**
  - every merge to the default branch;
  - strategic and business decisions;
  - any spending: API keys, paid APIs, the API budget for agent runs;
  - secrets;
  - installing anything on a server;
  - running the benchmark or POC with paid models;
  - any production integration.
- **Never touch DailyBot production:** no vps-ops dispatches, no VPS access, no changes to the DailyBot repo, engines or data. Any future contact with DailyBot follows DailyBot's own rules and approvals.

## Safety rules
- Never print, request or commit secrets: keys, tokens, `.pem` files, passwords. Never read `.env` values. Never dump the whole environment (`env`, `printenv`). Never read or log AWS variable values.
- Report security status as PASS / FAIL / NOT PROVEN. A security feature that has not been proven counts as unverified, even if it exists. Never mark an untested criterion PASS.
- Commits: no model identifiers. Use the session's commit trailer. GitHub only through `gh api` REST.
- Reuse first: before building anything, check existing skills, plugins, repos and libraries. Order of preference: use as is → adapt → build. Record what was searched and why the choice was made. Check licence, maintenance and security, and pin versions.

## State on 2026-12-14
- **Benchmark success criteria:** approved as final on 2026-12-11. No changes after results. The report shows every arm and model, failed ones included.
- **Stage A owner items, all closed:**
  - vocabulary licence email: not pursued (owner decision, recorded as such, not PASS);
  - bot App PEM: cleaned up (owner-reported; the next bot-import run proves the kept key);
  - sealed repo isolation: light option (see above).
- **Stage A overall acceptance and merge:** NOT approved yet. Still NOT PROVEN: AWS alternative paths and real token permissions.
- **Allowed without further approval:** framework and model research, licence and data-policy checks, benchmark scenarios, cost methodology, test and security scenario docs.
- **Needs separate approval:** API keys, spend, installs, running the benchmark, POC, deployment.

## First tasks (in this order)
1. **Bootstrap this repo:**
   - `README.md`;
   - `CLAUDE.md` (authority and safety rules above, adapted to this project; link to the DailyBot CLAUDE.md as origin);
   - `docs/PLAN.md` (Stage 1 goal and gate copied from DailyBot `docs/PLAN.md` Stage 1);
   - `PROGRESS.md` (goal, decisions, done/next);
   - `handoff.md`.
   Commit and push to your working branch.
2. **Requirements:** a short requirements doc for the control plane, then the Research & Learning contracts, each as listed in DailyBot `docs/PLAN.md` Stage 1:
   - control plane: task DAG, role contracts, durable state, structured handoffs, scoped memory/context, independent verification, audit, bounded retries, least privilege;
   - Research & Learning: provenance, pre-registration, reproducible runs, independent evaluation, negative results, governed learning.
3. **Reuse-first landscape:** compare existing orchestration runtimes, agent SDKs, skills/plugins and research/experiment-tracking tools against the requirements. Cover licence, maintenance, security, cost, lock-in and switching cost. Recommend one path and say why.
4. **Stage A status:** read `bot/status` and `mirror/stage-a` and list what still blocks Stage A acceptance.
5. **POC proposal:** synthetic, non-production tasks; compared against a single-agent baseline; metrics for quality, cost and latency; total cost estimate. Send it to the owner as one approval question. Do not run paid models before approval.

Report to the owner in Turkish after step 1 and after step 3, briefly.
