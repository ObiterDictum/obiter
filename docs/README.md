# Obiter Docs

These documents break the original [guide.md](guide.md) into smaller, reusable references for product, engineering, and company planning.

## Documents

- [Rules](../RULES.md): implementation constraints, coding standards, file-size limits, and quality rules
- [PR Rules](../PR.md): how pull requests and change summaries must be written
- [Testing Rules](../TESTING.md): verification expectations before a change is treated as complete
- [Product Thesis](product-thesis.md): why Obiter exists and the legal problems it is solving
- [Current Product Scope](current-product-scope.md): implemented navigation and user-facing names for the current build
- [Phase 0 Foundation](phase-0.md): the shared application shell, auth, matter model, storage, and jobs
- [Platform Modules](platform-modules.md): what each product module does and how the platform fits together
- [Phase 1 Scope](phase-1.md): the first deliverable, core user journey, and demo definition
- [Phase 1 Priorities](phase-1-priorities.md): build order, dependency mapping, and milestone waves
- [Architecture](architecture.md): the recommended system structure and technical stack
- [Data and Compliance](data-and-compliance.md): legal data model, source handling, and external constraints
- [Roadmap](roadmap.md): milestone-by-milestone build order for a solo-founder implementation
- [Product Requirements](prds/README.md): PRDs for major implementation areas
- [Backend Repository Split](backend-repo-split.md): why the API and the case-law code live in the private `ObiterDictum/backend` repository, and what moved
- [Search PRD](prds/search.md): judgment search product target, corpus and acquisition, retrieval and ranking, quality benchmark, and the internal API contract. Implementation lives in `backend`
- [Phase 1 Search](phase-1-atlas.md): legal corpus ingestion, indexing, search, and authority retrieval. The file path still uses the legacy `atlas` name until route/package cleanup is handled separately. The code and the specs it drives live in the private `ObiterDictum/backend` repository.
- [Phase 1 Redact](phase-1-redact.md): PII handling, redaction policy, review workflow, and export rules
- [Phase 1 Verify](phase-1-verify.md): citation resolution, quote checks, proposition checks, and reporting
- [Phase 1 Research](phase-1-research.md): source-bound legal research flow over Search and Verify
- [Verification Evidence](specs/verification-evidence.md): trace and artifact requirements for externally inspectable results
- [Bench Spec](specs/bench/README.md): repeatable evaluation framework for Search, Verify, Research, Redact, and agents
- [Pi Agent Framework](specs/pi-agent-framework.md): minimum inspectability contract for agent runs, tools, traces, and handoff
- [Specs](specs/README.md): module spec folders with implementation, API, schema, and milestone documents
