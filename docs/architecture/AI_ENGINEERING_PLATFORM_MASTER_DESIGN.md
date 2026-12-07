# AI Engineering Platform — Master Design

> **PARKED — NOT REVIEWED (owner, 2026-12-07).** Added during the design freeze; not a decision source. See `docs/architecture/PARKED.md`.

**Status:** Living architecture index and decision register; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic Multi-Agent Engineering Platform  
**First adopter:** DailyBot (Exchange domain), only after Stage 0 and the applicable reliability gates are closed and a separate pilot is approved  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology decision state:** No identity, authorization, policy, context-propagation, or storage technology is approved for implementation  
**Current work mode:** Documentation and research only

---

## 1. Purpose and authority

This document is the central navigation and decision-tracking record for the AI Engineering Platform architecture. It links the current design and research records, summarizes their compatible conclusions, records unresolved choices, and defines the next Reuse-First work items.

It is deliberately **not**:
- an implementation specification ready for execution;
- evidence that any architecture has been deployed, tested, benchmarked, or penetration-tested;
- authorization to install dependencies, create prototypes, inspect or change the VPS, alter Stage 0/R0, or modify DailyBot runtime or trading code;
- approval to merge into `main`, open a PR, deploy, or enable real-money execution.

Where this document summarizes another record, the linked record remains the detailed source. If a summary and its detailed record diverge, the discrepancy must be resolved explicitly rather than silently reconciled.

## 2. Product and domain strategy

The platform is intended to be **domain-agnostic**. It should provide reusable engineering, orchestration, context, memory, governance, verification, and observability capabilities without embedding Exchange-specific assumptions into shared services.

DailyBot is a prospective first adopter, not the platform's defining domain. Other possible future domains include E-commerce and Dating. Domain-specific rules, data models, integrations, and risk controls belong in isolated domain modules and must not leak into shared platform policy by default.

### 2.1 Design principles

1. **Human authority remains explicit.** High-impact actions require approval from the authorized human owner.
2. **Identity is not authorization.** Authentication establishes which workload or principal is connecting; authorization decides what that principal may do to a specific resource, under a specific context.
3. **Infrastructure enforces policy.** Prompt instructions alone are not a security boundary. Protected resources must enforce access controls independently of agent intent.
4. **Least privilege and isolation by default.** Project, task, domain, environment, and agent boundaries must be represented and enforced.
5. **Reuse before build.** Evaluate existing standards and products before proposing custom mechanisms; document why reuse, adaptation, build, defer, or reject is appropriate.
6. **Evidence before claims.** Separate facts, inferences, hypotheses, unknowns, and implementation status. Do not describe a design review as an operational verification.
7. **Independent verification.** Security-sensitive and high-impact changes require review independent of the authoring agent.
8. **No implicit escalation.** Delegation must not increase effective authority; permissions should narrow across agent and service hops.
9. **Fail closed.** Missing, invalid, stale, ambiguous, or unavailable authorization evidence must not result in access being granted.
10. **Separate design from execution.** A documented proposal does not authorize implementation.

## 3. Conceptual platform architecture

The following is a logical decomposition, not a claim about deployed services or a finalized process topology.

| Layer | Responsibility | Current status |
|---|---|---|
| Human Control | Owner intent, approvals, scope boundaries, delivery decisions | Direction established; workflow details open |
| Product & Engineering Orchestration | Intake, requirements, prioritization, plans, work coordination | Proposed |
| Agent Execution | Isolated specialist agents and task execution | Proposed |
| Shared Platform Services | Orchestration, context, memory/knowledge, workflow, research/learning, quality/verification, governance/permissions, observability/evaluation | Proposed; detailed boundaries evolving |
| Integration & Execution | Tool Gateway, adapters, external systems, controlled execution | Security design under research |
| Isolated Domain Modules | Domain-specific models, policies, integrations, and workflows | Proposed |

### 3.1 Candidate agent roles

Roles are capability descriptions, not commitments to one agent per role or one specific vendor/model:
- Product Owner Analyst
- AI Engineering Manager
- Architect
- Domain Researcher
- Adversarial Researcher
- Developer
- QA / Test Engineer
- Security / Risk Reviewer
- Code Reviewer
- Independent Verifier
- DevOps / Recovery Specialist
- Domain specialist (for example, Quant / Risk Specialist in the Exchange module)

### 3.2 Candidate engineering workflow

1. User request and scope capture.
2. Product analysis and clarification of acceptance criteria.
3. Reuse-first discovery and evaluation.
4. Evidence ledger, threat analysis, and adversarial review where appropriate.
5. Independent verification of material claims and assumptions.
6. Human approval of scope and execution boundary.
7. Engineering Manager planning and architecture decomposition.
8. Implementation by authorized agents, only after the relevant gate is passed.
9. QA, security review, code review, and independent verification.
10. Delivery recommendation and explicit human decision.
11. Separate approval for merge, deployment, or other high-impact operations.
12. Record durable decisions, evidence, and lessons in the knowledge repository.

This is a target workflow. It is not currently automated or verified end-to-end.

## 4. Security and context model — current consolidated direction

The detailed records below converge on a layered security model. The exact technologies, wire formats, deployment topology, and enforcement implementation remain open.

### 4.1 Distinct security concepts

