# SkillFinder: existing skill-discovery and vetting tools (2026-12-10)

Research only. Nothing installed or run. "V" = verified by fetching the URL this session; "U" = from search snippets only
(re-verify before any POC). skills.sh and clawhub.ai were NOT reachable from this environment (host not allowed), so
registry details for them are U. Repo last-commit dates were not visible in the fetched pages: maintenance is U everywhere.

## Table

| Tool | Kind | Licence | Search | Auto-install / scripts | Telemetry | Licence/security info shown | Read-only mode | Verdict |
|---|---|---|---|---|---|---|---|---|
| vercel-labs/skills CLI (`npx skills`) | CLI | MIT (V) | `find` -> remote (skills.sh) (V cmd, backend U) | `add` installs; `find` does not | anonymous, opt-out via `DISABLE_TELEMETRY`/`DO_NOT_TRACK`; also "security-audit requests" (V) | install counts, third-party audit badges (U) | `find`/`list` only; but needs `npx` (we do not run remote npx packages: unreviewed code) | Reference (do not run) |
| find-skills skill (in that repo) | SKILL.md | MIT (V) | calls skills.sh leaderboard + `npx skills find` | suggests `add -g -y` (auto-yes) | via CLI | install count, source, stars heuristics (V) | yes, if its install step is stripped | Adapt (take the heuristics, drop install) |
| skills.sh | registry/leaderboard | n/a | remote web, install-count ranked | no | site analytics U | install counts, audit results (U) | web read only | Reference as one source |
| secure-skills (`skillsio`) | fork of skills CLI | MIT (V) | same as upstream | installs after scan; `--skip-scan` exists (V) | removed (V, per own changelog) | 81 regex rules, URL list, VT lookup, skills.sh audits (V) | scan-then-install only; 14 stars (V) | Reference (rule ideas); do not adopt |
| claude-code-templates / aitmpl.com | registry + CLI | MIT (V), bundled items keep own licences | web browse + CLI, ~1,980 items (V) | `npx ...@latest`, writes files, `--yes` (V) | not stated (V) | PRs scanned by SkillSpector (V claim) | browse web only | Reference (catalogue) |
| Claude Code `/plugin` marketplaces | built-in | proprietary | local index of added marketplaces (Discover tab) (V) | install enables hooks/MCP; auto-update default off for third-party, on for official (V) | OTel only if org enables (V) | "Will install" list, `claude plugin details`, trust warning, commit-SHA pin on community catalog (V) | Discover tab + `claude plugin details --plugin-dir` read without install (V) | Use as is for browse/inspect; installs manual |
| Anthropic `anthropics/skills`, `claude-plugins-official` | first-party catalog | per-skill (check) | git | n/a | n/a | official tier names (V) | clone-and-read | Use as first search source |
| Awesome lists (ComposioHQ, travisvn, VoltAgent, BehiSecc) | markdown lists | per repo | grep a clone | none | none | none, unvetted | yes | Reference (lead generation only) |
| ClawHub (OpenClaw) | registry | U | remote API | CLI installs | U | VirusTotal verdict (U) | U | Reject as source (documented malware campaigns, see below) |
| SkillHub (iflytek self-hosted; Mixedbread) | registry software | U | remote/self-hosted | U | U | U | U | Reject for now (not needed) |
| linkly.ai skills | no "skills list" found; LinklyAI = doc search skill (Apache-2.0, U) | - | - | - | - | - | - | Reject (irrelevant) |
| snyk/agent-scan (ex mcp-scan) | scanner CLI | Apache-2.0 (U) | n/a | **starts stdio MCP servers from configs** (V per README via search); sends descriptions to a remote API (disputed, U) | remote analysis API | findings list | `--skills` mode scans skill files (U) | Reject for runtime; possibly read skills only after review |
| ecc-agentshield (affaan-m) | Claude config scanner | MIT (U) | n/a | none; `--fix` optional | none known (U) | 102 rules, graded (U) | `scan` read-only | Reference (scans OUR `.claude/` config, not skill search) |
| skill-scanner (PyPI), SkillScan, SkillsGuard, SkillGuard, NVIDIA SkillSpector | static scanners | MIT/Apache (U) | n/a | none | LLM/VT analyzers send content out (U) | severity findings | yes | Reference; Snyk and TDS reviews say regex/LLM scanners miss intent and scores mislead (U) |

## Per-item notes

