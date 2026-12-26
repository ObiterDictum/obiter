# Obiter Platform Release & Modularisation Plan (IRAC Checklist)

This document is the chronological execution checklist for taking Obiter from private beta to external testers and general release. Every workstream is structured in **IRAC** (**Issue**, **Rule**, **Application**, **Conclusion**) so every checkbox carries its legal, security, or architectural rationale rather than acting as a bare todo list.

Work executes strictly in wave order. Do not start a downstream wave until the upstream gate is checked off.

---

## Canonical Module Map

All platform workstreams share one canonical module taxonomy:

| Layer              | Module ID        | Scope                                                                                                                      | Org Installable | Requires Verified Legal Licence |
| ------------------ | ---------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------- |
| Core Platform      | _(always on)_    | Auth/2FA, Orgs, Per-User Access Controls, Edit Audit Trail, Model Call Trace Ledger, Ethical Walls, Tamper-Evident Exports | Always on       | No                              |
| Workspace          | `matters`        | Matters, Documents, Immutable Versions, Custom `.docx` Editor, Tracked Changes, Comments, Collaboration, Export            | Yes             | No                              |
| Workspace          | `word_addin`     | Microsoft Word Office.js (`WordApi 1.6`) task-pane add-in & desktop Word round-trip                                        | Yes             | No                              |
| Workspace          | `inbox`          | IMAP/SMTP email sync, internal org DMs & matter threads, filing to matters, pre-send Redact/Verify                         | Yes             | No                              |
| Legal Intelligence | `legislation`    | UK Legislation search & reader (Open Government Licence)                                                                   | Yes             | No                              |
| Legal Intelligence | `case_law`       | Find Case Law search, judgment reader, agent case-law tools                                                                | Yes             | **Yes (strict server-side)**    |
| Legal Intelligence | `authority_map`  | Citation & concept graph explorer, agent graph tools                                                                       | Yes             | **Yes (strict server-side)**    |
| Legal Intelligence | `verify`         | Citation, quotation, and proposition verification against stored sources                                                   | Yes             | **Yes (strict server-side)**    |
| AI & Privacy       | `redact`         | Local ONNX + hosted PII detection, review, finalisation, audit schedule                                                    | Yes             | No                              |
| AI & Privacy       | `agent`          | Matter-scoped & standalone agent runtime, BYOK/Managed EU routing, sandboxed `run_script`, safe-egress pseudonymisation    | Yes             | Case-law/graph tools only       |
| AI & Privacy       | `playbooks`      | Compiled Word/PDF negotiation guides with source-grounded review rules                                                     | Yes             | No                              |
| AI & Privacy       | `tabular_review` | Multi-document matrix extraction with cell-level source citations                                                          | Yes             | No                              |

---

## Wave 1 — Pre-Tester Security, Isolation & Correctness Blockers

**Chronological position:** First. Zero external testers should be onboarded until every P0 blocker in Wave 1 is closed.

### 1.1 Tenant Isolation & Channel Identity Hardening

- **Issue:** Internal channel turns (such as Discord bot runs) can fall back to an arbitrary customer organisation owner when staff configuration is missing, and channel sessions can synthesise organisation IDs purely from external platform IDs. Tool handlers can also invoke graph tools before validating the acting user and organisation.
- **Rule:** Client matter data and API keys must never cross organisation boundaries (`RULES.md` Data & Security). Unconfigured or unverified actors must fail closed with no silent fallback.
- **Application:**
  - [x] **Fail closed on internal channel actor resolution:** Remove any fallback query that selects an arbitrary customer organisation owner when the configured staff organisation actor is absent; return `503`.
  - [x] **Require verified org binding on external channels:** Reject channel sessions that cannot resolve to a verified Obiter organisation and user identity.
  - [x] **Fix agent tool actor-resolution order:** Resolve and validate the acting user, organisation, and entitlements _before_ dispatching any legislation, graph, or document-drafting tool.
- **Conclusion:** No channel turn or tool invocation can execute without a verified, tenant-scoped actor, proven by negative integration tests.

### 1.2 Server-Side Rate Limiting & Metadata Lockdown

- **Issue:** Several high-cost endpoints (legal search, authority map, Rampart ML redaction job creation, legacy agent runs), unauthenticated invite-probing endpoints, and authentication routes lack durable database-backed rate limits. Public search readiness exposes internal index names and document counts without authentication.
- **Rule:** All expensive compute, corpus-query, and unauthenticated endpoints must be protected by durable, shared rate limits; internal operational metadata must not be exposed publicly.
- **Application:**
  - [x] **Wire DB-backed rate limits** onto legal search (`POST /api/search/fetch`), authority map, legislation, redaction run creation, legacy agent runs, invite creation, and unauthenticated invite preview/existence checks.
  - [x] **Move auth rate limits to durable storage:** Replace in-memory defaults on sign-in, password reset, magic-link, and sign-up routes with database-backed rate limits that survive restarts and scale across instances.
  - [x] **Lock down `/api/search/readiness`:** Require authentication or move index/count diagnostics behind staff-only health endpoints.
- **Conclusion:** Automated abuse cannot exhaust ML/search capacity, enumerate invites, or inspect internal index topology.

