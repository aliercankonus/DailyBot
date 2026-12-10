# Orchestration runtimes benchmark (snapshot 2026-12-10)

Method: primary sources only (official docs, GitHub pages, npm registry). Network was restricted: docs.langchain.com, openai.github.io, mastra.ai were unreachable, so LangGraph/OpenAI/Mastra detail comes from GitHub READMEs and is marked UNVERIFIED where deeper. No code was run or installed.
Tags: [V] verified at URL; [U] unverified/inferred.
Updates prior research (2026-11-17), which covered patterns only, not runtimes.

## 1. Comparison table

| Candidate | License | Latest release (verified) | TS | Claude | Durable/resume | HITL gate | Tool scoping / sandbox | Tracing | Secrets out of model ctx | Ops weight |
|---|---|---|---|---|---|---|---|---|---|---|
| Claude Agent SDK (TS) | Anthropic Commercial Terms (npm: "SEE LICENSE IN README") | 0.3.345, 10 Dec 2026 | yes | native | transcript resume + `SessionStore` (Postgres/S3/Redis examples); not a workflow engine | `canUseTool`, hooks, ask rules | deny/allow rules, `dontAsk`, hooks, sandbox-runtime, containers | OTel (traces beta) | proxy pattern documented; you build it | library; spawns the Claude Code CLI subprocess |
| Claude Code subagents / hooks / headless | Claude Code terms [U] | parity 2.1.345 | CLI `-p` | native | session files only | permission prompts, hooks | per-subagent `tools`, hooks | OTel | same as SDK | CLI only |
| Claude Code agent teams | same | experimental | n/a | native | NO resume of in-process teammates | prompts bubble to lead | inherits lead's mode, no per-teammate modes | weak | n/a | experimental, off by default |
| Managed Agents (API, beta) | Anthropic API terms | beta header `managed-agents-2026-04-01` | SDK | native only | server-side sessions, event log | `always_ask` policy | cloud sandbox or self-hosted sandbox | event stream, OTel for API | vaults; env-var placeholder swapped at egress (not on self-hosted) | hosted; $0.08/session-hour plus tokens |
| Claude API tool runner (TS) | Anthropic SDK (MIT [U]) | beta | yes | native | none | manual loop instead | you build | you build | you build | minimal |
| OpenAI Agents SDK (TS) | MIT | 0.23.2, 9 Dec 2026 | yes | not stated on README; via adapters [U] | sessions, RunState resume [U] | built-in HITL (README) | sandbox agents (README) | built-in tracing (README; default export to OpenAI [U]) | [U] | library |
| LangGraph JS | MIT | `@langchain/langgraph` 1.7.8 (npm latest) | yes | via LangChain providers [U] | durable execution + checkpointers (README) | interrupts (README) | none built in | LangSmith (SaaS) / OTel [U] | [U] | library + checkpointer DB |
| Mastra | Apache-2.0 core; `ee/` dirs under Mastra Enterprise License | 1.89.0, 9-10 Dec 2026 | yes (TS-native) | yes (`AnthropicCacheProcessor` in 1.88 notes) | workflow suspend/resume with storage | suspend / `ToolApprovalCard` | [U] | built-in observability/evals | [U] | library + storage DB; optional server |
| CrewAI | MIT | repo has no releases page; v0.102.0 only seen in sample output | NO (Python) | via LiteLLM [U] | Flows state/checkpointing | HITL (README) | none | [U] | [U] | Python only |
| Microsoft Agent Framework | MIT | no release visible on page | NO (Python, .NET) | Anthropic not listed in README | checkpointing, time-travel | HITL | [U] | [U] | [U] | not TS |
| AG2 (AutoGen fork) | Apache-2.0 | v1.0 new, classic in `ag2-classic` | NO (Python) | [U] | [U] | [U] | [U] | [U] | [U] | not TS |
| OpenHands | MIT (core) | image 1.52.0 in quickstart | NO (Python server) | any LLM; Claude Code via ACP | server conversations | UI | Docker sandbox per conversation | UI | [U] | heavy server; it is a product, not a library |
| Temporal (TS SDK) | MIT | 1.28.0, 9 Dec 2026 | yes | via `@temporalio/vercel-ai-sdk` and others | strongest: event-sourced replay | signals/updates (standard Temporal) [U] | n/a (activities are yours) | OTel interceptors | secrets stay in worker/activities | Temporal server (self-host or Cloud) + workers |
| Inngest AgentKit | Apache-2.0 | 0.13.2, 13 Nov 2025 per page ("13 Nov", year not shown) | yes | yes (examples use Claude) | via Inngest engine (Dev Server locally; cloud for durability) | `waitForEvent()` | none | Inngest dashboard | [U] | needs Inngest service; slower release cadence |
| Vercel AI SDK agents | Apache-2.0 | `ai` 7.1.4 (npm latest) | yes | `@ai-sdk/anthropic` | none built in | `needsApproval` [U, not on page] | none | OTel [U] | n/a | library |

