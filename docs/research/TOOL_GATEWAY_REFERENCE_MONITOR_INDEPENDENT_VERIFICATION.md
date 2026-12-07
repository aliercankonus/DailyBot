# Tool Gateway as Reference Monitor — Independent Verification

**Status:** Independent verification / architecture review; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-VPS / Docker-first initial deployment  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Verification type:** Documentary review against existing design records and public security guidance  
**Architecture decision:** Gateway-only enforcement is NOT sufficient as a general assumption; layered enforcement is the recommended direction for evaluation  
**Stage 0 boundary:** No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

## 1. Executive conclusion

The existing design names Tool Gateway as the central authorization boundary for agent actions. This is a useful architectural control point, but the phrase "single mandatory Gateway" can be misunderstood as meaning that authorization is enforced only once, at the Gateway ingress.

Independent review finds that this is not a safe general assumption.

A Gateway can be the central ingress and orchestration point, but protected resources must also be protected against:
- alternate network paths that bypass the Gateway;
- direct service-to-service calls;
- compromised or over-privileged internal services;
- direct access to databases, caches, object stores, or external credentials;
- authorization checks omitted in one endpoint or one adapter.

OWASP's Authorization Patterns guidance distinguishes the Policy Decision Point (PDP), which evaluates policy, from the Policy Enforcement Point (PEP), which protects the operation and enforces the decision. It recommends keeping enforcement close to the protected resource, denying by default, and checking each request. The enforcement responsibility is not transferred merely because policy evaluation is centralized.

Sources:
- OWASP Authorization Patterns: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Patterns_Cheat_Sheet.html
- OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html

**Recommended direction:** A centralized Policy Decision function with multiple narrowly scoped enforcement points (PEPs) at the Gateway and at protected service/data boundaries, combined with network isolation that prevents agent workloads from bypassing those points.

This does not require multiple independent policy engines. A single policy authority can serve multiple PEPs. The policy contract, trusted identity propagation, decision freshness, and failure behavior must be explicit.

No implementation or technology is approved by this document.

## 2. Scope and source records inspected

The following branch documents were re-read for this review:
1. `docs/research/AGENT_PLATFORM_THREAT_MODEL_TRUST_BOUNDARY_REVIEW.md`
2. `docs/research/AGENT_IDENTITY_AUTHORIZATION_INDEPENDENT_VERIFICATION.md`
3. `docs/architecture/CONTEXT_MEMORY_ISOLATION.md`

This review preserves the existing design's central principles:
- Workload Authentication is separate from Task Credential.
- Gateway is the controlled tool-action path.
- Memory Access Service is the controlled memory/data-access path.
- Agents must not access protected stores directly.
- Authorization is default-deny and task/project scoped.
- The platform owner retains control over privileged operations.

## 3. Terminology correction

The design should distinguish these functions:

| Function | Responsibility | Possible placement |
|---|---|---|
| Policy Decision Point (PDP) | Computes Allow / Deny / Require Approval from trusted attributes and policy | Central policy module/service |
| Policy Enforcement Point (PEP) | Prevents or permits the actual operation | Tool Gateway, Memory Access Service, protected tool adapter, data/service boundary |
| Policy Information Point (PIP) | Supplies trusted attributes such as task status, workload registry, resource ownership, revocation and approval state | Registry / task service / approval service |
| Policy Administration Point (PAP) | Manages and versions policy | Owner-controlled policy/configuration workflow |

A centralized PDP is compatible with multiple PEPs. The system should avoid multiple unrelated policy implementations that can drift, while still ensuring that every protected operation is enforced at a boundary it cannot bypass.

NIST's Zero Trust Architecture similarly separates Policy Engine / Policy Administrator functions from the Policy Enforcement Point that controls access to the resource:
- NIST SP 800-207: https://csrc.nist.gov/pubs/sp/800/207/final
- NIST ZTA component glossary: https://pages.nist.gov/zero-trust-architecture/glossary.html

## 4. Core question: can Gateway be bypassed?

A Gateway is a mandatory enforcement boundary only if every path to a protected operation is either:
1. forced through that Gateway; or
2. protected by an equivalent enforcement point at the destination.

This is a property of the whole system topology, not a property of the Gateway application alone.

### 4.1 Tool paths

Potential paths include:
- Agent → Tool Gateway → Tool Adapter → external tool
- Agent → Tool Adapter directly
- Agent → internal service endpoint → external tool
- Agent → connector credentials → external API
- Agent → host/network endpoint exposed by another container