- **Workload identity:** Which service or agent workload is connecting?
- **Task / authorization context:** Which project, task, tenant, environment, sponsor, and delegated purpose does the request belong to?
- **Policy decision:** Is this exact action on this exact resource allowed now?
- **Policy enforcement point (PEP):** Which component prevents the action if the decision is absent or denied?
- **Audit attribution:** Can the system reconstruct which workload, actor, sponsor, task, policy version, and approval led to an action?

These concepts must not be collapsed into a single agent name, prompt field, or bearer credential.

### 4.2 Enforcement direction

A Tool Gateway is useful as a central policy-enforcement boundary, but **Gateway-only enforcement is not accepted as a sufficient universal security guarantee**. The design direction is layered enforcement at relevant protected boundaries, potentially including:
- Tool Gateway;
- Tool Adapters or execution services;
- Memory Access Service;
- protected data stores or their access layer.

Agents should not receive direct access to backing stores, privileged adapter endpoints, or host control interfaces. Network segmentation is useful defense-in-depth but is not a substitute for authorization at the protected resource.

### 4.3 Context propagation direction

The current research favors preserving the distinction between the authenticated immediate caller and the originating actor / sponsor / task context. Delegation semantics are preferred over impersonation where an agent acts on behalf of another principal. Each downstream hop should receive only the authority required for that hop, with audience restriction, expiry, revocation/freshness, and audit continuity.

Forwarding an original task credential unchanged as the default propagation mechanism is not accepted. The exact token format, issuer, claims, proof-of-possession mechanism, and per-hop exchange design remain open.

### 4.4 Memory and project isolation

The governing principle is that an agent may access only information that the authorization infrastructure permits, not merely information that a prompt says it may access. Project and task isolation must cover retrieval, storage, caches, logs, traces, secrets, and evaluation data. Shared PostgreSQL with row-level security is a provisional candidate, not an approved deployment choice; separate databases or clusters remain possible.

## 5. Design and research record index

The following documents are the detailed records currently tracked by this master design.

