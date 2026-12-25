# Dead code detection baseline

The first report excerpt below contains 12 candidates after removing the findings
for the relocated corpus programme. It lists one unused development dependency,
eight unused exports and three unused exported types.

Run `bun run deadcode` from the repository root. CI fails when Knip
reports a finding outside the configured exemptions.

Knip reads workspace manifests and keeps their public entry points, including
subpath exports. The Electron Vite plugin discovers the main, preload and
renderer entries. The web workspace lists the file-based routes directly so
detection works before the route tree is generated. The PDF worker is an asset
resolved from `pdfjs-dist` through `new URL(..., import.meta.url)`.

The Playwright entry globs cover the suites and the two runners configured by
Playwright without loading the configuration's runtime port checks. The e2e
suite uses `psql` from the environment and imports `unpdf` inside a Bun child
process. Tailwind is imported from CSS. The duplicate export exemption preserves
the two named response schemas exposed through the contracts entry point.

## Findings awaiting a human decision

Knip's `ignoreIssues` matches a file and issue type. Review new exports in
these files when they match the exempted issue type, and remove the exemption
once the retained exports have been resolved. The reasons come from the
[layer 2 review](https://github.com/ObiterDictum/obiter/pull/564). The
[layer 3 dependency review](https://github.com/ObiterDictum/obiter/pull/565)
left no dependency findings in the layer 4 report.

| Finding                   | File                                           | Reason                          | Status        |
| ------------------------- | ---------------------------------------------- | ------------------------------- | ------------- |
| `hasDarwinWindowControls` | `packages/app-shell/src/lib/desktop-bridge.ts` | Mac desktop support is planned. | Kept: planned |

## Shared-package entry exports

The shared package workspaces enable `includeEntryExports` and
`includeSubpathExports` so Knip reports an exported symbol or subpath that no
workspace in this repository imports. The findings below are retained because a
workspace outside this repository consumes the package entry, because a
JavaScript subpath needs its adjacent declaration file, or because an open
consumer change imports the symbol. Each retained entry has a reason; remove the
`ignoreIssues` entry when the last consumer stops importing it. The `packages/config`
subpath exemption covers the package root entry itself.

| File                                                   | Findings                                                                                                                                                                                                                                                                                             | Reason                                                                            | Status   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------- |
| `packages/config/src/env-keys.d.mts`                   | `duplicateEnvKeyMessage`, `collectEnvKeys`, `assertNoDuplicateEnvKeys`                                                                                                                                                                                                                               | TypeScript declaration file for the JavaScript module subpath entry.              | Retained |
| `packages/config/src/index.ts`                         | `loadLocalEnvFile`                                                                                                                                                                                                                                                                                   | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/config/src/local-env.d.mts`                  | `resolveLocalEnvFile`, `parseLocalEnvFile`, `loadLocalEnvFile`                                                                                                                                                                                                                                       | TypeScript declaration file for the JavaScript module subpath entry.              | Retained |
| `packages/contracts/src/account.ts`                    | `deleteAccountInputSchema`                                                                                                                                                                                                                                                                           | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/agent-api.ts`                  | `agentApprovalDecisionResponseSchema`, `AgentSessionCreateRequest`, `AgentSessionTurnRequest`                                                                                                                                                                                                        | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/agent-connections.ts`          | `AGENT_CONNECTION_LISTED_MODEL_LIMIT`                                                                                                                                                                                                                                                                | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/agent-diagram.ts`              | `AgentDiagramNodeStatus`, `AgentDiagramEdgeRelation`                                                                                                                                                                                                                                                 | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/agent-legacy-run.ts`           | `AgentModelIdentity`, `AgentEvidence`, `AgentAnswer`, `AgentStep`, `AgentToolCall`                                                                                                                                                                                                                   | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/agent-session-run.ts`          | `agentSessionToolCallSchema`                                                                                                                                                                                                                                                                         | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/agent-settings.ts`             | `AgentModelChoice`                                                                                                                                                                                                                                                                                   | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/api-error.ts`                  | `ApiErrorResponse`                                                                                                                                                                                                                                                                                   | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/audit.ts`                      | `AuditExportManifestEntry`                                                                                                                                                                                                                                                                           | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/authority-map.ts`              | `AuthorityMapExploreStats`                                                                                                                                                                                                                                                                           | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/document-compare.ts`           | `DOCUMENT_COMPARISON_PREVIEW_MAX_LENGTH`, `documentCompareQuerySchema`                                                                                                                                                                                                                               | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/entitlements.ts`               | `memberModulePermissionsResponseSchema`, `ModuleInstallSource`, `DefaultMemberAccess`, `UserLicenseCategory`, `UserLicenseStatus`, `ModuleCapabilities`                                                                                                                                              | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/error-reports.ts`              | `errorReportBatchSchema`                                                                                                                                                                                                                                                                             | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/ethical-walls.ts`              | `ConflictCheckResponse`                                                                                                                                                                                                                                                                              | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/feedback.ts`                   | `FeedbackRequest`                                                                                                                                                                                                                                                                                    | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/index.ts`                      | `matterShareCreateRequestSchema`, `matterShareUpdateRequestSchema`, `redactionReturnRequestSchema`, `redactionSaveToMatterRequestSchema`, `createCanonicalCasePath`, `judgmentPaginationSchema`, `MatterAccessDecision`, `DocumentStatus`, `RecentlyOpenedDocument`, `DocumentVersionRestoreRequest` | Consumed by a workspace outside this repository or an open consumer change.       | Retained |
| `packages/contracts/src/legal-search.ts`               | `judgmentPaginationSchema`                                                                                                                                                                                                                                                                           | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/legislation-act-text-query.ts` | `LegislationActTextQuery`                                                                                                                                                                                                                                                                            | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/legislation-paths.ts`          | `isSupportedLegislationActType`                                                                                                                                                                                                                                                                      | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/legislation-reader.ts`         | `LegislationActTextPage`                                                                                                                                                                                                                                                                             | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/legislation-search-hit.ts`     | `LegislationActSummary`                                                                                                                                                                                                                                                                              | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/matter-tools.ts`               | `MatterTimeTrailResponse`, `ExportPackDocumentEntry`, `ExportPackRedactionEntry`, `ExportPackVerificationEntry`                                                                                                                                                                                      | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/matter.ts`                     | `MatterOwnershipTransfer`                                                                                                                                                                                                                                                                            | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/organisation.ts`               | `organisationInviteAccountExistsInputSchema`, `updateOrganisationMemberRoleInputSchema`, `OrganisationPlan`                                                                                                                                                                                          | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/playbooks.ts`                  | `CreatePlaybookRule`                                                                                                                                                                                                                                                                                 | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/saved-sources.ts`              | `SavedMatterSourceCreateRequest`                                                                                                                                                                                                                                                                     | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/tabular-review.ts`             | `TabularCellStatus`                                                                                                                                                                                                                                                                                  | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/contracts/src/verification.ts`               | `verificationFindingDismissRequestSchema`, `verificationListDefaultLimit`, `verificationListMaxLimit`, `verificationFindingsDefaultLimit`, `verificationFindingsMaxLimit`, `VerificationEvidenceResponse`, `VerificationEvidenceSource`                                                              | Consumed by a workspace outside this repository through the package entry.        | Retained |
| `packages/litura-inference/src/index.ts`               | `detectHeuristics`, `LITURA_17M_MODEL_ID`, `LITURA_17M_MODEL_REVISION`, `REDACTION_MODEL_LIST`, `detectPiiOnDevice`, `premask`, `projectMaskedSpan`, `detectNer`, `loadNerClassifier`, `NER_DEFAULT_CHUNK_TOKENS`, `NER_TOKEN_BUDGET`, `NER_TOKEN_OVERLAP`, `TokenClassifier`, `Span`                | Consumed by a workspace outside this repository or an open consumer change.       | Retained |
| `packages/litura-inference/src/ner/classifier.ts`      | `NER_TOKEN_BUDGET`                                                                                                                                                                                                                                                                                   | Re-exported by the package entry consumed by a workspace outside this repository. | Retained |
| `packages/config/package.json` (`subpaths`)            | `.`                                                                                                                                                                                                                                                                                                  | Root package entry consumed by a workspace outside this repository.               | Retained |

## First report excerpt

```text
Unused devDependencies (1)
simple-icons  package.json:42:6
Unused exports (8)
useCreateAgentRun                 function  packages/app-shell/src/agent-runs.ts:87:17
clearStoredDocumentDraftsForUser            packages/app-shell/src/document-draft-store.ts:29:3
suspendDocumentDraftWrites                  packages/app-shell/src/document-draft-store.ts:36:3
pictureSizeInCentimetres          function  packages/app-shell/src/document-picture-resize.ts:36:17
pictureChanged                    function  packages/app-shell/src/document-picture-resize.ts:155:17
hasDarwinWindowControls           function  packages/app-shell/src/lib/desktop-bridge.ts:33:17
DOCUMENT_EDIT_TEXT_MAX_LENGTH               packages/contracts/src/document-edit-format.ts:146:41
isPopulatedObjectExpression       function  tools/oxlint/anti-slop/shared/dictionary-types.ts:467:17
Unused exported types (1)
FeatureKey                      type  packages/app-shell/src/views/staff-chart-data.ts:28:13
```