### 1.3 Production Configuration, Error Semantics & Maintenance Guardrails

- **Issue:** Unhandled 500 errors currently report `code: 'storage_unavailable'`, the update-policy route returns a non-contract `'not_found'` code, maintenance-mode write blocks omit org/invite/profile/feedback/access-request paths, and production deployment config leaves renderer auth token and feedback alert recipients unconfigured.
- **Rule:** Legal-critical and operational failures must fail loudly with truthful, contract-defined error codes (`RULES.md` Code); production startup must reject insecure defaults.
- **Application:**
  - [x] **Add `internal_error` contract code** and use it for unhandled 500 responses instead of `storage_unavailable`.
  - [x] **Fix non-contract error codes:** Replace `'not_found'` in update-policy handlers with `'organisation_not_found'`.
  - [x] **Complete maintenance-mode write blocks:** Include `/api/organisations`, `/api/invites`, `/api/feedback`, `/api/me`, and `/api/access-requests`.
  - [ ] **Harden production env validation:** Wire `OBITER_REDACTION_RENDERER_TOKEN` into production secrets (code wired; Kamal secret still to populate before deploy), configure `OBITER_FEEDBACK_TO` / staff alerting, reject `onboarding@resend.dev` in production (done), and explicitly decide Turnstile widget vs closed staff-invite onboarding.
  - [x] **Close security audit log gaps:** Record failed sign-ins, failed 2FA attempts, rate-limit lockouts, license denials, and agent connection mutations.
- **Conclusion:** Production boots only with valid secrets, reports accurate error codes, and safely blocks all mutations during maintenance windows.

### 1.4 Agent Runtime Security, Correctness & Transport Reliability

- **Issue:** The untrusted agent worker relies on host-side security obligations (airgapped egress, model/injection checks, matter pseudonymisation, judgment counters). Internally, Code Mode strips critical legal authority metadata (`passageType`, `treatment.status`, `currency.note`, `dataClass`), HTTP RPC calls lack timeouts/body limits/`AbortSignal` propagation, BYOK auth/quota errors burn retries, aborted turns can strand budget reservations, operational trace events are unemitted, and the approval resume loop re-parks immediately.
- **Rule:** Legal-critical authority signals (dissent, counsel submission, adverse treatment) must never be hidden from reasoning (`RULES.md` Product & Code). Untrusted worker execution must be strictly bounded in network, memory, time, and budget.
- **Application:**
  - [ ] **Complete host-side worker obligations:** Enforce airgapped worker + TLS-terminating egress edge, host-run model & injection-span checks, matter pseudonymisation before external provider egress, and product-wide case-law judgment read counters.
  - [x] **Fix Code Mode evidence metadata & timeouts:** Preserve `authority.passageType`, `treatment.status`, `currency.note`, and `dataClass` in Code Mode summaries; fix legislation-only `mergedDataClass`; clamp tool `timeoutMs` against remaining turn deadline.
  - [x] **Harden HTTP RPC transport:** Add request/socket timeouts to keep-alive RPC clients, enforce max `POST` body size and stream error handlers on listeners, and pass per-call `AbortSignal` to host tool invocations.
  - [x] **Improve runtime reliability & diagnostics:** Add backoff retries for idempotent broker RPCs; classify BYOK 401/402/403/429 errors as `provider_auth_failed` / `provider_quota_exhausted`; settle/retain budget reservations on abort/throw; emit structured content-free `OperationalTraceEvent`s; fix the `approval_required` resume transition before enabling write tools.
- **Conclusion:** Agent turns preserve full legal authority fidelity, cannot stall workers or leak budget, and fail with actionable, content-free diagnostics.

**Wave 1 Gate:** All P0 security, rate-limit, config, and agent runtime correctness tests pass in CI.

---

## Wave 2 — Canonical Shared Contracts (`packages/contracts`)

**Chronological position:** Second. Must merge before Wave 3/4 implementation so API, agent runtime, web, and desktop share identical Zod schemas with zero drift.

### 2.1 Modular Entitlements, Licensing & Plan Contracts

- **Issue:** `organisationPlanSchema` is hardcoded to `'private_beta'`, `MeResponse` carries no module or license entitlements, and invites force `legalRoleAttested: z.literal(true)`, making it impossible to invite non-legal staff (paralegals, IT admins) without false attestation.
- **Rule:** Share all product and API contracts via `packages/contracts`; never duplicate shapes (`RULES.md` Code). Licensing status must be explicit and decoupled from general organisation membership.
- **Application:**
  - [x] **Create `packages/contracts/src/entitlements.ts`:** Define `moduleIdSchema`, sub-capability keys (`case_law.read`, `agent.use`, `agent.matter_text`, `redact.finalize`), `organisationModuleSchema`, `userLicenseStatusSchema`, `effectiveModuleAccessSchema` (with explicit denial reasons), `organisationModuleUpdateSchema`, and `memberModulePermissionUpdateSchema`.
  - [x] **Update `packages/contracts/src/organisation.ts`:** Expand `organisationPlanSchema` (`private_beta`, `modular`, `custom`, `suspended`), extend `meResponseSchema` with `license` and `entitlements`, extend `organisationMemberSchema` with `licenseStatus` and `moduleOverrides`, and change `createOrganisationInviteInputSchema.legalRoleAttested` to optional boolean + `initialModulePermissions`.
  - [x] **Update `packages/contracts/src/api-error-codes.ts`:** Add `internal_error`, `module_not_enabled`, `module_access_denied`, `license_verification_required`, `license_expired`, `seat_limit_reached`, `billing_unavailable`, `provider_auth_failed`, and `provider_quota_exhausted`.
