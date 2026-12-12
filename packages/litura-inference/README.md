# Vendored Rampart inference

Derived from `@nationaldesignstudio/rampart@0.1.3` (npm tarball shasum `9d95f9efb5920ddeb883fdb591b2fd3abb562ab6`), copyright National Design Studio and contributors, under **CC-BY-4.0**. The upstream `LICENSE` is retained.

This adapted subset retains: `heuristics` (structured PII regex/checksums), `validators` (Luhn/SSN validation), `types` (labels/spans), `policy` (heuristic overlap reconciliation), `premask` (offset-preserving masking/projection), and `ner/classifier` (lazy Transformers.js load, token windowing, BIO decoding and offsets). Every retained source module was reviewed. It has no install scripts, telemetry, or network client; only Transformers.js can download configured model artifacts.

Deleted upstream material: chat guard, session placeholders, streaming/browser transform, worker entry, compiled output, examples, benchmarks/evals, and product documentation. Obiter calls the retained lower-level API directly.

The fork defaults to the Litura revision recorded in `src/models.ts`.

## Local divergence from upstream (P0.31)

These behavioural patches **must be re-applied on every re-vendor**:

- `src/ner/classifier.ts`, `detectNer`: the final cross-window step calls a
  local `dedupeExactSpans` instead of upstream's `policy.mergeSpans`.
- Effect: overlapping detections from neighbouring token windows are returned
  as separate contributors rather than collapsed under one detection's label.
  Exact duplicate detections (the same entity re-detected in an overlapping
  window) are still dropped, so the single-window and duplicate-collapse
  behaviour is unchanged.
- Rationale: the product's overlap policy (`reconcileRampartSpans` in
  `@obiter/redaction-policy`) owns coverage and disposition. Upstream's
  `mergeSpans` inherits the preferred detection's label for the union, so a
  `keep`-category winner at a window seam could discard a `redact`-required
  contributor before the product boundary saw it (release-board P0.31).
- `src/ner/span-repair.ts` preserves whole name words and joins adjacent person
  components. A confident given name can extend over a following surname-shaped
  word or particle sequence. An isolated name line can be suggested when the
  surname is corroborated by two different model-anchored names in the input.
- `src/ner/projection.ts`, `buildTokenIndexOffsets` / `mergeBioTokens`: supports
  WordPiece (`##`), byte-level BPE (`Ġ` / `Ċ` / `ĉ`), and SentencePiece (`▁`)
  subword tokens with case-folded offset projection and zero-gap continuation
  merging, enabling ModernBERT / Ettin ONNX checkpoints alongside MiniLM/BERT.
- Re-vendor check the classifier tests for overlap contributors, full name
  offsets, BPE/SentencePiece subword offsets and false positives at titles and
  organisation suffixes.

## Formatting / linting

This package is **excluded from the repo-wide Prettier, oxlint, and ESLint passes** (see the root `.prettierignore`, `.oxlintrc.json`, and `eslint.config.mjs`). The vendored source is kept byte-faithful to upstream (except the recorded divergences above) so that future re-vendors produce clean, reviewable diffs against the original tarball — reformatting or repo-policy lint fixes would erase that correspondence for no behavioural gain. The package still typechecks and runs its own tests via its workspace scripts.

## Independent text review

`detectText(text, { runtime, load, signal, progress })` runs policy `uk-review-v2`.
Resolve a pinned configuration with `resolveOnDeviceNerConfig` and inject a loader
returning a `TokenClassifier` with `countTokens`. Supply a local session to avoid
network access. An adapter must honour the stated model, revision and precision,
return one complete result per input, and supply either grouped UTF-16 offsets or
token indices with a matching tokenizer. Empty arrays assert a complete negative
window; the engine cannot independently attest the loader or detect a lying adapter.
Progress counts completed windows, not recall. Abort is cooperative between calls;
bound concurrent access and queue sizes at the session owner.

The engine runs heuristics and UK rules on the original text, premasks heuristic
hits for NER, projects suggestions back, normalises people, fills repeated full
names, reconciles contributors and applies court exclusions. Exact repeats may
change case or horizontal spacing, not line boundaries. Labelled UK identifiers
are format suggestions, not validated identities. No alias or indirect-risk inference.
Only `complete` has `reviewSpans` for review; keep suggestions are not masks.
`evidence` records pre-policy candidates, including suppressed ones. Repeats
inherit the anchor's label with a reduced score, not a calibrated probability.
Legacy source fields follow the historical label map. Intervals are half-open
UTF-16 indices. Treat text, spans and evidence as sensitive; never log them.
Degraded results have a rules-only `partialReview`; failed or unsupported runs
must be retried or reviewed manually. Completion does not certify safe disclosure.

`detectPiiOnDevice` caches its default loader and rejects incomplete runs. Its
`spans` remain classifier-compatible candidates (including standalone postcodes),
not a lossless policy representation. Consume `reviewSpans` for UK suggestions.
Existing reviews retain their recorded detector version.

Both adapters use `detectDocument`. It awaits document-window progress, calls
the injected inference function on premasked text and merges overlapping
200,000-unit windows at source offsets. Coverage then completes token edges,
propagates exact case-insensitive matches across windows, resolves title
references and reapplies court exclusions. Coverage additions inherit the
seed's review disposition. Candidate evidence precedes these additions.

An inference or projection failure calls `onDegraded`. Returning from this
callback retains deterministic suggestions for that window and marks the
whole result degraded. Throwing stops the run. Cancellation, progress errors
and policy errors propagate. Callers must check the degraded flag even when
the review list is empty.