| Record | Purpose | Current status |
|---|---|---|
| [Context & Memory Isolation](CONTEXT_MEMORY_ISOLATION.md) | Context, memory, project boundaries, storage, cache, logs, and retrieval isolation | Accepted governing direction plus proposed technical details; not implemented |
| [Agent Identity & Authorization Evaluation](../research/AGENT_IDENTITY_AUTHORIZATION_EVALUATION.md) | Reuse-first evaluation of workload identity and authorization candidates | Candidate research; no technology selected |
| [Agent Identity & Authorization Independent Verification](../research/AGENT_IDENTITY_AUTHORIZATION_INDEPENDENT_VERIFICATION.md) | Adversarial review and independent decision brief | Layered conceptual separation supported; no technology approved |
| [Workload Authentication Options](../research/WORKLOAD_AUTHENTICATION_OPTIONS_INDEPENDENT_EVALUATION.md) | UDS / SO_PEERCRED and mTLS comparison for a single-VPS / Docker-first candidate environment | Open; no mechanism approved |
| [Platform Threat Model & Trust Boundary Review](../research/AGENT_PLATFORM_THREAT_MODEL_TRUST_BOUNDARY_REVIEW.md) | Principals, assets, trust boundaries, attack scenarios, and future security tests | Provisional; deployment facts not inspected |
| [Tool Gateway Reference Monitor Verification](../research/TOOL_GATEWAY_REFERENCE_MONITOR_INDEPENDENT_VERIFICATION.md) | Whether Gateway-only enforcement is sufficient and where PEPs are needed | Gateway-only assumption rejected; layered enforcement is direction for evaluation |
| [Authorization Context Propagation Evaluation](../research/AUTHORIZATION_CONTEXT_PROPAGATION_REUSE_FIRST_EVALUATION.md) | AuthZEN, OAuth Token Exchange, mTLS, DPoP, and context propagation | Research completed for current scope; protocol/token choice remains open |
| [End-to-End Tool Call Trust Boundaries & Security Invariants](../research/END_TO_END_TOOL_CALL_TRUST_BOUNDARY_AND_SECURITY_INVARIANTS.md) | Logical request sequence, 18 security invariants, 20 proposed tests, adversarial review, and standards mapping | Design proposal; no tests run and no implementation authorized |
| [Issuer–Adapter Trust Contract Reuse-First Evaluation](../research/ISSUER_ADAPTER_TRUST_CONTRACT_REUSE_FIRST_EVALUATION.md) | Issuer and Adapter responsibilities, internal contract vs RFC 8693, AuthZEN, mTLS, adversarial questions, proposed acceptance tests | Research completed for current scope; trust anchor and protocol composition remain open |
| [Adversarial Delegation & Issuer Compromise Review](../research/ADVERSARIAL_DELEGATION_ISSUER_COMPROMISE_REVIEW.md) | Compromised Gateway/Issuer, token exchange replay, sender constraint, scope escalation, revocation races, host compromise, decision brief | Documentary adversarial review; no tests run; revocation/freshness SLA remains open |
| [Revocation & Authorization Freshness Evaluation](../research/REVOCATION_AND_AUTHORIZATION_FRESHNESS_REUSE_FIRST_EVALUATION.md) | RFC 7662/7009, JWT local validation, task/approval/policy revocation, cache staleness, outage behavior, risk-based freshness | Research completed for current scope; no mechanism, TTL, or SLA selected |
| [Authorization Decision Lifecycle & Consistency Evaluation](../research/AUTHORIZATION_DECISION_LIFECYCLE_AND_CONSISTENCY_EVALUATION.md) | Authoritative state ownership, decision lifecycle, transactional outbox, versioned events, TOCTOU, conditional writes, cache dependencies, reconciliation | Research completed for current scope; no topology, broker, SLA, or implementation selected |
| [Authorization Decision Contract & Policy Semantics Evaluation](../research/AUTHORIZATION_DECISION_CONTRACT_AND_POLICY_SEMANTICS_EVALUATION.md) | Cedar/AuthZEN/OPA semantics, four platform outcomes, PARC request model, domain action catalog, parameter binding, monotonic delegation, PEP contract | Research completed for current scope; no PDP, API schema, or engine selected |
| [Adversarial Authorization Contract & Policy Evaluation](../research/ADVERSARIAL_AUTHORIZATION_CONTRACT_AND_POLICY_EVALUATION.md) | Principal/actor substitution, resource aliasing, JCS limitations, parameter binding, scope widening, policy diagnostics, schema skew, decision replay, domain catalog attacks | Documentary adversarial review; no live tests or implementation |
| [Authorization Contract Architecture Synthesis & Decision Readiness](../research/AUTHORIZATION_CONTRACT_ARCHITECTURE_SYNTHESIS_AND_DECISION_READINESS.md) | Consolidates identity/delegation, policy decision, Adapter enforcement, freshness/consistency, owner decisions, and minimum evidence gates | Cross-document synthesis completed; no protocol, PDP, schema, SLA, or implementation selected |
| [Authorization Implementation Readiness Gap Analysis](../research/AUTHORIZATION_IMPLEMENTATION_READINESS_GAP_ANALYSIS.md) | Maps 30 invariants to owner decisions, evidence, enforcement points, proposed tests; P0/P1/P2 blockers and Gate A–E readiness | Design traceability complete; implementation NOT ASSESSABLE; 0/5 gates demonstrated passed; Stage 0 remains blocking |
| [Authorization Owner Decision Closure & Evidence Acquisition Plan](../research/AUTHORIZATION_OWNER_DECISION_CLOSURE_AND_EVIDENCE_ACQUISITION_PLAN.md) | OD-01–OD-14 decision packets, dependency graph, closure waves, synthetic-evaluation deferrals, 12 evidence requests and acceptance criteria | Decision plan created; no owner decisions approved and no deployment evidence collected |
| [Wave 0 Authorization Design Principles Ratification Record](../research/WAVE_0_AUTHORIZATION_DESIGN_PRINCIPLES_RATIFICATION_RECORD.md) | P0-01–P0-04 normative principles, rationale, evidence basis, OD dependencies, acceptance criteria, and owner disposition fields | Proposed for ratification; all four principles OPEN / NOT APPROVED |
| [Wave 1 Authoritative-Fact Evidence Acquisition Plan](../research/WAVE_1_AUTHORITATIVE_FACT_EVIDENCE_ACQUISITION_PLAN.md) | ER-01–ER-12 acquisition matrix, source-owner roles, admissible artifacts, provenance contract, sensitivity controls, safe collection protocol, missing-evidence behavior, and discrepancy register | Planning documented only; no requests dispatched, no evidence collected, no owner decisions approved |
| [Wave 1.1 Owner Evidence Request Packets](../research/WAVE_1_1_OWNER_EVIDENCE_REQUEST_PACKETS.md) | ER-01–ER-11 owner-addressable request drafts, ER-12 gated scope, common response/disposition template, cross-request consistency checks, and dispatch-readiness checklist | Drafts prepared only; NOT DISPATCHED; no owner responses or evidence received |
| [Wave 1.2 Evidence Response Ledger & Verification Worksheet](../research/WAVE_1_2_EVIDENCE_RESPONSE_LEDGER_AND_VERIFICATION_WORKSHEET.md) | Empty request-response, artifact provenance, claim-level evidence, independent review, conflict, ER-to-OD impact, and decision-impact registers | Template prepared only; zero responses/artifacts/verified claims; ER-12 remains gated |
| [Wave 1.3 Evidence Sufficiency & Decision Gate Matrix](../research/WAVE_1_3_EVIDENCE_SUFFICIENCY_AND_DECISION_GATE_MATRIX.md) | OD-01–OD-14 claim/evidence sufficiency, exact ER mappings, accountable decision owners, dependencies, readiness states, cross-request checks, P0 and Gate A–E dependencies | Matrix prepared only; zero evidence, zero owner decisions; all P0 principles remain OPEN / NOT APPROVED; implementation readiness NOT ASSESSABLE |
| [Wave 1.4 Owner Decision Brief Packets & Residual-Risk Register](../research/WAVE_1_4_OWNER_DECISION_BRIEF_PACKETS_AND_RESIDUAL_RISK_REGISTER.md) | Fourteen bounded OD briefs, source options and owners, explicit unknowns, 13 residual-risk themes, P0 ratification references, and blank owner disposition records | Templates prepared only; zero evidence and zero owner dispositions; 0/14 OD decisions ready on actual evidence; no risk accepted; implementation readiness NOT ASSESSABLE |
| [Wave 1.5 Decision Dependency Sequencing & Critical-Path Closure Plan](../research/WAVE_1_5_DECISION_DEPENDENCY_SEQUENCING_AND_CRITICAL_PATH_CLOSURE_PLAN.md) | Canonical OD dependency graph, source-faithful ER evidence tranches, reconciled closure waves, OD critical path, parallel evidence streams, cross-request checkpoints, global stop conditions and bounded deferral rules | Plan prepared only; no request dispatch or evidence acquisition; 0 owner decisions; 0/5 implementation gates demonstrated; Stage 0 restrictions unchanged |
| [Wave 1.6 Evidence Acquisition Authorization & Readiness Checklist](../research/WAVE_1_6_EVIDENCE_ACQUISITION_AUTHORIZATION_AND_READINESS_CHECKLIST.md) | Request-specific dispatch prerequisites, documentary vs access-dependent evidence channels, Stage 0 prohibitions, separate ER-12 gate, intake and stop/re-approval rules | Checklist prepared only; not an authorization; no outreach, dispatch, collection or access |
| [Wave 1.7 Evidence Handling, Provenance & Chain-of-Custody Specification](../research/WAVE_1_7_EVIDENCE_HANDLING_PROVENANCE_AND_CHAIN_OF_CUSTODY_SPECIFICATION.md) | Artifact provenance, immutable-original/derivative lineage, integrity limitations, sensitivity/redaction, custody-event accountability, conflict preservation, quarantine and disposal controls | Control specification proposal only; storage, retention, access and logging choices remain open; no artifact intake or collection |
| [Wave 1.8 Evidence-to-Claim Traceability & Verification Coverage Matrix](../research/WAVE_1_8_EVIDENCE_TO_CLAIM_TRACEABILITY_AND_VERIFICATION_COVERAGE_MATRIX.md) | 30 candidate invariants mapped to OD dependencies, derived ER traceability joins, evidence requirements, PEPs and proposed verification; nine cross-request checks; uncovered claim register | Documentary mapping only; 0 EVD/CLM/REV/CON records; no evidence or test coverage established; 0/5 gates demonstrated passed |
| [Wave 1.9 Verification Methodology & Evidence Acceptance Protocol](../research/WAVE_1_9_VERIFICATION_METHODOLOGY_AND_EVIDENCE_ACCEPTANCE_PROTOCOL.md) | Ten universal verification checks, evidence-class-specific acceptance limits, reviewer independence, status assignment, rejection vs insufficient-evidence rules and OD owner boundary | Methodology proposal only; NOT RATIFIED; no artifacts received, claims evaluated or reviews performed |