- **Conclusion:** Every client and server surface compiles against one typed, tested entitlement contract.

### 2.2 Unified Model Call Trace & Edit Audit Contracts

- **Issue:** Audit and AI trace shapes are currently fragmented or missing from shared contracts, preventing a unified Matter Timeline, Org Audit Log, or cross-module Trace Inspector.
- **Rule:** External AI/model calls touching matter data and all legal document/access mutations must appear in auditable product state without exposing raw privileged content in logs (`RULES.md` Data & Security).
- **Application:**
  - [x] **Create `packages/contracts/src/traces.ts`:** Define `modelCallTraceSchema` covering `agent`, `redact`, `verify`, `playbooks`, `tabular_review`, and `inbox` (recording `traceId`, `moduleId`, `provider`, `modelId`, `region`, `routeOwner`, `dataClasses`, `pseudonymised`, `sourceHashes`, `tokens`, `costMicros`, `latencyMs`, `outcome`).
  - [x] **Create `packages/contracts/src/audit.ts`:** Define `editAuditEventSchema` and query/export filter schemas for Matter Timeline, Org Audit Log, My Activity, and Tamper-Evident Export Manifests (`sha256` hashes + Ed25519 signature metadata).
- **Conclusion:** Traceability and audit schemas are locked before database migrations and UI views are built.

**Wave 2 Gate:** All `packages/contracts` unit tests and typechecks pass.

---

## Wave 3 — Modularisation, License Gating & Per-User Access Controls

**Chronological position:** Third. Enables organisations to install individual modules, enforces Find Case Law professional licensing strictly on the server, and gives org admins per-user allow/deny controls.

### 3.1 Server-Side Entitlement Engine & License Enforcement (API)

- **Issue:** Every authenticated user currently accesses all modules unconditionally, and Find Case Law eligibility from access requests is only checked at sign-up, never at runtime.
- **Rule:** Server-side access checks are mandatory; UI hiding is never authorization (`RULES.md` Data & Security). Find Case Law is license-bound to verified legal professionals/academics/students, and an org admin can never override a missing license.
- **Application:**
  - [x] **Add entitlement migrations:** Create `organisation_modules`, `user_license_entitlements` (`user_licenses`), and `user_module_permissions`, add `legal_role_attested` and `module_permissions_json` to `organisation_invites`, and backfill existing beta orgs/users safely so no active tester breaks.
  - [x] **Build centralised PDP/PEP (`entitlements.ts`):** Evaluate strictly in 4-layer AND order: `1. Org module active` → `2. Non-overridable Find Case Law license verified & unexpired` → `3. Per-user allow/deny override (or org default)` → `4. Role / Matter ACL`.
  - [x] **Gate all API route groups & split dual-corpus search:** Apply `requireModule()` across Matters, Redact, Verify, Authority Map, Legislation, Case Law, and Agent. Split `POST /api/search/fetch` so OGL Legislation works even when Find Case Law is unlicensed or disabled.
  - [x] **Expose org admin & staff management APIs:** Add `GET/PUT /api/organisations/modules*`, per-member module permission override endpoints, and staff administration controls for verifying/expiring/revoking licenses.
- **Conclusion:** Every API route and corpus query enforces org installation, non-overridable legal licensing, and per-user overrides with audit-logged denials.

### 3.2 Agent Runtime Modular Tool, Prompt & Corpus Gating

- **Issue:** The agent runtime currently has no entitlement snapshot in `TurnContext`, hardcodes England & Wales case-law tools in its system prompt, and does not filter prior turns or compaction blobs if a user's license is revoked or a session is shared.
- **Rule:** The host is the sole policy decision and enforcement point; the runtime must mirror host-resolved entitlements for tool rendering, prompt shaping, and defense-in-depth fail-closed checks so unlicensed users can never retrieve licensed case law even indirectly.
- **Application:**
  - [x] **Pass `ResolvedEntitlements` in `TurnContext`** (hashed into the turn manifest for replay determinism) and tag each `ToolDescriptor` with `moduleId`.
  - [x] **Modularise system prompt & deliverable blocks:** Replace hardcoded optional tool prompts with a base core prompt + deterministic module fragments + an explicit _unavailable-capability notice_ (preventing false negative claims when case-law search is absent); filter `SUBMIT_TOOL` deliverable blocks by active modules.
  - [x] **Close all indirect case-law paths:** Split or scope dual-corpus tools (`search_legislation` vs `search_case_law`), gate `lookup_doctrine`/`authority_map` whenever verbatim judgment text is returned, filter `priorTurns` and `readBlobSlice` on `dataClass: 'licensed_case_law'`, fix compaction summary blobs hardcoding `'external_untrusted'` instead of preserving `'licensed_case_law'`, verify `target` is in `deferred` inside `runToolboxCall`, and assert fail-closed (`case_law_entitlement_mismatch`) in `runTurnWithContext` if `!caseLawLicensed` yet a licensed tool is passed.
  - [x] **Enforce mid-turn revocation & clean denials:** Compare `policyRev` on every `commitStep`/`renewLease`, re-check entitlements on every `invokeHostTool`, and return structured refusal/denial codes instead of crashing turns.
