# Agent Identity & Authorization — Reuse-First Evaluation

**Status:** Research record / candidate evaluation; not implementation authorization  
**Research date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform  
**First adopter:** DailyBot (Exchange domain), only after Stage 0 and reliability gates  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Decision state:** No product or dependency selected for installation  
**Depends on:** `CONTEXT_MEMORY_ISOLATION.md`, `REUSE_FIRST_DISCOVERY.md`, and the Tool Gateway & Authorization design record

## 1. Executive summary

The research supports a layered design rather than a single identity/authorization product:

- **SPIFFE/SPIRE** is a strong candidate for workload identity and service-to-service authentication.
- **OPA** is the current preferred candidate for an independently operated policy decision point (PDP), subject to a controlled comparison with Cedar and a threat-model review.
- **Cedar** remains a credible alternative, particularly where a strongly typed authorization model and schema-validated policies are more valuable than OPA's broader policy ecosystem.
- **Java SPIFFE** and the **OPA Java HTTP client** offer existing integration paths. Cedar also has Java bindings, but those bindings cross a Rust FFI/JNI boundary and have additional native-build and compatibility considerations.
- **Task/project authorization context must be resolved by trusted platform services**, not accepted from agent-supplied token claims or request fields.
- The SPIRE Docker workload attestor introduces a material host-security consideration because it queries the Docker daemon socket. Docker daemon control is effectively host-root authority. This must not be treated as a harmless read-only integration.

This is a research-based recommendation, not an implementation decision. No packages, skills, containers, agents, or services have been installed or run.

## 2. Research method and scope

The evaluation follows the Reuse-First Discovery protocol:
1. Inspect official specifications and project documentation.
2. Inspect current release and maintenance signals.
3. Identify integration and operational constraints relevant to Linux, Docker, Java, and provider-neutral architecture.
4. Examine failure modes and security implications, not only feature fit.
5. Preserve alternatives and unresolved questions.
6. Defer empirical performance and operational claims until a separately approved post-Stage-0 evaluation.

Search date: 2026-12-07. Sources are linked in Section 10. Official documentation establishes documented behavior; it does not prove suitability in our target environment.

## 3. Workload identity: SPIFFE / SPIRE

### 3.1 Functional fit

SPIFFE defines a workload identity framework and SVID formats. SPIRE implements node and workload attestation. Its documented workload attestors include Docker, Unix, Kubernetes, and systemd.

Relevant capabilities:
- Node attestation establishes trust between the SPIRE Server and SPIRE Agent.
- Workload attestation identifies the calling process and can combine selectors, e.g. Unix group/UID plus container image or label.
- Docker attestation obtains container metadata by locating the caller's container and querying the Docker/Podman runtime API.
- X.509-SVID supports mTLS and SPIFFE ID verification.
- Workload API streaming allows clients to receive SVID, bundle, and CRL changes, including rotation updates.

