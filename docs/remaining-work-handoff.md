# Obiter — Remaining Work & Modularity Handoff

**Last verified `dev` SHAs:**

- `ObiterDictum/obiter` `origin/dev`: `7b7b41f7c26632b17ef290a268dd43f0c5c98329` (through `#667`)
- `ObiterDictum/backend` `origin/dev`: `a82094476032ab93e86561f2e778996c8a3441d9` (through `#251`, migration `0106`)

---

## 1. Core Module Ideology & Repository Map

Obiter is a **modular, traceable legal operating system**, not a monolithic chatbot wrapper. Organisations should choose Obiter over Claude/ChatGPT because of **provenance, governance, privacy, and legal workflow integration**.

### Principles

1. **Everything is modularised:** Organisations install only the modules they need (`matters`, `vault`, `word_addin`, `inbox`, `legislation`, `case_law`, `authority_map`, `verify`, `redact`, `agent`, `playbooks`, `tabular_review`).
2. **Module-gated, not buried in admin-only Settings:** Organisation-enabled modules (like `playbooks` or `inbox`) must remain accessible to non-admin associates when enabled, while staying hidden from practices that do not use them.
3. **Optional user tools belong behind off-by-default Settings switches:** Power/workflow add-ons (like Passive Time Trail and Client/Court Export Pack under `Settings → Preferences → Optional matter tools`) should be togglable on/off per user and make zero API calls while disabled.
4. **Everything is traceable & fail-closed:**
   - Every document mutation creates an immutable version (SHA-256) + `audit_events` row.
   - Every external/local AI call logs to `model_call_traces` (discreetly collapsed by default in matter UI) and exports in Ed25519-signed manifests.
   - Find Case Law professional licensing is strictly server-enforced and non-overridable by org admins.
   - Ethical Walls supersede role/org defaults across every read, search, agent, and channel boundary.
   - Safe Egress pseudonymises matter text locally via CPU Litura before external LLM calls (fail-closed; no Hugging Face token in Boxd); the Agent Safe toggle hides the matter's name, client reference and document names when it recognises them, but misspellings, nicknames, initials, parts of a document's name and general names like "Lease" may still be sent in what the user types inside a matter; research chats are sent as written.
   - External connectors default to **read-only (`readOnlyOverride: true`)**, encrypt credentials with AES-256-GCM (`SecretsKeyring`), and wipe personal credentials automatically on member departure.
5. **Provider-neutral AI:** Managed EU, BYOK (Anthropic, OpenAI, Gemini, OpenAI-compatible), and zero-egress Local Ollama all share the same compaction, prompt-caching, and provenance layers.
6. **Licence hygiene:** Obiter is Elastic-2.0. Never copy code from AGPL-3.0 projects (such as Mike OSS); adopt architectural mechanisms and governance policies only.

### Repository Ecosystem

- **`ObiterDictum/obiter`** _(public)_ — Customer clients (`apps/web`, `apps/desktop`, `apps/word-addin`), shared app shell (`packages/app-shell`), shared Zod contracts (`packages/contracts`), and docs/specs.
- **`ObiterDictum/backend`** _(private, includes `obiter/` as a git submodule)_ — Hono API (`services/api`), Postgres migrations (`packages/database/migrations`, currently `0001`–`0106`), legal ingestion, search, Verify, agent harness, and `apps/staff-web` (planned for extraction into its own private repo).
- **`ObiterDictum/ui`** _(public standalone UI design-system repo)_ — Shared `@obiter/ui` component library, tokens, and icons. **Important:** Much of the newer Wave 6/7 UI (`playbooks`, `tabular_review`, `matter-chronology`, `highlight-bubble`, `settings-integrations-connections`, embedded Word editor chrome) was built directly in `packages/app-shell` using existing `@obiter/ui` primitives; reusable primitives (floating toolbars, dense legal review grids, governed policy switches, collapsible trace disclosures, citation badges, split inbox panes) still need to be extracted and polished in `ObiterDictum/ui` so all standalone modules and apps share one cohesive component library.
- **Standalone open-source modules:** `ObiterDictum/redact`, `ObiterDictum/tabula` (and future standalone modules).
- **Secure Vault (`vault.legal`)** _(owned domain; service to be built)_ — Obiter's canonical, 100% secure file store. Every document, email attachment, redacted export, signed PDF, bundle, and media asset enters and lives here first, then is linked (never duplicated) to matters, matter documents, versions, chronology, playbooks, and deliverables by immutable content ID.
- **Ops & benchmarks:** `ObiterDictum/obiter-ops` (deployment/sync), `ObiterDictum/bench` (private quality/speed evals).