- **Conclusion:** An agent run can only see, invoke, or cite modules and corpora the user is actively entitled to at that exact moment.

### 3.3 Frontend Navigation, Route Guards, Error States & Settings UI (`packages/app-shell`)

- **Issue:** All 4 navigation chrome surfaces, keyboard shortcuts, command palette rows, and settings sections hardcode all modules. `classifyShellFailure` in `shell-states.tsx` only maps `forbidden` and `no_organisation` (and `ShellPermissionDenied` / `ShellNotFound` hardcode links to `/matters` even if `matters` is uninstalled). The `/request-access` UI does not yet render a Turnstile widget, and `settings-agent.tsx` does not surface `accessMode`, `strictLockdown`, `managedMatterOptOut`, or `monthlyUsage`.
- **Rule:** Shared UI is built once in `packages/app-shell` for web and desktop; legal/entitlement states must be explicit and explain _why_ something is unavailable (`RULES.md` UI).
- **Application:**
  - [x] **Filter all 4 navigation surfaces from `me.entitlements`:** Update `sidebar.tsx`, `sidebar-rail.tsx`, `module-tabs.tsx`, and `shell-menu-popup.tsx`.
  - [x] **Gate shortcuts, command palette & Matter actions:** Gate `go-*` shortcuts and `toggleRightSlot` in `frame.tsx`, filter `command-palette-rows.ts`, and gate cross-module Matter actions (Agent panel, Verify, Redact).
  - [x] **Upgrade error classification & route-level entitlement guards:** Extend `classifyShellFailure` and `ShellPermissionDenied` / `ShellNotFound` in `shell-states.tsx` to classify `module_not_enabled`, `module_access_denied`, `license_verification_required`, `license_expired`, and `quota_exceeded` cleanly, never linking to an uninstalled module; guard direct navigation to `/search`, `/case/*`, `/cases/*`, `/redact/*`, `/verify`, `/agent/*`, and `/map`.
  - [x] **Build `Settings → Modules`:** Org owners/admins can install/toggle modules, set `defaultMemberAccess` (`allow`/`deny`), and inspect licence requirements and seat usage.
  - [x] **Upgrade `Settings → Members` & Invites:** Add per-user module allow/deny matrix and capability toggles, show member licence verification status, and make invite legal-role attestation optional with initial module presets.
  - [x] **Align `Settings → Agent`, onboarding & copy:** Surfaced `accessMode` (`managed_eu` | `byok` | `disabled`), `strictLockdown`, `managedMatterOptOut`, and `monthlyUsage` in `Settings → Agent` and `packages/contracts`; `agent`/`integrations` settings sections gated on module entitlement; `settings-preferences.tsx` copy clean.
- **Conclusion:** Users only see and access modules they are entitled to, admins can control access per user in seconds, and locked routes explain the exact cause clearly.

**Wave 3 Gate:** End-to-end tests verify org module toggles, non-overridable Find Case Law license blocking across Search/Verify/Map/Agent, and per-user allow/deny overrides.

---

## Wave 4 — Universal Every-Edit Audit Trail & Unified Model Call Trace Ledger

**Chronological position:** Fourth. Establishes Obiter's core evidential and AI-governance moat before opening to external testers.

### 4.1 Universal Every-Edit Audit Ledger & Tamper-Evident Exports

- **Issue:** Coarse CRUD logs do not give law firms, regulators, or courts a provable, version-by-version history of who edited, accepted, redacted, or approved every artefact.
- **Rule:** Legal work uses immutable versions and auditable access; multi-record writes for versions and audit logs must be transactional, and logs must never contain raw document contents (`RULES.md` Data & Security).
- **Application:**
  - [x] **Hash every document version on write (SHA-256)** and record immutable edit audit events for every save, tracked-change accept/reject, comment mutation, redaction decision/finalisation, matter metadata edit, and permission change (`actorId`, `source`, `beforeHash`, `afterHash`, structured diff summary).
  - [x] **Build Matter Timeline & Org Audit Log UI:** Add chronological Matter Provenance Timeline, filterable/CSV-exportable `Settings → Organisation → Audit log`, and `Settings → My Activity` (redacting titles of inaccessible private items).
  - [x] **Implement Tamper-Evident Matter Exports** _(inspired by MIT-licensed MikeOSS)_: Export canonical JSON manifests listing every document version SHA-256 (explicitly including soft-deleted versions with `deleted_at`) plus accept/reject trails, optionally signed with **Ed25519** (`GET /manifest-signing-key`).
- **Conclusion:** Every edit in Obiter is cryptographically attributable and independently verifiable outside the platform.

### 4.2 Unified Cross-Module Model Call Trace Ledger

