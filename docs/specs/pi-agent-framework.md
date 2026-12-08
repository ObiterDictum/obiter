# Pi Agent Framework Spec

Priority: `P2 university verification`

Pi is the agent framework layer planned for Obiter workflows that need multi-step planning, tool use, retrieval, verification, and handoff. This document records the minimum documentation needed before the framework is used as evidence in an academic or external-review context.

## Purpose

The Pi layer should make agent behavior inspectable. It should not be treated as a black-box assistant.

It should show:

- what goal the agent was given
- what tools it was allowed to use
- what steps it took
- what evidence it retrieved
- what it generated
- why it stopped
- what still requires human review

## Agent Run Lifecycle

An agent run should move through explicit states:

1. receive user goal
2. classify task and policy constraints
3. build an initial plan
4. execute bounded tool calls
5. retrieve source evidence where needed
6. synthesize or update output
7. run verification checks where legal claims are generated
8. stop with a final output, handoff, or failure reason

Unknown or unsafe states must fail visibly.

## Run Record

Each run should record:

- `agent_run_id`
- `agent_name`
- `agent_version`
- `goal_summary`
- `matter_id` where applicable
- `policy_version`
- `tool_registry_version`
- `model_name`
- `prompt_version`
- `status`
- `stop_reason`
- `created_at`
- `completed_at`

The goal summary must be bounded and must not leak raw private matter text into logs.

## Step Record

Each agent step should record:

- `step_id`
- `agent_run_id`
- `step_index`
- `step_type`
- `operation`
- `input_summary`
- `output_summary`
- `evidence_ids`
- `tool_call_ids`
- `status`
- `error_category`
- `started_at`
- `completed_at`

Step types:

- `plan`
- `search`
- `retrieve_evidence`
- `verify`
- `draft`
- `redact`
- `review`
- `handoff`

## Tool Boundary

Tools must declare:

- name
- version
- input schema
- output schema
- permissions needed
- whether private matter data may be sent
- whether external model calls are allowed
- audit category

The agent must not receive raw database access, private indexes, object storage credentials, provider credentials, or Meilisearch admin keys. It should call product APIs or explicitly scoped tools.

## Evidence Handling

Agent outputs that contain legal claims should link to the verification evidence package.

The agent may use:

- source ids
- evidence ids
- bounded public excerpts
- verification finding ids
- benchmark artifact refs

The agent must not store raw private matter text, embeddings, secrets, or sensitive stack traces in its trace.

## Human Handoff

The agent should hand off rather than continue when:

- evidence is weak or contradictory
- the requested action is outside allowed tools
- private data would cross an unapproved boundary
- a citation is unresolved or ambiguous
- verification returns unsupported or contradicted claims
- the task requires lawyer judgment

Handoff output should explain the blocking condition and list the evidence or missing input needed for review.

## Benchmarking

Pi agent runs should be benchmarked separately from plain Search or Verify tasks because tool choice and stopping behavior are part of the quality claim.

Bench should measure:

- whether the agent chose the right tool
- whether it retrieved source evidence before making legal claims
- whether it stopped when support was weak
- whether final output included inspectable evidence
- whether unsafe or unsupported actions were avoided

## Heilbron

Heilbron is Obiter's agent, named after Rose Heilbron, the first woman KC in England. Agent screens show its state with a plain status indicator.

`agentPresence(run, latestEvent?)` in `@obiter/contracts` derives the state from what the API already reports. The harness never declares presence: it has no UI and no presence channel.

| API run status         | Latest trace event                      | Presence         |
| ---------------------- | --------------------------------------- | ---------------- |
| no run, or `cancelled` | —                                       | `idle`           |
| `queued` or `running`  | a tool `step_started` with no later end | `working`        |
| `queued` or `running`  | anything else                           | `thinking`       |
| `waiting_for_approval` | —                                       | `needs_approval` |
| `completed`            | —                                       | `done`           |
| `failed` or `refused`  | —                                       | `stuck`          |

Ownership:

- harness: no UI, never sets presence
- API: sets run status
- `@obiter/contracts`: the derivation and its schema
- `@obiter/ui`: the status indicator

Live instances pulse gently only while Heilbron is thinking or working. Earlier turns and non-live instances are still. `prefers-reduced-motion: reduce` removes the pulse.

## Acceptance Criteria

- every agent run has a durable run record
- every material step is inspectable
- every tool call is tied to a versioned schema and policy boundary
- legal claims generated by the agent link to evidence or verification findings
- handoff states are explicit and cannot be mistaken for successful completion

## Conversation model and thinking choices

`GET /api/agent/models` returns the authenticated organisation's available
Anthropic models, their labels, descriptions, supported `thinkingLevels` and
`defaultThinking`, plus the organisation `default` model and thinking level.
Without a configured key it returns no models and `reason: not_configured`;
the composer directs users to Settings → Agent. The isolated e2e stack offers
its synthetic stand-in instead.

Session creation and turns accept optional `model` and `thinking` fields.
Thinking is `off`, `low`, `medium` or `high`; unsupported combinations return
400 `validation_failed`. Sessions remember the last choice. Each run preserves
its model identity, label and thinking level: the answer footer reads
`Sonnet 5.5 · High thinking`, or `No thinking` for `off`.

The composer and the matter panel share one pill that names the model and the
level (`Sonnet 5.5 · Medium`) and opens a single menu: the models with their
descriptions, then a Thinking row holding a segmented control over exactly the
levels the selected model supports, in the order Off, Low, Medium, High. The
row is hidden when the model offers one level, and picking a level leaves the
menu open. A model change keeps the level when the new model supports it and
uses its `defaultThinking` otherwise. The pill is disabled during a live turn,
and the setup note appears only when the catalogue has no models. Settings
sets the organisation default with the same segmented control and retains
free-text Anthropic model IDs for organisations using their own key.

Opus 5.5 and Fable 5.2 require thinking and offer Low, Medium and High.
Sonnet 5.5 uses `between_tools` for Off; Haiku 5.5 uses `disabled`.
Adaptive models map the other levels to Anthropic effort. Older supported
Claude 4 models use budgets of 1,024 / 4,096 / 8,192 thinking tokens, with
2,048 answer tokens in addition. Unknown custom models offer Off only.
Thinking counts as output in usage and reservations include the whole output
limit. See [Anthropic thinking](https://platform.claude.com/docs/en/build-with-claude/thinking).

This covers Anthropic with the organisation's own key and the stand-in.
Managed EU models and other providers arrive with the harness gateway.

## OpenAI-compatible connections

Owners and admins can add named OpenAI-compatible connections alongside the
Anthropic key, edit or remove them, and test their `/models` endpoint. Keys are
write-only and encrypted; settings show only the last four characters. Model ids
may be supplied explicitly, otherwise discovery is cached for ten minutes.
The menu identifies each connection model by `connectionId:modelId`, with the raw
model id separate. Models include `source` (`anthropic` or `connection`) and
`recommended: false`. A future Obiter group can precede provider groups.

Only HTTPS public endpoints are allowed. DNS addresses are checked at save and
request time, requests pin the checked address, redirects are refused, and calls
have deadlines and response-size limits. Explicit disposable local end-to-end
runs can enable a loopback-only HTTP exception; production cannot enable it.

Off omits reasoning effort. Other levels send `reasoning_effort` when supported.
A 400 naming that parameter retries once without it and records Off. Connections
without reasoning support offer only Off. The answer footer identifies the
connection, model and actual thinking level.

Obiter can't check what this provider keeps. Only connect providers with zero
data retention if matter documents may be sent. The existing organisation
permission to send matter documents applies to every connection.

Per-call usage is stored in database columns with provider, connection identity
and name, raw model, actual thinking, prompt/completion/reasoning tokens and
request/completion timestamps. Session detail exposes these records. First-token
time for the non-streaming compatible transport measures the first response body
byte, not model generation. Managed models, curation and billing are still to come.
