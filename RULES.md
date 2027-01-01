# Obiter Rules

Mandatory unless a documented architectural decision explicitly overrides them.

Only load [PR.md](PR.md) when writing a PR summary. Only load [TESTING.md](TESTING.md) when deciding verification.

## Product

- Desktop is the primary workspace; web mirrors the same product model and shared code.
- Security is a first-order requirement, not a later pass. Offline desktop is real scope.
- Legal work uses immutable versions, never silent overwrites. Verify is conservative: surface uncertainty.
- Never silently learn from client matter data.

## React

- TanStack Start + Router + Query. Server state in Query, route state in Router, local UI state only where needed.
- No `useEffect` for data fetching, derived state, or prop-to-state sync. Allowed only for unavoidable external sync (browser APIs, subscriptions, timers, Electron bridges, cleanup) with the reason documented.
- Prefer derived values, route loaders, query hooks, event handlers over lifecycle code. Skip `useMemo`/`useCallback` without a profiling or referential-contract reason.

## Code

- Explicit, typed, traceable TypeScript (Python only where justified, e.g. redaction workers). No `any`, unsafe casts, or non-null assertions without a documented reason next to the code.
- Share contracts via `packages/contracts`; never duplicate shapes. Any UI or client calling a new or changed API endpoint imports its request and response types from `packages/contracts` rather than hand-writing local response interfaces. Small composable modules over framework-heavy abstractions.
- Side effects live at boundaries (API handlers, workers, bridges, storage adapters). Pure domain logic stays testable without booting the app. Validate untrusted input at the boundary with shared schemas.
- Discriminated unions for state machines and statuses; exhaustively handle branches. Unknown legal-critical states fail loudly — no silent fallbacks, no swallowed errors, no broad `try/catch` that continues in an uncertain state.
- Names describe real behavior. No hidden magic, implicit globals, metaprogramming, or production mocks/fake data outside clearly named demo or test modules.
- No speculative abstractions: no interface with one implementation, no factory for one product, no config for a value that never changes. No scaffolding "for later" — later can scaffold for itself.
- Reuse before you write: check for an existing helper, util, or pattern a few files over before creating a new one. Then prefer stdlib and platform features, then existing dependencies — never a new dependency for what a few lines can do.
- Fewest files possible, shortest working diff. Deletion over addition, boring over clever.
- Fewest lines that stay readable: no verbose ceremony, no wrapper around a wrapper, no comments. Brevity never beats clarity — if shorter is harder to trace, keep the longer version.
- Authentication must always use a real server-side session and `GET /api/me`. No development auto-login, synthetic sessions, default credentials, or client-side auth bypasses. Fixtures must not provide runtime auth context; test fixtures may remain clearly isolated.
- No comments in code. The only exceptions: a URL to an upstream issue, RFC or spec that explains a workaround; licence headers; a legal or regulatory constraint prefixed `Legal:`; the `SAFETY:` justifications oxlint requires; tool directives. A rule that guards against serious harm is a test whose name states it (see TESTING.md). `bun scripts/lint/check-comments.mjs` enforces this.

## Architecture

- Follow roadmap milestone order. Build only the foundation the active milestone needs.
- `apps/web` and `apps/desktop` stay thin; shared screens live in `packages/app-shell`. `packages/ui` is presentation-only (no auth, storage, verification, network).
- Domain functions sit behind API handlers, not inside route files. Renderer code never touches Node, filesystem, or secrets directly — use preload/main bridges.
- Jobs are idempotent by stable ids and safe to retry. New dependencies need a concrete reason; no second framework for a solved concern without a documented decision.

## File sizes

- Source: target under 300 lines, hard ceiling 500 unless documented. Split before hard to scan.
- Docs: target under 200 lines, ceiling 400 unless top-level and unsplittable. Split by module, milestone, or concern.

## UI

- Build shared UI once, reuse across web and desktop. Clarity and evidence visibility over flash. Use British English in product copy (`organisation`, `finalise`, `licence` noun / `license` verb, `pseudonymise`, `anonymise`).
- Loading states explain what is happening. Large result sets render incrementally. Keyboard flow, focus behavior, and contrast are required. Never hide legal state behind hover-only or animation-only interaction.

## Data and security

- Client matter data is sensitive by default. EU hosting, encrypted transport, server-side access checks (UI hiding is not authorization). Never leak across organisations.
- No raw document contents, secrets, tokens, or private keys in logs. Object keys contain no client/matter names, filenames, or legal text.
- Soft delete by default. Multi-record writes for immutable versions, sync conflicts, and audit logs are transactional. Auth, matter, document, and output access are auditable. Append-only ledger tables (`BEFORE UPDATE OR DELETE` triggers) store immutable text identifiers without cascading `ON DELETE SET NULL` foreign keys; new database tables and functions revoke privileges from `public` and staff roles unless explicitly staff-owned.
- Hosted vs local-desktop redaction stays visibly distinct. External AI/model calls touching matter data appear in product state and audit logs. No real client documents in fixtures, demos, or tests without explicit approval.

## Docs

- Update docs when scope, sequencing, architecture, or behavior changes materially. Spec deviations get fixed or explicitly marked.
- One canonical location per rule; do not duplicate guidance across files. `AGENTS.md` stays a linker, not a rule body.

## PRs and tests

- PR summaries: what changed, why, implementation notes, exact tests run, risks and follow-ups. Engineer-to-engineer tone, no filler. Details in [PR.md](PR.md).
- This repository is public. PR titles and descriptions, commit messages, review comments and issues never mention private repositories: not their names, PRs, branches, file paths, stages or plans. Describe server-side work as "the API" or "a later change", and add no new references to private repositories in docs. The single exception is the private evidence repository: links produced by `scripts/pr-evidence.sh` point into it by design, as described in [PR.md](PR.md).
- PR evidence never goes in this public repository or its branches. Use the private evidence workflow in [PR.md](PR.md); public PR text may link evidence in the private `ObiterDictum/pr-evidence` repository, never a public evidence media URL.
- Work only in your own worktree or clone. Never check out, reset, stash or commit in a checkout you did not create.
- Verify proportionate to risk; legal-critical paths need happy path plus failure path. Add very few tests: see [Which tests to keep](TESTING.md#which-tests-to-keep). Before every push, run `bun run check` (types, lint, dead code, formatting, both builds and their size limits) and targeted tests, and report exact observed pass/fail counts rather than unverified claims. Details in [TESTING.md](TESTING.md).

## Quality bar

- No placeholder architecture, fake implementations, or silent fallbacks in production code.
- No schema drift between docs, contracts, migrations, and handlers. No duplicated state machines across platforms.
- No avoidable races around versions, sync, outputs, or audit logs. No later-milestone work before the current milestone is stable.
- No merges that leave the repo materially less understandable.