If any direct path permits a protected action without an equivalent authorization check, the Gateway is not a complete reference monitor for that action.

### 4.2 Memory and data paths

Potential paths include:
- Agent → Memory Access Service → database/vector/object store
- Agent → database directly
- Agent → cache directly
- Agent → object storage directly
- Agent → another internal service that has broad storage credentials

The intended architecture should ensure agents cannot directly reach protected stores or obtain their credentials. Memory Access must enforce project/task/resource scope at the data boundary. Database-level controls such as grants, schema separation, and row-level security can provide defense in depth; they do not replace the service's authorization contract.

### 4.3 Service-to-service paths

A service authenticated as "Memory Access" or "Tool Adapter" must not automatically inherit every permission of the agent whose request it is processing.

The service needs two distinct identities:
- its own workload/service identity for service-to-service authentication;
- the validated delegated task context representing the originating workload and task.

The receiving service must verify the provenance and integrity of that delegated context. A caller-supplied `authorized=true`, `project_id`, or `workload_id` header is not a trusted authorization artifact.

## 5. Docker network implications

Docker documentation states that containers attached to the default bridge network can have unrestricted network access to each other using container IP addresses. User-defined networks allow grouping containers and restricting connectivity between groups, but network membership alone is not application-level authorization.

Sources:
- Docker networking overview: https://docs.docker.com/engine/network/
- Docker Engine security: https://docs.docker.com/engine/security/

**Design consequence:** The architecture must not assume that "containers are isolated" means "agents cannot reach other containers." The actual network topology, published ports, shared networks, host networking, and alternate interfaces determine reachability.

A later implementation review should verify:
- agents and protected data stores are not placed on a broadly shared network without need;
- only intended service paths are reachable;
- internal service ports are not unnecessarily published to host/external interfaces;
- host networking and alternate routes are not granted to agent containers;
- network segmentation is defense in depth, not the sole authorization mechanism.

No current Docker network configuration has been inspected.

## 6. Proposed layered enforcement model

### 6.1 Layer 1 — Agent ingress PEP (Tool Gateway)

Responsibilities:
- authenticate workload at the ingress boundary;
- validate Task Credential, audience, expiry, revocation and workload binding;
- derive trusted project/task/role/environment context;
- normalize and validate action/resource/parameters;
- call the central policy decision function;
- enforce Allow / Deny / Require Approval;
- issue a constrained internal request to the selected adapter;
- record an audit event.

Gateway must not forward arbitrary agent-supplied identity headers as trusted context.

### 6.2 Layer 2 — Tool adapter / execution PEP

Responsibilities:
- accept calls only from authenticated platform services or a narrowly defined Gateway identity;
- validate the integrity and provenance of delegated task context;
- ensure the adapter can execute only its own bounded tool capability;
- reject direct agent-originated requests;
- apply action-specific parameter constraints;
- avoid holding broad credentials usable by unrelated tools.

Where the adapter cannot independently evaluate policy, it must at minimum enforce a verifiable authorization artifact or accept traffic only over a channel whose caller is a trusted Gateway. The exact mechanism remains OPEN.

### 6.3 Layer 3 — Memory Access PEP

Responsibilities:
- authenticate the calling service/workload;
- validate delegated task context;
- authorize every read/write/query/delete against project, task, resource owner, and data classification;
- prevent cross-project access even if a caller supplies another project's identifier;
- ensure agents cannot connect directly to backing stores.

Memory Access is not merely a convenience wrapper around a database. It is an enforcement boundary for memory and knowledge resources.

### 6.4 Layer 4 — Data-store defense in depth

Responsibilities:
- deny agent network access to backing stores;
- use distinct least-privilege service credentials;
- restrict schemas/tables/buckets/collections as appropriate;
- use row-level security or equivalent controls where useful;
- prevent shared superuser credentials from entering agent containers;
- log service identity and correlation/request IDs.

The data store should not need to understand the full agent policy language, but it should be configured so that a compromised agent cannot bypass Memory Access.

### 6.5 Layer 5 — Host and container boundary

Responsibilities:
- no Docker daemon socket or equivalent control-plane credential in agent containers;
- no privileged mode or unnecessary Linux capabilities;
- no broad host bind mounts or host namespace sharing;
- non-root execution and user namespace hardening where compatible;
- restricted networks and egress;
- protected platform services isolated from untrusted agent workloads.

Docker's own security guidance identifies the daemon attack surface, kernel isolation primitives, and container configuration as major security review areas:
https://docs.docker.com/engine/security/