## 2. Per candidate

### Claude Agent SDK (TypeScript)
- Embeds the Claude Code agent (built-in tools, hooks, subagents, MCP, permissions, sessions). It runs the Claude Code binary as a subprocess. [V] https://code.claude.com/docs/en/agent-sdk/overview
- Releases are near-daily and track Claude Code: 0.3.345 on 10 Dec, 0.3.341 on 9 Dec, 0.3.340 on 8 Dec. High activity but also high churn (deprecations in 0.3.340, `settingsDelivery` default will change). [V] https://github.com/anthropics/claude-agent-sdk-typescript/releases
- Permissions are a six-step flow: hooks, deny rules, ask rules, mode, allow rules, `canUseTool`. Deny rules and hooks hold even in `bypassPermissions`. `dontAsk` plus an allowlist gives fail-closed headless runs. Pitfall: auto-approved tools skip `canUseTool`; put checks in `PreToolUse` hooks. [V] https://code.claude.com/docs/en/agent-sdk/permissions
- Durability: transcripts are JSONL on local disk; a `SessionStore` adapter (`append`/`load`) mirrors them to Postgres, S3 or Redis. Mirror writes are best-effort (3 attempts, then `mirror_error`). Resume restores conversation, not the filesystem or task DAG; you must own the task state. [V] https://code.claude.com/docs/en/agent-sdk/session-storage and /sessions
- Secrets: the official guidance is a credential-injecting proxy outside the agent boundary (Envoy `credential_injector`, mitmproxy, LiteLLM), a custom MCP tool that holds credentials, plus containers, gVisor or Firecracker. This matches the platform's "adapter holds secrets" rule. [V] https://code.claude.com/docs/en/agent-sdk/secure-deployment
- Observability: OTel metrics, log events and traces (traces beta); `tool_decision` and `tool_result` events make an audit trail; prompts and tool content are off by default. [V] https://code.claude.com/docs/en/agent-sdk/observability
- Cost: tokens only. Sonnet 5.5 $2/$10 per MTok, Opus 5.5 $4/$20, Haiku 5.5 $0.10/$0.50. [V] https://platform.claude.com/docs/en/about-claude/pricing
- Terms: third parties may not offer claude.ai login; use API keys. Branding must not say "Claude Code". [V] overview URL above.

### Claude Code subagents / hooks / headless / agent teams
- Headless `claude -p` and the SDK share the engine; subagents carry their own `tools` and `model`. [V] overview URL.
- Agent teams are experimental, off by default, and do not spawn in `-p` or SDK sessions. They cannot resume in-process teammates, have no per-teammate permission modes, and cost far more tokens. Not suitable as a control plane. [V] https://code.claude.com/docs/en/agent-teams
- Hooks `TeammateIdle`, `TaskCreated` and `TaskCompleted` (exit 2 blocks) can act as quality gates. [V] same page.

### Claude Managed Agents (beta) and the Messages API tool runner
- Managed Agents: Anthropic-hosted harness with Agent, Environment, Session and Events. Sessions are stateful and resume; history is kept server-side. Beta; not ZDR or HIPAA eligible. [V] https://platform.claude.com/docs/en/managed-agents/overview
- Permission policies: `always_ask` or `always_allow` per toolset or tool. Agent toolset and custom tools default to `always_allow`; MCP toolsets default to `always_ask`. [V] https://platform.claude.com/docs/en/managed-agents/permission-policies
- Vaults: `environment_variable` credentials are stored as opaque placeholders and swapped at egress, so the agent never sees the value. Write-only fields. Not yet supported with self-hosted sandboxes (you run your own proxy). [V] https://platform.claude.com/docs/en/managed-agents/vaults
- Self-hosted sandboxes: tool execution on your own host via a worker (outbound HTTPS only), but tool inputs and outputs still flow to Anthropic, which runs the agent loop. [V] https://platform.claude.com/docs/en/managed-agents/self-hosted-sandboxes
- Cost: tokens plus $0.08 per running session-hour (idle time not billed). Batch discount does not apply. [V] pricing URL.
- Tool runner: beta SDK helper that loops tools; docs say to use the manual loop when you need HITL or logging. No persistence. [V] https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-runner