The records are dated 2026-12-07 and must be treated as versioned research snapshots, not timeless statements. Revisit standards and product capabilities before implementation.

## 6. Decision register

The labels below describe the current documentary state. **Accepted direction** means an architectural principle or direction is accepted for further design; it does not mean a product, protocol, schema, or implementation has been approved.

### 6.1 Accepted direction

- Build toward a domain-agnostic platform; keep domain-specific logic isolated.
- DailyBot is only a potential first adopter after Stage 0 and reliability gates.
- Separate workload authentication, task/authorization context, and policy decision.
- Enforce authorization at protected resource boundaries; do not rely on prompts.
- Do not treat Tool Gateway as the only possible enforcement point.
- Preserve actor / sponsor / delegation attribution in audit trails.
- Prefer least privilege, narrowing delegation, audience restriction, freshness, and fail-closed behavior.
- Treat memory and context isolation as an infrastructure authorization concern.
- Keep design, implementation, verification, and deployment status explicit and separate.

### 6.2 Proposed, not approved for implementation

- A layered set of PEPs across Gateway, adapters, memory access, and protected data.
- A trusted issuer that derives task context from authoritative task-assignment state.
- Per-hop down-scoped or exchanged authorization context.
- A versioned, deterministic policy module with explicit default-deny semantics.
- Hybrid memory/storage architecture with project-level isolation.
- A shared policy decision contract that can be enforced by multiple PEPs.

### 6.3 Open decisions

- Workload authentication mechanism: UDS with OS-principal isolation, mTLS with protected per-workload keys, SPIFFE/SPIRE, or another justified option.
- How to bind an authenticated transport identity to the task credential / originating agent context.
- Token format, schema, issuer, claim set, audience model, TTL, revocation, and replay controls.
- Whether OAuth Token Exchange, AuthZEN, another standard, or a smaller internal contract best fits the actual trust boundaries.
- Whether a policy engine is needed; if so, OPA, Cedar, or a smaller deterministic policy module.
- Exact PEP placement and how Tool Adapter calls are protected against bypass.
- Memory store topology: shared database with enforced RLS versus separate databases / clusters.
- Key management, secret rotation, audit retention, privacy minimization, and host-compromise response.
- How approvals are bound to exact action, parameters, resource, environment, task, and expiry.
- Deployment-specific facts: Docker networking, rootless mode / user namespace mappings, UID/GID isolation, socket mounts, and host trust boundaries.

### 6.4 Deferred