## 7. Centralized policy does not mean single enforcement point

The recommended logical model is:

- **One authoritative policy contract** (and preferably one policy decision implementation/version).
- **Multiple PEPs** placed at protected boundaries.
- **Trusted context propagation** between services.
- **No alternate path** that avoids enforcement.
- **Consistent decision semantics** across all PEPs.

Avoid:
- duplicating policy logic independently in every service;
- relying on the Gateway alone while exposing direct service endpoints;
- forwarding unsigned caller claims as if they were platform decisions;
- treating internal network location as authorization;
- granting a service broad data permissions simply because it is internal.

A signed internal authorization artifact could be considered later, but it must be narrowly scoped, audience-bound, short-lived, integrity-protected, and tied to the authenticated service/request. It must not become a reusable bearer capability that can be replayed across services or tasks. No artifact format is selected here.

## 8. Failure and bypass analysis

| Failure / attack | Gateway-only model | Layered enforcement direction |
|---|---|---|
| Agent reaches Memory DB directly | Gateway does not see request | Network deny + DB credentials/RLS defense in depth |
| Agent calls Tool Adapter directly | Gateway policy bypass | Adapter authenticates Gateway/service and enforces delegated context |
| Another service uses broad storage credential | Gateway cannot constrain that path | Least-privilege service identity + Memory PEP/data grants |
| Gateway policy dependency unavailable | Risk of fail-open implementation | Protected PEPs fail closed for protected operations |
| Stale approval or task context | Gateway may authorize from stale state | Revalidation at execution boundary for high-risk actions |
| Forged internal identity header | Risk if trusted blindly | Authenticated service channel + integrity-bound context |
| Compromised Gateway | Central enforcement compromised | Resource PEPs and scoped service credentials limit blast radius, but do not fully neutralize Gateway compromise |
| Compromised Memory Access | Memory boundary compromised | DB grants/RLS and partitioning reduce accessible data; residual risk remains |
| Docker network misconfiguration | Alternate routes may exist | Network segmentation plus destination-side PEP |
| Host/daemon compromise | Container/Gateway assumptions may fail | Host is a separate high-impact trust boundary; recovery/hardening required |

## 9. Adversarial review — objections to layered enforcement

### Objection 1: Multiple PEPs create policy drift

Correct risk. If each service independently reimplements role and scope logic, behavior will diverge.

**Mitigation:** Keep one authoritative policy contract and decision implementation where practical. PEPs enforce decisions and local invariants; they should not invent independent policy semantics. Version policy and authorization artifacts; test consistent behavior across PEPs.

### Objection 2: Internal service authentication may be enough

Not necessarily. Authentication answers which service is calling, not whether the original agent/task is allowed to access a specific project/resource/action.

**Mitigation:** Carry validated delegated task context separately from service identity. Verify its provenance, audience, expiry, and binding at the receiving PEP.

### Objection 3: Network segmentation can make direct access impossible

It can reduce reachability, but topology/configuration mistakes and future service exposure can reintroduce paths. Also, network membership is not resource-level authorization.

**Mitigation:** Use segmentation to remove unnecessary paths and retain service/data PEPs for sensitive operations.

### Objection 4: Data-store RLS can replace Memory Access authorization

RLS is valuable defense in depth, but a database policy based on session variables can be undermined if an over-privileged application role can set arbitrary context or bypass policies. Its trust model must be explicit.

**Mitigation:** Keep agent access behind Memory Access, restrict DB roles, ensure application context cannot be forged by untrusted callers, and test bypass paths. Do not rely on RLS as the only control.

### Objection 5: This is too complex for a single VPS

A layered model need not mean a large distributed platform. It can be a small number of enforcement points in the same deployment. The minimum viable design should prioritize:
1. agents cannot reach stores or connectors directly;
2. Gateway is the only agent-facing tool ingress;
3. Memory Access enforces scope at its API;
4. adapters accept only trusted platform callers;
5. data stores accept only narrowly scoped service identities.

Do not add a separate policy server, service mesh, or SPIRE solely to satisfy the conceptual model unless evaluation justifies it.

## 10. Independent verification findings