- **Issue:** Model calls in Redact, Verify, and Agent are not unified into a single inspectable ledger, making it difficult to prove to a client or compliance officer what AI touched a matter and whether privileged text left the EU.
- **Rule:** Every external or local AI/ML call touching matter data must appear in product state and audit logs with explicit data-egress classification (`RULES.md` Data & Security).
- **Application:**
  - [x] **Create `model_call_traces` persistence & middleware:** Emit structured trace records from **Agent**, **Redact** (Rampart ONNX vs hosted + heuristic fallback flag), **Verify** (extraction & proposition checks), and future **Playbooks / Inbox / Tabular Review**.
  - [x] **Record provenance without raw text:** Store `moduleId`, `provider`, `modelId`, `region`, `routeOwner`, `dataClasses`, `pseudonymised` flag, input document version SHA-256s, legal authority IDs, tokens, cost, latency, and outcome.
  - [x] **Build Trace Inspector UI & "AI Provenance & Verification Certificate":** Let users and admins inspect traces per matter/document and export a one-click certificate summarising every model that touched a deliverable, what was redacted before egress, which citations were verified, and which human lawyer approved it.
- **Conclusion:** Obiter provides full-stack AI provenance that generic chat tools cannot produce.

**Wave 4 Gate:** Every document mutation and every Agent/Redact/Verify model call produces a verified audit/trace record exportable as a signed manifest.

---

## Wave 5 — Per-Module Billing (Autumn), Offboarding & External Tester Launch Gate

**Chronological position:** Fifth. Closes enterprise org-lifecycle gaps before external tester rollout, and wires provider-neutral per-module billing via **Autumn** (UK GBP / Stripe under the hood, shared with the marketing site) when moving from closed `private_beta` to paid plans. Open-source standalone modules live in their own repositories (e.g. `ObiterDictum/redact`, `ObiterDictum/tabula`, `ObiterDictum/ui`), and private `staff` is planned for extraction out of `backend` into its own repository.

### 5.1 Per-Module Payment Plans, Subscriptions & Usage Metering (Autumn — Deferred Until Paid Rollout)

- **Issue:** Organisations cannot yet purchase individual modules self-serve, and seat limits/module quotas need to share one pricing/entitlement definition across the product and marketing site.
- **Rule:** Billing state must reconcile asynchronously via idempotent webhooks into `organisation_modules`; live API requests must never block on synchronous payment-provider calls. Both solo practitioners (1-member personal orgs) and multi-seat firms must share one clean model.
- **Application:**
  - [ ] **Connect Autumn (`useautumn.com`) on UK Stripe rails:** Define modular products, seat limits, and metered usage in Autumn so the marketing site and Obiter API share a single source of truth without hand-rolling raw Stripe tables.
  - [ ] **Reconcile Autumn webhooks into `organisation_modules`:** Atomically update `organisation_modules` (`status`, `seat_limit`, `grace_ends_at`) on subscription and invoice changes, preserving `private_beta` beta grants for closed testers.
  - [ ] **Enforce seat limits, monthly caps & host-side metering:** Acquire row locks on `organisation_modules` when assigning user module seats (`409 seat_limit_reached`); wire org-monthly agent spend caps (`org_monthly_cap`) and metered usage reconciliation beyond per-run caps; meter agent spend (separating BYOK vs Managed EU) and per-module tool units in the host broker.
  - [ ] **Build `Settings → Plan & Billing` UI:** Display active modules, seat allocation, usage meters, and Autumn Checkout / Customer Portal handoff (with graceful read-only / beta-grant mode for closed testers).
  - [ ] **Scale & lifecycle follow-ups (during testing):** Move agent worker queue beyond single-process 32-run in-memory limit to Postgres leases/fencing for multi-replica scaling; add automated 30-day annual legal-license renewal reminders and bulk domain revocation cascades; extract `apps/staff-web` out of `backend` into its own private repository.
- **Conclusion:** Solo practitioners and firms can subscribe to and pay for only the modules and seats they need.

### 5.2 Organisation Offboarding, 30-Day Private Archive & Audited Break-Glass Access

- **Issue:** Removing a member or deleting an organisation needs deterministic, compliance-safe handling of shared work, private unshared work, personal connector secrets, and accidental deletion recovery.
- **Rule:** Never silently lose shared firm work, never expose private item titles to unauthorised admins, and require explicit audit records before any owner opens active private org content _(patterns inspired by MIT-licensed MikeOSS)_.
- **Application:**
  - [x] **Transactional member departure:** Transfer shared work to a chosen successor (defaulting to an owner), archive private unshared work for 30 days under owner-only `Members → Departed` recovery, and immediately wipe departing members' personal connector credentials.
  - [x] **30-day MFA-gated org soft-delete & restore:** Block access immediately on delete while allowing owners with MFA to restore within 30 days before scheduled worker purge.
  - [x] **Audited owner break-glass access:** Allow owners to open active private org items from Audit Log event details only via an atomic read-only opening + audit event, with explicit `End access`.
- **Conclusion:** Law firms can onboard and offboard staff safely without data loss or privilege leaks.

**Wave 5 Gate (External Tester Launch):** Waves 1–5 verified in staging; external testers can be onboarded safely.

