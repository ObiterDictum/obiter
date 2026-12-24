# Data and Compliance

## External Constraints

Obiter is not being built in a neutral environment. The legal data and privacy constraints shape the product directly.

## Compliance Direction

The platform should be designed from the start to align with:

- UK GDPR / GDPR
- ICO-style accountability and auditability
- ISO 27001-friendly operational controls

This does not mean formal certification from day one. It means the architecture should not block those requirements later.

## Hosting And Residency

Current operating assumptions:

- hosted services run on Hetzner infrastructure
- hosted data remains in the EU
- real client documents may be used during early development and private beta

That means security and audit controls are a build requirement, not a later cleanup task.

## Redaction Baseline

OpenAI Privacy Filter provides a strong base layer for PII detection and redaction workflows, especially because it can run locally and process long inputs. It should be used as a component, not treated as a complete legal redaction solution.

Obiter Redact still needs:

- legal-specific policy rules
- human review and approval paths
- PDF-safe redaction
- pseudonymisation support
- audit logging
- domain evaluation and tuning

For product policy, desktop-local redaction is the preferred sensitive path. Hosted redaction may exist for web flows, but it should be policy-controlled and clearly distinguishable from the local path.

## UK Case Law Licensing

The National Archives Find Case Law service permits broad reuse under the Open Justice Licence, but computational analysis over the corpus requires a separate licence.

That means the immediate operating rule is:

- apply for the computational-analysis licence early
- avoid bulk enrichment or NLP over the full corpus until that licence is granted
- use the machine-readable document URI as the stable internal identifier where appropriate

### Judges and summaries until the licence is granted

The judgment page shows the bench and the court's summary, and both are read only
from fields Find Case Law publishes as structured metadata:

- `judges` comes from the `<judge>` elements The National Archives marks up in
  the LegalDocML `<header>`. A judgment whose cover page names the bench only in
  prose has no such element, so its row keeps nothing and the page shows no
  coram line.
- `summary` is the court's own press summary, published as a separate LegalDocML
  document whose `<uk:summaryOf>` names the judgment it belongs to. It is
  quoted whole, never generated, and only stored when that back-reference
  matches.

Nothing in that path runs a regex, model or heuristic over judgment paragraphs or
the cover-page prose. Every stored value records the field it came from and its
source (`fcl_metadata` today, `extracted` for a licensed extractor later), so a
future licensed pass can fill the same columns with different provenance and the
two are distinguishable in the data.

## Legislation Handling

Legislation needs a different ingestion and modeling approach from case law. Atlas should track:

- provision-level structure
- amendment history
- commencement state
- versioning
- "as at" date logic

## Core Data Model Principles

The system should not treat legal materials as plain text blobs. The minimum useful model is structured around:

- legal sources and providers
- legal documents and identifiers
- judgment paragraphs
- legislation documents and provisions
- legal references and citation graph data
- matter documents and workspaces
- redaction runs and audit records

## Public Legal Source Entities

The data model needs first-class support for:

- source type
- provider
- licence status
- computational analysis permissions
- canonical titles
- court or issuing body
- dates decided and published
- preferred identifiers
- neutral citations
- source document URIs

## Matter and Trust Entities

The private workspace layer needs first-class support for:

- organisations
- users
- matters
- matter documents
- document versions
- redaction runs
- verification outputs
- output exports
- audit logs

## Jurisdiction And Domain Model

The system should distinguish between jurisdiction and legal domain.

The current starting model should be:

- `primary_jurisdiction`: required
- `secondary_jurisdictions`: optional
- controlled jurisdiction values
- legal domains tracked separately from jurisdiction

Initial focus areas:

- England and Wales
- International Humanitarian Law as a legal domain, not a jurisdiction bucket

## Unsaved Document Drafts In The Browser

A document editor that keeps unsaved work only in memory loses it to a
reload. Obiter therefore persists unsaved DOCX drafts in `localStorage`, which
means privileged matter text is written to browser storage on the user's
device. That is a deliberate, bounded exception, and the bounds are:

- the minimum needed to restore the work: changed run text, pending inserts,
  deletions, emphasis and paragraph style, and any change held back after a
  server rejection — never the document model, never file bytes, never comments;
- an explicit `schemaVersion` in the payload and in the storage key, so a
  future shape change cannot be read as the current one;
- a deterministic key scoping schema version, organisation, user, document and
  tab, so one user's or one document's draft cannot be offered to another;
- validation of everything read from storage; a payload that fails validation,
  names another scope, is malformed, or is older than seven days is removed
  rather than applied;
- the stored version the draft was built against is recorded, and a mismatch is
  reported as stale and never applied to a newer version;
- cleanup on successful save covers the committed slots and any abandoned draft
  for the same base version whose changes the save fully covers. Drafts with
  other edits remain available for review. Explicit discard also clears drafts,
  and sign-out clears every stored draft;
- draft contents are never logged, and a storage write that fails (quota,
  private mode) degrades to in-memory only and is reported in the UI.

The optional Scribo preview uses the same store and sign-out cleanup. Its
document key starts with `scribo:` so that switching editors cannot replace a
draft held by the other editor. It keeps the original version open while edits
are pending. Opening a newer version parks the edits for explicit review.
Reapplied edits are drafts until saved. Large saves use ordered batches of up
to 100 operations against one base, committed together as a single version.

Browser storage is not a substitute for the server as the system of record.
The workspace never reports content saved before the API commits it. See
`docs/architecture.md`, "Document drafts: addressability, containment and reload
persistence".

## Retention

A deleted account keeps the user's name and email for six years from
`users."deletedAt"`, matching the UK six-year limitation period for civil
claims, so audit rows and document history stay attributable. A daily job then
replaces the name with `Deleted user` and the email with a unique non-routable
`deleted-<userId>@deleted.invalid` placeholder, clears the remaining personal
profile fields (`image`, `pendingOrganisationName`), and marks the row with
`anonymisedAt`. The user id is retained throughout, so history still resolves
to the anonymised identity and the freed email can register again.

## Learning And Model Behavior

Phase 1 should rely on:

- curated legal corpus ingestion
- retrieval and ranking over that corpus
- per-matter history and product state

It should not silently "learn" from client matter data. Retrieval over trusted legal sources is the correct early mechanism. Weight-changing fine-tuning belongs to a later, explicitly governed phase if it is used at all.

## Risk Posture

Obiter should make conservative claims. For example, citation treatment detection should be framed as citation context or possible treatment until the system has enough validation to make stronger assertions safely.

## First-party error reports

Obiter always collects bounded diagnostic error reports to find and repair failures.
Reports stay on Obiter's own EU-hosted servers in the API's PostgreSQL database;
no third-party error SDK or external reporting endpoint is used. Staff can view
reports only after passing the same staff and two-factor gate as Insight.

Collected fields are source (web, desktop or API), build commit, error kind,
scrubbed message (up to 300 characters), up to 30 scrubbed stack frames (function,
code file basename, line and column), route pattern with identifiers replaced,
HTTP method and status for failed requests, internal user and organisation ids
from the server session, a fingerprint hashing kind, top frame and route pattern,
and server receipt time. Signed-out reports have no user or organisation attached.

Reports do not collect document or matter text, request bodies, headers, cookies,
query strings, fragments, local variables, console output or emails. Quoted strings,
long digit runs and long words are scrubbed. The API reapplies the scrubber and
rejects unknown fields. Developers must never put matter text in error messages.
Collection is disabled in the development server. Each page deduplicates reports
and caps collection at 20; ingestion accepts at most 20 reports and 32 KB per batch
and 30 reports per minute per authenticated user or direct peer IP. IPs are used
only in an ephemeral rate-limit map, never stored with reports.

Retention is 90 days. A single-flight in-process job runs at startup and daily,
permanently deleting reports older than 90 days.
