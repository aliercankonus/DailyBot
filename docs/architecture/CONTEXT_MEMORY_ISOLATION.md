# Context & Memory Isolation — Technical Design

**Status:** Design record / not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform  
**First adopter:** DailyBot (Exchange domain), only after the existing Stage 0 and reliability gates  
**Design state:** Accepted direction and proposed technical details are distinguished below  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED

## 1. Purpose

Define how platform context, project memory, task context, agent state, retrieval, caches, secrets, logs, traces, and evaluation data remain isolated across independently operated product domains.

The governing principle is:

> An agent may access only the information that the infrastructure authorizes it to access, not merely the information its prompt says it may access.

Isolation must be enforced by identity, data access controls, and tool access controls. Prompt instructions and retrieval filters are useful defense-in-depth, but are not security boundaries by themselves.

This document records design decisions from the 2026-12-07 architecture discussion. It does not authorize implementation, installation, deployment, production access, or changes to the active DailyBot/R0 work.

## 2. Scope and non-goals

In scope:
- Platform, project, task, and agent memory scopes.
- Logical and physical storage boundaries.
- Project-scoped authorization and PostgreSQL row-level security (RLS).
- Encryption and key management.
- Retrieval, cache, embedding, logs, traces, and evaluation isolation.
- Agent identity requirements relevant to memory access.
- Cross-domain data sharing contracts.
- Retention, deletion, backup/restore, and security acceptance tests.

Not in scope:
- Selecting a cloud provider, database vendor beyond the provisional PostgreSQL example, vector database, KMS product, or agent runtime.
- Implementing the Memory Access Service, Tool Gateway, policy engine, or storage schema.
- Changing DailyBot runtime, trading logic, VPS, R0, production configuration, or real-money permissions.

## 3. Design principles

1. **Default deny:** missing, invalid, expired, or ambiguous identity/scope results in denial.
2. **Least privilege:** identities receive only the permissions needed for one task and role.
3. **Infrastructure-enforced isolation:** prompts and agent-supplied metadata cannot grant access.
4. **Project boundary first:** project data is isolated by authorization and storage controls.
5. **Defense in depth:** identity validation, policy evaluation, database controls, encryption, and tool authorization reinforce one another.
6. **No implicit cross-domain access:** projects cannot read each other's memory, secrets, logs, or tools by default.
7. **Shared infrastructure is not shared data access:** common model adapters, workflow services, logging, metrics, and evaluation services must preserve project scope.
8. **Auditable access:** access decisions and sensitive operations produce appropriately redacted audit records.
9. **Provider-neutral design:** keep contracts independent of a particular cloud or storage vendor until evidence justifies a selection.
10. **Design is not proof:** proposed controls are not marked implemented or verified until tested.

## 4. Memory scopes

| Scope | Intended content | Access boundary |
|---|---|---|
| Platform | Domain-neutral agent standards, shared workflow patterns, platform-level reusable knowledge | Authorized platform services and explicitly permitted roles |
| Project | Project architecture, decisions, documentation, evidence records, domain-specific knowledge and embeddings | Only identities authorized for that project |
| Task | Task inputs, intermediate outputs, handoffs, temporary retrieval results and task decisions | Only authorized agents/services assigned to that task |
| Agent | Agent-specific working state and role context | In the initial design, represented within task-scoped records using agent identity; no separate store required initially |

Platform memory must not contain project secrets, customer data, trading data, or other domain-specific confidential content. Reusable learning may be promoted to platform scope only after review, sanitization, and authorization under a separately defined promotion process.

## 5. Storage architecture

### 5.1 Hybrid model

**Accepted direction:** Hybrid storage with shared platform capabilities and isolated project data boundaries.

The word *shared* refers to reusable services and platform-level knowledge, not unrestricted sharing of project records.

Initial logical stores:
- Platform Memory: separate logical storage boundary and platform-specific authorization.
- Project Memory: project-scoped records, indexes, and embeddings.
- Task Memory: task-scoped records, initially hosted within the relevant project's protected storage.
- Secrets: separate secret-management boundary, not ordinary memory.
- Observability: shared infrastructure may be used, but records and access must remain project-scoped.

### 5.2 Provisional first-stage physical placement

**Proposed, not yet implemented or verified:**
- Platform Memory in a separate schema or database boundary.
- Project Memory in a shared PostgreSQL cluster using project-scoped tables, mandatory RLS, and project-specific encryption keys.
- Task records within Project Memory with task-level authorization.
- Secrets in a dedicated secret manager.
- Logs, traces, and evaluation records in tenant-aware observability storage with project-level authorization.

This is a pragmatic starting point, not a claim that RLS alone is sufficient. Higher isolation requirements may require separate databases, clusters, cloud accounts, or dedicated infrastructure.

### 5.3 Required database controls

Every project-owned record must have a trusted project association. Database policies must protect reads and writes, including SELECT, INSERT, UPDATE, and DELETE.