Sources: [SPIRE concepts](https://spiffe.io/docs/latest/spire-about/spire-concepts/), [SPIRE configuration](https://spiffe.io/docs/latest/deploying/configuring/), [Docker workload attestor](https://github.com/spiffe/spire/blob/main/doc/plugin_agent_workloadattestor_docker.md), [Workload API](https://github.com/spiffe/spiffe/blob/main/standards/SPIFFE_Workload_API.md), [X.509-SVID](https://spiffe.io/docs/latest/spiffe-specs/x509-svid/).

### 3.2 Java integration

The official `spiffe/java-spiffe` project provides Workload API access, X.509-SVID/JWT-SVID handling, trust bundles, and Java security-provider integration. Its X.509 source updates asynchronously from the Workload API. The inspected release page showed v0.8.17 (2026-04-20) as a current release at research time.

Sources: [java-spiffe repository](https://github.com/spiffe/java-spiffe), [java-spiffe releases](https://github.com/spiffe/java-spiffe/releases).

**Assessment:** Strong candidate for Java services. Pin and inspect an exact release, dependency tree, supported JDKs, transport artifacts, and security advisories before adoption.

### 3.3 Hostinger / Docker suitability and material risk

SPIRE documents a Docker workload attestor that queries the local Docker daemon through its socket. Docker's own security documentation warns that control of the Docker daemon is effectively equivalent to root access on the host.

This creates a critical trust-boundary issue: deploying the SPIRE Agent with access to `/var/run/docker.sock` grants it a highly privileged interface. It must not be exposed to agent containers or general application workloads. The deployment design must determine whether the attestor can be isolated and constrained sufficiently, or whether Unix/systemd attestation with dedicated OS identities is safer for an initial single-host deployment.

Additional controls to evaluate:
- Prefer immutable image digests over mutable image tags in workload registration.
- Combine Docker selectors with Unix UID/GID or other independently verified selectors where applicable.
- Consider Sigstore image signature/attestation verification where the supply chain supports it.
- Keep the Workload API socket accessible only to the intended workload process.
- Separate SPIRE Server and Agent trust domains/roles and protect join/bootstrap material.
- Define node compromise, Server compromise, and Agent compromise blast radii.

Sources: [SPIRE Docker attestor](https://github.com/spiffe/spire/blob/main/doc/plugin_agent_workloadattestor_docker.md), [Docker daemon security](https://docs.docker.com/engine/security/), [Protect Docker daemon socket](https://docs.docker.com/engine/security/protect-access/), [SPIRE workload selector guidance](https://github.com/spiffe/spire/blob/main/doc/plugin_agent_workloadattestor_k8s.md).

**Finding:** SPIFFE/SPIRE remains a strong candidate, but Docker attestation is not automatically the preferred Hostinger deployment mode. A least-privilege deployment feasibility review is a prerequisite.

### 3.4 Release and maintenance signal

SPIRE release v1.16.0 was published 2026-11-05. The release includes ongoing workload identity and key-management work. This is a positive maintenance signal, not a security certification or proof of operational fit.

Source: [SPIRE releases](https://github.com/spiffe/spire/releases).

## 4. Policy engine: OPA vs Cedar

OPA and Cedar are not identity providers. Both can implement policy evaluation, but their models and integration/operations differ.

### 4.1 Open Policy Agent (OPA)

OPA is a general-purpose policy engine using Rego. It supports REST integration, bundles, decision logs, status reporting, health/readiness endpoints, and distributed policy evaluation.

Relevant documented behavior:
- The REST API exposes policy/data/query and health/status functions.
- Bundles can update policy and data without restarting OPA.
- Signed bundles can be verified before activation.
- Decision logs include query/input and bundle metadata, supporting audit and offline debugging.
- OPA does not provide a complete control plane out of the box; a management service is needed for policy distribution and telemetry collection.
- OPA should not expose its management/evaluation interfaces to untrusted public networks.

Sources: [OPA integration](https://www.openpolicyagent.org/docs/integration), [REST API](https://www.openpolicyagent.org/docs/rest-api), [bundles](https://www.openpolicyagent.org/docs/management-bundles), [decision logs](https://www.openpolicyagent.org/docs/management-decision-logs), [management architecture](https://www.openpolicyagent.org/docs/management-introduction).

### 4.2 Java integration with OPA

The `open-policy-agent/opa-java` client is an HTTP client for a running OPA server; it does not embed OPA in the JVM. This is a useful separation for our Java-based gateway and keeps the policy engine independently deployable. OPA also documents Wasm as an alternative integration route.

Sources: [OPA Java HTTP client](https://github.com/open-policy-agent/opa-java), [OPA integration options](https://www.openpolicyagent.org/docs/integration).

**Assessment:** Strong integration and operational fit for a central or locally deployed PDP. The Tool Gateway must authenticate and authorize calls to OPA, restrict network exposure, validate decision shape, and fail closed on timeout, malformed output, unavailable PDP, or policy activation failure.

### 4.3 Cedar

Cedar is purpose-built for authorization. Its request model is Principal, Action, Resource, Context (PARC). Its decision algorithm is default-deny; a matching `forbid` overrides `permit`. It supports typed schemas and policy validation.

Important nuance: Cedar's documentation explains that policy evaluation errors are skipped in the authorization algorithm and appear in diagnostics. Therefore, a gateway that adopts Cedar must explicitly inspect diagnostics and treat relevant evaluation errors as a denial/error, rather than blindly executing whenever the top-level decision says Allow.

Cedar schema validation occurs when policies are created/loaded; schema validation does not automatically validate every runtime request unless the application invokes the relevant request-validation utilities or constructs requests safely.

Sources: [Cedar authorization](https://docs.cedarpolicy.com/auth/authorization.html), [Cedar validation](https://docs.cedarpolicy.com/validation.html), [policy validation](https://docs.cedarpolicy.com/policies/validation.html), [schema](https://docs.cedarpolicy.com/schema.html).

### 4.4 Cedar Java integration

The official `cedar-policy/cedar-java` project provides Java bindings through a Rust FFI/JNI layer. The repository states JDK 17+ and documents Rust/native build requirements. Its Java bindings may lag the newest Cedar features; release branches pin specific Cedar versions. This adds native packaging, cross-platform build, compatibility, and upgrade coordination work compared with an HTTP client to an independent OPA process.

Sources: [cedar-java repository](https://github.com/cedar-policy/cedar-java), [cedar-java FFI README](https://github.com/cedar-policy/cedar-java/blob/main/CedarJavaFFI/README.md), [cedar-java releases](https://github.com/cedar-policy/cedar-java/releases).

### 4.5 Release/security observations

At research time, OPA release v1.21.4 was listed with release artifacts dated 2026-11-26. The preceding v1.21.3 release notes described a bundle-signature verification bypass and its fix. This reinforces the need to pin a patched release, verify signed artifacts, and test signature enforcement rather than relying on configuration assumptions.

Sources: [OPA releases](https://github.com/open-policy-agent/opa/releases), [OPA bundle configuration](https://www.openpolicyagent.org/docs/configuration).

### 4.6 Qualitative comparison

| Dimension | OPA | Cedar |
|---|---|---|
| Primary scope | General-purpose policy engine | Authorization policy language/engine |
| Request model | Application-defined input and Rego | Typed Principal/Action/Resource/Context |
| Default deny | Must be explicitly designed into policy contract | Built into authorization algorithm |
| Explicit deny precedence | Policy design | `forbid` overrides `permit` |
| Schema validation | Rego tooling and application contracts | First-class policy schema validation |
| Java path | HTTP client to independent process; Wasm option | Rust FFI/JNI Java bindings |
| Policy distribution | Bundles and management APIs; control plane not included | Application/platform must define distribution |
| Audit/diagnostics | Decision logs and status APIs | Determining policies and evaluation diagnostics |
| Operational concern | Secure and operate OPA instances/control plane | Native binding lifecycle or separate service integration |
| Current disposition | Preferred candidate for next evaluation | Retain as serious alternative |

No apples-to-apples performance benchmark was found or run for our workload. This table is a qualitative assessment of documented features, not a measured ranking.

## 5. Identity, context, and authorization boundary

### 5.1 Keep workload identity separate from task authorization

Proposed separation:

- SPIFFE ID identifies the workload/process.
- The platform orchestrator/task service owns project, task, assignment, role, and environment context.
- Tool Gateway obtains trusted context from the platform, validates request/resource scope, and submits a normalized authorization request to the PDP.
- Agent-supplied project IDs, roles, scopes, environment labels, and approval claims are untrusted input and cannot elevate authority.

Do not encode mutable task assignment or broad tool permissions into a long-lived workload identity.

### 5.2 Candidate request contract

The internal authorization request should carry at least:
- principal/workload identity (verified SPIFFE ID or equivalent)
- project ID and task ID (resolved by trusted platform service)
- assigned agent role (resolved server-side)
- action identifier from a registered tool/action catalog
- canonical resource identifier
- environment
- risk class
- approval reference and approval state, if applicable
- request/correlation ID
- policy bundle/version reference where available

The request contract is an internal platform model, not a final token schema.

### 5.3 PDP outage and policy errors

**Required security behavior:** fail closed.

If the PDP is unavailable, times out, returns malformed output, has no active verified policy bundle, or reports a material evaluation error, the Tool Gateway must not execute the action. It may return an explicit authorization-system error, but must not silently fall back to local permissive logic or cached Allow decisions.

For Cedar, this specifically includes checking diagnostics because Cedar's documented algorithm skips policy evaluation errors when calculating the top-level result.

For OPA, readiness must include successful activation of the required policy bundle; health/status and bundle telemetry should be monitored.

## 6. Reuse / Adapt / Build decision

| Capability | Outcome | Rationale |
|---|---|---|
| Workload identity standard | **Reuse candidate: SPIFFE** | Standardized workload identity and SVID model |
| Workload identity implementation | **Reuse candidate: SPIRE** | Existing node/workload attestation and rotation |
| Java workload identity client | **Reuse candidate: java-spiffe** | Existing Workload API and X.509 integration |
| Authorization engine | **Prefer evaluating OPA first; retain Cedar** | OPA's independent REST process fits Java and distributed control plane; Cedar has stronger typed authorization semantics worth preserving |
| Java OPA client | **Reuse candidate: opa-java** | Existing HTTP client to external OPA |
| Cedar Java bindings | **Alternative candidate** | Usable but FFI/JNI and JDK/native build constraints require validation |
| Tool Gateway | **Build platform-specific boundary** | Must bind platform identity/context, policy, approvals, resource checks, and execution; no single candidate replaces this orchestration |
| Policy control plane | **Build/adapt only after detailed design** | OPA explicitly does not ship a complete management control plane |
| Approval binding and human governance | **Build platform-specific logic** | Owner-specific exact-request approval semantics are not provided by workload identity or PDP products |
| Audit correlation and immutable governance record | **Adapt existing observability + build authorization audit contract** | Product-specific event integrity, redaction, and retention requirements remain |

A recommendation to reuse is not permission to install, connect, configure, or execute a candidate.

## 7. Threat model updates and acceptance tests

Add these to the future combined Tool Gateway + Memory Isolation security suite:

1. A workload outside the SPIFFE registration entry cannot obtain the intended SVID.
2. A workload cannot obtain another workload's SVID through the Workload API.
3. A copied/replayed JWT-SVID is rejected or constrained to the intended audience and replay controls.
4. A container with a mutable image tag cannot impersonate a workload pinned to a different image digest.
5. Agent-supplied project/task/role/environment values cannot override orchestrator-resolved context.
6. A compromised ordinary workload cannot access the SPIRE Agent's privileged Docker socket.
7. SPIRE Agent compromise cannot silently grant access to unrelated host workloads or projects.
8. Expired/rotated SVID and revoked workload assignment are handled within a defined bound.
9. OPA unavailable, unready, stale bundle, invalid signature, malformed decision, or timeout results in no action execution.
10. OPA management/evaluation APIs are inaccessible from untrusted networks and workloads.
11. Cedar policy validation failures block policy publication.
12. Cedar evaluation diagnostics/errors cannot be interpreted as authorization success.
13. Policy update rollback and version pinning are auditable.
14. No stale cached Allow survives task termination, revocation, or policy version invalidation.
15. A deny/forbid rule for real-money actions cannot be overridden by ordinary approval or break-glass.

These are proposed tests, not executed tests.

## 8. Open questions and blockers

1. Can SPIRE's Docker attestor be deployed without granting an unacceptable Docker-daemon trust boundary on the initial single-host infrastructure?
2. Would Unix/systemd workload attestation with dedicated OS users be a safer initial option than Docker attestation?
3. What exact SPIFFE trust-domain and SPIRE Server/Agent topology supports future multi-host and multi-provider deployment?
4. Is OPA's separate-process REST model acceptable for availability and latency, or should Wasm/in-process evaluation be benchmarked later?
5. Does Cedar's typed PARC/schema model materially reduce policy defects in our action/resource catalog compared with Rego?
6. What is the required policy bundle signing, key rotation, rollback, and emergency revocation process?
7. What is the required behavior during PDP partition or stale policy state? Current security direction is fail closed; availability trade-offs need explicit acceptance.
8. What are the measured latency, throughput, memory, CPU, and operational costs under representative authorization workloads?
9. How are approval and task revocation propagated to in-flight or long-running operations?
10. Which components are allowed to access SPIRE Workload API sockets, Docker sockets, OPA APIs, and policy distribution endpoints?

Critical open items 1, 4, 5, 6, and 7 block a final technology selection.

## 9. Next loop

Continue the reuse-first loop in this order:

1. **Adversarial review:** challenge SPIRE Docker attestation and the OPA preference; search for simpler or safer alternatives (Unix/systemd attestation, Cedar as primary PDP, managed/embedded options only if they preserve provider neutrality and isolation).
2. **Claim verification:** verify release versions, Java compatibility, licenses, dependency provenance, security advisories, and exact support for target Linux/Docker/JDK versions.
3. **Decision brief:** publish a claim-level comparison and record unresolved contradictions/unknowns.
4. **Post-Stage-0 controlled prototype proposal:** only after Stage 0/reliability gates and separate owner approval. Do not run any benchmark or install anything during the active Stage 0 period.
5. **Architecture decision:** only after empirical evidence and owner review, update the Tool Gateway design and then derive the Agent Identity token schema.

## 10. Primary sources inspected

- SPIFFE/SPIRE:
  - https://spiffe.io/docs/latest/spire-about/spire-concepts/
  - https://spiffe.io/docs/latest/deploying/configuring/
  - https://spiffe.io/docs/latest/spiffe-specs/x509-svid/
  - https://github.com/spiffe/spiffe/blob/main/standards/SPIFFE_Workload_API.md
  - https://github.com/spiffe/spire/blob/main/doc/plugin_agent_workloadattestor_docker.md
  - https://github.com/spiffe/spire/releases
  - https://github.com/spiffe/java-spiffe
  - https://github.com/spiffe/java-spiffe/releases
- Docker security:
  - https://docs.docker.com/engine/security/
  - https://docs.docker.com/engine/security/protect-access/
- OPA:
  - https://www.openpolicyagent.org/docs/integration
  - https://www.openpolicyagent.org/docs/rest-api
  - https://www.openpolicyagent.org/docs/management-introduction
  - https://www.openpolicyagent.org/docs/management-bundles
  - https://www.openpolicyagent.org/docs/management-decision-logs
  - https://www.openpolicyagent.org/docs/configuration
  - https://github.com/open-policy-agent/opa-java
  - https://github.com/open-policy-agent/opa/releases
- Cedar:
  - https://docs.cedarpolicy.com/auth/authorization.html
  - https://docs.cedarpolicy.com/validation.html
  - https://docs.cedarpolicy.com/policies/validation.html
  - https://docs.cedarpolicy.com/schema.html
  - https://github.com/cedar-policy/cedar-java
  - https://github.com/cedar-policy/cedar-java/releases

## 11. Status and change history

| Topic | Status |
|---|---|
| SPIFFE/SPIRE as workload identity candidate | CANDIDATE |
| java-spiffe as Java integration candidate | CANDIDATE |
| OPA as preferred PDP candidate for next evaluation | PREFERRED CANDIDATE |
| Cedar as alternative PDP | ALTERNATIVE CANDIDATE |
| X.509-SVID + mTLS | PROPOSED |
| Trusted orchestrator-resolved task context | PROPOSED |
| Docker-attestor deployment mode | OPEN / SECURITY REVIEW REQUIRED |
| Performance and operational benchmark | NOT RUN |
| Product/dependency selection | NOT APPROVED |
| Implementation | NOT IMPLEMENTED |
| Verification in target environment | NOT VERIFIED |

**2026-12-07:** Initial reuse-first research and qualitative evaluation recorded. No installation, code change, prototype, benchmark, deployment, or runtime action performed.