- **vercel-labs/skills** (https://github.com/vercel-labs/skills, V): `find`, `add`, `list`, `use` (use without installing),
  `check`, `update`, `init`. Node >= 22.20. `skills-lock.json` stores `computedHash` and git commit per skill; `install
  --frozen-lockfile` fails on mismatch (V). Good model for our pinning. Does not vet content (V). Reads and writes
  agent dirs on `add`. We do not run remote `npx` packages (unreviewed code), so SkillFinder must not call it; same effect is achievable with `git clone` + grep.
- **find-skills** (https://github.com/vercel-labs/skills/blob/main/skills/find-skills/SKILL.md, V): heuristics worth copying:
  do not recommend on search hit alone; prefer 1K+ installs, caution under 100; trust owners vercel-labs/anthropics/microsoft;
  repo under 100 stars = skeptical. Weak spots: popularity as proxy for safety, and it offers `add -g -y` (unattended global
  install). Install counts are gameable.
- **skills.sh**: leaderboard of the above ecosystem (U; fetch blocked). Treat as a lead list, not a trust signal.
- **secure-skills** (https://github.com/alonw0/secure-skills, V): confirms the design "scan before install" and a rule
  taxonomy (exfiltration, prompt injection, credential access, obfuscation, reverse shell, external URLs). 14 stars, solo
  maintainer, bypass flag: do not depend on it; copy the category list.
- **Claude Code plugins** (https://code.claude.com/docs/en/plugins/security.md, V; discover-plugins, V): a plugin can run hooks,
  monitors, MCP servers, `bin/` on PATH with full user rights, outside the sandbox. `/plugin install owner/repo` from a git
  address installs WITHOUT confirmation (v2.1.337+): the SkillFinder must never emit or run that. Marketplaces can be pinned
  `#ref`; org `managed settings` can allowlist marketplace sources. Reading before install: clone repo, then
  `claude --plugin-dir <dir> plugin details <name>` prints component inventory (hooks, MCP, skills) without a session.
- **aitmpl** (https://github.com/davila7/claude-code-templates, V): 35k stars, MIT, 2.4k commits; mass catalogue of mixed
  third-party items; install via `npx ...@latest --yes`. Use the web catalogue for ideas only.
- **ClawHub** (Unit42, VirusTotal blog, JFrog, arXiv 2606.01494; U via search): documented malicious-skill campaigns
  (ClawHavoc, 341 of 2,857 audited by Koi; 1,184 reported by one Sept 2026 article, unverified). VirusTotal misses ~27% of
  malicious rows in one paper; payloads hosted off-registry evade scans. Different ecosystem (OpenClaw), low relevance.
- **Scanners** (U, search only: pypi skill-scanner, SkillScan, SkillGuard, SkillSpector, snyk agent-scan, ecc-agentshield):
  all useful as a second opinion, none is a verdict. Snyk's own post argues regex scanning gave a false clean on a known
  malicious skill. snyk agent-scan executes configured MCP servers, which violates "never run unreviewed code"; skip.
  Any scanner that calls an LLM or VirusTotal sends skill text off-box: fine for public skill text, never for our repo.

## Verdicts

- Use as is (read-only): Claude Code `/plugin` Discover + `claude plugin details`; `anthropics/*` repos via git clone.
- Adapt: find-skills heuristics (as checks, not as an install flow); secure-skills rule categories (as a checklist).
- Reference only: skills.sh, aitmpl, awesome lists, ecc-agentshield, other static scanners.
- Reject: `npx skills add`/`-y` flows, `/plugin install <git>` shortcuts, claude-code-templates installer, snyk agent-scan
  (executes MCP), ClawHub as a trusted source, SkillHub, linkly.

## Proposed SkillFinder design

**Mode**: search-and-report only. Tools allowed: Read/Grep/Glob, `git clone --depth 1` into an empty scratch dir,
WebFetch of an allowlist (github.com, skills.sh if allowed). No `npx`, no install, no `.claude/` writes, no skill execution.
Output is a report; the owner decides, bootstrap installs.

**Search order (stop when a hit is good enough, record what was searched)**:
1. Repo + `PROGRESS.md` (including failed research) + `docs/research/*`.
2. Installed skills/plugins (`ListSkills`, `SearchSkills`, `SearchPlugins`, `claude plugin list`).
3. First-party: anthropics/skills, claude-plugins-official (`/plugin` Discover).
4. skills.sh / aitmpl / awesome lists as lead generators; for each lead, go to the source repo, never trust the listing.
5. GitHub search for the capability (stars, last push, licence via `gh api` REST).

**Vetting checklist (per candidate, all must be answered)**:
- Licence file present and compatible; copyright holder; SPDX id.
- Maintenance: last commit, release/tag, open security issues, contributors count, stars (heuristic only, under 100 = flag).
- Provenance: owner identity, org vs anonymous, repo age, forks of other repos (typosquat check).
- Surface inventory: hooks, monitors, `.mcp.json`, `bin/`, scripts, `allowed-tools`, network hosts and URLs in files,
  base64/obfuscation, `curl|sh`, reads of `.env`/keys, writes outside project, auto-update settings.
- Static scan by reading (grep for the secure-skills categories); optional second opinion from a local-only scanner run
  by the owner, with results treated as one signal.
- Fit vs our rules: gate cap, no bypass/override exceptions, deterministic, no telemetry, no secrets in model context.
- Pin: exact commit SHA (and archive sha256 if any); no floating refs, no auto-update.
- Prefer-order: use as is -> adapt (copy single file, review diff) -> build; justify.

**Report format** (one block per candidate, max ~15 lines): name | URL@SHA | what it does | licence | last commit |
surface inventory | red flags | scan result and its limits | fit | recommendation (use / adapt / reference / reject) |
searched-sources line | confidence (verified vs unverified per fact).

**Must stay manual / owner-approved**: any install into `.claude/` (via reviewed bootstrap with pinned SHA), enabling a
marketplace, adding a dependency, running any third-party scanner or CLI, anything with network egress of repo content,
auto-update toggles, and reversing a Reject. SkillFinder never gets credentials; its report is data for the owner and
the security reviewer, not authority.