### OpenAI Agents SDK (TS)
- MIT; 0.23.2 on 9 Dec 2026, 0.23.1 on 1 Dec. Pre-1.0 with weekly releases. [V] https://github.com/openai/openai-agents-js/releases and npm registry
- README lists HITL, tracing, sessions, sandbox agents and "provider-agnostic" support. It does not mention Anthropic; Claude use would be via an adapter (e.g. Vercel AI SDK model wrapper) [U]. [V for README] https://github.com/openai/openai-agents-js
- Temporal ships `@temporalio/openai-agents`, so it can be made durable that way. [V] https://github.com/temporalio/ai-integrations
- Secrets, RunState serialization and tracing export details could not be verified (docs host blocked).

### LangGraph JS
- MIT; 3.5k stars; README: durable execution, HITL, short and long-term memory. [V] https://github.com/langchain-ai/langgraphjs ; npm `@langchain/langgraph` latest 1.7.8 [V]. Repo is active (releases dated 10 Dec 2026) [V] .../releases
- Checkpointer backends (Postgres/SQLite), `interrupt()` semantics and Claude via `@langchain/anthropic`: [U], docs host blocked.
- Tracing is LangSmith-centric (SaaS, paid) [U]. No built-in sandbox or permission model.

### Mastra
- 30.1k stars; core Apache-2.0, `ee/` under a Mastra Enterprise License (paid for production use). Check which packages you would pull in. [V] https://github.com/mastra-ai/mastra
- Very fast cadence: 1.87.0 (2 Dec), 1.88.0 and 1.89.0 (9-10 Dec), with breaking changes in every minor. [V] https://github.com/mastra-ai/mastra/releases
- Graph workflows (`.then/.branch/.parallel`), suspend/resume with persisted state, HITL approvals, built-in evals and observability. [V README]
- 1.88 adds `AnthropicCacheProcessor`, `mastra.shutdown({drain:'step'})` for rolling deploys, and multi-tenant workers. [V releases page]
- Risks: churn, enterprise-license boundary, unverified sandboxing and secret handling.

### CrewAI / Microsoft Agent Framework / AG2 / OpenHands
- All four are Python (CrewAI, AG2) or Python and .NET (MAF); OpenHands is a Python server product. No TS SDK, so they fail the TS-preferred criterion. [V] READMEs: github.com/crewAIInc/crewAI, microsoft/agent-framework, ag2ai/ag2, OpenHands/OpenHands
- MAF has checkpointing, HITL and time-travel, but its README lists Foundry, Azure OpenAI, OpenAI and Copilot, not Anthropic. [V]
- AG2 1.0 is a non-drop-in rewrite; the classic AutoGen code lives in `ag2-classic`. [V]
- OpenHands offers Docker sandbox per conversation and runs Claude Code via ACP. Useful as a reference for sandbox design, not as a dependency. [V]

### Temporal (TypeScript SDK) with durable agent patterns
- MIT; 1.28.0 (9 Dec), 1.27.0 (25 Nov), 1.26.0 (17 Nov). Node 20/22/24 supported. [V] https://github.com/temporalio/sdk-typescript
- AI integrations live in `temporalio/ai-integrations` (MIT): TS packages for Vercel AI SDK, OpenAI Agents, Google ADK, LangSmith and Strands. No Claude Agent SDK package listed. [V] https://github.com/temporalio/ai-integrations
- Gives what the others lack: event-sourced replay, retries with policies, timeouts, signals for approvals, schedules, OTel interceptors. Secrets stay in worker or activity code, which maps onto the "typed adapter runner" design in section 14 and Controlled Infrastructure Operations. [U for details; capability is standard Temporal]
- Cost: needs a Temporal server (self-host with Postgres, or Temporal Cloud). Highest ops burden of the TS options; learning curve (determinism rules).