| Claim | Type | Finding |
|---|---|---|
| Authorization must be checked on every protected request | FACT (OWASP guidance) | SUPPORTED |
| PEP responsibility remains at the operation boundary | FACT (OWASP Authorization Patterns) | SUPPORTED |
| PDP can be centralized while PEPs exist at multiple resources | FACT / architecture pattern (OWASP, NIST) | SUPPORTED |
| Docker containers on default bridge can communicate with each other by container IP | FACT (Docker documentation) | SUPPORTED |
| Docker network segmentation alone is sufficient authorization | CLAIM | REJECTED |
| One Gateway alone guarantees all access paths are mediated | CLAIM | REJECTED unless topology proves no bypass |
| Current deployment has direct agent-to-store paths | UNKNOWN | NOT INSPECTED |
| Current adapters enforce Gateway-only access | UNKNOWN | NOT INSPECTED |
| Current Memory Access enforces per-resource authorization | UNKNOWN | NOT INSPECTED |
| Layered enforcement is implemented in the repository runtime | UNKNOWN | NOT IMPLEMENTED / NOT VERIFIED |

## 11. Proposed acceptance tests for later authorized implementation

None of these tests have been executed.

1. Agent cannot connect directly to PostgreSQL, Redis, object storage, vector store, or other protected backing stores.
2. Agent cannot invoke a Tool Adapter directly, bypassing Gateway.
3. Tool Adapter rejects requests without authenticated platform caller identity.
4. Tool Adapter rejects missing, expired, wrong-audience, or invalid delegated task context.
5. Agent-supplied `project_id`, `task_id`, `role`, `workload_id`, or `authorized=true` cannot elevate access.
6. Memory Access denies cross-project read, search, update, and delete.
7. Gateway and Memory Access use the same policy semantics/version for equivalent authorization requests.
8. Policy/registry/revocation/approval dependency failures result in Deny for protected actions.
9. Stale or replayed authorization artifacts are rejected according to documented semantics.
10. Internal service credentials cannot be reused by an agent container.
11. Network topology denies unintended agent-to-service and agent-to-store paths.
12. Published host ports do not expose internal protected services unintentionally.
13. A compromised low-privilege adapter cannot use its service credential to access unrelated tools or projects.
14. Audit records identify the PEP that enforced the operation and the authoritative decision/policy version.
15. Host/daemon compromise is explicitly treated as a separate incident class with documented containment and recovery.

## 12. Decision record

| Topic | Status |
|---|---|
| Tool Gateway as central agent-facing ingress | ACCEPTED DIRECTION |
| Gateway-only enforcement as universal security guarantee | REJECTED |
| Central policy contract / authoritative decision semantics | ACCEPTED DIRECTION |
| Multiple PEPs at protected boundaries | RECOMMENDED DIRECTION — pending owner acceptance |
| Memory Access as a data-access PEP | ACCEPTED DIRECTION in existing architecture |
| Tool adapters as authenticated enforcement boundaries | PROPOSED — details OPEN |
| Agent direct access to protected stores | MUST BE PREVENTED (proposed security requirement) |
| Docker network segmentation | DEFENSE IN DEPTH; not authorization by itself |
| Internal delegated authorization artifact | OPEN |
| Current topology / bypass paths | UNKNOWN / NOT INSPECTED |
| Implementation / prototype / benchmark | NOT AUTHORIZED |

## 13. Reuse-first next loop

Before designing custom authorization propagation, evaluate existing approaches and standards:
1. OWASP Authorization Patterns and OpenID AuthZEN for PDP/PEP interaction contracts.
2. Existing framework/service middleware patterns in the platform's actual runtime stack.
3. Docker Compose network segmentation and service exposure controls.
4. Existing database grants/RLS and storage-level isolation options.
5. Standard service-to-service authentication and integrity-protected delegated context patterns.

Do not select or install a product based on conceptual fit alone. Check compatibility, operational burden, failure semantics, maintenance, and testability. No implementation or benchmark during Stage 0.

## 14. Sources

1. OWASP Authorization Patterns Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Patterns_Cheat_Sheet.html
2. OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
3. OWASP Developer Guide — Enforce Access Controls: https://devguide.owasp.org/en/04-design/02-web-app-checklist/07-access-controls/
4. NIST SP 800-207 Zero Trust Architecture: https://csrc.nist.gov/pubs/sp/800/207/final
5. NIST Zero Trust Architecture glossary: https://pages.nist.gov/zero-trust-architecture/glossary.html
6. Docker Networking overview: https://docs.docker.com/engine/network/
7. Docker Engine security: https://docs.docker.com/engine/security/

---
**Final status:** Documentary independent verification only. Gateway-only enforcement is not accepted as a universal guarantee. Layered enforcement is recommended for further design evaluation. Current runtime topology is unknown and was not inspected. No tests, installation, prototype, benchmark, VPS, R0, or trading-code changes were performed.
