# Reuse-First Discovery and Evaluation System

**Status:** Research and planning capability recorded; no discovery tool, skill, plugin, MCP server, SDK, or external repository is installed or approved by this document.
**Owner rule:** Before building a new capability, first search for existing systems and evaluate whether one can be reused or adapted.
**Scope:** Domain-neutral. Applies to software engineering and non-software deliverables such as YouTube/video production, UI/UX, visual design, motion, marketing, analytics, and business workflows.

## Purpose

Avoid reinventing existing solutions. The default sequence is:
1. Find existing solutions.
2. Inspect and compare evidence.
3. Reuse an adequate solution, adapt it where necessary, or justify building only the missing capability.

A skill catalog is one discovery source, not the whole solution space. The best answer may be a maintained product, library, framework, open-source application, MCP server, API, template, design system, or established workflow rather than an agent skill.

## Three-layer architecture

### Layer 1 — Discovery Engine

Input: a project goal, task, constraints, and expected output.

Responsibilities:
- Translate the task into domain-specific search terms and capability areas.
- Search this repository, prior research and failed attempts, installed/approved skills and plugins, curated catalogs, source repositories, package registries, official vendor documentation, and relevant standards.
- Search beyond skills: products, libraries, APIs, MCP servers, templates, design systems, workflows, and reference implementations.
- Return a deduplicated candidate set with canonical repository/product/documentation URLs.
- Record search queries, date, sources, and gaps. Do not treat search ranking, stars, catalog inclusion, or popularity as proof of quality.

### Layer 2 — Evaluation Engine

Inspect each candidate before recommending adoption. Score and explain:
- Functional fit against explicit requirements and acceptance criteria.
- Evidence of real usage, completeness, and reproducibility.
- Maintenance activity, release history, issue/PR health, compatibility, and project vitality.
- Documentation, tests, examples, and ability to validate claims.
- License, attribution obligations, commercial-use restrictions, and provenance.
- Security posture: scripts, install hooks, dependencies, permissions, network access, secret handling, prompt-injection exposure, and supply-chain risk.
- Total cost: license, hosting, API usage, compute, maintenance, integration, and lock-in.
- Fit with project architecture, provider neutrality, domain isolation, and owner authority boundaries.

Decision outcomes:
- **Reuse as-is:** meets requirements with acceptable risk.
- **Adapt:** a proven core exists; document the delta and preserve upstream provenance.
- **Build:** no suitable candidate exists or material requirements remain unmet; document candidates rejected and why.
- **Defer / reject:** evidence, security, licensing, maintenance, or cost is inadequate.

A recommendation is not an installation or execution authorization. Never install or run unreviewed code against credentials, funds, production, or the active DailyBot/R0 environment.

### Layer 3 — Knowledge Repository

Persist durable research records so future projects do not repeat discovery.

For each candidate record:
- Canonical name and category.
- Original repository/product and documentation URLs.
- Exact skill/package/component name and relevant paths.
- Version, release, or inspected commit SHA and inspection date.
- License and attribution requirements (or explicitly UNKNOWN).
- Maintenance and compatibility evidence.
- Security/dependency/permission observations.
- Relevant use cases and limitations.
- Evaluation result, score/rationale, decision, and rejected alternatives.
- Local adaptations, pinned upstream reference, and update/revalidation date.

Keep original upstream sources separate from our notes and adaptations. Do not mirror full upstream skill content unless licensing and attribution permit it.

## Domain playbooks

Discovery queries must follow the actual deliverable rather than defaulting to generic coding skills.

### YouTube and video production
Search across research, audience/topic validation, scripting, fact checking, story structure, storyboard, image/video generation, voice, music licensing, editing, motion graphics, captions, localization, rendering, publishing, analytics, and repeatable production pipelines. Evaluate both creative tools and automation systems.