---

## 2. Already Shipped on `dev` (Waves 1–6 + Wave 7.0)

- **Waves 1–4 & 5.2:** Tenant isolation, DB-backed rate limits, modular 4-layer entitlement PDP/PEP, Find Case Law licence gating, universal SHA-256 edit audit ledger, Ed25519 manifests, `model_call_traces`, org offboarding/30-day archive/break-glass.
- **Wave 6.1:** Embedded in-app `.docx` Word editor (`#655`), Desktop Word round-trip, Word task-pane add-in (`#654`, `backend#239`).
- **Wave 6.2:** Safe Egress local CPU Litura auto-pseudonymisation + Agent `Safe` toggle hides the matter's name, client reference and document names when it recognises them; misspellings, nicknames, initials, parts of a document's name and general names like "Lease" may still be sent in typed matter messages (`#657`, `#659`).
- **Wave 6.3:** Matter-level Ethical Walls & org-wide Conflict Check (`#658`, `backend#242`, migration `0100`).
- **Wave 6.4:** Living Chronology & Dramatis Personae (`#660`, `backend#244`, migration `0101`) + opt-in Passive Time Trail & Client/Court Export Pack (`#661`, `backend#245`).
- **Wave 6.5:**
  - Structured `playbooks` module (`#662`, `backend#246`, migration `0102`)
  - `tabular_review` Matrix Review module (`#663`, `backend#247`, migration `0103`)
  - Local Ollama zero-egress provider (`#664`, `backend#249`, migration `0104`)
  - Cross-document `HighlightBubble` (`#665`)
  - Power-user backend: sandboxed `run_script`, 3-scope agent memory (`personal` / `team` / `org`), MCP client with `requestEgressGrant` (`backend#250`, migration `0105`)
- **Wave 6.6 (core):** Provider-neutral rolling-window session compaction + multi-provider prompt caching (`backend#248`).
- **Wave 7.0:** Durable Postgres `background_jobs` queue (`FOR UPDATE SKIP LOCKED` + lease fencing + dead-letter backoff), AES-256-GCM `integration_connections`, fail-closed `channel_identities`, and `Settings → Integrations` Governed Connectors UI (`#667`, `backend#251`, migration `0106`).

---

## 3. Remaining Work (Priority Order)

### A. Wave 7.1 — Unified Legal Inbox (`inbox` module)

- **Migration `0107_legal_inbox.sql`:** `inbox_accounts` (encrypted IMAP/SMTP or OAuth M365/Gmail creds, accepted-sender-domain allowlist, DMARC/SPF/DKIM enforcement), `inbox_threads` (hard separation: `visibility: 'external_email' | 'internal_privileged'`, optional `matter_id`), `inbox_messages` (immutable evidential store with `Message-ID`, `In-Reply-To`, DKIM/SPF/DMARC verdicts, raw RFC-822 SHA-256 in `StorageService`), `inbox_attachments`, `inbox_filings`.
- **Sync & Send Pipeline:** Postgres-leased `background_jobs` IMAP poller + SMTP/Graph/Gmail sender. Adopt split-send safety: default compose mode is **Internal Privileged Note**; external email requires explicit send confirmation; optional pre-send **Redact** (attachments) and **Verify** (citations) guardrails.
- **Frontend (`packages/app-shell`):** Module-gated `Inbox` view across Web & Desktop with unmistakable visual distinction between External Email and Internal Privileged Threads, one-click **File to Matter** (immutable `matter_documents` version + audit event), and matter-grounded **Draft with Agent**.

### B. Wave 7.2 — Bidirectional Slack & Microsoft Teams (`inbox` + `agent`)

- **Generalised channel bridge (`services/api/src/routes/channel-turn.ts`):** Generalise `discord-turn.ts` to `POST /api/internal/channels/:platform/turn` (`slack | teams | discord`):
  1. Verify Slack `X-Slack-Signature` (HMAC-SHA256) / Teams Bot Framework JWT.
  2. Ignore foreign Slack Connect / external tenant users fail-closed.
  3. Resolve verified Obiter actor via `resolveVerifiedChannelActor` (`channel_identities`, migration `0106`) — never fall back to an arbitrary org admin; enforce `requireModule` + **Ethical Walls**.
  4. Run `createAgentSession` → `startAgentSessionTurn` (respecting Safe Egress) and format deliverables as Slack Block Kit / Teams Adaptive Cards.
  5. Mirror `@obiter` mentions into `inbox_threads` for lawyer triage/approval (never auto-send substantive legal advice without lawyer approval).