- Installation or integration of any identity, authorization, or policy product.
- Prototype, benchmark, penetration test, or deployment inspection.
- Final token schema or protocol profile.
- Production architecture and rollout plan.
- Agent-platform pilot using DailyBot.
- Any live execution or real-money capability.

### 6.5 Rejected assumptions (not necessarily rejected technologies)

- A prompt or agent self-description is a security boundary.
- A valid bearer token by itself proves which workload is presenting it.
- A signed task token by itself prevents copying or replay.
- UID/GID alone proves immutable executable or container provenance.
- Tool Gateway alone guarantees all downstream resource access is authorized.
- Network isolation alone replaces resource-side authorization.
- OPA, Cedar, SPIFFE/SPIRE, mTLS, UDS, AuthZEN, or OAuth Token Exchange has already been selected.

## 7. Evidence and verification vocabulary

Use these labels consistently in future records.

### 7.1 Claim type

- **FACT:** Directly supported by inspected source, repository artifact, standard, or observed system evidence.
- **INFERENCE:** Reasoned conclusion derived from facts; assumptions must be stated.
- **HYPOTHESIS:** Testable proposition not yet established.
- **UNKNOWN:** Evidence is insufficient or unavailable.

### 7.2 Evidence status

- **VERIFIED:** The exact claim has been checked against suitable evidence.
- **PARTIALLY_VERIFIED:** Some elements are supported; material gaps remain.
- **DISPUTED:** Credible evidence or interpretations conflict.
- **UNVERIFIED:** Not independently checked.
- **STALE:** Previously supported, but may no longer reflect current state.

### 7.3 Required discipline

For every material decision, record:
- the decision question and scope;
- source documents and exact versions/dates;
- facts versus inference;
- alternatives considered and reuse-first rationale;
- threat and failure modes;
- unresolved assumptions;
- acceptance criteria and verification method;
- owner decision and date;
- implementation and deployment status separately.

A passing document check is not a runtime test. A unit test is not a penetration test. A threat model is not evidence that the deployment matches the model.

## 8. Stage 0 and operational guardrails

The current DailyBot Stage 0 / R0 work remains a separate priority and is not superseded by this platform design.

Until Stage 0 closure and separate owner approval:
- no changes to R0, VPS, production environment, DailyBot runtime, or trading code;
- no installation, prototype, benchmark, or platform pilot;
- no deployment inspection or operational action;
- no merge to `main` and no PR without explicit approval;
- no deploy, restart, restore, strategy activation, risk-capital change, or real-money execution;
- real-money mode remains OFF.

The platform research may continue as documentation-only work, provided it does not interfere with Stage 0. Any future implementation proposal must identify its scope, prerequisites, rollback, security acceptance tests, and explicit approval gate.

## 9. Next Reuse-First work sequence

The next research loop should proceed in this order:

1. **Sequence and invariant baseline documented:** see [End-to-End Tool Call — Trust-Boundary Sequence & Security Invariants](../research/END_TO_END_TOOL_CALL_TRUST_BOUNDARY_AND_SECURITY_INVARIANTS.md).
2. **Issuer–Adapter trust contract evaluated:** see [Issuer–Adapter Trust Contract — Reuse-First Evaluation](../research/ISSUER_ADAPTER_TRUST_CONTRACT_REUSE_FIRST_EVALUATION.md).
3. **Adversarial delegation review completed:** see [Adversarial Delegation Review — Gateway, Issuer, Replay, and Revocation](../research/ADVERSARIAL_DELEGATION_ISSUER_COMPROMISE_REVIEW.md). Key findings: RFC 8693 does not consume input tokens by default; sender constraint does not neutralize a compromised bound workload; full Issuer compromise remains a trust-anchor failure.
4. **Revocation and authorization freshness evaluated:** see [Revocation & Authorization Freshness — Reuse-First Evaluation](../research/REVOCATION_AND_AUTHORIZATION_FRESHNESS_REUSE_FIRST_EVALUATION.md). Key findings: introspection caching can create a stale-positive window; RFC 7009 acknowledges propagation delay; token, task, approval, policy, workload, and resource-state invalidation are distinct. No mechanism, TTL, or SLA selected.
5. **Authorization decision lifecycle and consistency evaluated:** see [Authorization Decision Lifecycle & Consistency — Reuse-First Evaluation](../research/AUTHORIZATION_DECISION_LIFECYCLE_AND_CONSISTENCY_EVALUATION.md). Key findings: event propagation is not authorization correctness; use authoritative owners and monotonic versions, idempotent consumers, reconciliation, exact-operation decision dependencies, Adapter-side revalidation, and resource-side conditional writes where supported. No topology, broker, SLA, or implementation selected.
6. **Authorization decision contract and policy semantics evaluated:** see [Authorization Decision Contract & Policy Semantics — Reuse-First Evaluation](../research/AUTHORIZATION_DECISION_CONTRACT_AND_POLICY_SEMANTICS_EVALUATION.md). Key findings: engine-native results are not a complete platform outcome; proposed platform outcomes are ALLOW, DENY, INDETERMINATE, and ERROR; requests require PARC-derived context, exact parameter binding, monotonic delegation, and PEP enforcement. No PDP or schema selected.
7. **Adversarial authorization contract and policy evaluation completed:** see [Adversarial Authorization Contract & Policy Evaluation](../research/ADVERSARIAL_AUTHORIZATION_CONTRACT_AND_POLICY_EVALUATION.md). Key findings: JCS is deterministic JSON serialization, not domain semantic canonicalization; duplicate keys, binary64 precision, Unicode preservation, caller/actor binding, resource identity, parameter digest, nested delegation, policy diagnostics, schema skew, and replay all require explicit controls. No live tests or implementation performed.
8. **Authorization contract architecture synthesis and decision-readiness review completed:** see [Authorization Contract Architecture Synthesis & Decision Readiness](../research/AUTHORIZATION_CONTRACT_ARCHITECTURE_SYNTHESIS_AND_DECISION_READINESS.md). Consolidated three control planes (identity/delegation, authorization decision, execution integrity), the logical end-to-end flow, 30 candidate invariants, 14 owner decisions, consistency/freshness direction, technology decision matrix, and minimum evidence gates. No protocol, PDP, schema, SLA, or implementation selected.
9. **Authorization implementation readiness gap analysis completed:** see [Authorization Implementation Readiness Gap Analysis](../research/AUTHORIZATION_IMPLEMENTATION_READINESS_GAP_ANALYSIS.md). Mapped 30 candidate invariants to 14 owner decisions, evidence sources, enforcement points, and proposed tests; created P0/P1/P2 blockers and Gate A–E scorecard. Implementation status remains NOT ASSESSABLE; 0/5 gates are demonstrated as passed. Stage 0 remains an independent blocker.
10. **Authorization owner decision closure and evidence acquisition plan completed:** see [Authorization Owner Decision Closure & Evidence Acquisition Plan](../research/AUTHORIZATION_OWNER_DECISION_CLOSURE_AND_EVIDENCE_ACQUISITION_PLAN.md). Converted OD-01–OD-14 into decision packets, options, dependencies, role-based evidence owners, acceptance criteria, closure waves, 12 evidence requests, and conditional synthetic-evaluation deferrals. No owner decision was approved and no deployment evidence was collected.
11. **Wave 0 design principles ratification packet completed:** see [Wave 0 Authorization Design Principles Ratification Record](../research/WAVE_0_AUTHORIZATION_DESIGN_PRINCIPLES_RATIFICATION_RECORD.md). P0-01–P0-04 are presented for owner disposition; none is approved. The accepted-direction register remains unchanged pending explicit owner decisions.
12. **Wave 1 authoritative-fact evidence acquisition planning completed:** see [Wave 1 — Authoritative-Fact Evidence Acquisition Plan](../research/WAVE_1_AUTHORITATIVE_FACT_EVIDENCE_ACQUISITION_PLAN.md). The source register contains ER-01–ER-12; ER-13 was an unsupported reference. ER-04's OD-24/25 cross-reference is unresolved and is not treated as a valid dependency. No requests were dispatched and no evidence was collected. Stage 0 restrictions remain unchanged.
13. **Wave 1.1 owner evidence request packets prepared:** see [Wave 1.1 — Owner Evidence Request Packets](../research/WAVE_1_1_OWNER_EVIDENCE_REQUEST_PACKETS.md). ER-01–ER-11 are drafts only and NOT DISPATCHED; ER-12 remains deferred pending Stage 0 closure and separate source/test inspection approval. No owner responses or evidence received.
14. **Wave 1.2 evidence response ledger and verification worksheet prepared:** see [Wave 1.2 — Evidence Response Ledger & Verification Worksheet](../research/WAVE_1_2_EVIDENCE_RESPONSE_LEDGER_AND_VERIFICATION_WORKSHEET.md). The ledger is empty: no owner responses, evidence artifacts, verified claims, or conflicts exist. ER-12 remains gated.
15. **Wave 1.3 evidence sufficiency and decision gate matrix prepared:** see [Wave 1.3 — Evidence Sufficiency & Decision Gate Matrix](../research/WAVE_1_3_EVIDENCE_SUFFICIENCY_AND_DECISION_GATE_MATRIX.md). Mapped OD-01–OD-14 to source-register ER links, claim/evidence sufficiency, decision-owner roles, dependencies, cross-request corroboration, readiness states, P0 principles, and Gate A–E. No evidence or owner decisions exist; implementation readiness remains NOT ASSESSABLE.
16. **Wave 1.4 owner decision briefs and residual-risk register prepared:** see [Wave 1.4 — Owner Decision Brief Packets & Residual-Risk Register](../research/WAVE_1_4_OWNER_DECISION_BRIEF_PACKETS_AND_RESIDUAL_RISK_REGISTER.md). Prepared 14 decision briefs, 13 open risk themes, P0 ratification references, and blank owner disposition records. No evidence, owner decisions, or risk acceptances exist.
17. **Wave 1.5 decision dependency sequencing and critical-path closure plan prepared:** see [Wave 1.5 — Decision Dependency Sequencing & Critical-Path Closure Plan](../research/WAVE_1_5_DECISION_DEPENDENCY_SEQUENCING_AND_CRITICAL_PATH_CLOSURE_PLAN.md). Preserved canonical OD dependency edges and ER mappings; reconciled closure waves, parallel evidence streams, cross-request checkpoints, stop conditions and bounded deferral rules. No request dispatch, evidence acquisition, or owner decisions occurred.
18. **Wave 1.6 evidence acquisition authorization and readiness checklist prepared:** see [Wave 1.6 — Evidence Acquisition Authorization & Readiness Checklist](../research/WAVE_1_6_EVIDENCE_ACQUISITION_AUTHORIZATION_AND_READINESS_CHECKLIST.md). Defined dispatch prerequisites, documentary vs access-dependent evidence channels, Stage 0 prohibitions, ER-12's separate authorization gate, intake controls and stop/re-approval rules. Checklist is not authorization; no outreach, dispatch, collection or access occurred.
19. **Wave 1.7 evidence handling, provenance and chain-of-custody specification prepared:** see [Wave 1.7 — Evidence Handling, Provenance & Chain-of-Custody Control Specification](../research/WAVE_1_7_EVIDENCE_HANDLING_PROVENANCE_AND_CHAIN_OF_CUSTODY_SPECIFICATION.md). Consolidated provenance, original/derivative lineage, integrity limitations, sensitivity/redaction, custody-event accountability, conflict preservation, quarantine and disposal controls. Storage, retention, access and logging choices remain open; no artifact intake or collection occurred.
20. **Wave 1.8 evidence-to-claim traceability and verification coverage matrix prepared:** see [Wave 1.8 — Evidence-to-Claim Traceability & Verification Coverage Matrix](../research/WAVE_1_8_EVIDENCE_TO_CLAIM_TRACEABILITY_AND_VERIFICATION_COVERAGE_MATRIX.md). Mapped 30 candidate invariants to source OD dependencies, derived ER traceability joins, required evidence, proposed enforcement and verification; connected nine cross-request checks and recorded uncovered/non-proven claims. EVD/CLM/REV/CON registers remain empty; no evidence or test coverage established.
21. **Wave 1.9 verification methodology and evidence acceptance protocol prepared:** see [Wave 1.9 — Verification Methodology & Evidence Acceptance Protocol](../research/WAVE_1_9_VERIFICATION_METHODOLOGY_AND_EVIDENCE_ACCEPTANCE_PROTOCOL.md). Defined V-01–V-10, evidence-class limits, reviewer independence, status assignment, rejection vs insufficient evidence and owner decision separation. Proposal remains NOT RATIFIED; no evidence intake or reviews performed.
22. **Next: Wave 1.10 — Adversarial Evidence Integrity & Verification Failure-Mode Review:** challenge forged/misattributed, stale, scope-substituted, correlated, incomplete, conflicting and evidence-laundered records; no evidence collection, tests, source access or implementation authorized.
23. **Separate implementation decision only after Stage 0:** no prototype or installation is implied by completing research.