Initial discovery sources (candidates only; inspect before use):
- [skills.sh](https://skills.sh/) and [vercel-labs/skills](https://github.com/vercel-labs/skills) — skill discovery/indexing.
- [ella-wang-opus/awesome-video-skills](https://github.com/ella-wang-opus/awesome-video-skills) — video-oriented skill collection.
- [arenagroove/awesome-creative-dev-tools](https://github.com/arenagroove/awesome-creative-dev-tools) — creative development tools catalog.
- [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) — frontend and Remotion-oriented agent skills.

### Websites and UI/UX
Search across product discovery, UX research, information architecture, visual design, design systems, component libraries, accessibility, responsive behavior, frontend frameworks, performance, testing, analytics, and deployment. Inspect actual rendered examples and code quality, not just screenshots.

Initial discovery sources (candidates only; inspect before use):
- [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
- [pbakaus/impeccable](https://github.com/pbakaus/impeccable)
- [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills)
- [anthropics/skills](https://github.com/anthropics/skills)

### Motion, graphics, and interactive experiences
Search across motion libraries, animation systems, 2D/3D tools, rendering engines, visual effects, interactive graphics, accessibility and performance constraints. Prefer maintained official libraries and inspect licensing for assets, fonts, media, and plugins.

Initial discovery source (candidate only; inspect before use):
- [arenagroove/awesome-creative-dev-tools](https://github.com/arenagroove/awesome-creative-dev-tools)

These are seed sources, not an endorsement, exhaustive catalog, or pre-approved dependency list. Repository names, current ownership, activity, versions, and licenses must be revalidated at the time of use.

## Evidence & Research Quality Protocol

The Discovery, Evaluation, and Knowledge layers must use a shared evidence protocol. Product Owner Analyst is the lead synthesizer, not its own independent verifier.

### Roles
- **Product Owner Analyst:** frames the decision, decomposes questions, coordinates research, maintains the claim ledger, reconciles findings, and presents recommendations.
- **Domain Researcher(s):** investigate distinct evidence streams or candidate classes.
- **Adversarial Researcher:** searches for disconfirming evidence, failed cases, overlooked alternatives, contradictions, hidden costs, and assumptions that would reverse the recommendation.
- **Independent Verifier:** checks material claims against their sources, including exact support, freshness, scope, version, methodology, units, sample sizes, conflicts of interest, and contradictory evidence. It may mark a claim unsupported or unresolved; it does not approve product decisions.

Use the smallest effective team. Multiple agents reading the same sources or sharing the same mistaken premise are not independent corroboration.

### Claim-level Evidence Ledger

Every material claim must be traceable to an individual record containing:
- Unique claim ID and exact wording.
- Claim type: FACT, INFERENCE, HYPOTHESIS, or UNKNOWN.
- Source URL, publisher/author, exact section/page/line or data location where available, publication/update date, and access date.
- Source class and why it is appropriate for this claim.
- Supporting evidence excerpt or concise paraphrase, scope, assumptions, and limitations.
- Corroborating and contradicting sources.
- Verification status: VERIFIED, PARTIALLY_VERIFIED, DISPUTED, UNVERIFIED, or STALE.
- Confidence rationale and unresolved questions.

A bibliography without claim-to-source mapping is insufficient. Clearly distinguish what a source explicitly says from our inference. Do not invent numeric confidence percentages unless calibrated against a known evaluation set.

### Source hierarchy and suitability

Use a domain-specific hierarchy, not one universal ranking:
- Prefer primary sources for facts controlled by the source owner (official specifications, API documentation, laws, original research, source datasets).
- For effectiveness, performance, safety, and comparative superiority, seek independent replication, peer-reviewed evidence, reproducible benchmarks, and real-world observations.
- Treat vendor claims, blogs, social posts, SEO pages, popularity, stars, catalog rankings, and other model outputs as discovery leads unless independently corroborated.
- Check recency, version, scope, sample size, methodology, selection bias, incentives/conflicts, and applicability to our use case.
- Official documentation establishes documented behavior, not necessarily actual behavior in our target environment. Use observed records and controlled tests for runtime claims.

### Verification, contradictions, and stopping rule

The verifier must check whether the source supports the exact claim, not merely whether a plausible URL exists. Keep source verification separate from empirical validation: a well-cited claim can still fail in our environment.

Never average away material contradictions. Narrow the claim, qualify it, run an experiment, defer the decision, or explicitly preserve the unresolved disagreement.

Research is decision-ready only when material claims have appropriate support, meaningful alternatives and counterevidence have been examined, critical unknowns are disclosed, and further search is no longer producing decision-relevant evidence. This stopping judgment is not a guarantee of truth.

- **VERIFIED:** source directly supports the exact claim within the stated scope/date/version.
- **PARTIALLY_VERIFIED:** only part is supported; narrow or qualify the claim.
- **DISPUTED:** credible evidence conflicts; do not present consensus as settled.
- **UNVERIFIED:** evidence is missing, inaccessible, indirect, or inadequate.
- **STALE:** evidence may no longer apply because source/version/context changed.

Critical unresolved claims block a decision-ready recommendation unless the human owner explicitly accepts the residual uncertainty. The PO Analyst cannot waive this gate.

### Knowledge freshness and correction

Preserve prior research snapshots and decision history; do not silently overwrite old conclusions. Re-open a decision when material new evidence appears, a source/version changes, assumptions are invalidated, or the target context changes. Record affected claims, what changed, whether the recommendation changes, and who approved the new decision. Define review dates/triggers for high-impact or fast-changing topics; do not claim continuous monitoring unless implemented.

### Research quality evaluation

Test the workflow on known-answer and historical tasks, including seeded unsupported claims and misleading sources. Track:
- Claim verification rate and source coverage.
- Contradiction detection and missed-alternative rate.
- False-confidence rate.
- Evidence freshness and reproducibility.
- Decision quality against later evidence.

Use measured baselines before setting numeric targets. Self-reported confidence is not an accuracy metric.

## Required research output

Before implementation, produce a concise decision brief:
1. Task and acceptance criteria.
2. Search scope, queries, date, and sources.
3. Best 3–5 candidates (or explain why fewer exist).
4. Comparison matrix covering fit, evidence, maintenance, license, security, cost, and integration.
5. Recommendation: reuse, adapt, build, defer, or reject.
6. Risks, unknowns, and validation plan.
7. Explicit approval needed for installs, external side effects, paid services, credentials, production, or other restricted actions.

For high-impact choices, independently challenge the recommendation and run a small controlled benchmark against the current baseline. One successful example or a high popularity count is not proof of superiority.

## Operating constraints and sequencing

- This document records research architecture and future workflow only. It does not authorize implementation, installation, global configuration changes, production access, or external side effects.
- Stage 0 (R0 and owner-ordered DailyBot reliability work) remains the highest priority. Do not disturb its run, inputs, evidence, or environment.
- During Stage 0, this is documentation/research planning only. No new agent runtime, SDK, plugin, proxy, global skill installation, or platform service.
- Follow CLAUDE.md → Authority and Reuse first. Existing .claude/ assets are generated through the agent-patterns bootstrap; do not hand-edit them.
- Research outputs belong in the relevant project's docs/research/; cross-project reusable knowledge belongs in the future standalone platform repository after its creation gate.
- Keep project/domain contexts, secrets, permissions, and operational constraints isolated. A skill discovered for a creative project must not gain access to DailyBot trading credentials or infrastructure.