### Inngest AgentKit
- Apache-2.0; 976 stars; 0.13.2 released 13 Nov (year not shown), 0.13.1 on 7 Oct: slower cadence. [V] https://github.com/inngest/agent-kit and /releases
- Durability comes from the Inngest engine (Dev Server locally); `waitForEvent()` for human input; `maxIter` caps loops; Claude used in examples. [V README]
- Whether the Inngest server can be fully self-hosted for production was not verified.

### Vercel AI SDK agents
- `ToolLoopAgent`; Anthropic via `@ai-sdk/anthropic`; Apache-2.0 (LICENSE file) ; 28.5k stars; npm latest 7.1.4. [V] https://github.com/vercel/ai and LICENSE
- Model-agnostic loop with no durability, sandbox or audit of its own. Best seen as a model adapter underneath Temporal or OpenAI Agents, not as the orchestrator. `needsApproval` not confirmed.

## 3. Mapping to the platform requirements (section 6 scorecard)

- Durable state and resumable tasks: only Temporal is built for it. The Agent SDK provides conversation resume, not task state. A small Postgres task/handoff table around the Agent SDK is a plausible simplest alternative (matches DailyBot's Postgres habit).
- Tool permission and isolation: the Agent SDK has the richest verified model (rules, hooks, `dontAsk`, sandbox-runtime, container guidance).
- Secrets out of model context: documented patterns exist for the Agent SDK (proxy, MCP tool) and Managed Agents (vault placeholders). All other TS options leave it to you.
- Bounded retries: the Agent SDK has `maxTurns` and `maxBudgetUsd` limits (`error_max_turns`, `error_max_budget_usd`) [V sessions page]. Real retry policy and idempotency need Temporal or custom code.
- Provider flexibility: the Agent SDK and Managed Agents are Claude-only; Temporal, Mastra, LangGraph and Vercel are neutral. The platform says "Claude models primary", so Claude-only is acceptable if the orchestrator is thin.

## 4. Shortlist for an isolated POC

1. Claude Agent SDK (TS) as the agent runtime, with a custom Postgres task/handoff store and `SessionStore`.
   - Why: best verified permission, hook, sandbox, OTel and secret-proxy story; Claude-native; no extra server; same code path as current Claude Code skills and subagents.
   - Risks: very fast release cadence and deprecations; the subprocess model needs container isolation; license is commercial terms, not OSS; no task DAG or retry engine, so those are built by you (keep this small); `SessionStore` mirror is best-effort.
2. Temporal (TS) wrapping Agent SDK calls as activities (hybrid).
   - Why: durable task DAG, bounded retries, approval signals and audit history that match section 14.2-14.3; MIT; stable cadence; secrets stay in the worker.
   - Risks: extra server and DB to operate; determinism learning curve; no first-party Claude Agent SDK integration (you write the activity wrapper); possible over-engineering before Gate 1. Run it only in the POC, not near the trading VPS.
3. Mastra (TS) as the challenger.
   - Why: TS-native workflows with suspend/resume, HITL approvals, observability and Anthropic caching support in one library; lets you test "framework vs thin custom layer".
   - Risks: release churn with breaking changes in each minor; Enterprise License in `ee/`; sandbox and secret handling unverified; larger dependency surface.

Not recommended for the POC: CrewAI, MAF, AG2 and OpenHands (no TS); agent teams (experimental, no resume); Managed Agents as the primary runtime (beta, data retained server-side, not ZDR eligible, and tool I/O goes to Anthropic even when self-hosted), though it is worth a later look for the read-only inspection pilot; OpenAI Agents SDK (Claude support unverified, pre-1.0); Vercel AI SDK alone (no durability).

## 5. POC measurements to define (from section 6 and 14.5)
Seeded-defect review task and a resume-after-kill task on each shortlisted option; record tokens (including cache), cost, wall time, retry behaviour after injected tool failure, whether a planted secret in `.env` reaches model context or logs, and whether a denied tool call stays denied under `bypassPermissions`.

## 6. Gaps
- Unreachable hosts: docs.langchain.com, openai.github.io, mastra.ai. api.github.com was blocked or rate-limited, so release dates came from GitHub release pages and the npm registry (npm gives versions, not dates).
- Not verified: Claude Code and Anthropic SDK license text, OpenAI Agents tracing defaults, LangGraph checkpointers, Mastra sandbox model, Inngest self-hosting, Temporal approval patterns for LLM agents.