- **Frontend:** Self-serve Slack & Teams setup flows in `Settings → Integrations`.

### C. Wave 7.3 — High-Value UK Legal Integrations (Ranked by ROI)

1. **Microsoft 365 (Outlook Mail/Calendar + SharePoint/OneDrive):** Single Entra ID OAuth app; feeds `inbox` via Graph delta/push sync and imports/exports SharePoint `.docx` files as immutable Obiter versions.
2. **Google Workspace (Gmail + Google Calendar + Drive):** Same OAuth + read-default/approve-writes connector model.
3. **UK Practice Management (Clio & LEAP):** Matter/client sync + one-click export of **Passive Time Trail** billable narratives into Clio/LEAP time entries.
4. **UK Public Sources (Companies House & The Gazette):** Zero-auth company officer/PSC/insolvency enrichment directly inside **Conflict Check** and **Dramatis Personae**.
5. **DocuSign:** Send share-safe exports for signature and log envelope status + signed PDFs immutably on the Matter Timeline.
6. **Governed MCP Connectors UI & OAuth DCR:** Wire `Settings → Integrations → Custom MCP` to `/api/agent/mcp-grants` (`backend#250`) with per-tool read/write toggles and OAuth Dynamic Client Registration.

### D. Frontend UI Wiring for Wave 6.5 Power-User & Wave 6.6 Follow-ups

- **3-Scope Agent Memory UI:** Settings / Agent sidebar panel wired to `/api/agent/memory` (`personal` / `team` / `org`).
- **MCP Egress Grants UI:** Org-admin management wired to `/api/agent/mcp-grants`.
- **Sandboxed `run_script` Agent Tool Registration:** Register `runSandboxedScript` (`agent-run-script.ts`) as a first-class harness tool descriptor for multi-document scans.
- **Wave 6.6 polish:** Host-scheduled between-turn async compaction on `context.fastRoute`, unified `cachedTokens` / cache-hit-ratio observability in `model_call_traces` & `ModelTraceInspector`, and parameterised cloud BYOK regions/API versions.

### E. `ObiterDictum/ui` Design-System Extraction & Component Parity

- Audit components added across Waves 6–7 in `packages/app-shell` and promote reusable primitives into `ObiterDictum/ui` (`@obiter/ui`):
  - Dense legal review grid / sticky-column matrix table (`tabular_review`, `playbooks`, `chronology`)
  - Floating selection action toolbar (`HighlightBubble`)
  - Governed policy switches & read-only lock badges (`settings-integrations-connections`)
  - Discreet collapsible trace/provenance disclosure rows (`matter-model-traces`)
  - Source citation pills & expandable excerpt quotes
  - Split External-vs-Internal inbox thread chrome (for Wave 7.1)

### F. Wave 5.1 — Paid Billing (Autumn on UK Stripe Rails) _(Deferred until paid rollout)_

- Connect Autumn products/seats/metered usage, reconcile webhooks idempotently into `organisation_modules`, add row-locked seat enforcement (`409 seat_limit_reached`), wire `org_monthly_cap`, and build `Settings → Plan & Billing`.
- Extract `apps/staff-web` out of `backend` into its own private repository; add automated 30-day legal-licence renewal reminders.

### G. Wave 1.3 / 1.4 — Pre-Deploy Production Hardening

- Populate `OBITER_REDACTION_RENDERER_TOKEN` and `OBITER_FEEDBACK_TO` in Kamal/production secrets; decide Turnstile widget vs. closed staff-invite onboarding.
- Complete infra-level airgapped agent worker + TLS-terminating egress edge before multi-tenant external tester launch.
- Update `docs/architecture.html` with migrations `0105` and `0106` (via `python3 scripts/architecture-diagrams.py --apply`).

---

## 4. High-Impact Future Expansions (Post-Wave 7 Differentiators)