---

## Wave 6 — Category-Defining Modules & Differentiators (Why Obiter Beats Claude/ChatGPT)

**Chronological position:** Sixth (can begin in parallel once Wave 3 contracts/entitlements are stable, shipping iteratively while testers use the platform).

### 6.1 Dual Editor Choice: Obiter Custom Editor vs. Microsoft Word (`word_addin`)

- **Issue:** Many lawyers live inside Microsoft Word and refuse to adopt a platform that forces them out of Word, while others want Obiter's fast, integrated `.docx` editor with instant Verify/Redact/Agent panels.
- **Rule:** Give users and organisations an explicit choice between Obiter's custom editor and Microsoft Word without ever sacrificing immutable versioning (`RULES.md` Product).
- **Application:**
  - [x] **Add `Preferred editor` setting (`Obiter Editor` | `Microsoft Word`)** in `Settings → Preferences` and device storage.
  - [x] **Embedded in-app Word `.docx` editor (`@docx-editor.dev/react`):** Lazy-loaded paginated `.docx` editor behind the `Preferred editor` setting with `File → Save` creating new immutable document versions and `File → Export` download across macOS, Windows, Linux, and Web.
  - [x] **Desktop "Open in Word" immutable round-trip:** Open matter `.docx` files in local Microsoft Word from Obiter Desktop, watch for saves, and ingest changes back as a **new immutable document version** with SHA-256 conflict detection.
  - [x] **Build Microsoft Word Task-Pane Add-in (`apps/word-addin`, Office.js `WordApi 1.6`)** _(adapting MIT-licensed MikeOSS patterns)_: Bring Obiter's Agent, Verify, Redact, and Matter artefacts into Word's sidebar with native tracked-change apply/accept/reject, same-session cookie auth, Personal/Org workspace switching, and a **mocked Office.js Playwright E2E harness** for CI.
- **Conclusion:** Lawyers can seamlessly use Obiter's custom editor, the embedded `.docx` editor, or installed Microsoft Word with identical provenance, versioning, and AI verification.

### 6.2 Zero-Trust "Safe Egress" Auto-Pseudonymise Pipeline (`redact` + `agent`)

- **Issue:** Firms want frontier LLM quality (Claude/GPT/Gemini) but cannot legally or ethically upload raw client identities and privileged facts to external providers.
- **Rule:** Never silently leak client matter data; external AI calls must respect org/user privacy policy (`RULES.md` Data & Security).
- **Application:**
  - [x] **Auto-pseudonymise before egress:** Automatically run local CPU Litura (`@obiter/litura-inference`) detection to replace PII/client entities with deterministic tokens before sending prompts/matter text to external model providers, failing closed if the detector is unavailable.
  - [x] **Local re-hydration & trace linkage:** Re-hydrate tokens locally in streamed responses (`StreamingPlaceholderRestorer`) and link `pseudonym_map_id` in `model_call_traces`, `ModelTraceInspector`, and the Ed25519-signed AI Provenance Certificate.
  - [x] **Agent Safe toggle:** inside a matter, Safe (on by default) hides the matter's name, client reference and document names in what the user types before sending; anything else typed is sent as written. Research chats show no Safe toggle and omit the safe flag; a session continued from a shared answer states that names from the shared answer are hidden.
  - [ ] **Organisation-required Safe:** a matter turn carries an optional `safeEgress` flag and `/api/me` carries optional `requireSafeEgress` on the current organisation. The composer shows and locks Safe on when the API sends `true`; the API does not send or enforce it yet, so the organisation lock is not done.
- **Conclusion:** Lawyers get frontier model intelligence with local pseudonymisation before external egress and a clear per-turn control over matter identifiers; this lowers exposure and is not a general anonymisation guarantee.

### 6.3 Ethical Walls (Information Barriers) & Instant Conflict Checks (Core Platform)

- **Issue:** Law firms cannot adopt a shared workspace or AI assistant without enforceable information barriers for conflicted lawyers and fast org-wide conflict screening.
- **Rule:** Explicit ethical-wall denies must supersede role and org defaults across every read, search, inbox, and agent surface.
- **Application:**
  - [x] **Matter-level Ethical Walls (`#658`):** Explicit user deny-lists per matter enforced at the database/API boundary across Matters, Documents, Search, Inbox, and Agent runs.
  - [x] **Org-wide Conflict Check (`#658`):** Fast, audited conflict search across matter names, client references, parties/entities, and filed emails (returning conflict matches without exposing walled-off document bodies).
- **Conclusion:** Multi-practice firms can enforce regulatory conflict barriers across both humans and AI agents.

### 6.4 Living Chronology, Key Dates & Dramatis Personae + Opt-In Passive Time Trail & Export Pack

