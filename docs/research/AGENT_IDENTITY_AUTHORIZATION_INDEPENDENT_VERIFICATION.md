# Agent Identity & Authorization — Independent Verification and Decision Brief

**Status:** Independent verification / decision brief; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; first-adopter constraints are single-VPS / Docker-first DailyBot after Stage 0 and reliability gates  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology decision:** NOT APPROVED  
**Inputs:** Owner-provided adversarial review (2026-12-07), `AGENT_IDENTITY_AUTHORIZATION_EVALUATION.md`, `REUSE_FIRST_DISCOVERY.md`, and the Context & Memory Isolation design record

## 1. Executive conclusion

The adversarial review correctly challenges premature adoption of SPIRE and OPA for a single-VPS first adopter. Independent verification supports a **simpler first-stage architecture as the preferred direction to evaluate**, but it does not support the claim that a platform-signed short-lived JWT by itself provides equivalent workload identity or replay resistance to SPIFFE/SPIRE.

The key distinction is:

- **Workload authentication:** which process/service is connecting, and how the receiver knows it is the intended workload.
- **Task authorization context:** which project, task, role, environment, and bounded action context the platform assigned.
- **Authorization decision:** whether the requested action on the requested resource is permitted now.

A signed token can carry trusted task authorization context if only a trusted issuer creates it and the gateway validates it correctly. It does not, by itself, prove which process is presenting it. A bearer token can be copied and replayed while valid. Current OAuth security guidance recommends sender-constrained and audience-restricted access tokens to reduce this risk. [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html).

**Provisional recommendation:** evaluate a minimal, platform-issued, short-lived, audience-restricted task credential plus a separately authenticated workload channel and a small, explicit policy module before adopting SPIRE or a general-purpose PDP. Preserve clean interfaces so SPIFFE/SPIRE or OPA/Cedar can be introduced later if requirements justify them.

This is a preferred evaluation direction, not an accepted implementation decision. No code, benchmark, package, service, key, credential, or runtime change was made.

## 2. Claim-level verification

| Claim | Verification | Finding |
|---|---|---|
| Docker daemon access is highly privileged and can be root-equivalent | VERIFIED | Docker documents that daemon control can grant root-level host access. SPIRE Docker attestation queries the runtime API. This is a material trust-boundary cost on a single VPS. |
| SPIRE supports Unix process workload attestation | VERIFIED | SPIRE's workload attestation flow identifies the calling PID and applies configured workload attestor plugins. Unix attestation is available. |
| Unix identity automatically equals strong executable identity | NOT ESTABLISHED | UID/GID/process selectors identify OS-level context, but do not alone prove immutable executable provenance, task assignment, or resistance to same-UID compromise. Stronger selectors and OS isolation may be needed. |
| A signed JWT proves the workload presenting it | FALSE / CATEGORY ERROR | A valid signature proves issuer integrity of the token, not possession by the intended process. A bearer token can be replayed by another holder. |
| Short token lifetime removes replay risk | FALSE | It narrows the replay window but does not prevent replay during that window. RFC 9700 recommends sender-constraining and audience restriction. |
| JWT can safely carry project/task/role context | CONDITIONALLY VERIFIED | It can carry issuer-authenticated claims, but the issuer must derive them from trusted assignment state; gateway must validate issuer, audience, expiry, token type, algorithm, subject, and current revocation/task state. Token contents are not a substitute for current policy evaluation. |
| OPA is mandatory for centralized authorization | NOT SUPPORTED | The current first-stage decision model may be small enough for a narrow policy module. OPA is an option, not a requirement. Its policy distribution and operational components must be justified by need. |
| Cedar is inherently safer than OPA | NOT ESTABLISHED | Cedar has typed authorization semantics, schema validation, default deny and forbid precedence, but skip-on-error behavior requires the caller to inspect diagnostics. No empirical comparative security evidence for our policy set was found. |
| SPIFFE/SPIRE is unnecessary for all future platform stages | NOT SUPPORTED | It may be excessive for one host, but becomes more valuable with multiple nodes, heterogeneous runtimes, service-to-service identity, federation, and short-lived workload credentials at scale. |

### 2.1 Sources supporting verified claims