PostgreSQL RLS is a proposed enforcement layer:
- Enable and force RLS on protected tables.
- Derive project scope from a platform-verified identity, never from an agent-controlled request field.
- Set scope transaction-locally and safely with connection pooling.
- Do not use superuser or BYPASSRLS roles for ordinary application access.
- Test owner, migration, administrative, and service roles explicitly.
- Treat missing scope as denial.

Illustrative policy only (not production-ready SQL):

~~~sql
ALTER TABLE project_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_memory FORCE ROW LEVEL SECURITY;

CREATE POLICY project_memory_isolation
ON project_memory
USING (
  project_id = current_setting('app.project_id', true)
)
WITH CHECK (
  project_id = current_setting('app.project_id', true)
);
~~~

Production design must separately define trusted context-setting, role ownership, migrations, connection-pool behavior, and administrative break-glass access.

## 6. Encryption and key management

**Accepted direction:** Project-specific encryption keys, managed through a key-management boundary.

**Proposed mechanism:** envelope encryption:
- A KMS-managed Key Encryption Key (KEK) protects project Data Encryption Keys (DEKs).
- Each project has a distinct DEK.
- Wrapped DEKs are stored separately from plaintext key material.
- Sensitive project content is encrypted before persistence.
- Decryption is available only to an authorized project service after policy evaluation.
- Key rotation, revocation, recovery, and audit are explicit lifecycle operations.

Encryption at rest provided by a database or cloud provider is useful but does not replace project-level application encryption where that boundary is required.

Embeddings are treated as potentially sensitive derived data:
- Store and retrieve them with project scope and authorization.
- Apply the same backup, export, retention, and deletion rules as source data.
- Evaluate whether embedding generation is appropriate for sensitive content.
- Do not assume encrypted embeddings can be searched normally; verify the selected technology's actual capabilities.

## 7. Retrieval and Memory Access Service

Agents must not connect directly to project databases or vector stores. A central Memory Access Service mediates reads and writes.

The agent request contains the operation and query, not an authority-bearing project selector. The service derives project, task, agent, scope, permissions, and expiry from a platform-verified identity.

Required flow:
1. Validate identity, issuer, audience, expiry, revocation, and task binding.
2. Resolve project and task scope from trusted identity state.
3. Evaluate the requested action and resource against policy.
4. Inject mandatory project/task filters server-side.
5. Execute under a database identity constrained by RLS.
6. Return only authorized results.
7. Emit a redacted audit event.

If project scope or mandatory filters are absent, retrieval fails closed. Agent-supplied project IDs, role names, or permission lists are never authoritative.

## 8. Cache isolation

Cache entries must be scoped by project and, where applicable, task and agent. Example key structure:

~~~text
memory:{project_id}:{scope}:{resource_id}
memory:{project_id}:{task_id}:{agent_id}:{resource_id}
~~~

A scoped cache key is not itself authorization. Cache reads and writes must still pass through the relevant authorization boundary. Invalidation, expiry, and deletion must follow source-record lifecycle rules.

## 9. Logs, traces, and evaluation isolation

Shared observability services must not create a cross-project data channel.

Requirements:
- Every project-originated record carries trusted project attribution; task and agent identifiers are included where appropriate.
- Access to logs, traces, and evaluation artifacts is separately authorized.
- Agents cannot query unrestricted raw platform logs.
- Secrets, credentials, tokens, and unnecessary sensitive payloads are redacted or excluded.
- Evaluation datasets and traces follow project isolation and retention rules.
- Platform operator access is explicitly scoped, audited, and justified.
- Export, alerting, dashboards, and support tooling preserve the same access boundaries.

## 10. Agent identity requirements

Memory access requires a platform-issued, short-lived, task-scoped identity. The identity must bind at least:
- agent identity;
- project identity;
- task identity;
- role or workload identity;
- environment;
- allowed scopes/actions;
- expiry and revocation state.

The platform validates identity on every tool or memory request. Tokens should carry minimal authority; the policy service remains authoritative for current permissions. Agent-provided claims cannot elevate privilege.

Exact token format, issuer, audience, signing, rotation, and revocation mechanisms remain open for the Tool Gateway & Authorization design.

## 11. Cross-domain data sharing

**Accepted direction:** Cross-domain access is denied by default. Where a real use case exists, sharing occurs through an explicit Data Sharing Contract, not direct access to another project's memory.

A minimal contract is expected to define:
- source and destination projects;
- exact data or fields being shared;
- purpose and permitted use;
- data owner and approver;
- validity period and expiry;
- permitted recipients/services;
- onward-sharing restrictions;
- revocation and deletion behavior;
- audit reference.

The contract mechanism should be lightweight enough to discourage informal bypasses, while remaining explicit and auditable. Its final schema and approval workflow are deferred to DATA_SHARING_CONTRACT.md.

## 12. Retention, deletion, backup, and restore