1. **Calibrated Verification Decision Model (GEV / Judgment-Evidence Adjudication Model for `verify`):**
   - Replace raw prompt-only LLM verification verdicts with a dedicated, calibrated **decision model** (e.g. small local/hosted classifier or structured NLI/adjudication model calibrated on Obiter's `bench` ground-truth corpus) that scores `(claim, cited authority passage, treatment status, passageType)` into calibrated probabilities across **`supported` | `partially_supported` | `contradicted` | `misquoted` | `dissent_or_obiter_only` | `unverifiable_abstain`**.
   - Enforce **strict abstention thresholds** (fail-closed to `unverifiable` when confidence is below threshold rather than guessing), preserve authority hierarchy (binding ratio vs. obiter vs. dissent vs. counsel submission vs. overruled), and log decision-model version + calibration score in `model_call_traces` and the Ed25519 AI Provenance Certificate.
2. **Playbook-Driven Automated Redlining (`playbooks` × `matters` × `word_addin`):**
   - Run any compiled firm Playbook directly against an incoming counterparty `.docx` to generate native OOXML tracked changes + margin comments citing the exact Playbook rule (`pbr_*`) and source guide paragraph, stepping through them with `HighlightBubble` (`Accept` / `Reject` / `Fallback`).
3. **Court Bundle Builder & Paginated Index (`matters`):**
   - Assemble selected matter documents + Living Chronology + Dramatis Personae into a CPR/PD-compliant paginated PDF court bundle with hyperlinked index, Bates/tab numbering, and an Ed25519 tamper-evident bundle manifest.
4. **Limitation & Statutory Deadline Engine (`matters` × `legislation`):**
   - Compute UK limitation periods, CPR response deadlines, and lease/contract notice windows directly from extracted Chronology dates with explicit statutory citations and conservative "earliest-safe-date" warnings.
5. **Authority Change Watchers & Governed Alerts (`case_law` × `legislation` × `background_jobs`):**
   - Background watchers on `background_jobs` that alert fee-earners when a case or statutory section cited in an active matter is later appealed, reversed, distinguished, or amended.
6. **Matter-Scoped Client Portal / Share-Safe External Review Links (`matters` × `redact`):**
   - Time-limited, MFA-gated, read-only external links for clients or counsel that only ever expose share-safe redacted/clean immutable versions (never internal comments, tracked changes, or walled-off documents), with full view/download audit logging.
7. **Multi-Document Semantic Diff & Version Comparison (`matters`):**
   - Side-by-side clause-level redline comparison between any two immutable document versions (or between two counterparty drafts), highlighting commercial risk shifts against the firm's Playbook.
8. **Offline-First Desktop Vault (`apps/desktop` × Local Ollama × Litura):**
   - Combine Obiter Desktop + local SQLite/encrypted cache + local CPU Litura redaction + Local Ollama for **100% air-gapped court/train/client-site legal work** with immutable sync back to the org server once reconnected.
9. **Secure Vault (`vault.legal`) — Canonical Encrypted File Store (`vault` module):**
   - **Purpose:** `vault.legal` is Obiter's owned domain and the single, 100% secure place where matter files, client documents, emails/attachments, signed PDFs, court bundles, exports, and media are stored at rest. Files live in the Vault first and are then **linked** (never duplicated) into matters, `matter_documents`, `document_versions`, Chronology, Playbooks, Tabular Review, Inbox, and external portals.
   - **Zero-trust / client-side encryption:** Envelope encryption with per-organisation and per-matter DEKs wrapped by a KEK in HSM/KMS (`SecretsKeyring` + key rotation); optional true **zero-knowledge** mode where the client encrypts with a user-held key so the server can never read content or filenames; TLS 1.3 in transit and short-lived presigned, single-purpose URLs.
   - **Content-addressed immutable blobs:** Each file stored once by SHA-256 (dedup + tamper evidence), with immutable versions, an append-only `audit_events` ledger, WORM/legal-hold retention, and irreversible crypto-shredding on erasure or matter close (destroying the DEK, not just rows).
   - **Governance & safety:** Every Vault access enforces tenant isolation, **Ethical Walls**, module entitlements, and RBAC; on-ingest **malware/AV scan**, file-type validation, optional auto-**Redact** (Safe Egress), and DLP checks before a file can be linked to a matter. Full per-access audit trail (who viewed/downloaded/linked/shared) feeds Ed25519 manifests and the 30-day archive/break-glass workflow.
   - **Matter linking & lifecycle:** One-click **Save to Vault** / **File to Matter** and drag-drop ingestion; Vault IDs are the canonical `storage_key` referenced by `StorageService`; connectors (Wave 7.3 Microsoft 365/Google Drive, DocuSign, Inbox) push source files into the Vault and reference them by Vault ID. UK/EU data residency (UK-hosted buckets, no third-country replication by default), signed access URLs for Client Portal share links, and an optional standalone `ObiterDictum/vault` repo + `@obiter/vault-client` SDK so external apps can integrate against `vault.legal`.