- SPIRE workload attestation flow and Unix/Docker attestors: [SPIRE concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/).
- Docker daemon security and access control: [Docker Engine security](https://docs.docker.com/engine/security/), [Protect the Docker daemon socket](https://docs.docker.com/engine/security/protect-access/).
- OAuth sender-constrained tokens and audience restriction: [RFC 9700, sections 2.2 and 4.10](https://www.rfc-editor.org/rfc/rfc9700.html).
- JWT algorithm, issuer, subject, audience and token-type validation: [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html).
- Cedar default deny, forbid-overrides-permit, and skip-on-error semantics: [Cedar authorization algorithm](https://docs.cedarpolicy.com/auth/authorization.html).
- OPA REST, bundles, decision logs and management architecture: [OPA integration](https://www.openpolicyagent.org/docs/integration), [management introduction](https://www.openpolicyagent.org/docs/management-introduction).

## 3. Adversarial review: simplified token model

The owner-proposed simple model is directionally reasonable, but needs the following corrections before it can be considered secure.

### 3.1 Separate workload identity from task credential

Do not treat the signed task token as proof of the process identity.

Minimum conceptual model:

1. **Workload channel authentication:** establish which service/process is connecting. For a single host, this may initially use OS-level process isolation and a protected local IPC or mutually authenticated service channel. The exact mechanism remains open.
2. **Task credential:** platform-issued, short-lived, audience-restricted credential representing a task assignment and permitted coarse context.
3. **Policy decision:** gateway evaluates the current action/resource/risk/approval state for every request.

A task token should not be accepted by arbitrary services or other projects. It should be audience-restricted to the intended gateway/service and use an explicit token type/profile so it cannot be substituted for another kind of JWT. [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html).

### 3.2 Token claims: trusted issuance, not agent input

Candidate minimal claims, subject to later design:

- `iss`: trusted platform issuer.
- `sub`: immutable workload or agent-assignment subject.
- `aud`: exact Tool Gateway audience.
- `iat`, `nbf`, `exp`: validity interval with bounded clock skew.
- `jti`: unique token identifier for revocation/replay policy.
- `project_id`, `task_id`, `role`, `environment`: only if resolved by the trusted orchestrator and required by the gateway.
- `scope`: coarse maximum action boundary, not a final allow-list or bypass capability.
- explicit `typ` / token profile and key identifier.

Do not accept agent-supplied values as authoritative. The issuer must resolve assignment and scope from platform state. The gateway must still check that the task is active and the identity has not been revoked.

JWT implementation must pin accepted algorithms, validate issuer and audience, validate subject, separate token profiles, and reject malformed or ambiguous claims. [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html).

### 3.3 Replay protection

Short expiry alone is not replay prevention. At minimum:
- Restrict `aud` to the intended gateway.
- Protect tokens as secrets and avoid logging them.
- Use sender-constrained proof where feasible (mTLS-bound credentials or an equivalent proof-of-possession mechanism).
- Define whether `jti` is one-time, per-request, or merely revocable; a `jti` claim alone does not stop replay.
- For approval-bound operations, bind approval to a canonical request hash and consume the approval exactly once.
- Reject stale credentials after task termination or revocation.

RFC 9700 recommends sender-constrained tokens such as mTLS or DPoP and audience restriction to reduce stolen-token replay. The precise mechanism for internal agent-to-gateway calls remains an open design choice.

### 3.4 Revocation and availability trade-off

A self-contained signed JWT is easy to validate locally, but immediate revocation requires additional state or very short lifetimes. A denylist or token-version lookup adds state and an availability dependency. If the gateway cannot establish current task/revocation state, privileged and write actions must fail closed.

The design must define:
- maximum token lifetime;
- maximum revocation propagation delay;
- whether task termination invalidates all tokens and pending approvals;
- behavior during revocation-store outage;
- handling of in-flight/long-running operations;
- key rotation and emergency issuer-key compromise.

No numeric lifetime or revocation SLA is selected in this brief.

## 4. Simpler first-stage architecture: provisional target

| Layer | Provisional approach | Important boundary |
|---|---|---|
| Process/workload | Dedicated OS identity and process/container isolation; exact mechanism open | Same-UID compromise and Docker control must be considered |
| Task credential | Platform-issued short-lived signed credential | Issuer derives claims from trusted task assignment |
| Gateway | One mandatory Tool Gateway / PEP | No direct agent-to-tool or agent-to-memory bypass |
| Policy | Small explicit policy module behind a stable interface | Default deny; policy versioned and tested; no ad-hoc scattered checks |
| Revocation | Current task status + token revocation/version state | Outage means no privileged/write execution |
| Memory | Same gateway identity/context/policy contract | RLS and trusted DB context remain mandatory downstream controls |
| Audit | Structured append-only authorization events | Redact credentials and sensitive payloads |

This architecture reduces new infrastructure components but does not automatically provide the same workload attestation guarantees as SPIRE. The residual risks must be explicitly accepted before any implementation.

## 5. When to revisit SPIFFE/SPIRE

Re-evaluate SPIFFE/SPIRE when one or more of these become real requirements:
- multiple independently administered hosts or nodes;
- multiple cloud/provider environments;
- heterogeneous workload runtimes requiring interoperable identity;
- service-to-service mTLS identity with automated rotation;
- workload attestation requirements that OS process isolation cannot meet;
- federation or cross-trust-domain identity;
- operational ability to run and secure SPIRE Server/Agents, protect Workload API sockets, and manage attestation authorities.

A migration trigger is not itself approval to install SPIRE.

## 6. When to revisit OPA or Cedar

Re-evaluate an external PDP when:
- policy rules become numerous, shared, or independently versioned;
- several services/languages must evaluate the same policy;
- policy changes need independent deployment from application code;
- policy authors need a constrained declarative language and dedicated validation;
- policy testing, simulation, decision explanation, or centralized governance outgrows a small module.

A small module must not become an untestable collection of scattered conditionals. It needs a stable input/output contract, explicit default-deny behavior, deterministic tests, policy versioning, and audit correlation.

## 7. Required security acceptance tests for the simplified model

1. Invalid signature, unsupported algorithm, wrong issuer, wrong audience, wrong token type, malformed claims, expired or not-yet-valid token → Deny.
2. Agent-supplied project/task/role/environment differing from issuer-derived assignment → no elevation; Deny on scope mismatch.
3. Copied token presented by an unbound workload → Deny where sender-constraining is required.
4. Replayed request or consumed approval → Deny.
5. Task terminated while token remains unexpired → Deny.
6. Revocation service unavailable → no privileged/write action.
7. Signing-key rotation and compromised-key revocation → old key/token rejected within defined bound.
8. Tool not registered or missing risk classification → Deny.
9. PDP/policy module error, missing policy version, or malformed decision → Deny.
10. Cross-project memory/tool request → Deny.
11. Agent cannot directly reach database, vector store, secrets, or external tool endpoints.
12. Gateway restart does not restore stale approvals or stale Allow decisions.
13. Audit event records the decision and policy version without storing raw credentials.
14. Real-money trading remains unconditionally denied by autonomous agents; break-glass cannot override this prohibition.

These tests are proposed and have not been executed.

## 8. Decision brief

### Recommendation

**Preferred direction for further design:** a minimal platform-issued task credential + separately authenticated workload channel + narrow, versioned, fail-closed policy module behind the Tool Gateway.

### Reuse / Adapt / Build

- **Reuse:** established cryptographic libraries and standards-compliant JWT validation; do not invent cryptography or a token format.
- **Adapt:** a small policy contract and audit schema tailored to platform actions, with explicit versioning and deterministic tests.
- **Defer:** SPIFFE/SPIRE, OPA, and Cedar as production dependencies until multi-node or policy-complexity requirements justify their operational cost.
- **Build:** Tool Gateway orchestration, trusted task-context resolution, approval binding, revocation coordination, and audit correlation because these encode platform-specific governance semantics.

### Residual uncertainty

- A single-VPS design has a larger host-compromise blast radius than a properly segmented multi-node system.
- OS UID/process identity is not equivalent to cryptographic workload attestation.
- The security of a signed task token depends on private-key protection, sender binding, audience validation, task-state checks, and replay controls.
- No empirical benchmark or penetration test was run.
- No evidence currently proves the simplified model and SPIRE are equivalent in assurance.

### Decision status

| Topic | Status |
|---|---|
| SPIRE not mandatory for first single-VPS evaluation | PREFERRED DIRECTION |
| SPIRE for future multi-node/federated needs | REVISIT TRIGGER RECORDED |
| OPA not mandatory for first-stage policy | PREFERRED DIRECTION |
| Cedar retained as candidate | OPEN |
| Signed task credential alone equals workload identity | REJECTED |
| Separate workload authentication and task authorization context | ACCEPTED DESIGN PRINCIPLE PROPOSED |
| Exact token format/claims/lifetime | OPEN |
| Sender-constraining mechanism | OPEN |
| Revocation SLA and outage behavior | OPEN |
| Technology selection | NOT APPROVED |
| Implementation / verification | NOT IMPLEMENTED / NOT VERIFIED |

## 9. Next loop

1. Reconcile this brief with the owner-authored Adversarial Review and the Tool Gateway design record.
2. Resolve the token-vs-workload identity distinction and decide whether project/task/role claims belong in a task credential or are resolved server-side.
3. Define threat-model assumptions for a compromised container, compromised host, and compromised signing key.
4. Only then draft the minimal token schema and lifecycle design.
5. After Stage 0 and separate owner approval, propose a bounded prototype and test plan. Do not install or run candidate components during Stage 0.

## 10. Change history

**2026-12-07:** Independent verification of the owner-provided adversarial review. Confirmed the single-host cost argument against default SPIRE/OPA adoption, while identifying that a signed bearer token does not itself authenticate the presenting workload or prevent replay. Recorded a simpler first-stage direction as preferred for further design, not as an implementation or technology approval.