## 10. Change log

- **2026-12-07:** Added Wave 1.9 Verification Methodology & Evidence Acceptance Protocol and linked it from the research index and sequence. Defined universal claim/evidence checks, evidence-class-specific limits, reviewer independence, status assignment, rejection vs insufficient-evidence handling and separation of technical verification from owner decisions. Proposal remains NOT RATIFIED; no evidence intake, review, test, source inspection or implementation occurred.
- **2026-12-07:** Added Wave 1.8 Evidence-to-Claim Traceability & Verification Coverage Matrix and linked it from the research index and sequence. Preserved all 30 candidate invariant mappings and distinguished source OD dependencies from derived OD-to-ER traceability joins; linked nine cross-request checks, recorded uncovered claims and non-proven runtime assertions. All evidence registers remain empty; no tests, collection, source inspection or implementation occurred.
- **2026-12-07:** Added Wave 1.7 Evidence Handling, Provenance & Chain-of-Custody Control Specification and linked it from the research sequence. Consolidated artifact provenance, immutable-original/derivative lineage, integrity-reference limitations, sensitivity/redaction, custody-event accountability, conflict preservation, quarantine and disposal controls. Storage, retention, access-system and logging choices remain open. No evidence intake, collection, tests, or implementation occurred.
- **2026-12-07:** Added Wave 1.6 Evidence Acquisition Authorization & Readiness Checklist and linked it from the research sequence. Defined request-specific dispatch prerequisites, documentary/access-dependent evidence channels, Stage 0 prohibitions, separate ER-12 authorization, intake controls and stop/re-approval rules. The checklist does not authorize collection; no outreach, evidence intake, source/system access, tests, or implementation occurred.
- **2026-12-07:** Added Wave 1.5 Decision Dependency Sequencing & Critical-Path Closure Plan and linked it from the research index and sequence. Preserved the source OD dependency graph and ER mappings, reconciled closure waves, documented parallel evidence streams, cross-request checkpoints, stop conditions and bounded deferral rules. No requests dispatched, evidence collected, owner decisions made, tests run, or implementation authorized.
- **2026-12-07:** Added Wave 1.4 Owner Decision Brief Packets & Residual-Risk Register and linked it from the research index and sequence. Prepared OD-01–OD-14 briefs with source options, decision owners, evidence needs, unknowns, dependencies and blank dispositions; inventoried 13 unresolved risk themes. No evidence collected, owner decisions or risk acceptances recorded, tests run, or implementation authorized.
- **2026-12-07:** Added Wave 1.3 Evidence Sufficiency & Decision Gate Matrix and linked it from the research index and sequence. Mapped OD-01–OD-14 to exact ER source mappings, claim-level evidence sufficiency, owner roles, dependencies, cross-request corroboration, decision-readiness states, P0 ratification dependencies, and Gate A–E. No evidence collected, owner decisions made, tests run, or implementation authorized.
- **2026-12-07:** Added the Wave 1.2 Evidence Response Ledger & Verification Worksheet. Created empty request-response, artifact provenance, claim-level evidence, independent review, conflict, ER-to-OD impact, and decision-impact registers. No owner responses or evidence artifacts exist; no claims were verified and no owner decisions were approved.
- **2026-12-07:** Added Wave 1.1 owner evidence request packets for ER-01–ER-11, retained ER-12 as deferred, and defined owner disposition fields, cross-request consistency checks, and dispatch gates. Packets were not sent; no owner response or evidence was received. No operational or source inspection performed.
- **2026-12-07:** Added the Wave 1 authoritative-fact evidence acquisition plan. Normalized ER-01–ER-12 into an owner-role/artifact/provenance/sensitivity/validation matrix; documented ER-13 and ER-04 OD-24/25 reference discrepancies; defined future safe acquisition and missing-evidence behavior. No requests dispatched, no evidence collected, no owner decisions approved, and no system inspection performed.
- **2026-12-07:** Initial master index created to consolidate the context/memory isolation design and six identity, authorization, workload-authentication, threat-model, reference-monitor, and context-propagation research records. No implementation or technology selection resulted from this consolidation.
- **2026-12-07:** Added the end-to-end tool-call trust-boundary sequence, 18 proposed security invariants, 20 proposed acceptance tests, adversarial review, and candidate standards mapping. No tests were executed and no implementation or technology selection resulted.
- **2026-12-07:** Added the Issuer–Adapter trust-contract evaluation covering a minimal internal contract, RFC 8693, RFC 8705, AuthZEN, and RFC 9700. The critical unresolved questions are authoritative task provenance, Gateway-to-Issuer delegation proof, Adapter sender binding, and revocation/freshness. No technology composition selected.
- **2026-12-07:** Added an adversarial delegation review covering compromised Gateway/Issuer, repeated token exchange, sender-constrained replay, scope escalation, task/approval/key revocation, PDP outages, audit suppression, and host compromise. Confirmed documentary finding: RFC 8693 does not invalidate subject/actor tokens by default after exchange. No tests were executed; revocation/freshness evaluation is next.
- **2026-12-07:** Added the revocation and authorization freshness evaluation. Compared RFC 7662 introspection, RFC 7009 revocation, local JWT validation, denylist/key rotation, task/approval/policy state, cache invalidation, and outage behavior. Added conceptual risk classes, 18 proposed invariants, and 24 proposed tests. No mechanism, TTL, SLA, or implementation approved.
- **2026-12-07:** Added the authorization decision lifecycle and consistency evaluation. Covered authoritative state ownership, transactional outbox, duplicate/reordered events, monotonic versions, TOCTOU, RFC 9110 conditional requests, decision/cache dependencies, recovery, 20 proposed invariants, and 28 proposed tests. No topology, broker, SLA, or implementation approved.
- **2026-12-07:** Added the authorization decision contract and policy semantics evaluation. Compared Cedar, AuthZEN, and OPA; proposed four platform outcomes, a PARC-derived request model, domain action catalog, parameter binding, monotonic delegation, PEP contract, policy lifecycle, 25 proposed invariants, and 34 proposed tests. No PDP, schema, or implementation approved.
- **2026-12-07:** Added the adversarial authorization contract and policy evaluation. Covered 28 attack scenarios, RFC 8785 JCS limitations, principal/actor/resource/parameter binding, scope widening, policy diagnostics, schema skew, decision replay, domain catalog governance, 28 proposed invariants, and 34 proposed tests. No live tests, penetration test, or implementation performed.
- **2026-12-07:** Added the authorization contract architecture synthesis and decision-readiness review. Consolidated eight research records into three control planes, a logical end-to-end flow, 30 candidate invariants, 14 owner decisions, freshness/consistency direction, technology decision matrix, and minimum evidence gates. No protocol, PDP, schema, SLA, or implementation selected.
- **2026-12-07:** Added the authorization implementation readiness gap analysis. Mapped 30 candidate invariants to 14 owner decisions, evidence sources, enforcement points, and proposed tests; created P0/P1/P2 blockers and Gate A–E scorecard. Implementation remains NOT ASSESSABLE; 0/5 gates demonstrated passed. No tests or implementation performed.
- **2026-12-07:** Added the authorization owner decision closure and evidence acquisition plan. Converted OD-01–OD-14 into decision packets with options, evidence requests, role-based owners, acceptance criteria, dependencies and priorities; added closure waves, synthetic-evaluation deferrals and 12 evidence requests. No owner decision approved and no deployment evidence collected.
- **2026-12-07:** Added the Wave 0 authorization design-principles ratification record for P0-01–P0-04. Each principle includes normative wording, rationale/evidence basis, boundaries, OD dependencies, acceptance criteria, and ACCEPT/REJECT/AMEND/DEFER fields. None is approved; the accepted-direction register remains unchanged. No implementation or tests performed.
