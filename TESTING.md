# Testing Rules

## Purpose

Use this file to decide what verification is required before considering a change complete.

## Expectations

- Every non-trivial change must be verified.
- Verification should be proportionate to risk.
- Legal-critical paths need stronger verification than cosmetic changes.

## Which tests to keep

Write very few tests. Keep or add one only if it guards against:

- private or hidden text showing
- wrong law
- lost work
- the wrong person getting access
- a security hole
- a main feature breaking

Name the fault each new test catches. If it catches none of these, do not write
it, and an existing one may be removed. One test per fault, at the level where the
fault would happen. Changes still need verifying: run the product or the check
that shows they work.

## Tests Are the Specification

The code has no comments (RULES.md), so the rules worth guarding live in test names.

- Each test name states one rule in plain English, as a line of the spec would: `decodes &amp; last so an encoded entity is never decoded twice`, `a grantee with view access cannot save a source`. Never `works`, `handles X`, `edge case` or a ticket number alone.
- Group a behaviour's rules under a `describe` named for it.
- Before changing a file, read the test names beside it: `grep -n "it(\|test(\|describe(" <file>.test.ts`.
- A test that proves a rule gets a name that says so. A new rule gets a test only if it passes [Which tests to keep](#which-tests-to-keep). A rule nothing can test (performance, an external service) goes in `docs/specs`.

## Minimum Standard

For most changes, do all applicable items:

- run the relevant automated tests
- run linting or typechecking if the area depends on it
- manually exercise the changed behavior
- verify the failure path if the feature is safety- or trust-related

## Before every push

Run `bun run check`. Never push a known failure just to see CI again.

It reads the steps of the `Static checks` and `Build and size budgets` jobs from
`.github/workflows/ci.yml` and runs them, so a step added there runs here too. It
deletes both build outputs first, so a stale build cannot pass, and it carries on
after a failure, so one run names every fault, how to fix it and the bytes spare
under each size limit. It runs no tests: run the ones your change touches.

`bun install` turns on a pre-push hook that runs the same command. The setting
belongs to that worktree alone, and a worktree made from it starts with its own
copy. Git's `extensions.worktreeConfig` is switched on for the clone if it is not
already. An existing `core.hooksPath`, hooks of your own, or a shared `core.bare`
or `core.worktree` are left as they are: the install then says
`Push checks are OFF`, and you run `bun run check` yourself.

The hook checks the commit you have checked out, so it stops a push with
uncommitted or untracked files. It does not repeat a check that already passed on
the same files, and it ignores deletions and commits the remote already has.
Commit, run `bun run check`, then push: the push itself is instant.

A pass covers your branch as it stands. CI tests it merged with `dev`, so update
from `dev` first when the command says the branch is behind. If `dev` itself fails
a check, fix that in its own pull request; `git push --no-verify` is for that
case only, and the pull request says so.

## Size limits

The app will grow, and the limits in `scripts/perf` exist so that it grows
knowingly. Each pull request's `Build and size budgets` job adds a table to the
run summary showing how many bytes it adds to each total, compared with its base
branch.

- If a pull request adds more than 1% to a total (about 32 kB for the web code
  loaded later), its description says what added it and why it is worth it. This
  is a note for the reader, not a failed check.
- Raising a limit needs Karl's approval.
- Do not trim working code just to fit under a limit. Say that the limit is in
  the way and ask.

## Confirm the running code

Before claiming anything about behaviour in a running app, prove each server
is serving the checkout under test. `scripts/verify-provenance.sh` resolves
the filesystem path the web dev server loads modules from (the absolute
paths Vite embeds in served modules), compares it against the checkout the
script is run from, and prints a paste-ready evidence block. Exit is non-zero
when the web server serves a different checkout or its provenance cannot be
determined.

The API is not probed here: it runs from the private
[`backend`](https://github.com/ObiterDictum/backend) repository, which carries
its own copy of the probe. A claim about API behaviour is verified there, or
against the `backend` checkout the API was started from.

When a browser-observed claim depends on an edit being live, pass a literal
marker from that edit with `--expect <marker>`, for example:

```bash
scripts/verify-provenance.sh http://localhost:3000 --expect "unique text from the edit"
```

The marker must occur in the served web module. An absent marker fails and
names stale or cached modules as the likely cause of Vite serving pre-edit
transformed code while the path still matches. Without `--expect`, the script
prints `revision freshness: NOT CHECKED (no expected-marker given)` and proves
only the checkout path, not the revision being served.

A path match proves the server was started from the named checkout, not that
it is running the latest commit. A dev server started before a checkout,
pull, or commit change keeps serving the old code while the path still
matches, so the script labels the checkout HEAD and its dirty state and the
check never replaces a restart: restart the dev server after any checkout
change, then verify.

Prove every server separately. The API and web server can be running from
different checkouts at the same time, and the symptom looks like a product
bug, not a stale server. A page reload is not proof — the server keeps
serving cached transformed modules after the working tree moves underneath
it.

Where agents run in per-task worktrees, start the servers from the current
task's worktree at the start of the task. The previous task's worktree is
stale but plausible: it holds its own copy of the code, so its servers
answer requests and pass health checks while serving the previous change.

If a marker check turns up stale: clear `node_modules/.vite` and restart the
web server. A change in a shared workspace package also needs the API
restarted, and the API's checkout is proven from the `backend` checkout it was
started from.

## Preferred Test Strategy

- add focused tests near the changed behavior
- prefer deterministic tests over broad fragile ones
- test contracts, parsing, state transitions, and critical UI flows
- test behavior through public boundaries, not internals — a pure refactor must not break tests
- do not add shallow tests that only exercise implementation trivia
- do not add tests that cannot fail meaningfully: no tautologies, no asserting constants, no snapshot dumps that mirror implementation
- do not mock the behavior being tested; mock only external boundaries (network, storage, email, clocks, filesystem)
- one test that would have caught a real bug beats ten that would not; bug fixes add or update the test that would have caught the bug

## High-Risk Areas

Use extra care for:

- auth and session handling
- document versioning and sync
- redaction behavior
- verification logic
- storage and deletion behavior
- audit logging

For these areas, verify:

- happy path
- failure path
- permission or boundary behavior where relevant
- no silent data loss

## Reporting Test Results

When summarizing work:

- state exactly what was run
- state any manual flows exercised
- state what could not be tested
- do not imply coverage that does not exist
- attach visual or artifact evidence through the private evidence workflow in
  [PR.md](PR.md); link the private evidence repository rather than embedding a
  public media URL
- treat a failed or unverifiable private evidence push as a blocked upload, not
  as a reason to use this repository or any public branch as a fallback

## Real-corpus relevance

`bun run benchmark:search-corpus` and `bun run benchmark:legislation-corpus`
measure `POST /api/search/fetch` against the product corpus. Both live in the
private [`backend`](https://github.com/ObiterDictum/backend) repository now,
which documents when to run them, the readiness gate they refuse to measure
without, and how to re-verify the expectations when the document count moves.

## Local CI mirror

`scripts/ci-local.sh` runs the same public gates as
`.github/workflows/ci.yml`: `bun run check`, then the browser specs and the test
suite. The API, the migrations, the search benchmark, the runtime integration
and the web end-to-end suite are not part of it: they need the private
[`backend`](https://github.com/ObiterDictum/backend) repository, whose own
mirror covers them and which is the one place the whole stack runs.

Matching gates is not matching environments: the mirror failed closed without
fontconfig and Liberation faces from 28 August while the pipeline installed
neither until 2 September (#143), so a green mirror never proved CI would
pass. Aligned now; do not assume they stay aligned.

## End-to-end (Playwright)

The specs live in `apps/web/e2e`, one file per journey or editor behaviour
(sign-in, matters, uploads, the Word editor's footnotes, tables, clipboard,
selection, tracked changes and so on). Add new specs and helpers there, beside
the existing ones, never in the API checkout. A UI change that alters what a
spec looks for updates the spec in the same PR, and says in the PR whether the
suite was run.

Every editor-chrome interaction — ribbon tabs, ribbon and File-menu commands,
Save/Undo/Redo, refusals, the paragraph style control — goes through a named
helper in `apps/web/e2e/editor-chrome.ts`. That file is the only place that
knows which tab, ribbon-group menu or dialog hosts a command, so reshaping the
chrome edits it and leaves the specs alone. `eslint.config.mjs` refuses `getByRole('menu'…)`,
`getByRole('menuitem'…)` and `getByRole('tablist'…)` queries in specs;
non-editor surfaces (the account menu, redaction review) keep their own.

The suite runs from a `backend` checkout, whose root Playwright config starts
the API, the renderer and the web dev server together and executes
`obiter/apps/web/e2e`. Postgres and Meilisearch must already be running there.

Journeys mark their test account's email verified with `psql -d <run database>`.
`psql` takes the server from the standard `PGHOST`, `PGPORT`, `PGUSER` and
`PGPASSWORD` variables, so a local run sets those for its Postgres. Without
them, the helper falls back to `docker exec obiter-postgres psql`, which is
what CI uses.

`apps/web/playwright.config.ts` stays here as the web half of that config: it
starts the renderer and the web dev server and expects an API already running
at the `OBITER_API_ORIGIN` its lane resolves, so a web change can be exercised
against a separately started API without starting one from this repository.

Fixture: `data/evals/redact/demo-fixture.docx` (synthetic, fictional names —
no new binary added).

The full suite runs in `backend` CI, where the API it needs exists, rather
than in this repository's `scripts/ci-local.sh` or CI. This repository's CI
and local mirror run the judgment licence-notice spec in WebKit and the
anchored sign-in cases in Chromium. The focused config starts the web app
with a synthetic API, so it does not need the full end-to-end stack. To run
both projects locally:

```sh
bun --bun playwright install --with-deps chromium webkit
bun --bun playwright test --config apps/web/playwright.judgment-notices.config.ts
```

## Host prerequisites (found the hard way):

- **Playwright Chromium must be installed** to run the `services/redaction-renderer`
  suite: `bun --bun playwright install chromium`. The worker launches the real
  browser its renderer ships against, and Playwright fetches browsers on demand
  rather than during `bun install`. CI installs it before the test step;
  `scripts/ci-local.sh` runs the same install.

- **Meilisearch** is only needed for API and end-to-end work, which runs from
  `backend`. There it must be running at `http://127.0.0.1:7700` with
  `MEILI_MASTER_KEY=obiter-local-dev-key`, matching the version pinned in that
  repository's `ci.yml` (`getmeili/meilisearch:v1.53.1`). Start it with
  `docker run -d --name meili -p 7700:7700 -e MEILI_MASTER_KEY=obiter-local-dev-key -e MEILI_NO_ANALYTICS=true getmeili/meilisearch:v1.53.1`
  or `docker start meili` if you already have a stopped container.
- **fontconfig and fonts-liberation must be installed.** Without them the PDF
  glyph cover tests in `services/redaction-renderer` fail by fractions of a point, because
  `pdf.js` substitutes a system font when rendering base-14 fonts and the
  redaction cover geometry is measured against rendered ink. This is worth
  stating explicitly: the failure looks like a code regression and is not.
  Install with `sudo apt-get install fontconfig fonts-liberation`, then
  `sudo fc-cache -f`. CI pins `FONTCONFIG_FILE` to
  `.github/fontconfig-liberation.conf` so pdf.js `local()` aliases cannot
  pick DejaVu/Nimbus/Ubuntu instead of Liberation, rebuilds that cache, and
  fails closed if `fc-list` still shows no Liberation faces.
  `scripts/ci-local.sh` exports the same `FONTCONFIG_FILE` and cache dir before
  rebuilding, then fails closed the same way.
