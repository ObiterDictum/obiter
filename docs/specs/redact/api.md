# Redact API

`POST /api/redaction-runs`

`POST /api/documents/:documentId/redaction-runs`

Creation returns **202** with a `detecting` run after authentication, upload
validation, source storage and transactional run/audit creation. Extraction and
detection run in the API's leased Postgres worker, not the HTTP request. Poll
`GET /api/redaction-runs/:runId`: `detectionProgress` contains `completed` and
`total` sections (zero total while extracting). Completion changes status to
`ready_for_review`; failure changes it to `failed` with a safe
`summary.failureReason`. Failed derived text/layout are removed, while originals
remain for retry under the existing soft-deletion/restore lifecycle. Linked matter
originals are untouched.

One worker per API process keeps up to two claims active, so a short upload from
another user is inferred between the windows of a long document instead of
waiting for it to finish. Model inference stays serialised one window at a time,
so concurrency changes which document gets the next turn, not how many model
calls run at once.

`POST /api/redaction-runs/:runId/retry`

Requires edit access and a failed job. Requeues the retained source with a fresh
three-attempt lease budget and returns **202**. Automatic recovery retries expired
90-second leases, renewed every 15 seconds; exhausted recovery marks the run failed.

`GET /api/redaction-runs/:runId`

`GET /api/redaction-runs/:runId/spans`

Spans, source-file preview, document text and layout return **409 redaction_run_not_ready** until
detection completes. A document longer than 200,000 characters is detected in
overlapping windows; same-category detections from different windows merge to the
union of their character ranges, so accepting every suggestion covers every
character any window detected. A fully contained duplicate is replaced by the
containing span rather than keeping both. Decisions and finalisation retain their
reviewable-state guards. All user-facing reads and retries retain organisation and
matter ACLs.

`GET /api/redaction-runs/:runId/word-layout`

Returns the Word model for the run's source and per-span model ranges derived from
the burn map. It uses the same source access checks as extracted text and source
bytes. The review flags candidates missing from the page in the queue and shows
extracted text when the Word layout cannot be loaded.

`GET /api/redaction-runs/:runId/source-file?part=…` serves an image from the same
Word source under the same access checks.

`POST /api/redaction-runs/:runId/spans/:spanId/decision`

`POST /api/redaction-runs/:runId/finalize`

Applies decisions. `outputMode: "redacted"` (hard redaction) produces one immutable,
image-only secure PDF: a PDF source is rasterized with bars burned in, a DOCX source
is sanitized then rendered through the sandboxed worker and rasterized, and a text
source is paginated into page images. The run is finalized only after the PDF is
generated, validated and stored; a failure returns `redaction_secure_pdf_failed` and
leaves the run unfinalized with no output. `outputMode: "pseudonymised"` remains a
separate editable output with consistent category tokens and an audited token map.
Overlapping spans become one token, named after the longest span.

## Check pages before release

The shapes are in `packages/contracts/src/redaction-page-check.ts`. The API does
not serve them yet.

A finished PDF copy that contains pictures is held until a person has looked at
the pages the API lists. A client that has the screen sends
`supportsPageCheck: true` when it finalises. If the copy needs checking, the
response is `check_required` with the list, or `too_large` with suggested page
ranges when the file has more than 50 pages or 100 different small pictures to
check. The run is not finalised, so nothing can be downloaded or filed.

- Every answer names one page or one picture and the SHA-256 of the image the
  person was shown. An answer about an image that has since changed is refused
  with `redaction_page_check_changed`.
- `something_showing` reopens a page or picture that already had an answer.
- Covering adds boxes to a page, as fractions of its width and height, or hides a
  small picture everywhere it appears. The changed pages must be checked again.
- Release is refused with `redaction_page_check_incomplete` until every page and
  picture has an answer. It then releases the copy that was checked.
- Changing a decision while a copy is held is refused with
  `redaction_page_check_in_progress` unless the request sends
  `cancelPageCheck: true`, which discards the held copy.

## Finished copies

`GET /api/redaction-runs/:runId/output`

`GET /api/redaction-runs/:runId/output/file`

`GET /api/redaction-runs/:runId/audit?format=json|json-shareable|pdf|docx`

`json` is the restricted audit record (span text and original filename
included). `json-shareable` is `obiter.redaction-audit-shareable/v1`: counts,
categories, decisions, reviewers, times, pages and the output's SHA-256, with no
span text, source text or original filename. `pdf` and `docx` are the schedule.

`POST /api/redaction-runs/:runId/save-to-matter`

Files a finalised run's copy as a new, separate document. `matterId` may name any
matter the caller may edit and defaults to the matter of the original. A run with
no matter must name one. `name` defaults to "Redacted document", or
"Pseudonymised document" for a pseudonymised copy, and never to the original's
name. Filing again returns the copy the caller can already open. A run whose copy
was returned to its document cannot also be filed.

The copy is read-only: every request that would change it is refused with
`document_read_only`. Its document record carries
`redactedCopy: { kind, readOnly, disclosureSafe, source? }`. `disclosureSafe` is
true only for the image-only redacted PDF, never for a Word, text or
pseudonymised copy. `source` names the run and the original, and is present only
when the caller can open them.

`POST /api/documents/:documentId/editable-copy`

Creates another separate, editable document from a read-only Word copy, in the
same matter. A copy of a pseudonymised document keeps that label.
`GET /api/documents/:documentId` returns `canMakeEditableCopy`, true only when the
caller may do this.

`GET /api/redacted-copies`

Lists every finished redacted copy the caller can open:

- `filed`: a separate document, with its matter
- `not_filed`: a finished run with no filed copy the caller can open. `canSaveToMatter`
  is false when the caller cannot file it, including older runs with no recorded
  output hash
- `returned`: a run whose copy became a version of the original

Matter access rules apply to the run and to the filed copy separately. An entry
never reveals that the other exists to someone who cannot open it. Pseudonymised
copies are not listed.

`POST /api/redaction-runs/:runId/return-to-document`

Commits a document-bound run's copy as a new version. Every version Redact
produced carries its run's provenance (`redaction: { runId, producedBy, canOpen }`)
on the document version records the documents API returns.