- **Issue:** Lawyers spend hours manually building chronologies, party lists, and deadline trackers from emails and documents, and reconstructing billable time narratives at day's end.
- **Rule:** Every extracted date, event, or entity must cite its exact source document version or email message; uncertainty must be surfaced visibly.
- **Application:**
  - [x] **Living Matter Chronology & Entities table (`#660`):** Extract dated events, deadlines, and people/organisations from filed emails and matter documents into a structured, editable table where every row links directly to its source paragraph or email.
  - [x] **Opt-in Passive Activity → Billable Narrative Drafts (`#661`):** Generate a per-matter daily activity summary from the user's own edit, research, redaction, verify, and inbox audit events for one-click time-entry drafting.
  - [x] **Opt-in One-click "Client / Court Ready" Export Pack (`#661`):** Bundle clean `.docx`/`.pdf` (metadata/internal comments stripped), Redaction Audit Schedule, Verify Citation Report, and Ed25519 Tamper-Evident Manifest.
- **Conclusion:** Obiter removes hours of weekly administrative drudgery that standalone chat tools cannot touch.

### 6.5 Advanced Legal Workflow & Harness Modules _(Inspired by MIT-Licensed MikeOSS)_

- **Issue:** Complex transactional and litigation reviews require structured multi-document workflows, repeatable firm standards, and local-model options beyond single-chat Q&A.
- **Rule:** Every compiled rule, matrix cell, or scripted lookup must preserve verifiable source citations and untrusted-content fencing.
- **Application:**
  - [x] **Cross-document `HighlightBubble` navigation (`#665`):** Floating selection and revision toolbar over highlighted passages and OOXML revisions to step through citations, log chronology entries, check playbooks, and review proposed edits across multiple documents.
  - [x] **Structured `playbooks` module (`#662`):** Compile Word/PDF firm negotiation guides into structured review rules (standard/fallback/unacceptable positions, sample clauses, escalations) that fail import if any rule lacks a real source paragraph/table reference.
  - [x] **`tabular_review` (matrix review) module (`#663`):** Extract structured columns across a bundle of matter documents into a review grid with cell-level citations back into the source document pane.
  - [x] **Local Ollama provider (`#664`):** Local Ollama provider contracts, API routing, and `Settings → Agent` configuration alongside Managed EU and BYOK.
  - [ ] **Sandboxed `run_script` (QuickJS-WASI) in the agent runtime:** Allow read-only scripted multi-document lookups (e.g. scanning 80 contracts in one model step) with strict call, memory, and time caps plus untrusted-content fencing.
  - [ ] **Power-user runtime optimisations:** Wire `context.fastRoute` for compaction summaries; parameterise cloud BYOK regions/API versions; enable three-scope personal/team/org memory and MCP client (`requestEgressGrant`) once Milestone 1 is stable.
- **Conclusion:** Obiter delivers a complete, modular, source-grounded legal operating system that outperforms generic chat interfaces on speed, accuracy, governance, and daily workflow fit.

### 6.6 Provider-Neutral Background Compaction & Multi-Provider Prompt Caching

- **Issue:** Synchronous in-turn compaction adds latency right when a lawyer asks a follow-up question, and default short-lived prompt caches expire while lawyers spend 10–30 minutes reading judgments or drafts between turns — wasting tokens and budget regardless of which model provider (OpenAI, Gemini, Anthropic, or local Ollama/vLLM) an organisation uses.
- **Rule:** Caching and compaction must be architected around a **provider-neutral core** that preserves deterministic replay, `evidenceId` provenance, and `dataClass` isolation (`matter_private` / `licensed_case_law`); never rely on opaque provider-side compaction that can silently drop citations or confidentiality boundaries.
- **Application:**
  - [x] **Provider-neutral rolling-window compaction & cache-retention contract:** Implemented rolling-window compaction preserving `evidenceId`s and `dataClass` tags alongside `cacheRetention: 'default' | 'extended'` and `cacheRoutingKey` (`organisationId` + `sessionId`) on the shared gateway `ModelRequest`, keeping the prompt prefix strictly append-only and byte-identical (`tools` → `system` → `entitlements` → `priorTurns` → `currentTurn`).
  - [x] **Per-adapter native mapping:** Translate `cacheRetention` and `cacheRoutingKey` cleanly in each gateway adapter — OpenAI / OpenAI-compatible (`prompt_cache_key` + `prompt_cache_retention: '24h'` where supported), Gemini (implicit prefix caching + optional explicit `cachedContents` TTL for large matter bundles), Anthropic (`cache_control: { type: 'ephemeral', ttl: '1h' }` + rolling breakpoints within its 4-checkpoint limit), and local Ollama/vLLM (prefix stability + session `keep_alive`).
  - [ ] **Host-scheduled between-turn Background Compaction (follow-up):** Trigger asynchronous compaction on `context.fastRoute` immediately after `endTurn` (on whichever provider the org/user configured) once a session approaches the compaction threshold so the next turn has zero compaction latency.
  - [ ] **Unified cache-hit observability dashboard (follow-up):** Surface `cachedTokens` and cache hit ratio across all providers in `model_call_traces` and the org/ops UI so organisations can verify real token savings per provider and model.
- **Conclusion:** Every user gets maximum token efficiency and zero-latency long sessions across whichever model provider their organisation chooses, without sacrificing deterministic replay or legal provenance.

---

## Wave 7 — Communications & External Channels (Post-Wave 6)

**Chronological position:** Seventh (intentionally deferred outside Wave 6 until the core legal trust, privacy, ethical-wall, and workflow differentiators are complete).

### 7.1 Unified Legal Inbox (`inbox` module)