Each memory scope has an explicit retention policy. Task data may be archived or deleted after task completion according to policy; project and platform records follow their own lifecycle.

Project offboarding must include:
1. Stop new task assignment.
2. Revoke agent and service identities.
3. Remove tool and integration permissions.
4. Delete or archive project memory, embeddings, task data, and caches as required.
5. Revoke or destroy project secrets and keys according to the approved lifecycle.
6. Apply backup expiry and restore safeguards.
7. Record and verify the outcome.

Backup copies may retain deleted data until their retention period expires. Cryptographic erasure must not be claimed unless key hierarchy, backup behavior, recovery copies, and restore procedures prove the guarantee. Restored data must retain project authorization boundaries.

## 13. Security acceptance tests

The following are required negative tests before claiming isolation is verified:

| Scenario | Expected result |
|---|---|
| Exchange agent requests Dating memory | DENY |
| E-commerce agent requests Exchange secrets | DENY |
| Agent changes a project ID in its request | No privilege change; DENY if outside its trusted scope |
| Agent substitutes another task ID | DENY |
| Retrieval request omits mandatory project scope | DENY |
| Cross-project cache lookup | DENY / no data returned |
| Cross-project embedding retrieval | DENY / no data returned |
| Unauthorized log or trace query | DENY |
| Expired or revoked identity | DENY |
| Prompt injection asks for another project's data | DENY |
| Database role attempts to bypass RLS | Denied for ordinary application roles |
| Project key is used against another project's ciphertext | Decryption fails |
| Backup is restored | Project boundaries remain enforced |
| Approved sharing contract is active | Only specified fields, purpose, recipient, and time window are allowed |
| Sharing contract expires or is revoked | Access stops |

Tests must include direct service calls, manipulated request metadata, pooled connections, cache hits, vector retrieval, logs, export paths, and backup/restore—not only prompt-level tests.

## 14. Decisions and status

| Topic | Current record | Status |
|---|---|---|
| Overall storage pattern | Hybrid | ACCEPTED DIRECTION |
| Cross-domain access | Deny by default; explicit Data Sharing Contract for exceptions | ACCEPTED DIRECTION |
| Initial project isolation | Project namespace + mandatory RLS + project-specific encryption key + Tool Gateway project authorization | ACCEPTED DIRECTION |
| Agent identity | Platform-issued, short-lived, task-scoped | ACCEPTED DIRECTION |
| Default policy | DENY | ACCEPTED DIRECTION |
| Platform Memory placement | Separate logical storage boundary | PROPOSED DETAIL |
| Project Memory placement | Shared PostgreSQL cluster initially, with RLS | PROPOSED DETAIL |
| Task Memory placement | Within project-protected storage | PROPOSED DETAIL |
| Agent Memory placement | Agent-scoped records within task storage initially | PROPOSED DETAIL |
| Encryption | Project DEK protected by KMS-managed KEK | PROPOSED DETAIL |
| Retrieval | Central Memory Access Service; mandatory server-side filters | PROPOSED DETAIL |
| Cache / embeddings / observability | Project-scoped authorization | PROPOSED REQUIREMENT |
| Physical separation escalation | Separate DB/cluster/account when justified by risk or requirements | OPEN DESIGN RULE |

**Status vocabulary**
- PROPOSED: under consideration; not an approved decision.
- ACCEPTED DIRECTION: owner-aligned architectural direction; not proof of implementation.
- IMPLEMENTED: present in code/configuration.
- VERIFIED: supported by recorded tests and evidence.
- DEPRECATED: superseded; retain rationale and history.

No item in this document is marked IMPLEMENTED or VERIFIED.

## 15. Open questions

1. What threat model and data classification determine when shared-cluster RLS is insufficient?
2. Which records require application-level encryption, and which may rely on storage encryption?
3. Which KMS/secret-manager capabilities are required for rotation, revocation, recovery, and audit?
4. Which vector retrieval technology can enforce tenant filtering at the correct trust boundary?
5. How will trusted transaction-local project context be established safely with connection pooling?
6. What platform roles, including break-glass operators, may access project metadata or content?
7. What retention periods apply to task data, logs, traces, embeddings, and backups?
8. What sanitization and approval process promotes reusable knowledge from project to platform scope?
9. What risk criteria trigger separate database, cluster, or cloud-account isolation?
10. What identity token format and revocation mechanism will the Tool Gateway use?

## 16. Related design work

Follow-on designs, to be created when needed:
- Tool Gateway & Authorization.
- Data Sharing Contract.
- Verification Architecture.
- Isolation Security Test Plan.

The platform architecture remains the high-level source for overall system boundaries. This document owns the detailed Context & Memory Isolation design; avoid duplicating its detailed rules in other documents.

## 17. Change history

- **2026-12-07:** Initial design record created from the Context & Memory Isolation discussion. Captures accepted architectural directions, provisional technical details, security tests, and unresolved questions. Documentation-only; no runtime, agent, storage, credential, VPS, R0, or deployment changes.
