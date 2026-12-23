# Vendored Rampart inference

Derived from `@nationaldesignstudio/rampart@0.1.3` (npm tarball shasum `9d95f9efb5920ddeb883fdb591b2fd3abb562ab6`), copyright National Design Studio and contributors, under **CC-BY-4.0**. The upstream `LICENSE` is retained.

This server-only subset retains: `heuristics` (structured PII regex/checksums), `validators` (Luhn/SSN validation), `types` (labels/spans), `policy` (heuristic overlap reconciliation), `premask` (offset-preserving masking/projection), and `ner/classifier` (lazy Transformers.js load, token windowing, BIO decoding and offsets). Every retained source module was reviewed. It has no install scripts, telemetry, or network client; only Transformers.js can download configured model artifacts.

Deleted upstream material: chat guard, session placeholders, streaming/browser transform, worker entry, compiled output, examples, benchmarks/evals, and product documentation. Obiter calls the retained lower-level API directly.

The fork defaults to `Obiter/litura-17m`, with `Obiter/litura-32m` as the larger option. Both are pinned to a Litura v3 revision in `src/models.ts`; it never defaults to upstream's model id.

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
- `src/ner/classifier.ts`, `buildTokenIndexOffsets` / `mergeBioTokens`: supports
  WordPiece (`##`), byte-level BPE (`Ġ` / `Ċ` / `ĉ`), and SentencePiece (`▁`)
  subword tokens with case-folded offset projection and zero-gap continuation
  merging, enabling ModernBERT / Ettin ONNX checkpoints alongside MiniLM/BERT.
- Re-vendor check the classifier tests for overlap contributors, full name
  offsets, BPE/SentencePiece subword offsets and false positives at titles and
  organisation suffixes.

## Local divergence for Litura v3

These patches also **must be re-applied on every re-vendor**:

- `src/types.ts`: `MODEL_LABELS` lists the 30 v3 categories. `SSN` and
  `CREDIT_CARD` stay as heuristic-only labels. Upstream's `KEEP_LABELS` and
  `shouldRedact` are gone; `@obiter/redaction-policy` owns that decision.
- `src/ner/bio-decoder.ts`: upstream dropped a label it did not know. A model
  whose config has an unmapped label now fails to load, and an unknown label at
  detection time throws, so a mismatch shows as a failed model rather than as
  missing detections.
- `src/ner/direct-pipeline.ts`: a token's score is the probability that it is
  anything other than ordinary text. v3 spreads its probability over similar
  labels (account number, sort code, reference), so the best single label can
  score below the threshold on a token the model is sure is sensitive. The label
  itself is chosen by summing the label probabilities over the whole detection.
- `src/ner/bio-decoder.ts`, `mergeBioTokens`: one word never splits between
  labels, and neighbouring tokens join when both are date labels or both are
  number or reference labels.
- `src/ner/byte-offsets.ts`: exact offsets for byte-level tokenisers. Matching
  token text against the source lost its place after an accent, curly quote or
  pound sign and shifted the detections that followed. A token sequence that
  does not match the source throws.
- `src/ner/bio-decoder.ts`, `prepareForNer`: all-capitals lines are title-cased
  for every alphabet, not only A to Z.
- `src/ner/span-repair.ts`: v3 has one `PERSON` label in place of given name and
  surname. Whole-word cover, following-surname completion and the corroborated
  name-line rule work on that label.
- `src/ner/classifier.ts`: single and batched windows use the same direct
  classifier, and a batch result with a window missing throws.

The minimum score stays 0.4. On synthetic legal text, 0.35 found nothing more and
flagged slightly more ordinary text; 0.5 and above started to lose detections.

## Formatting / linting

This package is **excluded from the repo-wide Prettier, oxlint, and ESLint passes** (see the root `.prettierignore`, `.oxlintrc.json`, and `eslint.config.mjs`). The vendored source is kept byte-faithful to upstream (except the recorded divergences above) so that future re-vendors produce clean, reviewable diffs against the original tarball — reformatting or repo-policy lint fixes would erase that correspondence for no behavioural gain. The package still typechecks and runs its own tests via its workspace scripts.