- **Issue:** Legal instructions, opposing counsel correspondence, and internal partner/associate discussions live in fragmented email and chat tools, causing constant copy-pasting into generic chatbots and broken evidential trails.
- **Rule:** External correspondence and internal privileged discussions must be visually and structurally isolated to prevent accidental disclosure; credentials must live in the AES-256-GCM keyring.
- **Application:**
  - [ ] **IMAP / SMTP sync engine** (plus OAuth Gmail/Microsoft 365 later): Encrypted per-user or shared-matter IMAP/SMTP configuration synced via BullMQ, preserving full evidential headers (`Message-ID`, `In-Reply-To`, DKIM/SPF) and immutable attachment storage.
  - [ ] **Internal org messaging (DMs + Matter Channels):** Real-time internal threads alongside external email with hard visual/data separation (_External Email_ vs _Internal Privileged Thread_).
  - [ ] **One-click & rule-based "File to Matter":** Attach email threads and attachments directly into a Matter's bounded artefacts, timeline, and search.
  - [ ] **Pre-send Redact & Verify guardrails + Matter-grounded reply drafting:** Run Redact on outbound attachments and Verify on draft citations before sending; allow org admins to gate outbound SMTP or restrict approved domains per user.
- **Conclusion:** Every client email, attachment, and internal decision stays linked to its matter with zero copy-paste leakage.

### 7.2 Slack & Microsoft Teams Bidirectional Integration (`inbox` + `agent`) _(Inspired by MIT-Licensed MikeOSS)_

- **Issue:** Lawyers are constantly `@`-mentioned across Microsoft Teams and Slack for quick legal questions, status checks, and document requests, forcing context-switching out of Obiter and leaving ad-hoc advice unlogged and unverified.
- **Rule:** External channel identities must resolve to verified Obiter organisation and user bindings with full ethical-wall and module-entitlement enforcement (`RULES.md` Data & Security); never fall back to an arbitrary org actor.
- **Application:**
  - [ ] **`@mention` capture into Unified Legal Inbox:** Route Slack and Microsoft Teams `@`-mentions directly into the lawyer's Obiter Inbox so they can read, file to a matter, and reply without switching back to Teams or Slack, preserving clear channel provenance and visual separation from internal privileged threads.
  - [ ] **Channel-to-Harness & Agent invocation:** Allow verified users to invoke the Obiter agent harness and custom firm agents directly from Microsoft Teams and Slack threads, with bounded matter context, Verify/Redact guardrails, and full audit logging.
- **Conclusion:** Slack and Teams become governed extensions of Obiter's inbox and agent runtime rather than ungoverned side-channels.

---

## Wave 8 — Local Verification Models & Governed Legal Bots (Post-Wave 7 / Exploratory)

**Chronological position:** Eighth (deliberately scheduled after Waves 6 and 7 once the core platform, redaction model training pipeline, and channel integrations are mature).

### 8.1 CPU-Based Local Verification Decision Model (`verify`)

- **Issue:** Citation and proposition verification currently depends on larger hosted LLM calls for nuanced support/contradiction decisions, adding latency, per-call cost, and external egress friction — mirroring the same problem local Rampart ONNX solves for Redact.
- **Rule:** Verification decisions must remain independently auditable, cite exact source spans, and preserve zero-egress privacy options for sensitive matters (`RULES.md` Verification & Data).
- **Application:**
  - [ ] **Evaluate compact CPU-runnable decision models:** Benchmark recent compact small models (including NVIDIA's newly released small decision/reasoning models and distilled encoder/decoder candidates) on our legal verification gold set for CPU latency, calibration, and accuracy.
  - [ ] **Train & ship a local Verify decision model:** Train a domain-specific CPU-runnable decision classifier (mirroring the Rampart local redaction training pipeline) for supported / weak / contradicted / review-required judgments with calibrated uncertainty thresholds and clean fallback escalation when confidence is low.
- **Conclusion:** Obiter runs fast, low-cost, privacy-preserving verification locally on CPU alongside local Rampart redaction.

### 8.2 Governed Legal Bots (Exploratory)

- **Issue:** Beyond interactive chat and single-document tools, law firms have recurring, event-driven operational and compliance work (deadline monitoring, incoming document triage, playbook pre-checks, authority-change alerts) where autonomous agents could save substantial lawyer time — provided they cannot act silently or violate privilege.
- **Rule:** Autonomous legal bots must operate under explicit organisation policies, per-bot permissions, ethical-wall isolation, immutable audit trails, and mandatory human-in-the-loop approval gates before any external or client-facing action.
- **Application:**
  - [ ] **Define the Governed Legal Bot architecture:** Explore how bounded, event-driven legal bots operate safely inside Obiter (trigger model, scoped matter/module permissions, spend/rate budgets, deterministic replay, and approval queues).
  - [ ] **Pilot high-value read-only & draft-only bots:** Prototype initial bots (e.g. incoming matter triage, automated citation/legislation change watchers, deadline/chronology monitors) that produce audited drafts and findings for lawyer sign-off.
- **Conclusion:** Obiter explores autonomous legal automation on a governed, traceable foundation rather than unguarded general-purpose bots.
