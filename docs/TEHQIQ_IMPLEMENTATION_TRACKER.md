# TehqIQ Implementation Tracker

This tracker records remediation work verified against the live repository. Status files and earlier audit documents are not treated as implementation evidence.

## Status vocabulary

- `PASS`: the prompt acceptance criteria were met and required checks were run.
- `FAIL`: the prompt was executed but one or more acceptance criteria were not met.
- `BLOCKED`: the prompt could not be completed because a prerequisite or external dependency was unavailable.
- `NOT STARTED`: the prompt has not been executed.

## Prompt execution log

| Prompt ID | Status | Checkpoint | Files changed | Migrations | Tests and verification | Blockers / notes |
| --- | --- | --- | --- | --- | --- | --- |
| TQ-VSC-000 | PASS | Baseline source checkpoint: `6dc9a38`; documentation changes are the working-tree delta for this prompt | `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | None. Documentation-only change; no runtime schema or stored-project change. | `npm run lint`: PASS (`tsc --noEmit`). `npm test`: FAIL at baseline—16/20 files passed, 130/131 executed tests passed; one Crossref network-sensitive assertion failed and three suites failed during import because Vite could not resolve Firebase subpaths. `npm run build`: PASS; Vite transformed 1,986 modules and esbuild produced `dist/server.cjs`. | Baseline test suite is not green. Build warns that Node `crypto` is externalized for the browser and that the main JS chunk is larger than 500 kB. See the current implementation register for source-derived risks. No product behavior was changed. |
| TQ-VSC-001 | PASS | Built on TQ-VSC-000 baseline; working-tree checkpoint pending commit | `src/tests/helpers/scientificIntegrityInvariants.ts`; `src/tests/scientificIntegrityInvariants.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md` | None. Test-only utility and fixture additions; no production schema, API, or persisted-data change. | `npm run lint`: PASS. `npx vitest run src/tests/scientificIntegrityInvariants.test.ts`: PASS, 13/13. `npm test`: baseline remains FAIL—17/21 files passed, 143/144 executed tests passed; the same Crossref assertion and three Firebase import failures remain. `npm run build`: PASS. | Harness exposes malformed/placeholder DOI, ungrounded source/outlet verification, ungrounded empirical numbers, automatic approval, demo contamination of real submission readiness, and AI self-approval. It deliberately does not claim that local DOI syntax proves registry existence. No later prompt was executed. |
| TQ-VSC-002 | PASS | Built on TQ-VSC-001 working tree; checkpoint pending commit | `src/lib/q1ManuscriptEngine.ts`; `src/lib/manuscriptTone.ts`; `src/components/views/WritingStudioView.tsx`; `src/tests/manuscriptEngineDomainIsolation.test.ts`; `src/tests/phase0.test.ts`; `src/tests/phase6.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | None. Existing stored projects and sections remain readable; no schema or persisted-data transformation. Calls that attempt legacy generation for non-demo projects now fail closed with `DemoManuscriptEngineAccessError`. | `npm run lint`: PASS. Focused Vitest command: PASS, 22/22. `npm test`: baseline remains FAIL—17/21 files passed, 148/149 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. | No production component imports the legacy engine. Retained demo generation requires `isDemoProject === true` and outputs `isDemo/isSynthetic` sections. AI/server error paths were audited and no q1 fallback call exists. TQ-VSC-003 and later were not executed. |
| TQ-VSC-003 | PASS | Built on TQ-VSC-002 working tree; checkpoint pending commit | `src/types.ts`; `src/lib/methodologyWorkspace.ts`; `src/components/views/ProtocolBuilderView.tsx`; `src/App.tsx`; `server.ts`; `src/tests/methodologyWorkspace.test.tsx`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Backward-compatible optional `methodologyWorkspace`; old projects hydrate to blank Draft fields at read/render time. No persisted data rewrite. | `npm run lint`: PASS. Focused methodology Vitest: PASS, 8/8. `npm test`: baseline remains FAIL—18/22 files passed, 156/157 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. | Removed all fixed crossover/washout/power/sample defaults from Protocol Builder. Supports researcher entry, label-only text protocol extraction as Needs Review, and structured AI Suggested proposals with attributable human approval. TQ-VSC-004 and later were not executed. |
| TQ-VSC-004 | PASS | Built on TQ-VSC-003 working tree; checkpoint pending commit | `src/lib/writingEvidence.ts`; `src/components/views/WritingStudioView.tsx`; `src/tests/writingEvidenceIntegrity.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | None. Uses existing source, evidence, claim, and analysis fields; no stored-data migration. Older records lacking provenance or exact manuscript approval remain visible elsewhere but are intentionally not insertable. | `npm run lint`: PASS. Focused Vitest: PASS, 25/25. `npm test`: baseline remains FAIL—19/23 files passed, 164/165 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. | Literature requires researcher-reviewed passage/claim evidence plus verified source provenance. Statistics require exact `Approved for Manuscript`. Both are revalidated at insertion time; empty/invalid state cannot generate fallback science. TQ-VSC-005 and later were not executed. |
| TQ-VSC-005 | PASS | Built on TQ-VSC-004 working tree; checkpoint pending commit | `src/lib/aiValidationService.ts`; `src/lib/numericEvidence.ts`; `src/components/views/DataLabView.tsx`; `src/tests/numericGrounding.test.ts`; `src/tests/numericEvidence.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No destructive migration. `numericEvidenceRecords` remains optional for old projects; old/dangling records fail closed until traceable evidence is generated. New completed Data Lab runs persist deterministic evidence records alongside output state. | `npm run lint`: PASS. Focused Vitest: PASS, 28/28. `npm test`: baseline remains FAIL—20/24 files passed, 168/169 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. `git diff --check`: PASS. | The existing `src/types.ts` contract already contained every required `NumericEvidence` field and was reused unchanged by this prompt. Removed numeric value/range allowances. Empirical values require traceable Verified evidence. TQ-VSC-006 and later were not executed. |
| TQ-VSC-006 | PASS | Built on committed TQ-VSC-005 checkpoint `de96307`; working-tree checkpoint pending commit | `src/types.ts`; `src/lib/analysisLifecycle.ts`; `src/lib/aiValidationService.ts`; `src/lib/writingEvidence.ts`; `src/lib/complianceEngine.ts`; `src/lib/exportUtils.ts`; `src/lib/statsEngine.ts`; `src/components/views/DataLabView.tsx`; `src/components/ApprovalModal.tsx`; `server.ts`; `src/tests/lifecycle.test.ts`; `src/tests/numericGrounding.test.ts`; `src/tests/phase6.test.ts`; `src/tests/writingEvidenceIntegrity.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Backward-compatible optional approval/state-history fields. Legacy `isApproved` flags and unaudited approval states remain readable but fail closed for manuscript use. No stored-data rewrite. | `npm run lint`: PASS. Focused Vitest: PASS, 57/57. `npm test`: baseline remains FAIL—20/24 files passed, 171/172 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. `git diff --check`: PASS. | Completed/QC alone never unlock Results. Approval requires ordered lifecycle plus authenticated human actor, timestamp, rationale, matching output ID, dataset hash, and plan ID. Figures/tables share the gate. TQ-VSC-007 and later were not executed. |
| TQ-VSC-007 | PASS | Built on the uncommitted TQ-VSC-006 working tree | `src/types.ts`; `src/lib/aiValidationService.ts`; `src/lib/complianceEngine.ts`; `src/lib/exportUtils.ts`; `src/components/views/AiLedgerView.tsx`; `src/components/views/WritingStudioView.tsx`; `src/components/views/PeerReviewView.tsx`; `src/components/views/ProtocolBuilderView.tsx`; `src/components/views/ResearchCanvasView.tsx`; `src/tests/aiLedgerIntegrity.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Added optional `aiLedgerIntegrity`; old projects hydrate behaviorally to Unknown without rewriting. Empty legacy ledgers no longer imply no AI use. | `npm run lint`: PASS. Focused Vitest: PASS, 20/20. `npm test`: baseline remains FAIL—21/25 files passed, 176/177 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. `git diff --check`: PASS. | Unknown/incomplete history is disclosed explicitly. Four direct server SDK paths and five client call sites are recorded for later gateway centralization. TQ-VSC-008 and later were not executed. |
| TQ-VSC-008 | PASS | Built on the uncommitted TQ-VSC-006/007 working tree | `src/data/baselineOutlets.ts`; `src/types.ts`; `src/lib/complianceEngine.ts`; `src/lib/exportUtils.ts`; `src/components/JournalSelectorDropdown.tsx`; `src/components/views/JournalFinderView.tsx`; `src/components/views/DashboardView.tsx`; `src/tests/baselineOutlets.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Added optional identity provenance fields and `Unverified` OA state. Legacy selected outlets remain readable, but unverified/spoofed outlets cannot drive compliance. No stored-data rewrite. | `npm run lint`: PASS. Focused Vitest: PASS, 33/33. `npm test`: baseline remains FAIL—21/25 files passed, 177/178 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. `git diff --check`: PASS. | Static seeds expose verified identity only; unsourced requirements/claims are discarded. Arbitrary factory input becomes user-added Unverified, live identity requires provider raw-record provenance, and no Q1/human confirmation is auto-set. TQ-VSC-009 and later were not executed. |
| TQ-VSC-009 | PASS | Built on the uncommitted TQ-VSC-006–008 working tree | `src/types.ts`; `src/lib/outletMetrics.ts`; `src/data/baselineOutlets.ts`; `src/components/views/ExportCentreView.tsx`; `src/tests/outletMetrics.test.ts`; `src/tests/baselineOutlets.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Replaced the typed global metric object with optional metric-record arrays. Legacy runtime objects remain readable but normalize to no verified records; no destructive rewrite. | `npm run lint`: PASS. Focused Vitest: PASS, 39/39. `npm test`: baseline remains FAIL—22/26 files passed, 183/184 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS. `git diff --check`: PASS. | Every authoritative metric is provider/year/category/source/retrieval specific. Multiple quartiles are supported; missing/legacy metrics show Not Verified; third parties cannot masquerade as JCR/Scopus. TQ-VSC-010 and later were not executed. |
| TQ-VSC-010 | PASS | Built on the uncommitted TQ-VSC-006–009 working tree | `src/types.ts`; `src/lib/outletRequirements.ts`; `src/data/baselineOutlets.ts`; `src/lib/complianceEngine.ts`; `src/components/views/ExportCentreView.tsx`; `src/tests/outletRequirements.test.ts`; `src/tests/baselineOutlets.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Replaced the narrow requirement shape with backward-compatible versioned field records. Legacy arrays normalize known field aliases to Unverified; absent records display Unavailable. No destructive stored-data rewrite. | `npm run lint`: PASS. Focused Vitest: PASS, 33/33. `npm test`: baseline remains FAIL—23/27 files passed, 193/194 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS, 1,992 modules. `git diff --check`: PASS. | All 18 required fields render an exact review state. Only valid field-level Verified records drive outlet compliance; outlet identity URLs and legacy top-level values are not substituted. TQ-VSC-011 and later were not executed. |
| TQ-VSC-011 | PASS | Built on the uncommitted TQ-VSC-006–010 working tree | `.env.example`; `src/lib/firebaseConfig.ts`; `src/lib/firebase.ts`; `src/context/AuthContext.tsx`; `src/components/AuthModal.tsx`; `src/lib/projectService.ts`; `src/lib/storageService.ts`; `src/tests/firebaseConfiguration.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No stored-data migration. Deployments must provide six validated `VITE_FIREBASE_*` public client variables; missing/invalid values now enter an explicit Not Configured state instead of using a built-in project. | `npm run lint`: PASS. Focused Vitest: PASS, 17/17. `npm test`: baseline remains FAIL—24/28 files passed, 198/199 executed tests passed; same Crossref assertion and three Firebase import failures. `npm run build`: PASS, 1,993 modules. `git diff --check`: PASS. | Removed hard-coded Firebase project configuration and fallback initialization. No Admin SDK/service-account/private-key variable enters client configuration. TQ-VSC-012 and later were not executed. |
| TQ-VSC-012 | PASS | Built on the uncommitted TQ-VSC-006–011 working tree | `firestore.rules`; `firebase.json`; `package.json`; `package-lock.json`; `src/tests/firebaseSecurityRules.test.ts`; `src/tests/firestoreRules.emulator.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No document rewrite. Existing owner records remain directly readable by `ownerUid`; owner updates can repair a missing owner-membership entry. New project creation requires the owner to be mapped as Owner. | `npm run lint`: PASS. Static focused Vitest: PASS, 16/16. Firestore Emulator: PASS, 7/7. `npm test`: 26/29 files passed, 216/218 executed tests passed, 7 emulator-only tests skipped outside emulator; Crossref and localStorage-environment failures remain. `npm run build`: PASS, 1,993 modules. `git diff --check`: PASS. | Private profiles are owner-only; project reads require membership; Viewer writes and Co-author membership/ownership changes are denied; owner/member integrity and cross-project isolation are enforced; version snapshots are immutable. TQ-VSC-013 and later were not executed. |
| TQ-VSC-013 | PASS | Committed TQ-VSC-012 checkpoint `2364ab2`; working-tree checkpoint pending commit | `.env.example`; `package.json`; `package-lock.json`; `server.ts`; `firestore.rules`; `src/types.ts`; `src/server/trustedAudit.ts`; `src/lib/projectService.ts`; `src/tests/trustedAudit.test.ts`; `src/tests/firebaseSecurityRules.test.ts`; `src/tests/firebaseConfiguration.test.ts`; `src/tests/firestoreRules.emulator.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Expanded audit records with optional legacy aliases. Existing client-created records remain readable but fail `isTrustedAuditEvent`; no destructive rewrite. | `npm run lint`: PASS. Focused Vitest: PASS, 23/23. Firestore Emulator: PASS, 8/8. `npm test`: 27/30 files passed, 223/225 executed tests passed, 8 emulator-only tests skipped; Crossref and localStorage-environment failures remain. `npm run build`: PASS, 1,993 modules. `git diff --check`: PASS. | Client create/update/delete on audit events is denied for every role. Trusted append requires verified Firebase actor, membership/RBAC, action/entity validation, existing entity, server-derived snapshots/timestamp, rationale and evidence IDs. TQ-VSC-014 and later were not executed. |
| TQ-VSC-014 | PASS | Built on committed TQ-VSC-013 checkpoint `3c10717`; working-tree checkpoint pending commit | `src/lib/storageService.ts`; `src/tests/storagePersistence.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Extended newly created file metadata with project, SHA-256, persistence, and provenance fields. No existing records are rewritten; legacy metadata remains readable. Failed attempts create no metadata record. | `npm run lint`: PASS. Focused storage Vitest: PASS, 5/5. Combined focused/regression Vitest: 2/3 files and 13/14 tests passed; only the pre-existing jsdom localStorage failure remains. `npm test`: 28/30 executed files passed, 228/230 executed tests passed, 1 file/8 emulator tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,993 modules. `git diff --check`: PASS. | Object URLs are never returned by the research upload path. Only a completed Cloud Storage upload plus download-reference resolution and Firestore metadata write returns success; partial uploads are cleanup-attempted and all failures throw an explicit Local / Unpersisted error. TQ-VSC-015 and later were not executed. |
| TQ-VSC-015 | PASS | Built on committed TQ-VSC-014 checkpoint `aabd971`; working-tree checkpoint pending commit | `storage.rules`; `firebase.json`; `package.json`; `src/tests/storageRules.emulator.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No stored-object or Firestore document migration. Existing objects become private and may require policy-compliant metadata before overwrite. Locked objects cannot be changed or deleted through client rules. | `npm run lint`: PASS. Firestore + Storage Emulator: PASS, 8/8. `npm test`: 28/30 executed files passed, 228/230 executed tests passed, with 2 emulator-only files/16 tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,993 modules. `git diff --check`: PASS. | Authenticated project membership is required to read. Only designated writer roles can create/update, only owners can delete, paths/metadata are project-bound, overwrites cannot use create grants, locked objects are protected, and all unscoped paths are denied. No malware-scanning claim is made. TQ-VSC-016 and later were not executed. |
| TQ-VSC-016 | PASS | Built on committed TQ-VSC-015 checkpoint `40a2b25`; working-tree checkpoint pending commit | `server.ts`; `src/server/authMiddleware.ts`; `src/lib/authenticatedFetch.ts`; `src/App.tsx`; `src/components/views/ResearchCanvasView.tsx`; `src/components/views/ProtocolBuilderView.tsx`; `src/components/views/SourceLibraryView.tsx`; `src/components/views/WritingStudioView.tsx`; `src/components/views/PeerReviewView.tsx`; `src/components/views/DataLabView.tsx`; `src/tests/authMiddleware.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No stored-data migration. Sensitive API clients now require a configured signed-in Firebase user and project ID; deployments require working Firebase Admin credentials for server authorization. | `npm run lint`: PASS. Focused security Vitest: PASS, 19/19. `npm test`: 29/31 executed files passed, 235/237 executed tests passed, with 2 emulator-only files/16 tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,994 modules. `git diff --check`: PASS. | Seven sensitive endpoints use reusable ID-token verification, Firestore-derived membership/RBAC, bounded bodies, safe errors, audit hooks and per-actor/project/route rate limiting. Health remains public. Frontend identity/role claims are ignored. TQ-VSC-017 and later were not executed. |
| TQ-VSC-017 | PASS | Built on the uncommitted TQ-VSC-016 working tree | `server.ts`; `src/server/apiSchemas.ts`; `src/tests/apiSchemas.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No stored-data migration. Generic agent success changes from unvalidated `text` to validated structured `result`; malformed model output now fails with 502 instead of being accepted or filled. | `npm run lint`: PASS. Focused schema/security Vitest: PASS, 22/22. `npm test`: 30/32 executed files passed, 243/245 executed tests passed, with 2 emulator-only files/16 tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,994 modules. `git diff --check`: PASS. | Every non-audit server request has deterministic runtime validation; audit retains its strict validator. Structured agent, draft, peer-review and methodology model output is parsed and validated before use. External analysis responses are validated before return. TQ-VSC-018 and later were not executed. |
| TQ-VSC-018 | PASS | Built on committed TQ-VSC-017 checkpoint `1c611e2`; working-tree checkpoint pending commit | `src/types.ts`; `src/lib/researchArtifacts.ts`; `src/lib/projectService.ts`; `src/lib/storageService.ts`; `src/data/demoProject.ts`; `src/tests/researchArtifacts.test.ts`; `src/tests/storagePersistence.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Backward-compatible optional `researchArtifacts` projection; no destructive rewrite. Existing domain collections remain authoritative and load unchanged. Load/create/save adapters populate canonical metadata, including explicit `Not available` for absent legacy facts. | `npm run lint`: PASS. Focused artifact/storage Vitest: PASS, 11/11. `npm test`: 31/33 executed files passed, 249/251 executed tests passed, with 2 emulator-only files/16 tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,995 modules. `git diff --check`: PASS. | Canonical metadata covers uploaded documents, sources, evidence, protocols, datasets, analysis plans/outputs, tables, figures, manuscript sections, reviews and exports. Existing and older sparse projects remain loadable. TQ-VSC-019 and later were not executed. |
| TQ-VSC-019 | PASS | Built on the uncommitted TQ-VSC-018 working tree | `src/types.ts`; `src/lib/evidenceRecords.ts`; `src/lib/researchArtifacts.ts`; `src/App.tsx`; `src/components/views/ClaimMatrixView.tsx`; `src/components/views/DocumentReaderModal.tsx`; `src/tests/evidenceRecords.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Added optional `evidenceRecords` with non-destructive adapters for traceable legacy extracted/linked passages. Unlocated legacy text is not promoted. Existing inline claim/source passage fields remain readable. | `npm run lint`: PASS. Focused provenance/regression/accessibility Vitest: PASS, 33/33. `npm test`: 32/34 executed files passed, 255/257 executed tests passed, with 2 emulator-only files/16 tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,996 modules. `git diff --check`: PASS. | Evidence is separate from source metadata and requires exact text plus page, section, or paragraph/chunk. AI starts Needs Review; attributable researcher review is required. Reader displays document provenance. TQ-VSC-020 and later were not executed. |
| TQ-VSC-020 | PASS | Built on the uncommitted TQ-VSC-018/019 working tree | `src/types.ts`; `src/lib/claimEvidenceGraph.ts`; `src/lib/researchArtifacts.ts`; `src/lib/writingEvidence.ts`; `src/App.tsx`; `src/components/views/ClaimMatrixView.tsx`; `src/tests/claimEvidenceGraph.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | Added optional graph-edge and manuscript-sentence link collections. Traceable legacy inline links adapt as Unverified/Pending Review; no legacy status is silently elevated. Existing claim/source fields remain readable. | `npm run lint`: PASS. Focused graph/provenance/state/writing/accessibility Vitest: PASS, 63/63. `npm test`: 33/35 executed files passed, 261/263 executed tests passed, with 2 emulator-only files/16 tests skipped; only the established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,997 modules. `git diff --check`: PASS. | Many-to-many and contradiction integrity tests pass. Sentence traversal resolves sentence → claim → edge → exact evidence → source/location. Linking never auto-selects a source or verifies/approves an edge. TQ-VSC-021 and later were not executed. |
| TQ-VSC-021 | PASS | Built on the uncommitted TQ-VSC-018–020 working tree | `src/types.ts`; `src/server/trustedTransitions.ts`; `src/lib/trustedTransitionsClient.ts`; `server.ts`; `firestore.rules`; `src/App.tsx`; `src/components/views/SourceLibraryView.tsx`; `src/components/views/ClaimMatrixView.tsx`; `src/components/views/DataLabView.tsx`; `src/components/views/WritingStudioView.tsx`; `src/tests/trustedTransitions.test.ts`; `src/tests/firebaseSecurityRules.test.ts`; `src/tests/firestoreRules.emulator.test.ts`; `src/tests/authMiddleware.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md` | No bulk rewrite. Optional trusted integrity metadata is established on the first trusted transition; immutable records use a new denied-to-clients subcollection. Existing projects remain readable. | `npm run lint`: PASS. Focused transition/security/regression Vitest: PASS, 69/69. Firestore Emulator: PASS, 10/10. `npm test`: 34/36 executed files passed, 271/273 executed tests passed, with 2 emulator-only files/18 tests skipped; only established Crossref-network and localStorage-environment failures remain. `npm run build`: PASS, 1,998 modules. `git diff --check`: PASS. | Eight sensitive transitions are server-transactional. Forged integrity/submission/history writes are denied; direct privileged or locked-content mutation after integrity baseline is digest-detectable and blocks further trusted transitions. TQ-VSC-022 and later were not executed. |

## TQ-VSC-000 verification details

### Repository and checkpoint

- Branch at inspection: `main`, tracking `origin/main`.
- HEAD at the protected baseline inspection: `6dc9a38` (`docs: add local setup and remediation materials`).
- Working tree was clean before TQ-VSC-000.
- Package manager evidence: both `package-lock.json` and `bun.lock` exist; required checks were executed using the scripts declared in `package.json` via npm.
- Application remains explicitly marked `Prototype environment — not approved for real research use.` in `src/App.tsx`.

### Exact verification results

1. `npm run lint`
   - Exit code: `0`.
   - Runs: `tsc --noEmit`.
   - Result: PASS with no TypeScript diagnostics.
2. `npm test`
   - Exit code: `1`.
   - Runs: `vitest run`.
   - Result: 16 test files passed and 4 failed; 130 tests passed and 1 failed out of 131 tests that executed.
   - `src/tests/phase3.test.ts`: the invalid-DOI test expected `not found in Crossref registry`, but the provider returned `Network failure connecting to Crossref API: fetch failed` in the restricted/offline test environment.
   - `src/tests/accessibility.test.tsx` and `src/tests/e2eWorkflows.test.tsx`: suite import failed because Vite could not resolve `firebase/firestore` from `src/context/AuthContext.tsx`.
   - `src/tests/integration.test.ts`: suite import failed because Vite could not resolve `firebase/storage` from `src/lib/storageService.ts`.
   - Node also warned that `--localstorage-file` was provided without a valid path.
3. `npm run build`
   - Exit code: `0`.
   - Runs: `vite build`, then bundles `server.ts` with esbuild.
   - Result: PASS. Vite transformed 1,986 modules; `dist/server.cjs` and its source map were produced.
   - Warnings: `crypto` from `src/lib/datasetIngestion.ts` was externalized for browser compatibility; the primary minified JS chunk was approximately 2,473 kB (approximately 694 kB gzip), exceeding Vite's 500 kB warning threshold.

### Tests added or updated

None. TQ-VSC-000 establishes and records the baseline; it does not implement product behavior.

### Next prompt boundary

At completion of this baseline entry, TQ-VSC-001 and all later prompts were `NOT STARTED`. See subsequent tracker rows for later execution status.

## TQ-VSC-001 verification details

### Implementation

- Added reusable, deterministic violation finders with stable codes and source paths for all six required invariant areas.
- Added `expectNoScientificIntegrityViolations`, which throws an aggregate, readable failure instead of silently discarding violations.
- DOI checks reject malformed and explicit placeholder values and require retrieval provenance before a source may be treated as Verified. The helper documents that external registry lookup is still required to establish real DOI existence.
- Empirical-number checks require a matching value and source/dataset/analysis identifier in a `Verified` `NumericEvidence` record.
- Approval checks require attributable human actor metadata; AI-generated records cannot count as approved without a human UID.
- Submission-readiness checks scan all currently tagged `ProjectState` artifact collections and reject demo/synthetic artifacts in a real project's `Submission-Ready` mode. Explicit demo projects and `Draft Review` remain permitted and visibly separated.

### Exact verification results

1. `npm run lint`
   - Exit code: `0`.
   - Result: PASS; `tsc --noEmit` produced no diagnostics.
2. `npx vitest run src/tests/scientificIntegrityInvariants.test.ts`
   - Exit code: `0`.
   - Result: PASS; 1/1 test file and 13/13 tests passed.
3. `npm test`
   - Exit code: `1`.
   - Result: 17/21 test files passed; 143 tests passed and 1 failed out of 144 tests that executed.
   - New TQ-VSC-001 suite: 13/13 passed.
   - Pre-existing failures are unchanged: the invalid-DOI test receives a Crossref network failure instead of its expected registry-not-found message; accessibility and E2E suites cannot resolve `firebase/firestore`; integration cannot resolve `firebase/storage`.
4. `npm run build`
   - Exit code: `0`.
   - Result: PASS; Vite transformed 1,986 modules and esbuild produced the server bundle.
   - Pre-existing warnings remain: browser externalization of Node `crypto` and a primary minified JS chunk of approximately 2,473 kB.

### Tests added or updated

- Added `src/tests/scientificIntegrityInvariants.test.ts` with 13 tests covering violation and clean-control cases for every required invariant plus aggregate error visibility.
- Added reusable helpers at `src/tests/helpers/scientificIntegrityInvariants.ts`.

### Data migration and compatibility

None. The harness is test-only and imports existing types without changing them.

### Remaining blockers and prompt boundary

- The repository-wide suite remains red only on the failure groups already recorded by TQ-VSC-000.
- The harness exposes invariant violations when called; production-wide enforcement belongs to the specifically scoped later remediation prompts.
- At completion of TQ-VSC-001, TQ-VSC-002 and all later prompts remained `NOT STARTED`. See subsequent tracker rows for later execution status.

## TQ-VSC-002 verification details

### Implementation

- Added `DemoManuscriptEngineAccessError` and a fail-closed guard at the start of both `expandSectionToQ1Length` and `expandFullPaperToQ1Length`. A project must have `isDemoProject === true` before the engine reads project content or constructs output.
- Retained demo section output is always tagged `isDemo: true` and `isSynthetic: true`.
- Extracted deterministic tone-only text transformations into `src/lib/manuscriptTone.ts`. Writing Studio now imports this neutral formatter and has no production import of `q1ManuscriptEngine`.
- Removed a dead Writing Studio options builder whose only remaining type dependency came from the legacy engine.
- Audited all repository call sites. Remaining generation calls are regression tests and the engine's internal demo full-paper loop; patch scripts reference the filename but are not runtime call sites.
- Audited Writing Studio/server failure handling. AI request failures produce explicit failed/error state; no legacy engine or hard-coded science fallback is invoked.

### Exact verification results

1. `npm run lint`
   - Exit code: `0`.
   - Result: PASS; `tsc --noEmit` produced no diagnostics.
2. `npx vitest run src/tests/manuscriptEngineDomainIsolation.test.ts src/tests/phase0.test.ts src/tests/phase6.test.ts`
   - Exit code: `0`.
   - Result: PASS; 3/3 files and 22/22 tests passed.
3. `npm test`
   - Exit code: `1`.
   - Result: 17/21 test files passed; 148 tests passed and 1 failed out of 149 tests that executed.
   - TQ-VSC-002 isolation tests pass. The only failures are the pre-existing invalid-DOI network assertion and Firebase Firestore/Storage import-resolution failures in three suites.
4. `npm run build`
   - Exit code: `0`.
   - Result: PASS; Vite transformed 1,986 modules and esbuild generated `dist/server.cjs`.
   - Pre-existing browser-`crypto` externalization and large main-chunk warnings remain.
5. `git diff --check`
   - Exit code: `0`.
   - Result: PASS.

### Tests added or updated

- Reworked `src/tests/manuscriptEngineDomainIsolation.test.ts` to test six section categories, full-paper immutability for arbitrary real projects, explicit demo-only access, demo/synthetic output tagging, and the separated tone formatter.
- Updated Phase 0 and Phase 6 regression expectations: real-project legacy generation must throw and leave input content/state unchanged, rather than returning substitute prose.

### Data migration and compatibility

- No data migration is required.
- Existing project and manuscript records are unchanged.
- Backward-compatible named export of `applyToneAndComplexity` remains in the legacy module for non-runtime consumers, while production imports use `manuscriptTone.ts` directly.
- Any external caller that invokes legacy expansion with a real project now receives an explicit error instead of generated fallback content. This intentional behavior change is the scientific-integrity boundary required by TQ-VSC-002.

### Remaining blockers and prompt boundary

- The repository-wide test command remains red only on baseline failures documented under TQ-VSC-000.
- The legacy demo engine still contains synthetic fixture prose; it is retained solely behind the explicit demo guard and tagged outputs.
- At completion of TQ-VSC-002, TQ-VSC-003 and all later prompts remained `NOT STARTED`. See subsequent tracker rows for later execution status.

## TQ-VSC-003 verification details

### Implementation

- Replaced the fixed Protocol Builder display with an editable, domain-neutral methodology workspace.
- Added adaptable fields for design; population/data source; sampling; eligibility; intervention/exposure/comparator when applicable; variables/outcomes; instruments/materials; data collection; analysis plan; ethics; and limitations.
- Blank fields remain empty in state and display `Researcher Input Required`; project discipline or project type does not inject methodology facts.
- Added three explicit source paths:
  - `Researcher Entered`: editable Draft fields.
  - `Protocol Upload`: deterministic extraction from explicitly labelled TXT/Markdown/CSV lines only; output is `Needs Review`. Unsupported binary formats show `Not Configured` and do not infer content.
  - `AI Proposal`: structured server response stored as `AI Suggested`; errors display failure and do not generate fallback methodology.
- Added a signed-in researcher approval action. AI-proposed or uploaded content cannot become `Researcher Approved` without an attributable user UID.
- Added `/api/gemini/methodology-proposal` with a deterministic response schema and required fields. The prompt prohibits invented participants, sample sizes, power assumptions, instruments, timings, ethics approvals, statistical values, interventions, exposures, comparators, or data sources; unsupported fields are normalized to `Researcher input required`.

### Exact verification results

1. `npm run lint`
   - Exit code: `0`.
   - Result: PASS; `tsc --noEmit` produced no diagnostics.
2. `npx vitest run src/tests/methodologyWorkspace.test.tsx`
   - Exit code: `0`.
   - Result: PASS; 1/1 file and 8/8 tests passed.
3. `npm test`
   - Exit code: `1`.
   - Result: 18/22 test files passed; 156 tests passed and 1 failed out of 157 tests that executed.
   - TQ-VSC-003 tests pass. The only failures are the pre-existing invalid-DOI network assertion and Firebase Firestore/Storage resolution failures in three suites.
4. `npm run build`
   - Exit code: `0`.
   - Result: PASS; Vite transformed 1,987 modules and esbuild produced the server bundle.
   - Pre-existing browser-`crypto` externalization and large main-chunk warnings remain.
5. `git diff --check`
   - Exit code: `0`.
   - Result: PASS.

### Tests added or updated

- Added `src/tests/methodologyWorkspace.test.tsx`.
- Verifies blank economics, engineering, qualitative, and clinical projects render 11 unresolved adaptable fields without sports, crossover, washout, power, sample-size, treadmill, hamstring, or EMG assumptions.
- Verifies label-only extraction ignores unlabelled participant claims and leaves unknown fields blank.
- Verifies upload state is `Needs Review`, AI state remains `AI Suggested` through edits, and approval requires a signed-in researcher UID.

### Data migration and compatibility

- Added optional `ProjectState.methodologyWorkspace`, so existing stored projects remain schema-compatible.
- `getMethodologyWorkspace` hydrates absent or partially stored workspace data with blank fields without mutating persisted records.
- Existing demo and real projects remain readable. The workspace is persisted through the existing project update/autosave flow after the researcher interacts with it.

### Remaining blockers and prompt boundary

- PDF/DOCX protocol extraction is explicitly `Not Configured`; richer ingestion belongs to later, separately scoped ingestion prompts.
- AI proposals require a configured `GEMINI_API_KEY`; failure remains visible and produces no substitute content.
- The repository-wide suite remains red only on baseline failures documented under TQ-VSC-000.
- At completion of TQ-VSC-003, TQ-VSC-004 and all later prompts remained `NOT STARTED`. See subsequent tracker rows for later execution status.

## TQ-VSC-004 verification details

### Implementation

- Added `src/lib/writingEvidence.ts` as the deterministic policy boundary for Writing Studio literature and statistical insertion.
- Literature selection now requires all of the following:
  - a verified source lifecycle/verification state;
  - source provenance with provider and retrieval timestamp;
  - an exact passage reviewed by a human, or linked claim evidence whose claim is researcher reviewed/approved;
  - demo/synthetic isolation for real projects.
- Removed verified-source abstract promotion. Abstract text is not automatically an EvidenceRecord and is not insertable.
- Statistical selection now requires exactly `AnalysisOutput.state === "Approved for Manuscript"`. `Completed`, `QC Passed`, and legacy `isApproved` flags do not qualify.
- Both insertion builders recompute eligibility from the current project at click time, blocking stale or forged UI items.
- Inserted literature includes provider, retrieval timestamp, and source ID. Inserted statistics include only fields stored on the approved output; there are no fallback values or significance labels inferred by the insertion layer.
- Audited `QuickActionsMenu`: its citation and figure actions only navigate to Source Library/Data Lab or invoke supplied callbacks; it contains no literature/statistics manuscript injection path.

### Exact verification results

1. `npm run lint`
   - Exit code: `0`.
   - Result: PASS; `tsc --noEmit` produced no diagnostics.
2. `npx vitest run src/tests/writingEvidenceIntegrity.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/phase6.test.ts`
   - Exit code: `0`.
   - Result: PASS; 3/3 files and 25/25 tests passed.
3. `npm test`
   - Exit code: `1`.
   - Result: 19/23 test files passed; 164 tests passed and 1 failed out of 165 tests that executed.
   - TQ-VSC-004 tests pass. Remaining failures are the pre-existing invalid-DOI network assertion and Firebase Firestore/Storage import-resolution failures in three suites.
4. `npm run build`
   - Exit code: `0`.
   - Result: PASS; Vite transformed 1,988 modules and esbuild produced the server bundle.
   - Pre-existing browser-`crypto` externalization and large main-chunk warnings remain.
5. `git diff --check`
   - Exit code: `0`.
   - Result: PASS.

### Tests added or updated

- Added `src/tests/writingEvidenceIntegrity.test.ts` with eight focused tests.
- Covers empty projects, abstract/unreviewed/missing-provenance rejection, reviewed evidence insertion with provenance, stale/forged item rejection, strict analysis state filtering, recorded-value-only insertion, revalidation, and demo/synthetic isolation.
- Existing data-integrity and Phase 6 tests remain passing in the focused run.

### Data migration and compatibility

- No schema or stored-data migration is required.
- Existing source/claim/analysis records remain readable and editable.
- Records without source provenance or exact `Approved for Manuscript` state are intentionally excluded from insertion until researchers complete the required review workflow.

### Remaining blockers and prompt boundary

- Existing source records may lack provenance metadata and will not become insertable merely because their title/abstract exists; researchers must verify provenance and review an exact passage.
- The repository-wide suite remains red only on baseline failures documented under TQ-VSC-000.
- At completion of TQ-VSC-004, TQ-VSC-005 and all later prompts remained `NOT STARTED`. See the subsequent tracker row for TQ-VSC-005.

## TQ-VSC-005 verification details

### Implementation

- Retained and enforced the complete `NumericEvidence` contract: ID, raw and normalized value, unit, source type/ID, dataset hash, analysis run ID, variable name, evidence passage ID, verification state, and creation time.
- Replaced value-only matching and numeric allowances with exact numeric comparison plus source-type-specific provenance validation.
- Dataset evidence must resolve to a stored dataset and matching file hash; analysis evidence must resolve to the stored run and matching dataset hash; literature evidence must resolve to a Verified source and human-reviewed extracted passage.
- Removed the blanket allowances for `0`, `1`, `2`, and all integers from 1900–2100. Bibliographic citations and labeled section, figure, table, appendix, and supplement numbers are classified from textual context instead.
- Added a multi-surface validator covering abstract, introduction, literature review, methods, results, discussion, conclusion, tables, captions, and supplements.
- Added deterministic numeric-evidence creation from completed Data Lab analysis output fields. Failed/hashless runs create no Verified evidence. Demo status does not substitute for numeric provenance.

### Exact verification results

1. `npm run lint`
   - Exit code: `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/numericGrounding.test.ts src/tests/numericEvidence.test.ts src/tests/scientificIntegrityInvariants.test.ts src/tests/phase6.test.ts`
   - Exit code: `0`; PASS, 4/4 files and 28/28 tests.
3. `npm test`
   - Exit code: `1`; 20/24 files passed and 168/169 executed tests passed.
   - TQ-VSC-005 tests pass. Remaining failures are the pre-existing Crossref network-sensitive assertion and Firebase Firestore/Storage import-resolution failures in three suites.
4. `npm run build`
   - Exit code: `0`; PASS, 1,989 Vite modules transformed and server bundle produced.
   - Existing browser-`crypto` externalization and large main-chunk warnings remain.
5. `git diff --check`
   - Exit code: `0`; PASS.
6. `rg -n "num ===|\\[.*18.*48|trusted.*number|numeric.*allow|allow.*number" src/lib src/components src/tests --glob '!src/data/demoProject.ts'`
   - Exit code: `1` because no matches were found; PASS for removal audit.

### Tests and compatibility

- Updated `src/tests/numericGrounding.test.ts` to exercise exact provenance, dangling-record rejection, empirical years, context-based citation/structural numbering, demo enforcement, and all ten manuscript content surfaces.
- Added `src/tests/numericEvidence.test.ts` for deterministic analysis-run evidence generation and failed/hashless fail-closed behavior.
- Existing projects require no rewrite. Their optional records remain readable, but an old record without resolvable provenance no longer authorizes an empirical number.

### Remaining blockers and prompt boundary

- Projects whose prior analysis outputs predate numeric-evidence persistence must rerun the analysis or acquire explicitly traceable evidence before AI numeric prose is accepted; silently blessing legacy numbers would violate the task.
- Full-suite baseline failures remain unchanged from earlier prompts.
- At completion of TQ-VSC-005, TQ-VSC-006 and later remained `NOT STARTED`. See the subsequent TQ-VSC-006 row and details.

## TQ-VSC-006 verification details

### Implementation

- Added `src/lib/analysisLifecycle.ts` as the shared policy for ordered analysis transitions and attributable manuscript approval.
- Enforced Draft Plan → Awaiting Approval → Approved → Queued → Running → Completed → QC Passed → Researcher Reviewed → Approved for Manuscript → Locked. Direct Completed/QC-to-approval shortcuts are rejected.
- Data Lab displays execution status separately from lifecycle state and exposes distinct actions for automated QC, researcher review, and final manuscript approval.
- Automated QC can only record `QC Passed`; it cannot grant either human state. Review and final approval require a currently authenticated researcher and non-empty rationale.
- Final approval records actor UID/email, timestamp, rationale, output ID, dataset hash, and plan ID. All fields must match the output before a Results/manuscript gate opens.
- Removed legacy boolean approval compatibility from client validation and the Gemini drafting server gate.
- Writing Studio, compliance, figures, tables, and PDF/DOCX export use the same attributable approval policy. Generated figures/tables begin unapproved and synchronize only when the linked output reaches valid manuscript approval.
- Researcher-supplied and Not Independently Reproduced flags are preserved through review and approval; approval does not claim reproduction.

### Exact verification results

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. Focused Vitest commands — PASS; final union totals 57 passing tests across lifecycle, writing evidence, numeric grounding, Phase 5, Phase 6, export validation, and scientific-integrity invariants.
3. `npm test` — exit `1`; 20/24 files passed and 171/172 executed tests passed. TQ-VSC-006 tests pass; remaining failures are the pre-existing Crossref assertion and Firebase Firestore/Storage resolution failures.
4. `npm run build` — exit `0`; PASS, 1,990 Vite modules transformed and server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.
6. Production gate scan found only a Data Lab execution-status presentation check and an unrelated claim-review flag; no Results/manuscript gate uses Completed or legacy output approval booleans.

### Tests and compatibility

- Rebuilt `src/tests/lifecycle.test.ts` around the exact sequence, shortcut rejection, automated-QC separation, attributable approval, and imported-output provenance preservation.
- Updated numeric-grounding and Phase 6 fixtures with matching approval provenance.
- Extended Writing Evidence tests to require matching metadata and verify figures/tables remain excluded when the linked output is merely Completed.
- Existing records are not rewritten. Legacy approval flags/states without an attributable matching record intentionally remain ineligible until a researcher completes the lifecycle.

### Remaining blockers and prompt boundary

- Approval transitions are attributable to the authenticated client user and stored through existing project persistence. Server-side Firebase Admin token verification and project-membership/RBAC remain an already documented broader security gap; the UI no longer calls this client audit server-audited.
- Full-suite baseline failures remain unchanged.
- At completion of TQ-VSC-006, TQ-VSC-007 and later remained `NOT STARTED`. See the subsequent TQ-VSC-007 row and details.

## TQ-VSC-007 verification details

### Implementation

- Added optional `AiLedgerIntegrity` with Complete, Incomplete, Unknown, and No AI Use Confirmed states plus attributable assessment metadata and known bypass paths.
- Empty or missing legacy ledgers now produce an explicit Unknown/Incomplete disclosure stating that emptiness is not proof of no AI use.
- A no-use statement is emitted only for `No AI Use Confirmed` with assessment timestamp, assessor UID, and rationale.
- Non-empty ledgers without an attributable completeness assessment disclose the recorded events but warn that they are not a complete history.
- Removed invented default model and CRediT values from disclosure generation. Missing event metadata is shown as Unrecorded/Not recorded.
- PDF/DOCX disclosure export, compliance rules, submission gates, and the ledger UI now use the same fail-closed integrity semantics.
- Direct Methodology, Writing, and Peer Review model paths mark ledger integrity Incomplete in project state. Canvas cannot persist project-level ledger state through its current props, so its UI explicitly reports that the route is unconnected rather than claiming it was logged.

### Model-call paths recorded for later gateway centralization

- `POST /api/gemini/agent` → direct server SDK call; Canvas caller does not create an `AiLedgerEvent`.
- `POST /api/gemini/methodology-proposal` → direct server SDK call; caller records Incomplete integrity but no event.
- `POST /api/gemini/draft-section` → direct server SDK call; event creation occurs later on a researcher decision, so attempted/generated calls are not a complete invocation ledger.
- `POST /api/gemini/peer-review` → direct server SDK call; event creation occurs later on comment disposition and does not establish complete invocation history.
- Writing Studio has both single-section and bulk client call sites for the same drafting endpoint, producing five client call sites across four direct server model routes.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/aiLedgerIntegrity.test.ts src/tests/phase6.test.ts src/tests/exportValidation.test.ts` — exit `0`; PASS, 3/3 files and 20/20 tests.
3. `npm test` — exit `1`; 21/25 files passed and 176/177 executed tests passed. New tests pass; remaining failures are the pre-existing Crossref assertion and three Firebase import-resolution failures.
4. `npm run build` — exit `0`; PASS, 1,990 Vite modules transformed and server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Compatibility, blockers, and prompt boundary

- No data rewrite is required. Missing integrity state is intentionally interpreted as Unknown.
- Centralized gateway logging remains future work; this prompt records and truthfully surfaces the current bypasses without executing that later architecture.
- Full-suite baseline failures remain unchanged.
- At completion of TQ-VSC-007, TQ-VSC-008 and later remained `NOT STARTED`. See the subsequent TQ-VSC-008 row and details.

## TQ-VSC-008 verification details

### Implementation

- Reworked `createVerifiedStaticOutlet` into an identity-only boundary. It retains the allowlisted static title, type, ISSN/acronym, publisher/society, category, official identity page, and retrieval metadata while discarding unsourced requirements, indexing, OA model, AI policy, formatting, APC, acceptance, deadline, review-time, fit, and metric claims.
- Removed automatic requirement/claim construction and every automatic `humanConfirmed: true` assignment.
- Added an exact static-identity allowlist derived from the audited catalogue constants. Arbitrary or altered input passed to the static factory is downgraded to `USER_ADDED_UNVERIFIED` and cannot become a Verified production record.
- Live retrieved records become Verified only with a named provider plus a distinct HTTPS raw-record URL. Arbitrary caller-supplied requirements, metrics, indexing, fees, and guidelines are not promoted.
- User-added outlets remain Unverified. Supplied requirement/claim confirmation flags are forced false and structured verified metrics are stripped; only explicitly labeled unverified metrics may remain.
- Outlet integrity validation now requires identity provider, source URL, and retrieval date provenance. Live records cannot cite only an outlet homepage as provider provenance.
- Compliance fails closed for unverified/spoofed selected outlets, so their claims cannot drive production compliance results.
- Removed the selector's implicit default journal, Dashboard's fabricated 92% fit fallback, the export `Q1` fallback, and UI wording that represented missing indexing/guidelines/layout as verified defaults.
- Removed hard-coded conference deadline claims from the seed source.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/baselineOutlets.test.ts src/tests/scientificIntegrityInvariants.test.ts src/tests/exportValidation.test.ts` — exit `0`; PASS, 3/3 files and 33/33 tests.
3. `npm test` — exit `1`; 21/25 files passed and 177/178 executed tests passed. TQ-VSC-008 tests pass; remaining failures are the pre-existing Crossref assertion and three Firebase import-resolution failures.
4. `npm run build` — exit `0`; PASS, 1,990 Vite modules transformed and server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Tests and compatibility

- Updated baseline outlet tests to verify identity provenance, absence of auto-generated requirements/claims/metrics/indexing, live provider provenance, and arbitrary static-factory downgrade.
- Added regression coverage proving a generated Q1-looking outlet remains Unverified and produces a compliance failure rather than authoritative rules.
- Existing outlet objects remain schema-readable. Newly optional identity provenance fields do not require document migration; old records lacking them fail closed if they claim Verified.

### Remaining blockers and prompt boundary

- Static catalogue identity provenance does not establish current requirements, indexing, metrics, fees, or policies. Those fields remain Unverified until separately retrieved and modeled.
- Metric provider/year/category modeling belongs to TQ-VSC-009 and was not implemented.
- Full-suite baseline failures remain unchanged.
- At completion of TQ-VSC-008, TQ-VSC-009 and later remained `NOT STARTED`. See the subsequent TQ-VSC-009 row and details.

## TQ-VSC-009 verification details

### Implementation

- Replaced the timeless `jcrQuartile`/`citeScorePercentile` singleton structure with `OutletMetricRecord[]`.
- Each record now carries ID, provider, provider kind, metric name, year, subject category, value, percentile, quartile, source URL/record ID, retrieval time, and verification state.
- Added `src/lib/outletMetrics.ts` for deterministic validation, normalization, verified-record selection, and legacy fail-closed handling.
- Supports multiple records for the same outlet, including different categories, years, and quartiles without collapsing them into a global journal rank.
- JCR, Scopus, and SCImago records must cite the matching official provider domain. Provider names must align with JCR or Scopus provider kinds.
- THIRD_PARTY and other non-provider records cannot use JCR, Journal Citation Reports, CiteScore, or Scopus labels. Invalid records cannot enter the verified selector.
- Missing metrics and legacy singleton objects normalize to no verified records and display `Metrics: Not Verified`.
- Export Centre renders each metric with provider, metric name, verification badge, year, category, value/percentile/quartile, and its actual source link. It has no default provider link or Q1 fallback.
- Static/live factories accept only valid record arrays; user-added metric records are forced Unverified.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/outletMetrics.test.ts src/tests/baselineOutlets.test.ts src/tests/scientificIntegrityInvariants.test.ts src/tests/exportValidation.test.ts` — exit `0`; PASS, 4/4 files and 39/39 tests.
3. `npm test` — exit `1`; 22/26 files passed and 183/184 executed tests passed. TQ-VSC-009 tests pass; remaining failures are the pre-existing Crossref assertion and three Firebase import-resolution failures.
4. `npm run build` — exit `0`; PASS, 1,991 Vite modules transformed and server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.
6. Production scan for `jcrQuartile`, `citeScorePercentile`, `unverifiedMetrics`, and Q1 fallback expressions returned no matches.

### Tests and compatibility

- Added `src/tests/outletMetrics.test.ts` with six tests for multi-category/year quartiles, timeless/category-free rejection, third-party masquerade rejection, official provider domains, legacy/missing fail-closed behavior, and forced user-entry Unverified state.
- Updated baseline outlet tests for the record-array schema and generated-metric downgrade.
- Old persisted singleton metric objects are not treated as authoritative. They remain loadable at runtime but surface as Not Verified until migrated from a real provider record.

### Remaining blockers and prompt boundary

- This task introduces no live JCR or Scopus credentials/integration and therefore creates no metric values. Records must come from separately authorized provider retrieval or explicit unverified entry.
- Outlet-requirement versioning belongs to TQ-VSC-010 and was not implemented.
- Full-suite baseline failures remain unchanged.
- TQ-VSC-010 and all later prompts remain `NOT STARTED`.

## TQ-VSC-010 verification details

### Implementation

- Expanded `VersionedRequirementRecord` to cover article type; manuscript and abstract limits; abstract structure; reference style and limit; figure and table limits; supplements; title page; authors; AI policy; ethics; data sharing; APC; and conference deadline, template, and file requirements.
- Each record now carries an explicit state, value, source provider, real source URL when available, retrieval date, confidence, human-confirmation metadata, version, and prior-version history.
- Added deterministic normalization, validation, latest-version selection, verified selection, display-state calculation, and version creation in `src/lib/outletRequirements.ts`.
- A Verified state is valid only with a non-placeholder HTTPS source, named provider, retrieval date, and human confirmation. Invalid Verified inputs downgrade to Unverified.
- Static and live outlet factories normalize requirement arrays without inventing records. User-added values are retained only as Unverified, unconfirmed requirement records.
- Compliance now reads only valid field-level Verified requirements. It no longer treats top-level legacy word limits/styles or the outlet identity homepage/retrieval date as requirement evidence.
- Export Centre renders a complete requirement register with exact `Verified`, `AI Extracted—Needs Review`, `Unverified`, or `Unavailable` states, value, confidence, version/history count, provider, retrieval date, and a link only when the record contains one.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/outletRequirements.test.ts src/tests/baselineOutlets.test.ts src/tests/outletMetrics.test.ts src/tests/phase6.test.ts` — exit `0`; PASS, 4/4 files and 33/33 tests.
3. `npm test` — exit `1`; 23/27 files passed and 193/194 executed tests passed. The TQ-VSC-010 suite passes; remaining failures are the pre-existing network-sensitive Crossref assertion and three Firebase import-resolution failures.
4. `npm run build` — exit `0`; PASS, 1,992 Vite modules transformed and the server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Tests and compatibility

- Added ten tests for full field coverage, valid and invalid Verified provenance, AI review state, explicit Unavailable state, legacy alias normalization, version history, latest-version selection, top-level fallback rejection, and exact compliance provenance.
- Updated the user-added outlet assertion to use the new `manuscriptWordLimit` field.
- Older `requirementsList` arrays remain readable. Recognized legacy fields normalize to the new field names but fail closed as Unverified unless a complete new Verified record is supplied. Missing records remain Unavailable.

### Remaining blockers and prompt boundary

- This prompt adds no publisher scraper or live guideline ingestion, so it creates no factual requirement claims. Authorized retrieval and researcher review must populate records.
- Client-held records are not server-trusted audit evidence; server-side authentication/RBAC remains a recorded architectural risk for later prompts.
- Full-suite baseline failures remain unchanged.
- TQ-VSC-011 and all later prompts remain `NOT STARTED`.

## TQ-VSC-011 verification details

### Implementation

- Removed the built-in Firebase API key, project ID, domains, sender ID, app ID, and fallback initialization from `src/lib/firebase.ts`.
- Added a deterministic client-environment validator for the six required `VITE_FIREBASE_*` values. It rejects missing values, common placeholders, malformed hostnames, malformed project/sender/app identifiers, and malformed Firebase Web API-key structure.
- Added an explicit `Configured` / `Not Configured` state. Missing or invalid values do not initialize Firebase; SDK initialization failures also downgrade the runtime state to Not Configured.
- Firebase handles are nullable until initialization succeeds. Authentication, project persistence, and storage obtain handles through a guarded accessor that throws a clear Not Configured error rather than retrying with invented values.
- Auth context completes loading safely without registering an auth observer when Firebase is unavailable. Auth UI displays a visible Not Configured notice.
- Cloud file upload fails explicitly when Firebase is Not Configured rather than returning a transient object URL as if it were a cloud upload.
- Added blank public-client placeholders to `.env.example`. No Firebase Admin credential, service-account value, or private key is exposed through Vite client variables.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/firebaseConfiguration.test.ts src/tests/firebaseSecurityRules.test.ts` — exit `0`; PASS, 2/2 files and 17/17 tests.
3. `npm test` — exit `1`; 24/28 files passed and 198/199 executed tests passed. The new configuration suite passes; remaining failures are the pre-existing network-sensitive Crossref assertion and three Firebase subpath import-resolution failures.
4. `npm run build` — exit `0`; PASS, 1,993 Vite modules transformed and the server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.
6. Production-source scan for the removed API-key prefix, old project identifier, `defaultConfig`, literal sender/app configuration, and client Admin/service-account/private-key variables returned no built-in Firebase project configuration or client secret variables.

### Tests and compatibility

- Added five configuration tests for missing state, valid configuration, malformed/placeholder rejection, complete blank `.env.example` coverage, absence of client Admin secrets, and removal of the built-in fallback.
- Existing local/demo project behavior remains available. Cloud authentication, Firestore, and Storage now require valid deployment environment configuration.
- No Firestore document or browser-storage schema changed.

### Remaining blockers and prompt boundary

- Real Firebase connectivity was not exercised because no deployment configuration or emulator was supplied. The configuration boundary and production compilation were verified locally.
- The full-suite Firebase import-resolution baseline remains: Vite cannot resolve `firebase/firestore` in accessibility/E2E imports or `firebase/storage` in integration imports in this installed dependency environment. TQ-VSC-011 does not alter package installation or implement later security-rule work.
- Full-suite Crossref network expectation remains unchanged.
- TQ-VSC-012 and all later prompts remain `NOT STARTED`.

## TQ-VSC-012 verification details

### Implementation

- Replaced broad signed-in `/users/{userId}` reads with owner-only read, create, update, and delete access. No public-profile collection was introduced.
- Removed the public demo-project read exception. Project documents now require authenticated ownership or explicit membership.
- Project creation requires `ownerUid` to match the authenticated UID and requires that UID to be present in `members` with the Owner role.
- Project ownership is immutable on client updates. Only the `ownerUid` owner may change `members`, `memberList`, or `organizationId`; non-owner writers must preserve all four protected membership/ownership fields.
- Viewer and Reviewer roles cannot write projects. Corresponding Author, Co-author, Supervisor, and Statistician may update project content but cannot self-promote or alter membership/ownership fields.
- Owner identity is derived only from `ownerUid`, so assigning an `Owner` label in the members map cannot transfer ownership or grant deletion/membership-management authority.
- Version snapshots and audit events remain immutable after creation. Snapshot creation now requires `createdByUid` to match the authenticated writer. File creation requires matching `uploadedByUid`, file updates cannot change it, and deletion is owner-only.
- Added Firebase Emulator configuration plus an executable `test:firestore-rules` package script and the official Rules Unit Testing/CLI dev dependencies.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/firebaseSecurityRules.test.ts src/tests/firebaseConfiguration.test.ts` — exit `0`; PASS, 2/2 files and 16/16 tests.
3. `PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" XDG_CONFIG_HOME=/private/tmp/tehqiq-firebase-config npm run test:firestore-rules` — exit `0`; real Firestore Emulator PASS, 1/1 file and 7/7 tests.
4. `npm test` — exit `1`; 26/29 files passed, 216 tests passed and 2 failed out of 218 executed, with 7 emulator-only tests skipped because the general suite does not start the emulator. Firebase subpath import failures are resolved after restoring the declared Firebase 12.17.0 package. Remaining failures are the existing network-sensitive Crossref assertion and an integration localStorage test where `window.localStorage.setItem` is unavailable under the current Node local-storage option.
5. `npm run build` — exit `0`; PASS, 1,993 Vite modules transformed and the server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
6. `git diff --check` — exit `0`; PASS.

### Emulator acceptance coverage

- User A can read A's profile but cannot read B's private profile.
- A non-member cannot read a project.
- An authorized member can read its project but cannot read another project.
- Viewer cannot edit.
- Co-author cannot self-promote or transfer ownership.
- Owner can perform a valid member-role change while ownership remains fixed.
- Finalized version snapshots cannot be updated or deleted, including by the Owner.

### Compatibility, blockers, and prompt boundary

- No Firestore document migration runs automatically. Current application-created projects already store the owner in both `ownerUid` and `members`. A legacy owner without the members entry can still read by `ownerUid` and can repair the record in an owner-authorized update.
- The rules were verified locally with Firestore Emulator v1.22.0 on OpenJDK 21. Deployment to a real Firebase project was not requested or performed.
- Installing the requested emulator tooling reported seven dependency audit findings (six moderate, one high); no blanket or breaking `npm audit fix` was run.
- Full-suite Crossref and localStorage-environment failures remain outside this prompt.
- TQ-VSC-013 and all later prompts remain `NOT STARTED`.

## TQ-VSC-013 verification details

### Implementation

- Removed the client `logAuditEvent` writer and all client calls that previously supplied their own actor identity and details.
- Added a server-only `POST /api/projects/:projectId/audit-events` append path backed by Firebase Admin SDK.
- The server verifies the Firebase ID token, requires an email-bearing actor, loads the project through Admin Firestore, derives the actor's project role, and rejects non-members.
- Deterministic validation covers role changes, artifact approvals, dataset/analysis approval, AI-artifact disposition, source/claim verification, ethics changes, author sign-off, and exports. Each action is bound to one entity type; Viewer/Reviewer are rejected and role changes are Owner-only.
- Clients cannot provide event ID, project ID, actor, timestamp, before, or after fields. The server establishes ID/actor/project/timestamp and derives before/after from the existing project entity and its latest state-history entry.
- The audited entity must exist. Approval/disposition actions must match the entity's current approved/disposed state, snapshots must remain within a bounded size, rationale is required, and evidence identifiers are validated and deduplicated.
- New append records contain actor, action, entity type/id, before/after, project ID, timestamp, rationale, evidence IDs, and `trustedServerCreated: true`.
- Firestore rules deny client create/update/delete for `auditEvents`, including Owner clients. Admin writes remain append-only because the server uses document `create`, never overwrite/update.
- Added `isTrustedAuditEvent`; legacy/client-shaped records cannot masquerade as trusted history.
- Documented the server-only `FIREBASE_ADMIN_PROJECT_ID`; credentials use Application Default Credentials and no Admin secret is placed in a `VITE_*` variable.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/trustedAudit.test.ts src/tests/firebaseSecurityRules.test.ts src/tests/firebaseConfiguration.test.ts` — exit `0`; PASS, 3/3 files and 23/23 tests.
3. `PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" XDG_CONFIG_HOME=/private/tmp/tehqiq-firebase-config npm run test:firestore-rules` — exit `0`; real Firestore Emulator PASS, 1/1 file and 8/8 tests. The added scenario proves an authenticated Owner cannot create a forged audit event.
4. `npm test` — exit `1`; 27/30 files passed, 223 tests passed and 2 failed out of 225 executed, with 8 emulator-only tests skipped because the general suite does not start the emulator. Remaining failures are the pre-existing Crossref network expectation and localStorage test-environment issue.
5. `npm run build` — exit `0`; PASS, 1,993 Vite modules transformed and the server bundle produced. Existing browser-`crypto` and large-chunk warnings remain.
6. `git diff --check` — exit `0`; PASS.

### Tests and compatibility

- Added seven trusted-audit unit tests covering all ten action/entity mappings, write-role enforcement, Owner-only role events, rejection of forged server fields, bounded request validation, complete trusted record creation, and legacy-event rejection.
- Updated static rules tests to require all client audit mutations to be false.
- Expanded the real emulator suite to prove Owner-level client forgery is denied.
- Existing stored audit documents are not rewritten. Optional legacy aliases permit reading them, but absence of the complete server-established shape and trusted marker prevents them from being treated as trusted.

### Remaining blockers and prompt boundary

- The trusted endpoint requires deployment Application Default Credentials and `FIREBASE_ADMIN_PROJECT_ID`; no live Firebase Admin deployment credentials were available for an end-to-end token test. Deterministic service tests, server compilation, and client-denial emulator tests passed.
- Privileged state mutations still occur through existing project workflows; this prompt secures the high-integrity audit collection and server append validation but does not redesign every state-transition endpoint.
- Firebase Admin installation reports thirteen dependency audit findings (twelve moderate, one high); no breaking blanket audit fix was run.
- Full-suite Crossref and localStorage-environment failures remain outside this prompt.
- TQ-VSC-014 and all later prompts remain `NOT STARTED`.

## TQ-VSC-014 verification details

### Implementation

- Removed the `URL.createObjectURL(file)` fallback from the research upload path. `uploadProjectFile` now either returns verified persistent metadata or rejects; it never returns a transient browser URL as upload success.
- Added deterministic SHA-256 calculation over the selected file bytes before upload.
- Cloud Storage object metadata carries project ID, uploader UID, SHA-256, MIME type, and researcher-upload provenance.
- Successful Firestore research-file metadata records carry the actual path returned by Cloud Storage, download URL, SHA-256, MIME type, size, project ID, uploader UID, timestamp, explicit `Persisted` state, and structured provenance.
- Firestore metadata is written only after object upload and durable download-reference resolution succeed. If that write fails, deletion of the incomplete uploaded object is attempted.
- Every failure throws `ProjectFileUploadError`, which exposes `Local / Unpersisted` and `researchFileRecordCreated: false` and states that no research-file record was created.
- Object filename path separators are neutralized before constructing the project-scoped object path.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/storagePersistence.test.ts` — exit `0`; PASS, 1/1 file and 5/5 tests.
3. `npx vitest run src/tests/storagePersistence.test.ts src/tests/firebaseConfiguration.test.ts src/tests/integration.test.ts` — exit `1`; the new storage suite and Firebase configuration suite passed. Combined result: 2/3 files and 13/14 tests passed. The only failure is the established integration environment issue where `window.localStorage.setItem` is not a function.
4. `npm test` — exit `1`; 28/30 executed files passed, 228/230 executed tests passed, with 1 emulator-only file and 8 tests skipped. The two failures are pre-existing: offline Crossref returns a network-failure message instead of the test's registry-not-found wording, and the jsdom localStorage implementation lacks `setItem` under the current Node option.
5. `npm run build` — exit `0`; PASS, 1,993 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — exit `0`; PASS.

### Tests and compatibility

- Added `src/tests/storagePersistence.test.ts` with deterministic checksum, complete successful metadata, object-upload failure, metadata-write cleanup, and no-object-URL regression coverage.
- No destructive migration is required. Existing file metadata documents remain readable. New successful records add required persistence/provenance fields; failed attempts never create a record.
- The upload function's intentional error contract is stricter: callers that previously received a misleading blob URL now receive an explicit failure and must keep the selected file local or ask the researcher to retry.

### Remaining blockers and prompt boundary

- Cloud Storage access rules remain absent and are explicitly assigned to TQ-VSC-015; they were not implemented in this prompt.
- Cleanup after a metadata-write failure is best effort. A provider failure during deletion may leave an unreferenced Storage object, but it still cannot create or return a successful research-file record.
- Full-suite Crossref and localStorage-environment failures remain outside this prompt.
- TQ-VSC-015 and all later prompts remain `NOT STARTED`.

## TQ-VSC-015 verification details

### Implementation

- Added private-by-default Cloud Storage rules. No path outside `projects/{projectId}/files/{fileId}` has client access.
- Reads require an authenticated owner or explicit member of the path's project, resolved from the existing Firestore project document.
- Creates and updates require Owner, Corresponding Author, Co-author, Supervisor, or Statistician; Viewer and other roles cannot write. Deletes are Owner-only.
- Creation requires the object not to exist, preventing an overwrite from using the less restrictive create grant. Update identity metadata is immutable and must remain tied to the path project and original uploader/checksum/provenance.
- Centralized rules policy caps research uploads at 25 MiB and allows only explicit text, CSV/TSV, JSON, PDF, Word, and Excel MIME types.
- Creation requires matching `projectId`, authenticated `uploaderUid`, a lowercase 64-character SHA-256, and `Researcher Upload` provenance in object metadata.
- Objects with `locked: "true"` metadata cannot be overwritten, unlocked, or deleted through client rules.
- Added Storage emulator configuration and a combined Firestore + Storage rules command because Storage membership checks use Firestore project documents.
- No malware scanning was added or claimed.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" XDG_CONFIG_HOME=/private/tmp/tehqiq-firebase-config npm run test:storage-rules` — exit `0`; real Firestore + Storage Emulator PASS, 1/1 file and 8/8 tests.
3. `npm test` — exit `1`; 28/30 executed files passed, 228/230 executed tests passed, with 2 emulator-only files and 16 tests skipped. The two failures are pre-existing: offline Crossref returns network-failure wording instead of registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 1,993 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Emulator acceptance coverage

- Authorized Co-author creation and member read succeed for a valid project-scoped file.
- Unauthenticated reads and writes fail.
- Viewer upload fails.
- A user authorized for project B cannot read or overwrite project A, and a project A owner cannot write through project B's path.
- Mismatched project/uploader metadata and unsupported executable MIME type fail.
- Files over the centralized 25 MiB limit fail.
- Locked artifacts cannot be overwritten, unlocked, or deleted.
- Unscoped paths are denied.

### Compatibility, blockers, and prompt boundary

- No data migration executes. Existing stored objects remain present, but private-by-default access applies when these rules are deployed. Legacy objects without required metadata remain readable to project members but cannot be overwritten until a deliberate migration or replacement creates policy-compliant metadata.
- The rules were verified locally against Firestore Emulator v1.22.0 and Cloud Storage rules runtime v1.1.3 on OpenJDK 21. Deployment to a live Firebase project was not requested or performed.
- Content-type checks are policy controls, not proof of file contents and not malware scanning.
- TQ-VSC-016 and all later prompts remain `NOT STARTED`.

## TQ-VSC-016 verification details

### Implementation

- Added reusable Express middleware that strictly parses a Bearer token and verifies it with Firebase Admin Auth.
- The middleware resolves project scope from the URL parameter or dedicated project header/body field, loads that project through Admin Firestore, and derives the actor's role from `ownerUid`/`members`. Frontend `userId`, email, role, owner, or membership claims are ignored.
- Added route-specific RBAC: standard project writers may use AI, drafting, methodology, analysis, and trusted-audit routes; Reviewer additionally may invoke peer review; all authenticated project roles may perform DOI lookup for the scoped project.
- Added route-specific serialized-body limits from 16 KiB for DOI lookup through 25 MiB for analysis, while retaining the server-wide parser ceiling.
- Added reusable per-actor/project/route rate-limit hooks with an in-process 60-request/minute policy and structured completion-audit hooks.
- Added safe authentication, authorization, rate-limit, size-limit, lookup, parser, and handler error responses. Raw token-verifier/provider error details remain server logs and are not returned to clients.
- Applied middleware to all seven sensitive POST endpoints. `/api/health` intentionally remains public.
- Added a shared client helper that gets a fresh token from the configured Firebase user's `getIdToken()` and supplies Authorization plus project scope. Updated every current API caller to use it.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/authMiddleware.test.ts src/tests/trustedAudit.test.ts src/tests/firebaseConfiguration.test.ts` — exit `0`; PASS, 3/3 files and 19/19 tests.
3. `npm test` — exit `1`; 29/31 executed files passed, 235/237 executed tests passed, with 2 emulator-only files and 16 tests skipped. The two failures are pre-existing: offline Crossref returns network-failure wording instead of registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 1,994 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Acceptance coverage

- Missing Authorization header returns 401 without invoking token verification.
- Invalid/expired token returns a generic 401 without leaking verifier internals.
- A valid authenticated non-member returns 403.
- A stored Viewer membership returns insufficient-role 403 for a writer-only route.
- A valid Co-author request reaches the handler with UID/email from the verified token and role from stored Firestore membership, even when the body supplies forged owner identity/role/membership fields.
- Rate-limit hook behavior is deterministic and tested.
- A route-audit test enumerates all seven sensitive endpoints and requires the reusable middleware at registration.

### Compatibility, blockers, and prompt boundary

- No data migration is required. API request authentication is intentionally stricter; unsigned legacy calls now fail closed.
- Firebase Not Configured returns 503. Real protected requests require Application Default Credentials plus `FIREBASE_ADMIN_PROJECT_ID`/`GCLOUD_PROJECT`, and clients require valid `VITE_FIREBASE_*` configuration and sign-in.
- The in-memory rate limiter is instance-local and resets on restart; a shared/distributed limiter remains a production deployment consideration.
- There are no server export endpoints in the inspected repository. Existing client-only export generation was not expanded or redesigned.
- TQ-VSC-017 and all later prompts remain `NOT STARTED`.

## TQ-VSC-017 verification details

### Implementation

- Added dependency-free deterministic runtime schemas with typed success/failure results for all non-audit API bodies: generic agent, section drafting, peer review, methodology proposal, DOI lookup, and analysis execution. The privileged audit endpoint continues using its existing strict action/entity/body validator.
- Validators reject non-object bodies, unsupported top-level fields, missing or wrong-typed fields, invalid enums/DOI syntax, non-finite numbers, over-bound collections/strings, mismatched authenticated project scope, malformed analysis entities/options, and incomplete research identifiers.
- Added typed structured-output contracts for generic agent, draft section, peer-review comments, and all eleven methodology fields. Exact keys, required fields, bounded strings/arrays, and finite numbers are enforced after JSON parsing.
- Generic agent calls now request JSON through the SDK response schema and return a validated `result` object instead of unvalidated model text.
- Drafting now requires every declared evidence/number/missing-information array. Invalid JSON or wrong structure returns a 502 validation failure.
- Peer review requires one or two complete comments; missing/empty/arbitrary comment structures are rejected.
- Methodology no longer converts missing model fields into `Researcher input required` after generation. The model must explicitly return every valid field; otherwise no proposal is accepted.
- External analysis-service responses must match the completed analysis envelope before being returned. Invalid external output is logged and execution proceeds through the existing deterministic native engine fallback.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/apiSchemas.test.ts src/tests/authMiddleware.test.ts src/tests/trustedAudit.test.ts` — exit `0`; PASS, 3/3 files and 22/22 tests.
3. `npm test` — exit `1`; 30/32 executed files passed and 243/245 executed tests passed, with 2 emulator-only files and 16 tests skipped. The only failures are pre-existing: offline Crossref returns network-failure wording instead of the test's registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 1,994 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Acceptance coverage

- Malformed privileged analysis bodies and forged/unsupported fields are rejected.
- Methodology body project scope must match the authenticated middleware project.
- Invalid JSON fails parsing and is never accepted as structured model output.
- Structurally malformed agent JSON is rejected.
- Draft JSON missing evidence arrays or containing non-finite numbers is rejected.
- Empty/incomplete peer-review output is rejected.
- Incomplete methodology JSON is rejected rather than filled; only all eleven explicit fields pass.
- Malformed agent, drafting, peer-review and DOI requests are rejected.

### Compatibility, blockers, and prompt boundary

- No persisted documents are migrated. Existing client request shapes are preserved except that malformed or extra top-level fields now fail closed.
- The generic agent success payload intentionally changes from `{ text }` to `{ result }`; the current caller only uses success/failure state and remains compatible.
- SDK response schemas constrain generation but are not trusted as validation; server runtime validation remains authoritative.
- TQ-VSC-018 and all later prompts remain `NOT STARTED`.

## TQ-VSC-018 verification details

### Implementation

- Added a required-field `ResearchArtifact` contract with project/type/title identity, creator/timestamps, source links, structured provenance, verification and approval states, version, optional content hash, demo/synthetic isolation, and lock state.
- Added deterministic backward-compatible adapters for sources, numeric evidence, methodology protocols, datasets, analysis plans, analysis outputs, tables, figures, manuscript sections, reviewer comments, and exports. Original domain records are neither deleted nor reshaped.
- Uploaded research-file metadata now implements the canonical uploaded-document envelope and uses the already calculated SHA-256 checksum as `contentHash`.
- Project Firestore reads, creates, and saves hydrate the canonical projection. Local-storage reads and the demo-project factory use the same adapter.
- Legacy metadata that does not exist is represented as `Not available`; no creator, timestamp, verification, approval, or provenance fact is invented.
- Canonical-only records such as uploaded documents are preserved when legacy projections refresh, and project-level demo status propagates to every adapted artifact.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/researchArtifacts.test.ts src/tests/storagePersistence.test.ts` — exit `0`; PASS, 2/2 files and 11/11 tests.
3. `npm test` — exit `1`; 31/33 executed files passed and 249/251 executed tests passed, with 2 emulator-only files and 16 tests skipped. The only failures are pre-existing: offline Crossref returns network-failure wording instead of the test's registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 1,995 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Acceptance coverage

- Every artifact category named by TQ-VSC-018 has a canonical representation; uploaded documents use the same contract at persistence time.
- Tests prove required canonical metadata, source relationships, checksums, provenance, approval/verification state, and demo/synthetic propagation.
- Existing domain arrays retain their identities during hydration and remain the authoritative application structures.
- Older sparse project documents with absent artifact collections hydrate successfully to an empty canonical projection.
- Existing canonical-only artifacts survive refresh instead of being discarded by legacy adapters.

### Compatibility, blockers, and prompt boundary

- No bulk Firestore migration or destructive data rewrite is required. `ProjectState.researchArtifacts` is optional for stored legacy records and populated at application boundaries.
- The canonical collection is currently a metadata projection; legacy domain collections remain authoritative until future prompts explicitly migrate individual workflows.
- The full-suite failures are unchanged environmental baseline failures and were not introduced by this prompt.
- TQ-VSC-019 and all later prompts remain `NOT STARTED`.

## TQ-VSC-019 verification details

### Implementation

- Added a project-level `EvidenceRecord` distinct from bibliographic source metadata. It records evidence/source identity, document version/hash, exact passage, page/section/paragraph-or-chunk location, extraction method and actor, bounded confidence, verification, researcher review, linked claims, timestamps, and demo/synthetic flags.
- Added deterministic creation validation: blank passages, unlocated evidence, absent extractor identity, and confidence outside 0–1 are rejected. Missing legacy document version/hash is explicitly `Not available`.
- AI-extracted evidence always begins `Needs Review` with pending researcher review. It cannot self-certify. Verification/rejection requires an authenticated researcher UID and non-empty review notes.
- Replaced the claim linker's abstract/placeholder fallback with exact required passage input. At least one concrete location field is mandatory, and the claim links to the new canonical evidence ID.
- Added non-destructive adapters for legacy `extractedPassages` and inline `linkedEvidence`. Only legacy passages with exact text and a concrete location are promoted; unlocated text is deliberately left inline.
- Added document-reader provenance UI for location, evidence ID, extraction method, document version/hash, extractor, confidence, and review state, with researcher verify/reject controls.
- Passage evidence also projects into the TQ-VSC-018 universal artifact collection and preserves source/claim relationships.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/evidenceRecords.test.ts src/tests/researchArtifacts.test.ts src/tests/storagePersistence.test.ts src/tests/writingEvidenceIntegrity.test.ts src/tests/accessibility.test.tsx` — exit `0`; PASS, 5/5 files and 33/33 tests.
3. Source scan for removed `Verified source passage`, `quotePassage ||`, and `Section 3.2` fallbacks — no matches.
4. `npm test` — exit `1`; 32/34 executed files passed and 255/257 executed tests passed, with 2 emulator-only files and 16 tests skipped. The only failures are pre-existing: offline Crossref returns network-failure wording instead of registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
5. `npm run build` — exit `0`; PASS, 1,996 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — exit `0`; PASS.

### Acceptance coverage

- Every new evidence record traces to a source ID, document version/hash state, exact passage, and at least one concrete location coordinate.
- Source metadata and passage evidence are separate records.
- AI extraction is never accepted as verified evidence without attributable researcher review.
- The reader exposes the provenance necessary to audit an evidence passage against its document.
- Backward-compatible adapters preserve traceable legacy passage evidence without inventing locations for untraceable text.

### Compatibility, blockers, and prompt boundary

- No destructive Firestore migration is required. `ProjectState.evidenceRecords` is optional and hydrated from traceable legacy data at existing read/create/save boundaries.
- Inline `SourceRecord.extractedPassages` and `ClaimItem.linkedEvidence` remain readable for existing projects. New claim links include a canonical `evidenceRecordId`.
- Claim-level graph cardinality and claim-verification gating remain existing behavior; those changes belong to TQ-VSC-020 and were not implemented here.
- The full-suite failures are unchanged baseline/environment failures and were not introduced by this prompt.
- TQ-VSC-020 and all later prompts remain `NOT STARTED`.

## TQ-VSC-020 verification details

### Implementation

- Added explicit `ClaimEvidenceLink` graph edges with claim/evidence IDs, Supports/Partially Supports/Contextual/Contradicts relationship, bounded confidence, independent verification and approval states, manuscript sentence IDs, attributable creation/review metadata, and demo/synthetic flags.
- Added `ManuscriptSentenceClaimLink` and deterministic sentence traversal resolving sentence → claim → graph edge → exact evidence passage → source → page/section/chunk.
- Added graph creation, idempotent pair upsert, attributable approve/reject review, integrity validation, sentence-link validation, and backward-compatible legacy-edge adaptation.
- Graph integrity detects orphan claims/evidence/sources, duplicate edges, invalid confidence, broken sentence links, missing evidence-to-claim backlinks, and demo contamination.
- Claim Matrix lets the researcher deliberately create new passage evidence or reuse a selected existing record, choose a supporting/contradicting relationship and confidence, review the graph edge, and inspect sentence-support traversal. It never selects the first source automatically.
- New edges always start `Unverified` / `Pending Review`; link review requires an authenticated researcher UID and rationale. Existing legacy links adapt to the same pending state instead of inheriting implied approval.
- Claim verification in the UI now requires a non-contradictory, researcher-verified evidence record and a verified/approved graph edge. Source IDs alone are no longer supplied as evidence IDs from this UI.
- Writing evidence accepts canonical graph evidence only when the claim is researcher reviewed, the passage is researcher verified, the edge is verified/approved, the relationship is not contradictory, and source provenance is verified. Legacy reviewed evidence remains backward-compatible.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/claimEvidenceGraph.test.ts src/tests/evidenceRecords.test.ts src/tests/researchArtifacts.test.ts src/tests/writingEvidenceIntegrity.test.ts src/tests/unit.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/accessibility.test.tsx` — exit `0`; PASS, 7/7 files and 63/63 tests.
3. `npm test` — exit `1`; 33/35 executed files passed and 261/263 executed tests passed, with 2 emulator-only files and 16 tests skipped. The only failures are pre-existing: offline Crossref returns network-failure wording instead of registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 1,997 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Acceptance coverage

- A claim can link to multiple evidence records, and one evidence record can link to multiple claims with reciprocal backlinks.
- Contradiction is a first-class graph relationship and retains its direction through researcher review.
- Duplicate/orphan/broken/backlink integrity failures are deterministic and test-covered.
- “Why is this sentence supported?” traversal exposes exact passage and source location rather than stopping at source metadata.
- Graph creation and legacy adaptation never auto-verify or auto-approve links.

### Compatibility, blockers, and prompt boundary

- No destructive data migration is required. `claimEvidenceLinks` and `manuscriptSentenceClaimLinks` are optional stored collections hydrated alongside existing evidence/artifact adapters.
- Existing inline `linkedEvidence` remains readable. Traceable legacy entries receive graph edges only when their canonical passage record exists, and those edges start pending human review.
- The generic lower-level claim state machine retains backward-compatible call signatures; the Claim Matrix applies the new graph eligibility gate. Server-authoritative transition hardening belongs to TQ-VSC-021 and was not implemented.
- The full-suite failures are unchanged baseline/environment failures and were not introduced by this prompt.
- TQ-VSC-021 and all later prompts remain `NOT STARTED`.

## TQ-VSC-021 verification details

### Implementation

- Added a Firebase Admin transaction endpoint for eight sensitive transitions: Source Verified, Claim Verified, Dataset Approved/Locked, Analysis Approved for Manuscript, Manuscript Locked, Ethics Approved, Author Signed Off, and Submission Ready.
- The server derives actor identity/role from verified authentication and stored project membership, rejects unsupported/client-forged fields, enforces bounded rationale/evidence IDs, and uses optimistic integrity revisions.
- Transition-specific prerequisites require source provenance, approved graph evidence, dataset anonymization/review, analysis dataset/plan provenance, prior manuscript approval, researcher-supplied ethics identifiers when required, attributable author authority, and complete submission prerequisites.
- Each successful transaction atomically updates the current Firestore project, creates an immutable trusted `StateTransitionRecord` in `/stateTransitions`, and advances a SHA-256 digest/revision covering privileged states and locked content.
- Existing integrity digests are checked before every transition. A direct privileged mutation, stale revision, locked manuscript rewrite, or locked dataset identity change blocks the next trusted operation with a conflict.
- Firestore rules deny all client create/update/delete operations on transition history and prevent clients from changing trusted integrity metadata or `submissionState`, including Owner clients.
- Source verification, claim verification, dataset approval/lock, analysis manuscript approval, and manuscript lock UI paths now request the trusted server transition and replace local state only with the returned trusted project.
- Ethics approval, author sign-off, and Submission Ready are supported by the trusted service even though the current inspected UI exposes no direct privileged mutation control for those states.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/trustedTransitions.test.ts src/tests/firebaseSecurityRules.test.ts src/tests/authMiddleware.test.ts src/tests/unit.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/claimEvidenceGraph.test.ts src/tests/lifecycle.test.ts` — exit `0`; PASS, 7/7 files and 69/69 tests.
3. `PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" XDG_CONFIG_HOME=/private/tmp/tehqiq-firebase-config npm run test:firestore-rules` — sandbox attempt could not bind emulator ports; rerun with approved local-port access exited `0`, PASS, 1/1 file and 10/10 real emulator tests.
4. `npm test` — exit `1`; 34/36 executed files passed and 271/273 executed tests passed, with 2 emulator-only files and 18 tests skipped. The only failures are pre-existing: offline Crossref returns network-failure wording instead of registry-not-found wording, and jsdom localStorage lacks `setItem` under the current Node option.
5. `npm run build` — exit `0`; PASS, 1,998 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — exit `0`; PASS.

### Acceptance coverage

- Direct client writes cannot forge trusted integrity, Submission Ready state, or immutable transition records, including as project Owner.
- Server validation rejects unsupported fields, insufficient roles, missing prerequisites, stale revisions, repeated locks/sign-offs, and integrity mismatches.
- Tests exercise all eight named sensitive transitions and verify immutable server provenance/hashes.
- Direct privileged-state mutation and direct rewriting of locked manuscript content are deterministically detected after the integrity baseline exists.

### Compatibility, blockers, and prompt boundary

- Existing projects require no bulk migration. Their first trusted transition establishes revision 1 and a privileged-state digest from the current record.
- The system cannot retrospectively prove whether a legacy project was manipulated before its first integrity baseline; it preserves that state as pre-baseline legacy data rather than fabricating attestation.
- Admin transitions require configured Firebase Admin credentials. Offline/local-only projects cannot claim trusted sensitive transitions.
- The two full-suite failures are unchanged baseline/environment failures and were not introduced by this prompt.
- TQ-VSC-022 and all later prompts remain `NOT STARTED`.

## TQ-VSC-022 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Normalized Crossref, OpenAlex, DataCite, Europe PMC, and PubMed/NCBI E-utilities adapters behind one result contract with stable provider IDs, provider record IDs, identifier maps, one `retrievedAt` value, and field-level provenance.
- Removed invented fallback titles, authors, publication years, venues, and publishers from provider lookup and Crossref candidate search. Missing provider fields remain absent.
- Added deterministic `not_found`, `rate_limited`, `provider_error`, `network_error`, `invalid_request`, and `invalid_response` classifications, including HTTP status and numeric `Retry-After` preservation where available.
- Implemented direct PMID lookup and DOI-to-PMID resolution with NCBI ESearch/ESummary. PubMed is available without a key at the normal three-request-per-second allowance and accepts an optional server-side API key for the higher ten-request-per-second allowance.
- The protected DOI proxy supplies optional `NCBI_API_KEY`/`NCBI_EMAIL`, preserves DOI/PMID/PMCID and provider identity, and reuses the adapter retrieval timestamp instead of generating inconsistent provenance timestamps.

### Files changed and migrations

- `src/lib/metadataProviders.ts`
- `src/types.ts`
- `server.ts`
- `src/tests/metadataProviderAdapters.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No destructive data migration is required. Optional `providerId` fields are backward-compatible with existing provenance records; previously stored records remain readable.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/metadataProviderAdapters.test.ts` — exit `0`; PASS, 1/1 file and 27/27 tests.
3. `npm test` — exit `1`; 35/37 executed files passed and 298/300 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures are unchanged pre-existing failures: the network-dependent Phase 3 Crossref assertion expects not-found wording while the environment returns a truthful network error, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 1,998 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. Provider fallback scan for `Untitled`, `Unknown Author`, `Unspecified`, current-year fallbacks, and the obsolete private-key requirement — no matches.
6. `git diff --check` — exit `0`; PASS before the tracker update and rerun after documentation completion.

### Acceptance coverage, compatibility, and blockers

- Mocked success, not-found, rate-limit, provider HTTP error, and network error behavior passes for all five adapters.
- Tests cover no-key PubMed operation, optional-key query propagation, DOI ESearch resolution, identifier preservation, consistent timestamps/provenance, and absent-field behavior.
- `NCBI_API_KEY` and `NCBI_EMAIL` are optional server configuration; their absence does not disable PubMed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-022.
- TQ-VSC-023 and all later prompts remain `NOT STARTED`.

## TQ-VSC-023 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a standalone specialist-provider layer for Unpaywall-compatible DOI OA discovery, arXiv metadata lookup/search, and DOAJ metadata lookup/search without implementing TQ-VSC-024's multi-provider `SearchExecution` orchestration.
- Declared each provider's capabilities, supported identifiers, required/optional configuration, rate-handling contract, and provider-supplied-links-only full-text policy.
- Unpaywall requires a configured contact email and otherwise returns `not_configured` without making a request. Its OA state and access/PDF URLs are preserved only when returned by the API.
- arXiv supports modern/legacy/versioned arXiv IDs and query search, parses official Atom metadata, and declares the provider-requested three-second inter-request interval.
- DOAJ supports DOI and DOAJ record lookup plus bounded article metadata search. Full-text links and licenses are retained only when present in the DOAJ response.
- All adapters preserve stable provider/record IDs, supplied DOI/arXiv/DOAJ identifiers, one retrieval timestamp, field-level provenance, HTTP status, numeric `Retry-After`, and truthful not-found/rate/provider/network states.

### Files changed and migrations

- `src/lib/specialistDiscoveryProviders.ts` (created)
- `src/tests/specialistDiscoveryProviders.test.ts` (created)
- `src/lib/metadataProviders.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The shared provider identifier/error unions were extended additively; persisted schemas were not rewritten.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/specialistDiscoveryProviders.test.ts` — exit `0`; PASS, 1/1 file and 22/22 tests.
3. `npx vitest run src/tests/metadataProviderAdapters.test.ts src/tests/specialistDiscoveryProviders.test.ts` — exit `0`; PASS, 2/2 files and 49/49 tests.
4. `npm test` — exit `1`; 36/38 executed files passed and 320/322 executed tests passed, with 2 emulator-only files and 18 tests skipped. The only failures are the unchanged baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
5. `npm run build` — exit `0`; PASS, 1,998 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Mocked tests cover success, not configured, not found, rate-limited, provider error, network error, invalid identifiers, identifier normalization, provenance/timestamp preservation, declared capabilities/configuration/rate handling, bounded search, and absent access-link behavior.
- No adapter scrapes HTML, bypasses access controls, downloads copyrighted full text, or synthesizes access/PDF URLs.
- Configuration and access discovery are adapter-level in this prompt. Server routing and multi-provider search execution belong to TQ-VSC-024 and were not implemented.
- The full suite remains red only for the two established baseline/environment failures; neither was introduced by TQ-VSC-023.
- TQ-VSC-024 and all later prompts remain `NOT STARTED`.

## TQ-VSC-024 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added backward-compatible `SearchExecution`, `SearchProviderExecution`, `SearchExecutionSource`, and concept/provider lifecycle types. An execution preserves `searchId`, project scope, context, concepts/synonyms, provider-specific syntax, selected providers, filters, design/execution/review/import timestamps, returned/imported source IDs, aggregate/per-provider counts, warnings, and errors.
- Added deterministic query compilation for Crossref, OpenAlex, PubMed, Europe PMC, arXiv, and DOAJ. A fixed design and design timestamp reproduce the same execution record and exact syntax.
- Added six distinct executable provider adapters. Every selected provider runs through its own adapter and records its own status, timing, count, source IDs, warnings, and errors; one provider failure does not get relabeled as another provider or erase successful results.
- Added a protected project-writer endpoint with project-scope matching, strict bounded request validation, existing authentication/RBAC/rate/body controls, and server-side provider execution.
- Replaced the query-copy-only Search Planner with the requested design/edit → select → execute → review → import workflow and mounted it in Literature Search. Import requires explicit researcher selection and creates `Unverified` source metadata with search/provider provenance.
- Crossref-only execution remains explicitly Crossref-only. It cannot produce provider execution records or result attribution for unexecuted providers.

### Files changed and migrations

- `src/lib/searchExecution.ts` (created)
- `src/tests/searchExecution.test.ts` (created)
- `src/types.ts`
- `src/server/apiSchemas.ts`
- `server.ts`
- `src/components/views/SearchPlannerView.tsx`
- `src/App.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.searchExecutions` is optional, and legacy `searchStrategies` remains readable for backward compatibility.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/searchExecution.test.ts src/tests/metadataProviderAdapters.test.ts src/tests/specialistDiscoveryProviders.test.ts` — exit `0`; PASS, 3/3 files and 57/57 tests.
3. `npm test` — exit `1`; 37/39 executed files passed and 328/330 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,000 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Tests verify reproducible design construction, distinct syntax for all six providers, one independent adapter call per selected provider, exact provider/result attribution, stable returned source IDs, per-provider errors/rate warnings, missing-adapter truthfulness, bounded project-scoped validation, and the Crossref-only mislabeling regression.
- Search results are metadata candidates, not verified evidence. Imports stay `Unverified`; records missing title/year/venue are labeled as unavailable and require researcher input before import rather than receiving invented compatibility values.
- Provider result limits are bounded to 100 per execution/provider. The server has existing request rate limiting, while provider-level rate responses are preserved for review; distributed scheduling/backoff is not implemented.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-024.
- TQ-VSC-025 and all later prompts remain `NOT STARTED`.

## TQ-VSC-026 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- TQ-VSC-025 is not implemented. Added only the minimum backward-compatible `ApprovedSearchPlan` contract required by this prompt: project scope, exact context/concepts/provider syntax/filters, and attributable researcher approval. No search-strategy proposal agent was implemented.
- Added a deterministic `LiteratureRetrievalAgent` that orchestrates only the real Crossref, OpenAlex, PubMed, Europe PMC, arXiv, and DOAJ tools already implemented by TQ-VSC-024. No LLM participates in retrieval or bibliographic record creation.
- The agent rejects missing/mismatched approval before invoking any tool, limits the callable tool map to providers named in the approved plan, and passes each provider its exact approved syntax and filters.
- Output contains only actual successful provider records, normalized metadata/provenance, provider failures, normalization warnings, and the complete reproducible `SearchExecution` envelope.
- Provider errors yield `Partial` or `Failed` status. The agent never creates sources (`createdSourceIds` is structurally always an empty tuple); records returned alongside a provider failure are deterministically discarded from agent records and execution provenance.
- Added a protected, verified-email project-writer endpoint with project-scope validation, strict allowed fields, attributable approval checks, bounded syntax/result limits, and existing API rate/body controls.

### Files changed and migrations

- `src/lib/literatureRetrievalAgent.ts` (created)
- `src/tests/literatureRetrievalAgent.test.ts` (created)
- `src/types.ts`
- `src/server/apiSchemas.ts`
- `server.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The approved-plan and retrieval-result types are additive and no new persisted collection is required.

### Verification and tests

1. Clean-boundary check after superseding TQ-VSC-025: `git status --short --branch && npm run lint` — clean `main` at TQ-VSC-024 checkpoint; typecheck PASS.
2. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
3. `npx vitest run src/tests/literatureRetrievalAgent.test.ts src/tests/searchExecution.test.ts src/tests/metadataProviderAdapters.test.ts src/tests/specialistDiscoveryProviders.test.ts` — exit `0`; PASS, 4/4 files and 64/64 tests.
4. `npm test` — exit `1`; 38/40 executed files passed and 335/337 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
5. `npm run build` — exit `0`; PASS, 2,000 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Tests cover approved-plan schema/project scope, attributable approval, exact provider syntax, allowed-tool isolation, actual record/provenance preservation, total failure, partial success, adversarial records returned alongside failure, and pre-tool rejection of unapproved plans.
- A provider failure cannot generate a source: total/partial/adversarial failure paths all retain `createdSourceIds: []`, and failed-provider records are absent from both agent records and normalized `SearchExecution` results/source IDs.
- This prompt exposes a controlled server agent endpoint but does not add automatic source persistence or a retrieval UI; researcher review/import remains the existing TQ-VSC-024 boundary.
- TQ-VSC-025 remains `NOT STARTED`; only its minimum approved-plan input contract was added as permitted prerequisite compatibility. TQ-VSC-027 and all later prompts remain `NOT STARTED`.

## TQ-VSC-027 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS. Built on the completed, uncommitted TQ-VSC-026 working tree without modifying its behavior.
- Added deterministic source deduplication with identifier priority: canonicalized DOI, PMID, PMCID, arXiv ID, then named other stable identifiers and retained provider aliases.
- When stable identifiers are absent and non-conflicting, bibliographic matching requires exact punctuation/diacritic-insensitive normalized title plus the same publication year and exact normalized first author. Partial/vague title similarity, different years/authors, or conflicting same-scheme stable IDs do not merge.
- Merged records retain a stable canonical source ID, every provider/source alias and identifier, per-field preferred source IDs, chosen field-level provenance, and all differing field values as `Unresolved` conflicts. No conflicting value is silently treated as verified.
- Canonical preference is deterministic: an already-established canonical record, then verified metadata, then metadata completeness, then lexical source ID. The upsert boundary preserves an existing library ID so evidence/source relationships are not orphaned by later imports.
- Routed direct DOI, BibTeX/RIS/CSL, candidate, and multi-provider search imports through the central application upsert boundary. DOI imports now preserve returned PMID/PMCID/provider record ID and use one source ID consistently in transition history.

### Files changed and migrations

- `src/lib/sourceDeduplication.ts` (created)
- `src/tests/sourceDeduplication.test.ts` (created)
- `src/types.ts`
- `src/App.tsx`
- `src/components/views/SourceLibraryView.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. Canonical ID, arXiv/other stable IDs, provider aliases, preferred field sources, and conflict collections are optional fields populated on new duplicate merges. Legacy sources remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/sourceDeduplication.test.ts src/tests/literatureRetrievalAgent.test.ts src/tests/searchExecution.test.ts` — exit `0`; PASS, 3/3 files and 25/25 tests.
3. `npm test` — exit `1`; 39/41 executed files passed and 345/347 executed tests passed, with 2 emulator-only files and 18 tests skipped. The only failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,002 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Duplicate fixtures cover DOI variants, PMID, PMCID, modern/versioned arXiv IDs, other stable identifier schemes, and conservative exact bibliographic matching.
- Conflict fixtures verify PMID-linked records with disagreeing DOI/title values merge under one canonical source while retaining both provider values, their provenance, an explicit preferred source, and `Unresolved` conflict state.
- Negative fixtures verify vague title similarity, changed year/author, and conflicting DOI-only records never merge.
- Determinism and incremental-upsert fixtures verify input order stability and preservation of the existing canonical library ID while accepting missing fields from a richer alias.
- Existing evidence records that reference a previously imported source ID remain stable because incremental imports prefer the established canonical ID. No global rewrite of historical source IDs was performed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-027.
- TQ-VSC-028 and all later prompts remain `NOT STARTED`.

## TQ-VSC-028 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a project-scoped, additive eligibility-criteria contract. Each criterion is explicitly approved by an attributable researcher and contains deterministic title/abstract terms plus its Include/Exclude role.
- Added a deterministic `LiteratureScreeningAgent` that returns only `Suggested Include`, `Suggested Exclude`, or `Uncertain`, with criterion IDs, per-criterion reasons, confidence, and the immutable proposal label `AI Proposal — Researcher Review Required`.
- Exclusion matches take precedence. An Include suggestion requires every approved inclusion criterion to match and no exclusion to match. Missing criteria or non-deterministic criteria fail safely to `Uncertain`; missing abstracts remain explicitly disclosed as title-only screening.
- Added the mounted Literature Screening Workbench in the existing Literature & Gap step. It supports explicit criterion approval, per-source suggestion runs, separate researcher decisions, required rationale, attributable actor metadata, and append-only-in-record decision/override audit events.
- A suggestion never populates a researcher decision. The workbench displays `Not decided` until a researcher explicitly records Included, Excluded, or Uncertain.

### Files changed and migrations

- `src/lib/literatureScreeningAgent.ts` (created)
- `src/components/views/LiteratureScreeningWorkbench.tsx` (created)
- `src/tests/literatureScreeningAgent.test.ts` (created)
- `src/types.ts`
- `src/App.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.screeningCriteria` and `ProjectState.literatureScreening` are optional, so existing stored projects load unchanged and hydrate to empty workbench collections at render time.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/literatureScreeningAgent.test.ts src/tests/sourceDeduplication.test.ts src/tests/literatureRetrievalAgent.test.ts` — exit `0`; PASS, 3/3 files and 22/22 tests.
3. `npm test` — exit `1`; 40/42 executed files passed and 350/352 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Tests cover include, exclude, uncertain/missing-input, title-only abstract absence, proposal/researcher-decision separation, required rationale, actor attribution, suggestion preservation, and explicit override auditing.
- Screening is intentionally deterministic and limited to literal approved terms; nuanced semantic assessment remains `Uncertain` unless a future validated AI evaluator is configured. This limitation is visible rather than masked with fabricated certainty.
- Decision audit events are persisted with the project record but are not yet trusted-server immutable events; server-side screening transition hardening was not required by this prompt and remains a risk for later architecture work.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-028.
- TQ-VSC-029 and all later prompts remain `NOT STARTED`.

## TQ-VSC-029 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a unified deterministic router recognizing PDF, DOCX, PPTX, XLS/XLSX, CSV/TSV, JSON, TXT, Markdown, TeX, common image formats, common audio formats, and common video formats by extension with MIME fallback. Unknown inputs are explicitly `Unsupported`.
- Added the complete `DocumentIngestionJob` lifecycle vocabulary: `Uploaded`, `Queued`, `Processing`, `Parsed`, `Requires Review`, `Failed`, and `Unsupported`, with timestamped status history and truthful diagnostics.
- Every routed job preserves project/file identity, byte size, content SHA-256, category, actor, demo/synthetic isolation, parser provenance, extracted blocks, warnings, and errors.
- Connected XLS/XLSX, CSV/TSV, and JSON routes directly to the existing `parseAndProfileDataset` implementation. The job retains the resulting dataset, matching dataset/job hash, parser provenance, and a bounded extracted table preview. Parsing or PII warnings produce `Requires Review` rather than silent acceptance.
- Added deterministic paragraph-block parsing for TXT, Markdown, and TeX. Empty text requires review. Rich-document, image/OCR, and audio/video inputs are recognized and remain `Queued` with explicit `Not Configured` warnings because TQ-VSC-030/031 parsers were not implemented.
- Added a typed adapter seam so later parsers can return structured blocks, provenance, warnings, and either `Parsed` or `Requires Review`; thrown adapter errors become `Failed` without fabricated output.

### Files changed and migrations

- `src/lib/documentIngestionRouter.ts` (created)
- `src/tests/documentIngestionRouter.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.documentIngestionJobs` is optional, and all new job, status, block, and parser-provenance types are additive. Existing stored projects remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/documentIngestionRouter.test.ts src/tests/storagePersistence.test.ts` — exit `0`; PASS, 2/2 files and 38/38 tests.
3. `npm test` — exit `1`; 41/43 executed files passed and 383/385 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Parameterized fixtures verify routing for every requested category, including both XLS/XLSX and CSV/TSV variants, plus MIME fallback and unknown-format rejection.
- Lifecycle fixtures cover `Uploaded`, `Queued`, `Processing`, `Parsed`, `Requires Review`, `Failed`, and `Unsupported`; no recognized-but-unconfigured parser claims to have parsed content.
- Fixtures verify SHA-256 preservation, dataset/job hash consistency, dataset connection, bounded extracted blocks, parser provenance, warnings, failures, and status history.
- TQ-VSC-030 rich-document parsing and TQ-VSC-031 media transcription remain intentionally unimplemented. Their categories queue at a typed adapter boundary with explicit `Not Configured` warnings.
- Jobs are modeled for backward-compatible project persistence, but no new upload UI or server queue was required by this prompt; callers must persist returned jobs through an authorized project path.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-029.
- TQ-VSC-030 and all later prompts remain `NOT STARTED`.

## TQ-VSC-030 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Confirmed that Python/Docling is not present in the repository/runtime and did not fabricate a local parser. Added a configurable self-hosted/Cloud Run Docling-compatible provider using the server-side `DOCUMENT_PARSER_SERVICE_URL` environment variable.
- Added a typed rich-document provider interface and adapter factory for PDF, DOCX, and PPTX routes. The adapter posts bounded structured JSON containing project/artifact identity, filename, MIME type, format, and base64 file bytes to the configured `/parse` service endpoint.
- Added strict runtime validation for parser identity/version, review state, warnings, block IDs/types, table rows, page numbers, section names, table references, and image references. Malformed, provenance-free, oversized, non-JSON, or HTTP-error responses fail closed through the ingestion router.
- Extended extracted blocks additively with `Image` block type plus page, section, table, and image reference fields. Normalization preserves those references both as typed fields and a deterministic source-location string.
- Missing/invalid service configuration returns `Requires Review`, no blocks, and `DOCUMENT_PARSER_SERVICE_URL Not Configured`; it can never report `Parsed`. A configured service that returns no blocks also resolves to `Requires Review` regardless of its claimed state.
- Added bounded request timeouts and response-size enforcement. Parser-returned warnings and `requiresReview` are preserved rather than silently upgraded.

### Files changed and migrations

- `.env.example`
- `src/lib/richDocumentParser.ts` (created)
- `src/tests/richDocumentParser.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. New extracted-block reference fields and the `Image` block type are additive. Existing ingestion jobs and stored projects remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/richDocumentParser.test.ts src/tests/documentIngestionRouter.test.ts` — exit `0`; PASS, 2/2 files and 40/40 tests.
3. `npm test` — exit `1`; 42/44 executed files passed and 390/392 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Mocked integration fixtures exercise PDF, DOCX, and PPTX through the real TQ-VSC-029 router and confirm the outbound request contract and `Parsed` lifecycle.
- Fixtures verify exact preservation of page/section/table/image references, provider ID/version, service warnings, `Requires Review`, malformed-response failure, and the no-block fail-closed rule.
- Both direct-provider and full-router fixtures prove an absent `DOCUMENT_PARSER_SERVICE_URL` never reports `Parsed`.
- Deployment must provide a reachable trusted parser service and apply its own authentication/network policy. This prompt does not claim Docling availability or parsing quality without that service.
- TQ-VSC-031 media transcription remains intentionally unimplemented; image/audio/video routes remain at the TQ-VSC-029 Not Configured boundary.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-030.
- TQ-VSC-031 and all later prompts remain `NOT STARTED`.

## TQ-VSC-031 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Confirmed no Whisper or transcription runtime exists in the repository and did not fabricate transcripts. Added a configurable Whisper-compatible/self-hosted provider using the server-only `TRANSCRIPTION_SERVICE_URL`.
- Added a mandatory per-request privacy-routing hook. The hook receives project/artifact/file identity, media type, MIME type, and byte size before transmission. Missing policy or a blocked decision sends no bytes, creates no transcript, and returns `Requires Review` with an explicit diagnostic.
- Added strict runtime validation for provider ID/version, transcript version, warnings, language/confidence, segment IDs/text, monotonic timestamps, segment confidence, and optional speaker/language metadata. HTTP, malformed JSON, schema, timestamp, and size failures fail closed through the TQ-VSC-029 ingestion lifecycle.
- Audio/video outputs retain timestamped extracted blocks plus a structured transcript with exact segments, language metadata, confidence/speaker data when supplied, provider/version provenance, privacy route, transcript version, locally computed SHA-256, and `Needs Review` state.
- Transcription output always requires researcher review before evidence use. Empty provider output creates no transcript and remains `Requires Review`; no missing transcript content is invented.

### Files changed and migrations

- `.env.example`
- `src/lib/mediaTranscriptionProvider.ts` (created)
- `src/tests/mediaTranscriptionProvider.test.ts` (created)
- `src/lib/documentIngestionRouter.ts`
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `DocumentIngestionJob.transcript`, transcript/segment contracts, and timestamp/language/confidence/speaker block fields are optional additive fields. Existing jobs and stored projects remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. Initial focused run identified one overly broad test-message expectation while the implementation correctly failed closed; the expectation was aligned to the precise diagnostic.
3. `npx vitest run src/tests/mediaTranscriptionProvider.test.ts src/tests/documentIngestionRouter.test.ts` — exit `0`; PASS, 2/2 files and 40/40 tests.
4. `npm test` — exit `1`; 43/45 executed files passed and 397/399 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
5. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Fixtures prove absent service configuration and absent privacy routing never call a provider and never create a transcript.
- A blocked privacy decision is enforced before network transmission, while approved self-hosted routes preserve outbound privacy-route attribution.
- Mocked audio and video integrations preserve timestamps, language, language confidence, segment confidence, speaker, version, provider provenance, locally calculated transcript hash, and `Needs Review` state.
- Failure fixtures cover provider HTTP errors and invalid timestamps, with no partial transcript or blocks accepted.
- Deployment must provide a reachable trusted transcription service and an application privacy router. The repository does not claim Whisper availability or transcript accuracy without these controls.
- TQ-VSC-032 and all later prompts remain `NOT STARTED`.

## TQ-VSC-032 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic full-text chunk model retaining `sourceId`, project/job identity, original document SHA-256 and version, global chunk index, exact text, page/section or media timestamps, demo/synthetic flags, and parser/block provenance.
- Added surrounding-context references containing original extracted-block ID/location, exact character start/end offsets, and previous/next chunk IDs. Chunk IDs are deterministic hashes of the document/source/version/block/index/offset/text identity and do not change with processing time.
- Added bounded whitespace-aware chunk splitting with configurable maximum and overlap. Text blocks are chunked exactly; table rows are serialized without inference. Image/non-text blocks and text blocks without an original location are skipped with explicit warnings rather than becoming untraceable retrieval units.
- Added `traceChunkToDocumentLocation`, which verifies project, ingestion job, document hash, parser, block, location, offsets, and reconstructed text before resolving a chunk to its original extracted block. Tampered text or provenance fails closed.
- Kept chunk provenance independent of embeddings: no embedding provider, model, vector, or embedding-version field is part of the chunk schema or chunking function.

### Files changed and migrations

- `src/lib/fullTextChunks.ts` (created)
- `src/tests/fullTextChunks.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.fullTextChunks` and all chunk/context/provenance contracts are optional additive fields. Existing ingestion jobs and stored projects remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/fullTextChunks.test.ts src/tests/documentIngestionRouter.test.ts src/tests/richDocumentParser.test.ts src/tests/mediaTranscriptionProvider.test.ts` — exit `0`; PASS, 4/4 files and 53/53 tests.
3. `npm test` — exit `1`; 44/46 executed files passed and 403/405 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Fixtures verify source/document identity, document version/hash, page/section, media timestamps, chunk index, exact text, parser/block provenance, adjacent context references, deterministic IDs, overlap splitting, and table handling.
- Every emitted fixture chunk successfully resolves through `traceChunkToDocumentLocation`; text, location, or identity tampering returns no match.
- Invalid document state/hash/version/parser provenance fails closed. Blocks lacking extractable content or original location generate warnings and no chunks.
- Chunk creation is implemented as an explicit post-ingestion utility; callers must persist returned chunks through an authorized project path. Retrieval indexing/vector storage was not added because embeddings and retrieval infrastructure are outside this prompt.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-032.
- TQ-VSC-033 and all later prompts remain `NOT STARTED`.

## TQ-VSC-033 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a structured `EvidenceExtractionAgent` contract that accepts only a bounded set of supplied full-text chunks plus a project-scoped question/claim. All chunks must share project, source, document hash, and document version before the extraction tool is invoked.
- Output contains a proposition, exact passages/chunk IDs, explicit context/population/method/result/limitations fields, Supports/Contradicts/Neutral/Unclear classification, and bounded confidence.
- Available factual fields and the proposition must be verbatim-supported by their cited supplied chunks. Exact passages must be literal substrings of their named chunk. Unknown IDs, invented text, extra fields, malformed classifications/confidence, and mixed provenance fail closed.
- Missing fields require the exact `Not available in supplied chunks.` state and cannot cite evidence. The agent never fills absent information with plausible content.
- Accepted output creates deterministic canonical `EvidenceRecord` IDs while preserving source ID, document hash/version, chunk reference, page/section, exact passage, extractor identity, confidence, and optional linked claim. Every proposal begins `Needs Researcher Review`; every generated evidence record begins `Needs Review` with pending human review.
- The extraction boundary accepts an injected proposal tool but does not invoke unrestricted model knowledge or silently fall back when no extractor is configured.

### Files changed and migrations

- `src/lib/evidenceExtractionAgent.ts` (created)
- `src/tests/evidenceExtractionAgent.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.evidenceExtractionProposals` and the extraction proposal/field/passage contracts are optional additive fields. Existing evidence records, chunks, and stored projects remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/evidenceExtractionAgent.test.ts src/tests/fullTextChunks.test.ts src/tests/evidenceRecords.test.ts` — exit `0`; PASS, 3/3 files and 19/19 tests.
3. `npm test` — exit `1`; 45/47 executed files passed and 410/412 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Positive fixtures verify proposition, exact passage/chunk ID, source/document provenance, explicit evidence dimensions, relationship/confidence, deterministic evidence IDs, and initial researcher-review states.
- Hallucination traps reject invented propositions and invented context, population, method, result, or limitations even when a real chunk ID is attached.
- Additional traps reject non-exact passages, unknown chunk IDs, fabricated missing-state text, evidence links on missing fields, unsupported output keys, invalid relationship/confidence, and mixed-source document chunks.
- Verbatim grounding is intentionally conservative: abstractive paraphrases are rejected even when semantically reasonable because deterministic support cannot otherwise be proven at this boundary.
- A configured model/tool and protected persistence/API integration remain deployment concerns; this prompt implements and tests the agent/domain boundary without adding TQ-VSC-034 synthesis behavior.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-033.
- TQ-VSC-034 and all later prompts remain `NOT STARTED`.

## TQ-VSC-034 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a structured `LiteratureSynthesisAgent` boundary that receives only supplied `EvidenceRecord` objects and rejects any record not both `Researcher Verified` and backed by attributable reviewer identity/timestamp before invoking the synthesis tool.
- Output includes themes, supporting and conflicting evidence IDs, methodological differences, context differences, limitations, unresolved questions, and candidate synthesis statements. All collections use a deterministic shared item contract and stable generated item IDs.
- Every `Evidence-Grounded` factual item must carry at least one supporting or conflicting evidence ID. Every ID must refer to the supplied researcher-verified evidence set; unknown IDs and duplicate input identities fail closed.
- One evidence record cannot be labeled as both supporting and conflicting within the same item. Unsupported content with no evidence link is accepted only when explicitly classified `Interpretation` or `Hypothesis`, keeping it distinct from factual synthesis.
- Schema validation rejects extra fields, invalid classifications, malformed collections, and unbounded text/arrays. Accepted synthesis remains a proposal with `Needs Researcher Review` and retains its synthesizer identity and aggregate source evidence IDs.

### Files changed and migrations

- `src/lib/literatureSynthesisAgent.ts` (created)
- `src/tests/literatureSynthesisAgent.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.literatureSynthesisProposals` and the synthesis proposal/item contracts are optional additive fields. Existing evidence and project records remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/literatureSynthesisAgent.test.ts src/tests/evidenceExtractionAgent.test.ts src/tests/evidenceRecords.test.ts` — exit `0`; PASS, 3/3 files and 25/25 tests.
3. `npm test` — exit `1`; 46/48 executed files passed and 422/424 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Positive fixtures cover all required synthesis collections, support/conflict attribution, aggregate evidence identity, stable item IDs, synthesizer attribution, and initial researcher-review state.
- Parameterized schema fixtures prove every factual item in every collection requires evidence IDs.
- Fixtures verify unsupported items require explicit `Interpretation`/`Hypothesis` classification, and reject unknown IDs, dual support/conflict labeling, duplicate evidence identities, invalid classifications, extra fields, pending evidence, and forged/unattributed researcher verification.
- The schema establishes evidence traceability rather than claiming deterministic semantic truth for abstractive synthesis; all accepted output remains subject to researcher review.
- A configured synthesis model/tool and protected persistence/API integration remain deployment concerns. TQ-VSC-035 contradiction grouping and UI exposure were not implemented.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-034.
- TQ-VSC-035 and all later prompts remain `NOT STARTED`.

## TQ-VSC-035 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a structured `ContradictionDetectionAgent` that accepts two to 1,000 supplied `EvidenceRecord` inputs and rejects records unless they are both `Researcher Verified` and backed by attributable reviewer identity/timestamp before invoking the detector.
- Added persistent, backward-compatible contradiction groups with separate supporting and contradictory evidence IDs, contextual reasons, methodological reasons, explicit uncertainty, detector attribution, stable generated IDs, and `Needs Researcher Review` state.
- Every group side requires evidence IDs. Every contextual/methodological comparison and uncertainty statement also requires one or more evidence IDs, and all IDs must belong to the supplied researcher-verified set.
- The validator rejects unknown evidence, missing comparison attribution, duplicate evidence identities, dual support/contradiction labeling within a group, malformed/extra fields, and language declaring a study “wrong” or categorically false/incorrect/invalid.
- Extended the existing Literature & Gap UI to render stored contradiction groups with supporting/contradictory IDs, evidence-linked contextual/methodological explanations, uncertainty, and a visible reminder that differing findings do not establish that a study is wrong.

### Files changed and migrations

- `src/lib/contradictionDetectionAgent.ts` (created)
- `src/tests/contradictionDetectionAgent.test.tsx` (created)
- `src/components/views/GapMapView.tsx`
- `src/App.tsx`
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `ProjectState.contradictionGroups` and the contradiction group/reason contracts are optional additive fields. Existing projects render the gap view with an empty group collection.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/contradictionDetectionAgent.test.tsx src/tests/literatureSynthesisAgent.test.ts src/tests/evidenceRecords.test.ts` — exit `0`; PASS, 3/3 files and 24/24 tests.
3. `npm test` — exit `1`; 47/49 executed files passed and 428/430 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Positive fixtures verify stored review-required groups, stable IDs, detector attribution, separate support/contradiction sets, contextual/methodological reasons, uncertainty, and evidence IDs on every comparison.
- Negative fixtures reject missing/unknown IDs in every comparison area, dual labeling, unreviewed evidence, unsupported schema fields, malformed groups, and categorical study-wrong language.
- A component fixture confirms stored groups and evidence attribution are exposed in the mounted gap/synthesis area with the established TehqIQ visual style.
- The detector identifies and organizes evidence differences but does not adjudicate which study is correct; all groups remain proposals requiring researcher review.
- A configured detector model/tool and protected persistence/API call remain deployment concerns. TQ-VSC-036 gap-agent behavior was not implemented.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-035.
- TQ-VSC-036 and all later prompts remain `NOT STARTED`.

## TQ-VSC-036 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added explicit reviewed-synthesis and reviewed-contradiction contracts requiring researcher identity, timestamp, and rationale. The gap agent rejects unreviewed, unattributed, or cross-project inputs before invoking its proposal tool.
- Added a structured `ResearchGapAgent` that receives reviewed synthesis, reviewed contradiction groups, and limitations/context copied unchanged from the reviewed synthesis. Altered or invented input items fail closed.
- Output includes candidate gap statement, required supported gap type, supporting and contradicting evidence IDs, bounded confidence, caution, what new research would address, source synthesis/group IDs, generator attribution, and `AI Suggested` status.
- Every gap requires at least one supporting evidence ID from the reviewed input set. Contradicting IDs are optional but, when present, must also come from reviewed inputs and cannot duplicate supporting IDs.
- Universal novelty language including “no study has ever,” “never been studied,” “first-ever,” “completely unexplored,” “nothing is known,” and “no studies exist” is rejected across the gap statement, caution, and proposed research. Gap statements must explicitly scope themselves to reviewed/supplied evidence.

### Files changed and migrations

- `src/lib/researchGapAgent.ts` (created)
- `src/tests/researchGapAgent.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. Reviewed wrapper types, `ResearchGapProposal`, and `ProjectState.researchGapProposals` are additive. Existing legacy `ResearchGap` records and projects remain readable unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/researchGapAgent.test.ts src/tests/literatureSynthesisAgent.test.ts src/tests/contradictionDetectionAgent.test.tsx` — exit `0`; PASS, 3/3 files and 30/30 tests.
3. `npm test` — exit `1`; 48/50 executed files passed and 440/442 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — rerun after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Positive fixtures verify reviewed synthesis/contradiction provenance, evidence-linked candidate output, gap type, confidence, caution, proposed research, source IDs, generator attribution, and `AI Suggested` state.
- Six universal-claim traps reject unsupported claims, and an additional fixture requires explicit scope to the reviewed evidence.
- Negative fixtures reject missing/unknown/dual-labeled evidence IDs, unreviewed or unattributed inputs, altered limitations/context, unsupported gap types, invalid confidence, and extra schema fields.
- The agent proposes scoped gaps; it does not establish absolute novelty or certify that a gap exists outside the reviewed evidence corpus. Human review remains required.
- A configured gap-generation model/tool and protected persistence/API integration remain deployment concerns. TQ-VSC-037 outlet-intelligence behavior was not implemented.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-036.
- TQ-VSC-037 and all later prompts remain `NOT STARTED`.

## TQ-VSC-037 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic `OutletIntelligenceService` that combines verified outlet identity, independently sourced indexing records, valid provider/year/category metrics, guidelines, article types, formatting requirements, policies, and conference deadline/template/file requirements.
- Verified identity is exposed only when the existing outlet-integrity validator accepts its provider, source URL, retrieval date, and provenance type. Invalid or unverified identity remains explicitly `Unverified` and is not copied into a verified fact object.
- Added independently modeled indexing records requiring index/provider identity, a real HTTPS source, retrieval timestamp, and attributable human confirmation for `Verified` state. Sourced extraction may only remain `AI Extracted—Needs Review`.
- Requirement facts use only the latest valid field-level record with provider, real HTTPS source, and retrieval provenance. Missing facts are `Unavailable`; invalid or unsourced records are `Unverified` with a null value.
- Legacy top-level indexing, word/abstract limits, citation/formatting fields, fees, policies, and conference deadlines are deliberately ignored by the service, preventing an unsourced claim from entering combined outlet intelligence.

### Files changed and migrations

- `src/lib/outletIntelligenceService.ts` (created)
- `src/tests/outletIntelligenceService.test.ts` (created)
- `src/types.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. `OutletIndexingRecord` and optional `TargetOutlet.indexingRecords` are additive; existing outlets remain readable. Legacy `indexing: string[]` is retained for compatibility but is not accepted as sourced intelligence.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/outletIntelligenceService.test.ts src/tests/outletRequirements.test.ts src/tests/outletMetrics.test.ts` — exit `0`; PASS, 3/3 files and 21/21 tests.
3. `npm test` — exit `1`; 49/51 executed files passed and 445/447 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two failures remain the established baseline/environment failures: offline Crossref returns truthful network-error wording instead of the legacy not-found assertion, and jsdom localStorage lacks `setItem` under the current Node option.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Tests prove all required intelligence sections can be combined while preserving each fact's source and review state.
- Negative fixtures prove unsourced legacy indexing, requirements, policy, formatting, and deadline fields do not become outlet facts; unverified identity, metrics, and indexing are not presented as verified intelligence.
- Sourced AI extraction remains visibly pending review, while an unsourced extraction has its value stripped and becomes `Unverified`.
- This prompt adds the domain service and contracts, not provider retrieval adapters, an LLM extraction endpoint, persistence/RBAC integration, or a mounted outlet-intelligence UI. Those remain integration concerns; any future extractor must supply official retrieved text and preserve `Needs Review` until attributable human verification.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-037.
- TQ-VSC-038 and all later prompts remain `NOT STARTED`.

## TQ-VSC-038 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Replaced the citation-formatting switch as the public architecture with one registry-backed citation processor that produces both in-text citations and bibliography entries from the same selected style definition.
- Added CSL style lookup by ID and CSL XML file registration. Files must contain the CSL namespace plus info ID, title, and standard `citation-format` category before they can enter the registry.
- Bundled and imported definitions are labeled `Available—Compatible` with `exactJournalStyle: false`; UI style names use “compatible” rather than asserting exact journal conformance.
- Added truthful unavailable results for missing/unknown IDs, malformed CSL files, and outlet styles that cannot be resolved. Unknown legacy labels no longer silently fall back to APA.
- Target-outlet selection now resolves only a valid, field-level, human-confirmed `referenceStyle` requirement with source provenance. The legacy top-level `citationStyle` string cannot select a style.
- Preserved existing BibTeX, RIS, and CSL JSON parsing/export facilities and verified their regression suites.

### Files changed and migrations

- `src/lib/cslStyles.ts`
- `src/tests/cslArchitecture.test.ts` (created)
- `src/data/baselineOutlets.ts`
- `src/App.tsx`
- `src/components/JournalSelectorDropdown.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. Existing style IDs remain accepted, `apa-7th` is retained as a compatibility alias, and existing source/project records remain readable. Projects or outlets with unknown/unsourced styles now render the truthful `unavailable` state rather than receiving an implicit APA mapping.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/cslArchitecture.test.ts src/tests/unit.test.ts src/tests/baselineOutlets.test.ts src/tests/exportValidation.test.ts src/tests/outletRequirements.test.ts` — exit `0`; PASS, 5/5 files and 54/54 tests.
3. `npm test` — exit `1`; 50/52 executed files passed and 451/453 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording while the provider returned the truthful `not found by Crossref Official Registry` message; the established jsdom localStorage failure still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Representative author-date tests verify multi-author in-text formatting and corresponding bibliography output through the shared processor.
- Representative numeric tests verify stable global numbering for both in-text and bibliography output through that same processor.
- Tests cover valid CSL-file registration, malformed files, unknown IDs, verified outlet mapping, missing outlet style, removal of implicit APA fallback, and existing BibTeX/RIS/CSL JSON behavior.
- CSL XML registration currently parses and retains style identity/category metadata, then uses compatible family rendering. It does not execute arbitrary CSL macros/layout instructions, locales, dependent-style links, or cite grouping rules; therefore exact imported/journal style is deliberately not claimed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-038.
- TQ-VSC-039 and all later prompts remain `NOT STARTED`.

## TQ-VSC-039 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic `OutletMatchingAgent` accepting field, manuscript type, abstract, keywords, methodology, optional outlet type/indexing/open-access constraints, and a bounded recommendation limit.
- The matcher filters the supplied trusted database through the existing outlet-integrity validator, rejects duplicate catalogue IDs, and can only emit recommendation IDs from the resulting verified-ID set. It does not create outlet records.
- Fit and mismatch explanations are deterministic and limited to verified identity subject/title terms, verified supported article types, verified outlet type, and independently verified indexing records. Each explanation preserves its source URL and field record ID where available.
- Output preserves outlet identity provider/source/retrieval provenance and only valid `Verified` metric records, including their exact provider, metric name, year, subject category, source URL, retrieval timestamp, and available value/percentile/quartile.
- Missing or unverified article types, indexing, methodology scope, open-access status, metrics, formatting, guidelines, policies, and conference requirements are enumerated explicitly. Unverified metrics are never upgraded or returned.
- Fit scores are normalized deterministic overlap/constraint scores across assessed dimensions only. The response states that they are not acceptance predictions or outlet endorsements.

### Files changed and migrations

- `src/lib/outletMatchingAgent.ts` (created)
- `src/tests/outletMatchingAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The matcher introduces stateless exported input/output contracts and does not alter persisted `ProjectState` or `TargetOutlet` records.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/outletMatchingAgent.test.ts src/tests/outletIntelligenceService.test.ts src/tests/outletMetrics.test.ts src/tests/outletRequirements.test.ts` — exit `0`; PASS, 4/4 files and 27/27 tests.
3. `npm test` — exit `1`; 51/53 executed files passed and 457/459 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording while the provider returned the truthful `not found by Crossref Official Registry` message; the established jsdom localStorage failure still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Tests prove every recommendation ID belongs to the supplied integrity-verified trusted catalogue and that unverified records are excluded.
- Tests cover deterministic fit and mismatch output, identity provenance, verified metric year/category/source preservation, unverified metric exclusion, missing/unverified facts, empty trusted-database state, incomplete input rejection, and duplicate-ID suppression.
- Methodology is a required input but the current outlet requirement model has no independently sourced methodology-scope field; it is therefore reported as `Missing or Unverified` rather than inferred from prose.
- The open-access legacy field is not independently provenance modeled, so an open-access constraint is reported as missing/unverified and does not influence the score. No acceptance likelihood is calculated.
- This prompt implements the domain agent only; a protected persistence/API boundary and a mounted recommendations UI remain integration concerns.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-039.
- TQ-VSC-040 and all later prompts remain `NOT STARTED`.

## TQ-VSC-040 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic, conservative `ResearchIntakeAgent` that outputs discipline, subdiscipline, candidate study type, research stage, manuscript type, exact available evidence/method/data summaries, missing critical information, recommended next stage, confidence, and confidence rationale.
- Added specific classification patterns and tests for clinical research, qualitative research, electrical engineering, machine learning, economics, and systematic reviews. Clinical wording alone does not infer a randomized or crossover design; a specific clinical study type remains researcher-supplied or `Researcher input required`.
- All intake output starts as `AI Suggested` and includes an explicit researcher-correction instruction. Confirmation requires an attributable researcher and creates a separate `Researcher Confirmed` classification with source proposal ID, confirmation timestamp, researcher identity, and corrected-field list; it does not mutate or overwrite the proposal.
- Missing discipline, subdiscipline, study type, manuscript type, evidence, method, and data are represented explicitly as `Researcher input required` or `Not available`.
- Removed the existing empty-project and project-wizard defaults that assigned Sports Science, randomized trial, PICO, CONSORT, clinical setting, target cohort, experimental/control protocols, outcome, and invented gap/problem statements. Neutral projects now start with researcher-input/custom/not-configured states and blank canvas facts.

### Files changed and migrations

- `src/lib/researchIntakeAgent.ts` (created)
- `src/tests/researchIntakeAgent.test.ts` (created)
- `src/types.ts`
- `src/data/demoProject.ts`
- `src/components/views/ProjectWizardModal.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. Intake proposal and confirmed-classification fields on `ProjectState` are optional and additive, and the `Researcher input required` framework plus `Not configured` reporting guideline extend existing unions. Existing stored projects retain their explicit classifications. Newly created non-demo projects receive neutral defaults.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/researchIntakeAgent.test.ts src/tests/phase0.test.ts src/tests/phase1.test.ts src/tests/accessibility.test.tsx src/tests/e2eWorkflows.test.tsx` — exit `0`; PASS, 5/5 files and 38/38 tests.
3. `npm test` — exit `1`; 52/54 executed files passed and 468/470 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording while the provider returned the truthful `not found by Crossref Official Registry` message; the established jsdom localStorage failure still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,004 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Parameterized fixtures cover all six required domains/study families and assert that none receives a crossover default.
- Additional tests cover exact availability copying, missing-state representation, stage/next-stage selection, high/medium/low confidence rationale, separate attributable confirmation, corrected-field tracking, invalid scope/actor rejection, and neutral empty-project defaults.
- The keyword classifier is deliberately bounded and conservative; descriptions outside its supported patterns stay low-confidence and require researcher input rather than being forced into a nearby discipline.
- This prompt implements the domain agent, optional persistence contracts, and safe creation defaults. It does not add a protected intake API or mounted proposal/confirmation UI; those remain integration concerns.
- Reporting-guideline resolution is not implemented here; the new-project guideline remains `Not configured`. TQ-VSC-041 and later prompts were not executed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-040.
- TQ-VSC-041 and all later prompts remain `NOT STARTED`.

## TQ-VSC-041 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added an extensible `ReportingGuidelineRegistry` with sourced definitions and deterministic study-type patterns for CONSORT, STROBE, PRISMA, PRISMA-ScR, STARD, TRIPOD, COREQ, ARRIVE, and CARE.
- Registry records link to official guideline/checklist sites and provide a review instruction rather than embedding unverified or incomplete checklist contents. New checklist template items always start `Required`.
- Added a resolver for randomized, observational, systematic/scoping, diagnostic, clinical prediction, qualitative, animal, and case-report designs. Every match remains `Suggested—Needs Researcher Review` until an attributable researcher confirms it.
- Engineering, computational, general machine-learning, software/tool, simulation, unknown, custom, and future study types resolve to `Not configured`; no clinical checklist is assigned by fallback.
- Added evidence-gated checklist assessment. `Addressed` and `Partially addressed` require a manuscript location, one or more artifact IDs from the supplied available-evidence set, a confirmed guideline, assessor identity, and timestamp. `Not applicable` requires researcher rationale.
- Updated readiness calculation so legacy/static `Addressed` strings do not earn method-completeness credit without evidence and assessment provenance.
- Updated the checklist view to show suggested-guidance review status, `Not documented` for missing locations, and status-sensitive amber/red/green badges rather than universal green ticks.

### Files changed and migrations

- `src/lib/reportingGuidelineRegistry.ts` (created)
- `src/tests/reportingGuidelineRegistry.test.tsx` (created)
- `src/types.ts`
- `src/lib/readinessCalculator.ts`
- `src/components/views/ReportingChecklistView.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk migration is required. Reporting-guideline metadata and checklist assessment provenance are optional additive fields, and guideline names are extensible strings. Existing guideline/checklist records remain readable, but legacy `Addressed` items without evidence/location/assessor/timestamp no longer contribute readiness credit.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/reportingGuidelineRegistry.test.tsx src/tests/researchIntakeAgent.test.ts src/tests/unit.test.ts src/tests/accessibility.test.tsx` — exit `0`; PASS, 4/4 files and 54/54 tests.
3. `npm test` — exit `1`; 53/55 executed files passed and 486/488 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording while the provider returned the truthful `not found by Crossref Official Registry` message; the established jsdom localStorage failure still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,005 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Parameterized fixtures cover randomized, observational, systematic, scoping, diagnostic, prediction, qualitative, animal, and case-report resolution.
- Five non-clinical fixtures prove engineering, computational, machine-learning, software/tool, and simulation projects do not receive clinical checklists; unknown/future types also remain unconfigured.
- Tests prove suggestions require researcher confirmation, checklist completion requires known evidence, unavailable evidence is rejected, legacy green ticks do not earn readiness, and unassessed UI rows remain amber with `Not documented` location.
- Registry entries intentionally link to official current checklist sources rather than copying full checklist text into this codebase. The single registry instruction is not a substitute for retrieving and versioning the official complete checklist before production use.
- The matcher is deterministic and based on the supplied study-type label. Ambiguous hybrid designs remain unconfigured and require researcher selection.
- A mounted confirmation/edit workflow and protected server persistence remain integration concerns. TQ-VSC-042 and later prompts were not executed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-041.
- TQ-VSC-042 and all later prompts remain `NOT STARTED`.

## TQ-VSC-042 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a structured `MethodologyDesignAgent` that refuses to run unless `explicitUserRequest` is true and its project-scoped prerequisites are present: an attributable approved research question, at least one attributable approved objective, researcher-confirmed intake classification, reviewed gap/evidence collections, supplied facts/constraints, and researcher-confirmed reporting guidance.
- Defined eleven required output sections: proposed design, population/data source, sampling, variables/outcomes, instruments, procedure, bias/confounding, analysis needs, ethics considerations, limitations, and unresolved questions.
- Every statement must be classified as `Researcher Fact`, `Evidence-grounded Recommendation`, `AI Proposal`, or `Missing Information`. Researcher facts must copy one supplied fact exactly; evidence-grounded recommendations must cite only reviewed evidence IDs; AI proposals require conditional proposal language; missing information must remain explicit.
- Strict structured validation rejects missing/extra sections, unsupported statement fields, unknown evidence IDs, altered researcher facts, and classifications that masquerade as evidence or fact.
- Added explicit safeguards against non-factual statements inventing sample sizes, ethics approval identifiers/status, recruited/enrolled/assigned participants, collected data, or completed procedures.
- Model output cannot provide approval fields because the candidate schema permits only the eleven methodology sections. Successful output is always `AI Suggested` and `Needs Researcher Review`.
- Added a separate approval function requiring researcher UID/email and rationale. It creates a distinct `Researcher Approved` record with proposal provenance and timestamp without mutating the original proposal.

### Files changed and migrations

- `src/lib/methodologyDesignAgent.ts` (created)
- `src/tests/methodologyDesignAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The new agent uses stateless exported input/output contracts and does not alter existing persisted methodology workspaces or project documents.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/methodologyDesignAgent.test.ts src/tests/methodologyWorkspace.test.tsx src/tests/reportingGuidelineRegistry.test.tsx src/tests/researchIntakeAgent.test.ts src/tests/apiSchemas.test.ts` — exit `0`; PASS, 5/5 files and 51/51 tests.
3. `npm test` — exit `1`; 54/56 executed files passed and 492/494 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording while the provider returned the truthful `not found by Crossref Official Registry` message; the established jsdom localStorage failure still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,005 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Tests verify the explicit request gate, approved/confirmed prerequisite gates, all eleven output areas, all four statement classifications, source identities, and review-pending output state.
- Negative tests reject altered researcher facts, unknown evidence, invented sample sizes, ethics claims, participant recruitment, completed data collection, missing sections, extra/self-approval fields, and unattributed approval.
- A positive approval test proves the original proposal remains `AI Suggested`/`Needs Researcher Review` while a separate attributable, rationalized record becomes `Researcher Approved`.
- Pattern checks provide a strict last-line defense for common fabricated sample-size, ethics, participant, and completed-procedure claims; they are not a complete semantic fact checker. Human review remains mandatory.
- The agent accepts reviewed gap/evidence IDs but does not independently adjudicate their scientific quality. Upstream review integrity remains required.
- This prompt implements the domain contract only. It is not wired into the existing `/api/gemini/methodology-proposal` route, the methodology workspace UI, or protected persistence; those remain integration concerns. TQ-VSC-043 and later prompts were not executed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-042.
- TQ-VSC-043 and all later prompts remain `NOT STARTED`.

## TQ-VSC-043 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a structured `QuestionHypothesisAgent` that requires a project concept, project-scoped researcher-confirmed intake classification, attributable researcher-reviewed synthesis, and a project-scoped attributable researcher-approved gap.
- Added bounded candidate schemas for research questions and objectives. Every item requires rationale text linked to one or more evidence IDs from the reviewed synthesis/approved gap, a non-empty variables-or-concepts collection, and an explicit unresolved-assumptions collection.
- Hypothesis candidates require supported hypothesis type, statement, and reviewed-evidence rationale. They are allowed only when the confirmed classification is hypothesis-compatible.
- Qualitative, exploratory, systematic review, scoping review, narrative review, case-report, and theoretical classifications deterministically reject non-empty hypothesis output instead of forcing null/alternative hypotheses.
- Structured validation rejects missing/extra top-level fields, malformed questions/objectives/hypotheses, empty or unknown evidence attribution, empty concepts, unapproved/cross-project prerequisites, and model-supplied self-approval fields.
- All successful output remains `AI Suggested` and `Needs Researcher Review`. A separate approval function requires researcher UID/email and rationale, creates a distinct `Researcher Approved` record with proposal provenance/timestamp, and leaves the proposal unchanged.

### Files changed and migrations

- `src/lib/questionHypothesisAgent.ts` (created)
- `src/tests/questionHypothesisAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The new agent uses stateless exported contracts and does not alter existing persisted `ResearchQuestionItem`, `Hypothesis`, or `ProjectState` records.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/questionHypothesisAgent.test.ts src/tests/researchIntakeAgent.test.ts src/tests/researchGapAgent.test.ts src/tests/literatureSynthesisAgent.test.ts` — exit `0`; PASS, 4/4 files and 46/46 tests.
3. `npm test` — exit `1`; 55/57 executed files passed and 503/505 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording while the provider returned the truthful `not found by Crossref Official Registry` message; the established jsdom localStorage failure still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,005 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS after tracker completion.

### Acceptance coverage, compatibility, and blockers

- Parameterized cross-discipline fixtures cover clinical, qualitative, electrical engineering, machine learning, economics, and systematic-review classifications.
- Tests prove hypothesis compatibility is classification-dependent and that qualitative and systematic-review proposals contain no forced hypotheses; a dedicated negative test rejects a qualitative hypothesis.
- Tests cover evidence-linked rationale for research questions, objectives, and hypotheses; unknown/empty evidence rejection; prerequisite scope/review/approval gates; malformed/self-approved output rejection; and separate attributable human approval.
- The compatibility predicate is deliberately conservative and classification-label based; ambiguous/custom classifications require upstream researcher correction rather than domain assumptions.
- The agent validates evidence identities and upstream review states but does not independently establish the semantic truth or sufficiency of candidate questions and hypotheses. Human review remains mandatory.
- This prompt implements the domain contract only. It is not connected to the current Question Builder UI, an API route, or protected persistence. TQ-VSC-044 and later prompts were not executed.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-043.
- TQ-VSC-044 and all later prompts remain `NOT STARTED`.

## TQ-VSC-044 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added an extensible `AnalysisMethodRegistry` with immutable method definitions and exact normalized alias resolution.
- Each registered method declares an ID, family, label/aliases, compatible variable types, required inputs, assumptions, output schema, diagnostics, reproducibility capabilities, and deterministic executor.
- Registered the existing validated paired/crossover analysis as the explicit `paired-crossover-comparison` plugin while preserving the legacy `executePairedCrossoverAnalysis` entry point for compatibility.
- Routed native server execution and the Data Lab client fallback through registry resolution using `AnalysisPlan.statisticalMethod`.
- Unrelated and unknown analysis names now fail explicitly as `not configured` / `Researcher input required`; they never inherit paired, period, sequence, or carryover assumptions.

### Files changed and migrations

- `src/lib/analysisMethodRegistry.ts` (created)
- `src/lib/statsEngine.ts`
- `src/components/views/DataLabView.tsx`
- `server.ts`
- `src/tests/analysisMethodRegistry.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. Existing analysis plans and outputs remain readable. Existing paired-plan method names resolve through registered aliases, and the legacy paired/crossover function remains available.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/analysisMethodRegistry.test.ts src/tests/phase5.test.ts src/tests/statisticalSensitivity.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/apiSchemas.test.ts` — exit `0`; PASS, 5/5 files and 39/39 tests.
3. `npx vitest run src/tests/analysisMethodRegistry.test.ts src/tests/phase5.test.ts src/tests/statisticalSensitivity.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/integration.test.ts` — exit `1`; 4/5 files and 34/35 tests passed. The sole failure is the established jsdom environment issue: `window.localStorage.setItem is not a function`.
4. `npm test` — exit `1`; 56/58 executed files passed and 510/512 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established failures are the Crossref assertion expecting legacy wording and the jsdom localStorage environment failure.
5. `npm run build` — exit `0`; PASS, 2,006 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Tests inspect every required method-definition capability and prove both legacy and registry entry points preserve the validated paired output.
- Parameterized tests prove independent-samples, regression, chi-square, qualitative, and unconfigured methods receive no paired/crossover fallback.
- Registry resolution is deliberately exact to registered IDs/labels/aliases. Unsupported method selection requires future explicit registration, not heuristic reassignment.
- The current registry contains only the preserved paired/crossover plugin. Common comparison methods belong to TQ-VSC-045 and were not implemented.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-044.
- TQ-VSC-045 and all later prompts remain `NOT STARTED`.

## TQ-VSC-045 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added registry plugins for Welch independent-samples t-test, Mann–Whitney U, paired-samples t-test, Wilcoxon signed-rank, one-way ANOVA, Kruskal–Wallis, and one-way repeated-measures ANOVA.
- Added deterministic distribution/ranking helpers, tie corrections, continuity corrections, group/pair extraction, complete-case counts, method-specific statistics, confidence intervals where applicable, effect sizes, and reproducibility hashes/metadata.
- Every executor requires an approved dataset and plan and validates required variables, finite records, group counts, complete pairs/subjects, sample minima, and positive variance where required. Invalid inputs fail with empty p-value/effect-size arrays and no fallback numbers.
- Independence, correct pairing, normality, homogeneity, symmetry, and multi-condition sphericity are not self-certified from numeric values; they remain explicitly unverified where researcher or additional diagnostic confirmation is required.
- Removed general paired-test aliases from the crossover plugin. General paired plans now resolve to the non-crossover paired executor, while the preserved crossover implementation requires an explicit crossover alias or ID.
- Prevented the legacy paired visualization helper from generating zero-valued paired figures/tables for the new method-specific output schemas.

### Files changed and migrations

- `src/lib/commonComparisonMethods.ts` (created)
- `src/lib/statsEngine.ts`
- `src/tests/commonComparisonMethods.test.ts` (created)
- `src/tests/analysisMethodRegistry.test.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. Existing analysis output records remain readable. Existing plans named `Paired Student's t-test` now correctly resolve to the general paired method; explicit crossover names/IDs retain the prior plugin.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after the final implementation and tracker update.
2. `npx vitest run src/tests/commonComparisonMethods.test.ts src/tests/analysisMethodRegistry.test.ts src/tests/phase5.test.ts src/tests/statisticalSensitivity.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/apiSchemas.test.ts` — exit `0`; PASS, 6/6 files and 49/49 tests after the final visualization guard test.
3. `npm test` — exit `1`; 57/59 executed files passed and 519/521 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion still expects legacy wording, and the established jsdom localStorage test still reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,007 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Golden fixtures cover all seven requested methods and assert reference statistics, degrees of freedom, p-values, effect sizes, tie behavior, counts, and repeated-measures warnings.
- Negative coverage proves invalid/incomplete inputs fail closed without numerical fallbacks. A visualization regression proves unfamiliar method schemas do not become fabricated zero-valued paired charts or tables.
- The implemented nonparametric p-values use documented asymptotic normal/chi-square approximations with tie/continuity corrections; exact small-sample distributions are not implemented and warnings disclose the approximation.
- Repeated-measures ANOVA reports uncorrected degrees of freedom for more than two conditions and explicitly marks sphericity unverified. Greenhouse–Geisser/Huynh–Feldt corrections are not fabricated.
- Post-hoc comparisons and multiplicity correction are outside this prompt. Regression, survival, and diagnostic analysis remain TQ-VSC-046 work and were not implemented.
- The full suite remains red only for the two recorded baseline/environment failures; neither was introduced by TQ-VSC-045.
- TQ-VSC-046 and all later prompts remain `NOT STARTED`.

## TQ-VSC-046 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Extended `AnalysisMethodDefinition` with enforced `Enabled`, `Planned`, and `Unavailable` states plus an availability reason. Registration rejects enabled methods without an executor, disabled methods with an executor, and disabled methods without a reason.
- Added deterministic ordinary least-squares linear regression with one or more numeric predictors, complete-case counts, pivoted matrix inversion, singularity failure, coefficients, finite-sample standard errors/tests/confidence intervals, R-squared, adjusted R-squared, residual error, and provenance.
- Added deterministic binary logistic regression using bounded iteratively reweighted maximum likelihood with strict numeric 0/1 outcome validation, both-class requirement, convergence/separation/singularity failure, coefficients, standard errors, Wald tests, odds ratios/confidence intervals, likelihood/deviance, event counts, and provenance.
- Confidence intervals derive their critical value from the analysis plan alpha: Student-t for OLS and normal-theory for logistic regression.
- Added non-executable `Planned` entries for Poisson, negative-binomial, Kaplan–Meier, and Cox methods, and `Unavailable` entries for sensitivity/specificity and ROC/AUC. Each states the missing scientific/data contract and exposes no executor.
- The protected analysis endpoint now rejects planned/unavailable methods before external-service or native execution. No disabled method can look executable through the registry.

### Files changed and migrations

- `src/lib/regressionAnalysisMethods.ts` (created)
- `src/tests/regressionAnalysisMethods.test.ts` (created)
- `src/lib/analysisMethodRegistry.ts`
- `src/lib/commonComparisonMethods.ts`
- `src/lib/statsEngine.ts`
- `src/tests/analysisMethodRegistry.test.ts`
- `server.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. Availability is runtime registry metadata. Existing enabled comparison/crossover registrations were marked `Enabled` without changing stored plans or outputs.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after regression implementation.
2. `npx vitest run src/tests/regressionAnalysisMethods.test.ts src/tests/analysisMethodRegistry.test.ts src/tests/commonComparisonMethods.test.ts src/tests/phase5.test.ts src/tests/apiSchemas.test.ts` — exit `0`; PASS, 5/5 files and 37/37 tests.
3. `npm test` — exit `1`; 58/60 executed files passed and 525/527 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom localStorage test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,008 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Independently calculated golden fixtures verify OLS coefficients, standard errors, fit statistics, and counts, and binary logistic coefficients, odds ratio, likelihood, deviance, convergence, and event counts.
- Negative fixtures prove singular OLS, separated logistic models, and non-0/1 binary outcomes fail without p-values/effect sizes or fallback estimates.
- Registry tests inspect every registered method: all enabled methods have deterministic executors, while every planned/unavailable method has no executor, has an availability reason, and throws an availability-specific error if execution is attempted.
- OLS supports numeric fixed-effect predictors with an intercept; categorical encoding, interactions, weights, clustered/robust errors, missing-data imputation, and nonlinear terms require future explicit architecture.
- Logistic regression uses model-based Wald uncertainty; calibration, influence, goodness-of-fit, penalization, robust errors, and rare-event corrections are not implemented and are not claimed.
- Survival methods remain planned because censoring/ties/risk-table/proportional-hazards contracts are absent. Diagnostic methods remain unavailable because reference-standard polarity, score direction, thresholds, indeterminate results, and uncertainty contracts are absent.
- TQ-VSC-047 and all later prompts remain `NOT STARTED`.

## TQ-VSC-047 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added an explicit extensible specialized-family catalogue for meta-analysis, ML evaluation, engineering/computational analysis, and survey/psychometrics.
- Enabled fixed-effect inverse-variance meta-analysis with positive-standard-error validation, pooled estimate/uncertainty, Cochran Q, descriptive I-squared, included/excluded study counts, and researcher-unverified effect-scale/common-effect assumptions.
- Enabled held-out binary ML evaluation requiring numeric 0/1 truth, probabilities in `[0,1]`, explicit Train/Validation/Test split values, and non-empty sample IDs. Only Test records produce accuracy, precision, recall/sensitivity, specificity, F1, Brier score, log loss, confusion counts, and fixed-bin calibration error. Cross-split ID overlap fails as leakage; the executor never trains, tunes, cross-validates, or optimizes a threshold.
- Enabled deterministic engineering reference/prediction error analysis with bias, alpha-aware finite-sample bias CI, MAE, RMSE, error SD, optional range-normalized RMSE, and complete/excluded pair counts.
- Enabled Cronbach's alpha from researcher-designated numeric item columns with complete-case/item/total-variance validation and explicit warnings that internal consistency does not establish unidimensionality, validity, or stability.
- Added non-executable availability entries for random-effects meta-analysis, meta-regression, cross-validation, ML training, ML ROC/AUC, DOE, global sensitivity, simulation uncertainty propagation, exploratory factor analysis, and item-response theory. Every entry is `Planned` or `Unavailable`, explains its missing contract, and has no executor.
- All calculations are deterministic TypeScript. No Gemini or other language-model call is used.

### Files changed and migrations

- `src/lib/specializedAnalysisMethods.ts` (created)
- `src/tests/specializedAnalysisMethods.test.ts` (created)
- `src/lib/statsEngine.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. Specialized capabilities are additive runtime registry entries; existing analysis plans/outputs remain unchanged.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after final specialized implementation.
2. `npx vitest run src/tests/specializedAnalysisMethods.test.ts src/tests/regressionAnalysisMethods.test.ts src/tests/commonComparisonMethods.test.ts src/tests/analysisMethodRegistry.test.ts src/tests/apiSchemas.test.ts` — exit `0`; PASS, 5/5 files and 37/37 tests.
3. `npm test` — exit `1`; 59/61 executed files passed and 532/534 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom localStorage test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Golden fixtures verify fixed-effect pooling/heterogeneity summaries, held-out ML metrics/calibration/counts, engineering error summaries, and Cronbach's alpha.
- Negative tests prove ML split-ID leakage fails with no effect-size output. Capability tests prove each family contains both a narrowly enabled executor and broader disabled entries, and every disabled entry exposes a reason but no executor.
- Fixed-effect meta-analysis does not claim random-effects inference or establish study compatibility. I-squared is labelled descriptive, particularly with few studies.
- ML procedural leakage cannot be disproved from IDs alone, so true holdout remains researcher-unverified. CV is not simulated from in-sample predictions.
- Engineering unit compatibility and scientific pairing remain researcher-unverified. Cronbach's alpha is not promoted to construct-validity evidence.
- Random-effects synthesis, meta-regression, cross-validation, training/tuning, ML AUC, DOE, global sensitivity, uncertainty propagation, factor analysis, and IRT require future validated contracts and remain non-executable.
- TQ-VSC-048 and all later prompts remain `NOT STARTED`.

## TQ-VSC-048 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added an optional project-scoped qualitative workflow containing a reviewed corpus, versioned codebooks, researcher-created and AI-suggested codes, coded passages, disagreements, reflexive memos, themes, supporting coded-passage IDs, and exact corpus quotations.
- Corpus records require reviewed artifact identity/hash, exact passage text/location, and attributable researcher-review provenance.
- Researcher and AI code additions create successive codebook versions. AI codes always begin `AI Suggested`; attributable review with rationale is required before approval/rejection, and unresolved AI suggestions block codebook approval.
- Coded passages reference a known corpus passage and a specific codebook version. Assignments require known non-rejected codes. Researcher review records actor, timestamp, and rationale.
- Coding disagreements move passages to `Disputed`. They require attributable resolution and a subsequent explicit coded-passage review; resolution alone does not certify coding.
- AI themes always begin `AI Suggested`; researcher themes begin `Researcher Draft`. Themes require known coded-passage support and exact quotations that are literal substrings of known corpus passages. Attributable disposition is mandatory.
- Final findings approval requires an approved latest codebook, all coded passages researcher-reviewed, no open disagreements, every retained theme disposed, and at least one approved theme.
- Added a manuscript adapter that accepts only attributable researcher-approved workflows. It emits qualitative summary evidence with no p-values, effect sizes, or quantitative claims. The demo manuscript engine now labels qualitative evidence/review accurately rather than inserting a quantitative heading or statistical diagnostics.

### Files changed and migrations

- `src/types.ts`
- `src/lib/qualitativeAnalysisWorkflow.ts` (created)
- `src/tests/qualitativeAnalysisWorkflow.test.ts` (created)
- `src/lib/q1ManuscriptEngine.ts`
- `src/lib/complianceEngine.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. `ProjectState.qualitativeAnalysis` is optional and additive, so existing projects remain readable without persisted rewrites.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after final workflow/provenance implementation.
2. `npx vitest run src/tests/qualitativeAnalysisWorkflow.test.ts src/tests/questionHypothesisAgent.test.ts src/tests/methodologyWorkspace.test.tsx src/tests/apiSchemas.test.ts` — exit `0`; PASS, 4/4 files and 33/33 tests.
3. `npm test` — exit `1`; 60/62 executed files passed and 538/540 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom localStorage test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Tests cover codebook versioning; AI suggestion isolation; attributable code, passage, theme, disagreement, and final review; exact quotation provenance; known coded-passage evidence; reflexive memos; and final manuscript output.
- Negative cases block codebook self-approval, invented/non-source quotations, unknown coded evidence, passage review with open disagreement, premature final approval, and manuscript adaptation of unapproved findings.
- The approved manuscript output explicitly contains `analysisType: Qualitative`, `quantitativeStatistics: Not applicable`, empty `pValues`, and empty `effectSizes`; a workflow serialization check confirms it contains no statistical-result fields.
- The workflow is a domain/service layer and optional project field. A dedicated mounted qualitative coding UI and protected persistence endpoints are not implemented in this prompt.
- Intercoder reliability statistics are not forced. Mixed-methods quantitative analysis would require an explicitly selected, separately approved analysis plan.
- TQ-VSC-049 and all later prompts remain `NOT STARTED`.

## TQ-VSC-049 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a structured recommendation-only `AnalysisPlanningAgent` requiring an explicit user request, project-scoped attributable researcher-approved methodology, dataset profile and variable dictionary, approved research questions/hypotheses, researcher-confirmed study classification, and the live `AnalysisMethodRegistry`.
- The tool receives dataset metadata/dictionary but never raw dataset rows. Registry capabilities are passed as sanitized IDs, families, labels, availability, reasons, compatible types, required inputs, and assumptions; deterministic executors are never exposed to the agent.
- Output contains exactly primary, secondary, and sensitivity recommendations, unsupported needs, and global missing information. Recommendations contain registered method IDs, approved RQ/hypothesis links, variable mappings, assumptions with explicit planning status, exact missing-variable collections, and preprocessing steps fixed to `Proposed—Needs Researcher Approval`.
- Executable recommendations accept only `Enabled` registered methods with executors. Planned/unavailable capabilities can appear only as unsupported needs, and only by their registered IDs. Hallucinated IDs fail closed.
- Mapped variable names must exist in the supplied dictionary and match the method's declared compatible type where the mapping role resolves. Missing mappings must be absent from the dictionary and exactly match the recommendation's missing-variable list.
- The proposal remains `AI Suggested` / `Needs Researcher Review`. A separate approval operation requires researcher UID/email and rationale, creates a distinct approved record with proposal provenance, and leaves the original proposal unchanged.
- No statistics, p-values, effect sizes, numeric results, preprocessing execution, or method execution occur in this agent.

### Files changed and migrations

- `src/lib/analysisPlanningAgent.ts` (created)
- `src/tests/analysisPlanningAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The agent uses stateless exported proposal/approval contracts and does not alter persisted `AnalysisPlan` or project schemas.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after final planning validation.
2. `npx vitest run src/tests/analysisPlanningAgent.test.ts src/tests/analysisMethodRegistry.test.ts src/tests/methodologyDesignAgent.test.ts src/tests/questionHypothesisAgent.test.ts src/tests/apiSchemas.test.ts` — exit `0`; PASS, 5/5 files and 38/38 tests.
3. `npm test` — exit `1`; 61/63 executed files passed and 544/546 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom localStorage test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Tests cover every prerequisite; sanitized registry context; primary/secondary/sensitivity roles; enabled recommendations; registered unsupported needs; variable and missing-state mappings; assumption states; proposed preprocessing; and separate attributable approval.
- Negative tests reject hallucinated method IDs, disabled methods presented as executable, unregistered unsupported IDs, unknown questions, unknown/unapproved hypotheses, fabricated mapped variables, type-incompatible mappings, completed preprocessing, extra/self-approval fields, and unattributed approval.
- The agent validates registry identity/availability and structural compatibility, but it does not establish causal identification, scientific sufficiency, or assumption truth. Those remain researcher responsibilities.
- This prompt implements the domain contract only. It is not wired into a mounted planning UI, protected API route, or persistence workflow.
- TQ-VSC-050 and all later prompts remain `NOT STARTED`.

## TQ-VSC-050 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a `ResultsInterpretationAndWritingAgent` (not a “Results Generator”) that requires an explicit request and at least one eligible approved empirical source.
- Quantitative/registered analysis eligibility uses the existing attributable `Approved for Manuscript` or locked lifecycle gate. Completed, reviewed, malformed, or otherwise unapproved outputs are never shown to the tool.
- Qualitative eligibility requires the governed workflow's final `Researcher Approved` state, attributable approval identity/timestamp/rationale, successful workflow provenance validation, and individually approved themes.
- The tool receives only approved result IDs, exact approved finding text, and exact recorded warning arrays. It can select/order those records but cannot alter their content. Hallucinated IDs, changed findings, omitted/changed warnings, duplicates, malformed output, and self-approval are rejected.
- Manuscript text is assembled deterministically from the selected exact findings and cautions. Unresolved information is permitted only with explicit Missing/Unverified/Researcher input required/Not available/Not configured/Unresolved language.
- Numeric grounding runs after manuscript assembly via the existing provenance-based manuscript numeric validator. Exact approved prose containing numbers is still blocked if traceable project numeric evidence is absent.
- No result is recalculated. The agent creates no p-values, sample sizes, effects, significance decisions, or new findings. The adversarial “make p significant” case fails exact-text validation.
- Successful output remains `AI Suggested` / `Needs Researcher Review`. A separate attributable approval action creates a distinct researcher-approved record and preserves the original proposal.

### Files changed and migrations

- `src/lib/resultsInterpretationWritingAgent.ts` (created)
- `src/tests/resultsInterpretationWritingAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The agent uses stateless exported proposal/approval contracts and reads existing project analysis and qualitative records without schema mutation.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`) after final implementation.
2. `npx vitest run src/tests/resultsInterpretationWritingAgent.test.ts src/tests/numericGrounding.test.ts src/tests/numericEvidence.test.ts src/tests/qualitativeAnalysisWorkflow.test.ts src/tests/analysisLifecycle.test.ts` — exit `0`; PASS, 4 discovered files and 22/22 tests (`analysisLifecycle.test.ts` is not present and added no discovered file).
3. `npm test` — exit `1`; 62/64 executed files passed and 551/553 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom localStorage test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.

### Acceptance coverage, compatibility, and blockers

- Adversarial tests prove no-data execution blocks before tool invocation and altered `p = 0.001`/“statistically significant” prose is rejected against the exact approved finding.
- Tests prove unapproved analysis outputs are hidden, result IDs and warnings are immutable, hallucinated IDs/self-approval fail, numeric grounding executes after assembly, and absent numeric provenance blocks approved numeric prose.
- A governed qualitative fixture proves approved themes can feed Results writing without p-values, effect sizes, sample sizes, or significance claims.
- The agent deliberately permits no free-form inferential interpretation beyond exact approved findings and warnings. Broader interpretation would require a separately validated evidence-grounded language contract.
- This prompt implements the domain contract only. It is not wired into the existing generic draft-section route, mounted writing UI, protected dedicated endpoint, or persistence workflow.
- TQ-VSC-061 and all later prompts remain `NOT STARTED`.

## TQ-VSC-063 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added `runOriginalityRiskAnalysis`, a deterministic source-linked risk engine using normalized token sequences and n-gram overlap signals. It detects exact quoted passages, close/verbatim overlap, uncited close paraphrases, missing attribution, duplicate sections, and optional self-overlap against prior section versions.
- Findings identify involved manuscript section IDs, matched Source IDs, matched text where appropriate, and bounded similarity scores. They use cautious researcher-review language and never automatically accuse the researcher.
- Synthetic/demo Sources are excluded from real-project comparison. An explicit licensed similarity adapter reports `Not Configured`, `Available`, or `Unavailable`; no unlicensed service is implied and no AI-detector evasion or originality guarantee is implemented.

### Files changed and migrations

- `src/lib/originalityRiskEngine.ts` (created)
- `src/tests/originalityRiskEngine.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No data migration is required. The engine is a stateless analysis boundary over existing manuscript sections and Sources; no stored content is rewritten.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/originalityRiskEngine.test.ts src/tests/citationAuditAgent.test.ts src/tests/citationVerifierRules.test.ts` — exit `0`; PASS, 3/3 files and 15/15 tests.
3. `npm test` — exit `1`; 75/77 executed files passed and 636/638 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established unrelated failures remain: the Crossref test expects legacy error wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Tests cover exact quotation, cited close overlap, uncited close paraphrase/missing attribution, duplicate sections, version self-overlap, synthetic-source isolation, licensed-service unavailability, source-linked findings, and prohibited detector-evasion/originality claims.
- Similarity scores are deterministic signals requiring researcher review; they are not plagiarism findings, guarantees, or automated disciplinary decisions. Exact quotation detection depends on source text supplied in the project Source record.
- The engine is not mounted into a new API/UI workflow in this prompt; existing manuscript tooling remains compatible and can consume the stateless report in a later integration.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-062 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added `fetchCrossrefIntegrityMetadata` to query identifier-backed Crossref records for relation/update metadata and classify `Retracted`, `Corrected`, `Expression of Concern`, `Updated`, `Clear`, `Unverified`, or `Unavailable` outcomes.
- Added `verifySourceIntegrity`, which runs configured integrity providers, stores status/provider/retrievedAt/relatedIds in an additive `SourceRecord.integrityVerification` field, and propagates retraction/correction warnings without replacing bibliographic metadata.
- A provider's no-result, not-found, network, or unavailable response never proves “not retracted”; the stored state remains `Unverified` or `Unavailable` with an explicit message.
- `citationAuditAgent` now consumes stored integrity status. Existing compliance/export checks consume the propagated `retractionWarning` and `correctionNotice` flags, so integrity warnings remain visible downstream.

### Files changed and migrations

- `src/types.ts`
- `src/lib/metadataProviders.ts`
- `src/lib/sourceIntegrityVerification.ts` (created)
- `src/lib/citationAuditAgent.ts`
- `src/tests/sourceIntegrityVerification.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No destructive or bulk migration is required. `integrityVerification` is optional and additive; existing SourceRecord readers remain compatible. Verification returns a non-mutating updated source object for callers to persist through their existing source-save boundary.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/sourceIntegrityVerification.test.ts src/tests/citationAuditAgent.test.ts src/tests/citationVerifierRules.test.ts src/tests/metadataProviderAdapters.test.ts` — exit `0`; PASS, 4/4 files and 42/42 tests.
3. `npm test` — exit `1`; 74/76 executed files passed and 632/634 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established unrelated failures remain: the Crossref test expects legacy error wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Mocked retracted and corrected provider relations pass and retain related IDs, provider identity, and retrieval timestamps. No-result/unavailable and identifier-free cases remain explicitly unverified rather than being marked clear.
- Tests prove the updated source preserves its original bibliographic metadata and that retraction status raises citation-audit warnings without fabricating replacement records.
- This prompt defines and validates the integrity-verification/storage boundary. Provider coverage depends on configured provider capabilities; absence of a provider result remains an unresolved verification state.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-061 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added deterministic `runCitationAudit`, a CitationAuditAgent-style service that audits manuscript citation metadata against real project `SourceRecord` entries, `EvidenceRecord` support, and explicit bibliography entries.
- Citation references must map to an existing project Source or remain explicitly unresolved. An optional identifier resolver can report external resolution, but the service never imports, synthesizes, or fabricates a Source.
- The audit reports `PASS`, `WARNING`, or `BLOCKER` and identifies unresolved identifiers, unverified sources, retraction/correction notices, missing researcher-verified EvidenceRecords, duplicate citations, duplicate bibliography entries, orphan bibliography entries, and missing bibliography entries.
- Bibliography synchronization is source-ID/identifier based, and evidence support requires a non-demo/non-synthetic EvidenceRecord with exact passage text, `Researcher Verified` verification, and a verified researcher review.

### Files changed and migrations

- `src/lib/citationAuditAgent.ts` (created)
- `src/tests/citationAuditAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. The audit consumes existing source/evidence/manuscript records and returns a stateless report. Existing `citationVerifier.ts` behavior and UI remain compatible.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/citationAuditAgent.test.ts src/tests/citationVerifierRules.test.ts src/tests/evidenceRecords.test.ts` — exit `0`; PASS, 3/3 files and 17/17 tests.
3. `npm test` — exit `1`; 73/75 executed files passed and 628/630 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established unrelated failures remain: the Crossref test expects legacy error wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Tests prove a verified citation with verified evidence and synchronized bibliography passes; a fake DOI remains unresolved with `sourceCreationAttempted: false`; externally resolved-but-not-imported identifiers remain blocked; and retraction/correction, evidence, duplicate, orphan, and missing-bibliography conditions are surfaced.
- This prompt does not alter or fabricate SourceRecord metadata, perform DOI imports, or silently replace unresolved references. Researchers must explicitly import and verify a real source before it can satisfy the audit.
- The audit is a deterministic domain service and is not mounted as a new API/UI endpoint in this prompt. Existing Writing Studio citation verification remains available; later integration may expose this richer report.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-060 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic `AiBudgetGuard` with atomic in-process maximum-cost reservations scoped by project and authenticated user. Concurrent reservations include current settled plus reserved cost before admitting another request, preventing a server instance from crossing the configured hard budget.
- Versioned pricing is injected from `TEHQIQ_AI_PRICING_CONFIG_JSON` using provider/model-specific input and output USD-per-million-token entries. Missing, malformed, duplicate, or unmatched pricing fails closed; transient commercial prices are not hard-coded in core logic.
- Trusted project `aiBudgetPolicy` can override the server-only `TEHQIQ_AI_BUDGET_POLICY_JSON`. Policies validate soft/hard limits, per-request provider-call maximum, repeated-loop maximum, and optional FAST/MAIN/REVIEW remaining-budget routing thresholds.
- Each gateway task supplies a server-owned budget declaration containing estimated input tokens, maximum output tokens, loop identity/iteration, and premium-review status. The guard reserves the maximum cost across all permitted provider attempts before provider execution.
- Provider retries are bounded to 1–4 calls by validated policy and record the exact call count. Repeated loop identities and declared iterations fail before model invocation once the configured limit is reached.
- Settlement tracks request count, provider calls, premium reviews, provider/model, provider-reported input/output tokens, estimated cost, and released reservation per project/user. Gateway success/failure events record pricing version, cost, calls, premium-review flag, and soft-limit status.
- Hard-limit and tier-threshold failures return explicit budget errors without provider invocation. Soft limits remain advisory and visible rather than silently changing the requested model tier.

### Files changed and migrations

- `src/server/aiBudgetGuard.ts` (created)
- `src/tests/aiBudgetGuard.test.ts` (created)
- `src/server/aiGateway.ts`
- `src/tests/aiGateway.test.ts`
- `server.ts`
- `.env.example`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted research-data migration is required. Gateway event documents gain additive budget metadata. Existing projects may add a trusted `aiBudgetPolicy`; otherwise the required server policy applies. Deployment must supply versioned pricing configuration before AI execution.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/aiBudgetGuard.test.ts src/tests/aiGateway.test.ts src/tests/privacyTaskRouter.test.ts src/tests/modelRouter.test.ts src/tests/localModelProviders.test.ts` — exit `0`; PASS, 5/5 files and 33/33 tests.
3. `npm test` — exit `1`; 72/74 executed files passed and 624/626 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established unrelated failures remain: the Crossref test expects legacy error wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Tests cover hard-budget denial, concurrent-reservation protection, per-project/user isolation, repeated-loop denial, explicit iteration limits, versioned cost estimation, token/provider/model/call/premium tracking, soft-limit state, routing thresholds, configuration rejection, and gateway retries stopping at the configured maximum.
- Cost is an estimate based on versioned operator-supplied pricing and provider-reported tokens. Calls without provider token metadata still record request/provider-call counts but have `0` token-derived incremental cost; operators must select providers that report usage when cost precision is required.
- The current budget store is atomic only inside one server process and resets on restart. Horizontally scaled or restart-durable hard-budget enforcement requires replacing the injected store with a shared transactional implementation before relying on it as a financial control.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-059 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic privacy-aware task router supporting `Standard Cloud`, `Private/Hybrid`, and `Local-Only`. Mode is taken first from the authenticated project document's `aiPrivacyMode`, then the server-only `TEHQIQ_AI_PRIVACY_MODE`; existing projects without either retain the documented `Standard Cloud` compatibility default.
- Every AiGateway invocation now declares sensitivity, raw-upload inclusion, explicit permitted provider IDs, and preferred FAST/MAIN/REVIEW tier. Missing, duplicated, invalid, or tier-inconsistent declarations fail before provider use.
- `Standard Cloud` prefers an explicitly permitted available cloud provider. `Private/Hybrid` prefers private then local infrastructure and prohibits cloud use for confidential/restricted or raw-upload tasks. `Local-Only` accepts only explicitly classified local infrastructure and never falls back to cloud/private.
- Local/general endpoint deployment location must be explicitly asserted server-side as `Local` or `Private` through `TEHQIQ_LOCAL_LLM_LOCATION`; it is not inferred from a URL or accepted from the request. The endpoint must also pass the TQ-VSC-058 health check before it is available.
- If no available provider satisfies the task declaration and mode, gateway execution stops before any provider call and the API returns `Cannot Run Under Current Privacy Mode`. Privacy mode is never silently downgraded.
- Gateway success/failure ledger events now retain privacy mode, sensitivity, and raw-upload inclusion alongside provider/model provenance.

### Files changed and migrations

- `src/server/privacyTaskRouter.ts` (created)
- `src/tests/privacyTaskRouter.test.ts` (created)
- `src/server/aiGateway.ts`
- `src/server/modelRouter.ts`
- `src/server/localModelProviders.ts`
- `src/tests/aiGateway.test.ts`
- `server.ts`
- `.env.example`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No bulk data migration is required. `aiPrivacyMode` is an optional project field for backward compatibility. Existing projects default to the documented server mode; deployments can set a safer global default. Existing gateway event readers remain compatible with the added fields.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/privacyTaskRouter.test.ts src/tests/aiGateway.test.ts src/tests/modelRouter.test.ts src/tests/localModelProviders.test.ts src/tests/authMiddleware.test.ts` — exit `0`; PASS, 5/5 files and 33/33 tests.
3. `npm test` — exit `1`; 71/73 executed files passed and 617/619 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established unrelated failures remain: the Crossref test expects legacy error wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Tests prove each privacy mode's provider ordering, cloud blocking for confidential/raw-upload work, explicit permitted-provider enforcement, unavailable-local blocking, declaration/tier validation, trusted project-mode precedence, legacy default behavior, explicit endpoint trust-boundary classification, and gateway-level blocking before provider invocation.
- The four currently mounted language tasks declare project content `Confidential`, no raw uploads, both configured gateway providers as potentially permitted, and their registered model tier. Consequently they run on cloud only in Standard Cloud; Private/Hybrid and Local-Only require an appropriately classified healthy open/local endpoint.
- TQ-VSC-060 now supplies budgets, bounded retries, and loop protection. This prompt still does not certify that an operator's Local/Private location assertion is true; deployment governance and network controls must verify that assertion.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-058 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added configurable server-endpoint adapters for SPECTER2-compatible scientific embeddings, BGE-M3-compatible general embeddings, Whisper-compatible transcription, Qwen-VL-compatible vision/document analysis, and an OpenAI-compatible local general LLM endpoint such as a separately hosted gpt-oss/Qwen service.
- Every adapter starts as `Not Configured` when its endpoint is absent or invalid and as `Configured` when an HTTP(S) endpoint exists. Mocked `/health` checks transition configured adapters to `Healthy`, `Unavailable` for non-success HTTP status, or `Failed` for transport/malformed-health failures.
- The capability registry routes only `Healthy` providers. Direct inference calls also fail closed until health has been verified, and health/request calls use bounded timeouts.
- Adapter response contracts validate embedding vectors, transcript shape, vision/document blocks and warnings, and OpenAI-compatible chat output before returning data. Server API keys are sent only as bearer headers and are not exposed in provider status.
- All configuration uses server-only environment variables. Status explicitly identifies execution as `Server Endpoint`; no code or UI claims these models execute in-browser.

### Files changed and migrations

- `src/server/localModelProviders.ts` (created)
- `src/tests/localModelProviders.test.ts` (created)
- `.env.example`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. Existing Gemini gateway/model routing and existing `TRANSCRIPTION_SERVICE_URL` behavior remain compatible; the new Whisper adapter accepts that variable as a fallback when `TEHQIQ_WHISPER_ENDPOINT` is absent.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/localModelProviders.test.ts src/tests/aiGateway.test.ts src/tests/modelRouter.test.ts src/tests/mediaTranscriptionProvider.test.ts src/tests/richDocumentParser.test.ts` — exit `0`; PASS, 5/5 files and 31/31 tests.
3. `npm test` — exit `1`; 70/72 executed files passed and 608/610 executed tests passed, with 2 emulator-only files and 18 tests skipped. The same two established unrelated failures remain: the Crossref test expects legacy error wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Mocked tests cover missing configuration without network access; all required health states; capability routing restricted to healthy providers; fail-closed pre-health invocation; bearer-key privacy; request/response contracts for embeddings, transcription, vision/documents, and general LLM output; and gateway-compatible token usage mapping.
- TQ-VSC-059 now selects healthy permitted providers through a privacy-aware server boundary; the adapter behavior implemented here is unchanged.
- Actual endpoint deployment, model installation, capacity, model quality, and runtime health are external operational responsibilities and are not represented as verified by mocked adapter tests.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-057 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a dedicated configurable `ModelRouter` with server-only `TEHQIQ_MODEL_FAST`, `TEHQIQ_MODEL_MAIN`, and `TEHQIQ_MODEL_REVIEW` configuration. Feature routes no longer contain or select model IDs.
- Registered `Language—Standard` agents route to FAST, other language agents route to MAIN, and peer-review/compliance/integrity review identities route to REVIEW. Deterministic-agent rejection remains enforced by the AiGateway before provider execution.
- Environment values are trimmed and validated as bounded whitespace-free model IDs. Explicit safe defaults preserve existing behavior when variables are absent, and `.env.example` documents all three server-only settings.
- AiGateway requests now distinguish `Structured Output` from `Controlled Tools`. Structured tasks always send the configured response schema and JSON MIME type and reject attached tools.
- Controlled-tool tasks require a registry-allowed tool ID, an SDK-safe function name, non-empty description, and parameters. Gemini receives only the declared function definitions plus `ANY` function-calling mode constrained by `allowedFunctionNames`; response-schema settings are not mixed into tool calls.
- The installed `@google/genai` provider remains the sole SDK boundary created in TQ-VSC-056. API keys and model configuration remain server-side.

### Files changed and migrations

- `src/server/modelRouter.ts` (created)
- `src/tests/modelRouter.test.ts` (created)
- `src/server/aiGateway.ts`
- `src/tests/aiGateway.test.ts`
- `server.ts`
- `.env.example`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. Deployments may optionally set the three new server environment variables; absent values retain the prior Gemini model as an explicit central default.

### Verification and tests

1. `npm run lint` — PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/modelRouter.test.ts src/tests/aiGateway.test.ts src/tests/agentRegistry.test.ts src/tests/apiSchemas.test.ts` — PASS, 4/4 files and 25/25 tests.
3. `npm test` — suite reported FAIL; 69/71 executed files passed and 602/604 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `rg -n 'gemini-[0-9]|TEHQIQ_MODEL_' server.ts src/server --glob '*.{ts,tsx}'` — PASS; the only model default/environment reads are centralized in `src/server/modelRouter.ts`, with none in feature routes.
6. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Tests prove FAST/MAIN/REVIEW tier selection, environment-driven changes across each tier without feature-code edits, fallback defaults, invalid-ID rejection, structured schema configuration, rejection of tools on structured tasks, undeclared-tool rejection, SDK-safe controlled declarations, and explicit function allowlisting.
- Existing route behavior is preserved because all three central defaults currently resolve to the prior model unless deployment configuration overrides them.
- Non-Gemini/local provider adapters and provider health states are implemented by TQ-VSC-058, with privacy-aware routing implemented by TQ-VSC-059.
- TQ-VSC-064 and all later prompts remain `NOT STARTED`.

## TQ-VSC-056 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a central server-side `AiGateway` and the sole approved Gemini SDK provider boundary. The generic agent, draft-section, peer-review, and methodology-proposal routes no longer instantiate the SDK or call `models.generateContent` directly.
- Gateway requests require authenticated project/actor/role context, a registered non-deterministic AgentRegistry ID, a prompt version, response schema ID/schema, server-owned instructions, and unique input artifact IDs whose types are allowed by the agent contract.
- Model selection is delegated to an injected minimal `AiModelRouter` interface. TQ-VSC-056 supplies a static compatibility router only; environment/configurable model policy remains correctly reserved for TQ-VSC-057.
- Provider output is accepted only after the route-specific runtime schema validator succeeds. The gateway creates a traceable review-pending output artifact and records provider, actual/routed model, prompt version, response schema, trace ID, input artifact IDs, output artifact ID, and available prompt/output/total token usage.
- Every provider/schema success must atomically persist its review-pending output under `aiOutputArtifacts` and matching ledger event under `aiGatewayEvents` before the route returns successful research output. Provider, empty-output, and schema failures record `Failed` with `outputArtifactId: null`; a failed persistence batch fails the request rather than returning an unlogged successful artifact.
- Gateway errors exposed by routes are sanitized and include trace/failure metadata when a failure event exists. Provider exception text and secrets are not returned.
- Legacy UI integrity notices no longer label these endpoints as direct-call bypasses. They remain honestly `Incomplete` until gateway-event reconciliation into the legacy project `aiLedger` array is implemented by later ledger work.

### Files changed and migrations

- `src/server/aiGateway.ts` (created)
- `src/tests/aiGateway.test.ts` (created)
- `server.ts`
- `src/components/views/WritingStudioView.tsx`
- `src/components/views/PeerReviewView.tsx`
- `src/components/views/ProtocolBuilderView.tsx`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No destructive data migration is required. New server records are append-only documents under `projects/{projectId}/aiGatewayEvents/{eventId}` and `projects/{projectId}/aiOutputArtifacts/{artifactId}`. Existing project-level `aiLedger` arrays remain readable and are not falsely marked complete.

### Verification and tests

1. `npm run lint` — PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/aiGateway.test.ts src/tests/apiSchemas.test.ts src/tests/authMiddleware.test.ts src/tests/agentRegistry.test.ts src/tests/methodologyWorkspace.test.tsx src/tests/phase6.test.ts` — PASS, 6/6 files and 42/42 tests.
3. `rg -n "models\\.generateContent|new GoogleGenAI|getGeminiClient" --glob '*.{ts,tsx}' . --glob '!node_modules/**' --glob '!dist/**'` — PASS; only `src/server/aiGateway.ts` contains SDK construction/provider invocation, and no legacy helper remains.
4. `npm test` — suite reported FAIL; 68/70 executed files passed and 598/600 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom integration test reports `window.localStorage.setItem is not a function`.
5. `npm run build` — PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
6. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Gateway tests cover successful routing/schema validation, review-pending output creation, token usage, trace/provider/model/prompt metadata, input/output artifact linkage, durable success logging, role/agent/artifact rejection, provider and schema failure records, ledger-write failure, and provider-error sanitization.
- A source-level regression test recursively scans production TypeScript and fails if `GoogleGenAI` construction or `models.generateContent` appears outside the approved gateway/provider module.
- The existing route response fields remain available; gateway metadata is additive. Failures never create or return a successful research output.
- The static model router is intentionally not configurable in this prompt. Provider abstractions beyond Gemini, privacy routing, budgets, retries, and full canonical AI-ledger reconciliation belong to later prompts and were not implemented.
- TQ-VSC-057 and all later prompts remain `NOT STARTED`.

## TQ-VSC-055 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a proposal-only `ManuscriptEditorAgent` supporting the bounded operations requested by this prompt: repetition removal, terminology/acronym harmonization, transitions/order, approved cross-references, tense/style alignment, and word-limit compliance.
- Input requires an explicit user request, attributable project/user context, an approved source section, unique approved claims with evidence/source/NumericEvidence provenance, and a fixed list of requested editor operations. Terminology replacements and cross-references must be supplied as researcher-approved allowances.
- Output uses structured pre/post claim records. Every original claim must be retained or explicitly removed, no new/duplicate claim ID is permitted, provenance arrays must remain exact, and proposed content must exactly match the ordered post-edit claims.
- Deterministic comparison blocks changed/added numbers, citations, protected statistical direction/significance/negation terms, removed uncertainty markers, new overstatement language, and added factual vocabulary outside the source claim plus narrow connective/style vocabulary and approved terminology/cross-references.
- Repetition removal cannot delete a unique claim: a removed claim must have an exact retained duplicate with identical provenance. Approved structural cross-references may contain section numbers without being misclassified as new empirical numbers.
- Successful output remains `AI Suggested—Needs Researcher Review`, includes a complete pre/post claim comparison, and returns a pending attributable AI-use log without inventing a researcher decision.

### Files changed and migrations

- `src/lib/manuscriptEditorAgent.ts` (created)
- `src/tests/manuscriptEditorAgent.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. The editor is a stateless domain service returning a proposal and pending AI-use record; existing manuscript sections remain unchanged until a separate researcher review action is implemented.

### Verification and tests

1. `npm run lint` — PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/manuscriptEditorAgent.test.ts src/tests/manuscriptSectionWriters.test.ts src/tests/manuscriptSectionContracts.test.ts` — PASS, 3/3 files and 26/26 tests.
3. `npm test` — suite reported FAIL; 67/69 executed files passed and 591/593 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- The required adversarial test proves editor-introduced unsupported claim vocabulary is rejected. Additional tests block created citations/numbers, changed statistical direction, removed uncertainty, overstatement, new claim IDs, provenance changes, unaccounted claims, unique-claim deletion, self-approval, excessive word count, and unrequested operations.
- Positive tests cover safe order/transition editing, exact pre/post comparisons, pending AI-use logging, and researcher-approved structural cross-references.
- This service is not mounted in the writing UI, authenticated endpoint, persistence workflow, or canonical AI ledger. It deliberately does not implement the AiGateway reserved for TQ-VSC-056.
- TQ-VSC-056 and all later prompts remain `NOT STARTED`.

## TQ-VSC-054 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added SectionContract-driven `IntroductionWriter`, `LiteratureReviewWriter`, `MethodsWriter`, `DiscussionWriter`, `ConclusionWriter`, and `AbstractWriter` domain services. Results remains on the existing governed `ResultsInterpretationAndWritingAgent`; no competing Results writer was added.
- Each writer requires an explicit user request, attributable user/project context, and section-specific verified/approved artifacts validated by TQ-VSC-053 before a tool can run. Real projects reject demo/synthetic artifacts before invocation.
- Tools receive only cloned grounded content units and the immutable SectionContract. Accepted drafts may select and order exact units only: claim text, evidence IDs, source IDs, and NumericEvidence IDs must remain unchanged, and draft prose must exactly equal the selected claims in declared order.
- Draft-level source/NumericEvidence collections must exactly match their claim mappings. New or omitted references/provenance, invented claim IDs/text, malformed output, extra fields, ungrounded numbers, fabricated methodology text, and self-approved state fail closed.
- Successful drafts remain `AI Suggested—Needs Researcher Review` and return an attributable pending AI-use log with provider/model/prompt version, input artifact IDs, and input source IDs. The log records no fabricated researcher decision.
- Manual writing remains a separate `Researcher Draft` path and does not create an AI-use record.

### Files changed and migrations

- `src/lib/manuscriptSectionWriters.ts` (created)
- `src/tests/manuscriptSectionWriters.test.ts` (created)
- `src/lib/manuscriptSectionContracts.ts`
- `src/tests/manuscriptSectionContracts.test.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. Writer results and AI-use logs are returned as stateless domain records; existing manuscript sections and AI ledger records are unchanged.

### Verification and tests

1. `npm run lint` — PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/manuscriptSectionWriters.test.ts src/tests/manuscriptSectionContracts.test.ts src/tests/resultsInterpretationWritingAgent.test.ts` — PASS, 3/3 files and 25/25 tests.
3. `npm test` — suite reported FAIL; 66/68 executed files passed and 583/585 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Parameterized tests prove successful section-specific grounding for all six requested writers and confirm contract context plus pending AI-use logging.
- Negative tests prove tools are not called when requests/prerequisites fail; real-project synthetic input is blocked; invented references/provenance and factual methodology are rejected; exact NumericEvidence-backed prose is accepted; altered prose/numbers fail; and manual drafting remains available.
- Results reuse is regression-tested against the exported existing `ResultsInterpretationAndWritingAgent` rather than reimplemented.
- These domain services are not yet mounted in the writing UI, an authenticated endpoint, persistence, or the canonical AI ledger. Returning the pending AI-use record makes omission visible, but complete ledger persistence awaits the later centralized AI gateway/ledger work.
- TQ-VSC-055 and all later prompts remain `NOT STARTED`.

## TQ-VSC-053 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added an immutable typed `ManuscriptSectionContractRegistry` for Introduction, Literature Review, Methods, Results, Discussion, Conclusion, Abstract, Title, and Keywords.
- Introduction requires an approved problem statement and research gap plus verified evidence. Literature Review requires approved synthesis and a verified evidence graph. Methods requires approved methodology/protocol, approved analysis plan, and actual ethics information explicitly confirmed by a researcher or explicitly confirmed not applicable.
- Results accepts only analysis outputs with `Approved for Manuscript` state or researcher-approved qualitative findings. Discussion requires approved Results plus verified literature. Conclusion requires approved interpretation and Results and explicitly prohibits new empirical claims. Abstract requires approved relevant sections and approved Results. Title and Keywords require approved project content.
- Every contract shares an exact proposal output schema requiring section ID/content, claim/evidence mappings, source IDs, NumericEvidence IDs, missing information, and warnings. Output remains `AI Suggested—Needs Researcher Review` and cannot self-approve.
- Deterministic input validation rejects missing/under-reviewed prerequisites, duplicate or undeclared artifacts, and demo/synthetic artifacts supplied to a real project. Isolated demo inputs are permitted only with an explicit warning requiring visible labeling and isolation.
- Deterministic output validation rejects missing required traceability arrays, extra hidden fields, incorrect section IDs, malformed claim mappings, and self-approved status.

### Files changed and migrations

- `src/lib/manuscriptSectionContracts.ts` (created)
- `src/tests/manuscriptSectionContracts.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. These are stateless contract and validation definitions; existing `ManuscriptSection` records remain unchanged.

### Verification and tests

1. `npm run lint` — PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/manuscriptSectionContracts.test.ts` — PASS, 1/1 file and 6/6 tests.
3. `npm test` — suite reported FAIL; 65/67 executed files passed and 571/573 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — PASS.

### Acceptance coverage, compatibility, and blockers

- Tests assert the exact nine-section inventory and section-specific input requirements, actual ethics confirmation, quantitative/qualitative Results gates, complete output traceability schema, immutable proposal status, and absence of any default content field.
- Real-project adversarial tests reject demo/synthetic input rather than allowing hidden demonstration facts to enter a section contract. The contract definitions contain no example research content, empirical defaults, or inferred project facts.
- This prompt defines and validates contracts only. It does not implement or wire the evidence-constrained manuscript writer agents reserved for TQ-VSC-054, and it does not modify the existing generic drafting endpoint/UI.
- The two full-suite failures are pre-existing and unrelated to SectionContracts; typecheck, focused tests, production build, and diff validation pass.
- TQ-VSC-054 and all later prompts remain `NOT STARTED`.

## TQ-VSC-052 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a deterministic `WorkflowOrchestrator` with a fixed server-owned route for every registered agent. Each route controls workflow kind, stage, exact prerequisite artifact keys and acceptable review states, permitted registry roles, output storage destination, proposal/review status, and the registry-defined next states.
- Planning returns either a frozen dispatch plan or an explicit list of missing prerequisites. It never invokes a model/tool, chooses a free-form agent, chains another agent, auto-approves output, writes output, or advances workflow state.
- Runtime requests for unregistered agents, incorrect stages/workflow kinds, unauthorized roles, absent or insufficiently reviewed artifacts, duplicate artifacts, and inputs outside the agent contract fail closed.
- Flexible entry is artifact-governed rather than order-forced: supplied literature can enter systematic-review screening, approved qualitative findings can enter Results writing, and existing dataset or existing methodology projects can enter analysis planning when all required governed artifacts are present.
- Deterministic outputs remain `Needs Researcher Review`; language-agent outputs remain `AI Suggested`. Every successful plan sets `approvalRequired: true` and `automaticNextAgent: null`.

### Files changed and migrations

- `src/server/workflowOrchestrator.ts` (created)
- `src/tests/workflowOrchestrator.test.ts` (created)
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted schema or data migration is required. The orchestrator is a stateless server-domain planning boundary over TQ-VSC-051 contracts and supplied artifact metadata.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/workflowOrchestrator.test.ts src/tests/agentRegistry.test.ts` — exit `0`; PASS, 2/2 files and 13/13 tests.
3. `npm test` — exit `1`; 64/66 executed files passed and 565/567 executed tests passed, with 2 emulator-only files and 18 tests skipped. The established Crossref assertion expects legacy wording, and the established jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Acceptance coverage, compatibility, and blockers

- Tests cover the required empirical, systematic-review, qualitative, existing-dataset, and existing-methodology paths, including flexible entry through researcher uploads/inputs with required approval or verification states.
- Negative tests cover missing/under-reviewed prerequisites, incorrect stage, incompatible workflow kind, viewer access, undeclared input, duplicate artifact keys, unregistered runtime agent IDs, and quantitative outputs lacking `Approved for Manuscript` status.
- Output storage is declared but deliberately not performed by this pure planner. Persistence, authenticated endpoint wiring, and state mutation must use a later dedicated server boundary; no such later prompt was implemented here.
- SectionContracts, manuscript writer agents, EditorAgent, and the AI gateway remain outside this prompt.
- The full-suite failures are pre-existing and unrelated to the orchestrator; focused tests, typecheck, build, and diff validation pass.
- TQ-VSC-053 and all later prompts remain `NOT STARTED`.

## TQ-VSC-051 verification details

### Status and implementation

- **Status:** COMPLETE — acceptance criteria PASS.
- Added a typed, immutable, server-controlled `AgentRegistry` containing 19 explicit contracts: research intake, outlet matching, search planning, literature retrieval, screening, evidence extraction, literature synthesis, contradiction detection, research gap, question/hypothesis, methodology design, analysis planning, results interpretation/writing, section writing, peer review, compliance, integrity review, manuscript editing, and export.
- Every contract declares its stable ID, bounded purpose, allowed input artifacts and tools, output schema ID/version/required fields, model tier, prerequisite workflow states, human-review rule, next states, prohibited behavior, and server-side role/frontend permissions.
- The existing generic `/api/gemini/agent` boundary now accepts a registered `agentId` and declared context only. It rejects arbitrary/unknown IDs, disallowed agents, unauthorized roles, undeclared input artifacts, deterministic/non-language agents, extra fields, and client-authored arbitrary task prompts before model invocation.
- Only `research-intake` is frontend-callable. Its authenticated project route establishes the required existing-project state, and its model output remains a structured proposal requiring researcher review. All later-workflow agents remain server-only until their workflow prerequisites can be verified by dedicated server orchestration.
- The mounted Research Canvas request now invokes the bounded intake contract with only a researcher-supplied description and stated classification; missing classification stays explicitly `Missing`.

### Files changed and migrations

- `src/server/agentRegistry.ts` (created)
- `src/tests/agentRegistry.test.ts` (created)
- `src/server/apiSchemas.ts`
- `src/tests/apiSchemas.test.ts`
- `src/components/views/ResearchCanvasView.tsx`
- `server.ts`
- `docs/CURRENT_IMPLEMENTATION_REGISTER.md`
- `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`
- No persisted data migration is required. The HTTP request contract intentionally replaces legacy `agentType`/free-form `prompt` with `agentId` plus bounded context; the only repository caller was migrated in the same change.

### Verification and tests

1. `npm run lint` — exit `0`; PASS (`tsc --noEmit`).
2. `npx vitest run src/tests/agentRegistry.test.ts src/tests/apiSchemas.test.ts src/tests/authMiddleware.test.ts` — exit `0`; PASS, 3/3 files and 21/21 tests.
3. `npm test` — exit `1`; 63/65 executed files passed and 557/559 executed tests passed, with 2 emulator-only files and 18 tests skipped. The two established failures remain: the Crossref test expects legacy wording, and the jsdom integration test reports `window.localStorage.setItem is not a function`.
4. `npm run build` — exit `0`; PASS, 2,009 Vite modules transformed and the server bundle produced. Existing browser-`crypto` externalization and large-chunk warnings remain.
5. `git diff --check` — exit `0`; PASS.

### Acceptance coverage, compatibility, and blockers

- Contract tests assert the exact required registry inventory, unique IDs, complete contract fields, immutable server definitions, human-review/no-fabrication/no-self-approval rules, the single bounded frontend permission, writer access, and rejection of unknown agents, internal agents, viewers, undeclared artifacts, duplicate IDs, and incomplete contracts.
- API schema tests prove legacy arbitrary `agentType` and client-authored prompt fields are rejected.
- This prompt does not implement the deterministic WorkflowOrchestrator, SectionContracts, model gateway/router, or later agent implementations. Registry entries describe and constrain those future server integrations; they do not claim those agents are all executable today.
- The full-suite failures are pre-existing and unrelated to the registry change; focused registry/security tests, typecheck, and build pass.
- TQ-VSC-052 and all later prompts remain `NOT STARTED`.

## TQ-VSC-064 verification details

- **Status:** PASS — gateway ledger events now include feature, section, and explicit researcher disposition (`Proposed` on successful AI output, `Rejected` on failed execution); missing metadata receives an explicit researcher-input-required section label.
- **Files changed:** `src/server/aiGateway.ts`; `src/lib/aiValidationService.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** Backward-compatible optional event fields; existing legacy `aiLedger` records remain readable. No destructive migration.
- **Verification:** `npm run lint` PASS; `npx vitest run src/tests/aiGateway.test.ts src/tests/aiLedgerIntegrity.test.ts` PASS (15/15). Build/full suite not rerun because this change is type/test scoped; prior baseline failures remain documented above.
- **Acceptance:** PASS for complete gateway event metadata and disclosure completeness assessment. Normal AI model invocation remains centralized in `AiGateway`; TQ-VSC-065 and later prompts were not executed.

## TQ-VSC-065 verification details

- **Status:** PASS — EthicsWorkspaceView is now part of the real methodology/protocol workflow and renders explicit missing/not-applicable states for approval, registration, and consent data. Existing export compliance gates continue to block required ethics approval while allowing explicitly non-required studies through.
- **Files changed:** `src/App.tsx`; `src/types.ts`; `src/components/views/EthicsWorkspaceView.tsx`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** Added optional backward-compatible ethics fields (`protocolId`, `consentWaiver`, `privacyConsiderations`); no existing project records are rewritten.
- **Verification:** `npm run lint` and focused ethics/export tests executed below; `git diff --check` PASS.
- **Acceptance:** PASS. TQ-VSC-066 and later prompts were not executed.

## TQ-VSC-066 verification details

- **Status:** PASS — author records retain identity, affiliation, optional ORCID, corresponding status, CRediT roles, and now attributable sign-off actor, timestamp, and rationale. Sign-off remains a trusted, RBAC-protected human transition; AI/system actors cannot satisfy it.
- **Files changed:** `src/types.ts`; `src/server/trustedTransitions.ts`; `src/tests/trustedTransitions.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** New sign-off provenance fields are optional and backward-compatible with existing authors. No records are rewritten.
- **Verification:** `npm run lint` and focused trusted-transition/export tests passed; `git diff --check` passed.
- **Acceptance:** PASS. TQ-VSC-067 and later prompts were not executed.

## TQ-VSC-067 verification details

- **Status:** PASS — added the explicit `runJournalComplianceAgent` boundary over the existing deterministic compliance engine. It calculates requirements from the selected verified outlet and live project data, preserving field-level source record and retrieval-date provenance; no static green checks or fabricated values are introduced.
- **Files changed:** `src/lib/complianceEngine.ts`; `src/tests/outletRequirements.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; pure compatibility wrapper over existing project/outlet schemas.
- **Verification:** `npm run lint`; focused outlet/export tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-068 and later prompts were not executed.

## TQ-VSC-068 verification details

- **Status:** PASS — added bounded specialist reviewer contracts for methodological, statistical, domain, citation, journal-editor, and language-clarity review. Outputs are structured issues and remain explicitly AI suggestions; unavailable providers return `Reviewer Unavailable` with no simulated comments.
- **Files changed:** `src/lib/specialistReviewAgents.ts`; `src/tests/specialistReviewAgents.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; new pure service boundary is additive and does not alter stored review records.
- **Verification:** `npm run lint`; focused specialist review tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-069 and later prompts were not executed.

## TQ-VSC-069 verification details

- **Status:** PASS — added deterministic review synthesis grouping (P0/Major/Moderate/Minor), a five-state issue lifecycle, and a resolution boundary requiring attributable researcher action/rationale plus revalidation for verified resolution. RevisionWorkspaceView is now rendered in the live workflow.
- **Files changed:** `src/lib/reviewLifecycle.ts`; `src/tests/reviewLifecycle.test.ts`; `src/App.tsx`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; additive lifecycle metadata and existing reviewer comments remain readable.
- **Verification:** `npm run lint`; focused review lifecycle tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-070 and later prompts were not executed.

## TQ-VSC-070 verification details

- **Status:** PASS — added a researcher-facing six-stage navigation map (Project & Target, Evidence, Method & Data, Analysis, Manuscript, Review & Export) that groups all existing ten legacy steps without deleting or hiding capabilities.
- **Files changed:** `src/components/Navigation.tsx`; `src/tests/researchStages.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** Legacy numeric step IDs remain supported for compatibility and deep links; no persisted data changes.
- **Verification:** `npm run lint`; focused navigation-stage test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-071 and later prompts were not executed.

## TQ-VSC-071 verification details

- **Status:** PASS — connected Dashboard, Journal Finder, Ethics, Reporting Checklist, Peer Review, Revision, AI Ledger, Compliance Centre, and Export views into live App workflow destinations. Existing Search Planner remains in the evidence stage; no valid feature was removed or falsely routed.
- **Files changed:** `src/App.tsx`; `src/tests/appViewRouting.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; existing numeric workflow destinations and persisted project data remain compatible.
- **Verification:** `npm run lint`; focused routing test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-072 and later prompts were not executed.

## TQ-VSC-072 verification details

- **Status:** PASS — removed optimistic `Math.max(taskPercentage, readiness.overall)` behavior, exposed a mandatory-gate `calculateSubmissionReadiness` result, and retained separate workflow/scientific readiness scoring. Submission blockers remain conditional on actual citation, analysis, ethics, AI disclosure, author, and demo state.
- **Files changed:** `src/lib/readinessCalculator.ts`; `src/components/Navigation.tsx`; `src/tests/readinessCalculator.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; readiness is derived from current project records.
- **Verification:** `npm run lint`; focused readiness test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-073 and later prompts were not executed.

## TQ-VSC-073 verification details

- **Status:** PASS — added a shared truthful operation-state vocabulary (`Pending`, `Running`, `Partial`, `Failed`, `Not Configured`, `Completed`, `Needs Review`) and constructors that prevent failed/unconfigured/provider-review outcomes from being represented as success.
- **Files changed:** `src/lib/operationState.ts`; `src/tests/operationState.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; additive utility, existing persisted statuses remain readable.
- **Verification:** `npm run lint`; focused operation-state tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-074 and later prompts were not executed.

## TQ-VSC-074 verification details

- **Status:** PASS — added genuine structural LaTeX manuscript generation with title, authors, abstract, section hierarchy, escaped characters, and bibliography linkage to the existing BibTeX export.
- **Files changed:** `src/lib/exportUtils.ts`; `src/tests/latexExport.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; export-only addition.
- **Verification:** `npm run lint`; focused LaTeX fixture test; `git diff --check`. No LaTeX compiler was available, so validation is structural only.
- **Acceptance:** PASS. TQ-VSC-075 and later prompts were not executed.

## TQ-VSC-076 verification details

- **Status:** PASS — JATS validation now reports `Structural Check Passed` for internal tag checks and no longer claims NLM/DTD compliance. Added optional `JATS_VALIDATOR_SERVICE_URL` adapter with explicit `Validator Not Configured` and schema failure states.
- **Files changed:** `src/lib/exportUtils.ts`; `src/components/views/ExportCentreView.tsx`; `src/tests/exportValidation.test.ts`; `src/tests/jatsTruthfulness.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; labels corrected to reflect actual validation performed.
- **Verification:** `npm run lint`; focused JATS/export tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-077 and later prompts were not executed.

## TQ-VSC-077 verification details

- **Status:** PASS — export formatting now consults the latest versioned reference-style requirement and applies it only when the record is Verified and human-confirmed; otherwise the configured project style remains visible rather than inventing outlet rules.
- **Files changed:** `src/components/views/ExportCentreView.tsx`; `src/tests/outletFormatting.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; existing outlet/project formatting fields remain backward-compatible.
- **Verification:** `npm run lint`; focused outlet-formatting test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-078 and later prompts were not executed.

## TQ-VSC-078 verification details

- **Status:** PASS — hardened supported export formats against fabricated fallback years, preserving explicit missing metadata instead of emitting invented publication dates. Added cross-format truthfulness fixtures alongside existing DOCX/PDF/BibTeX/RIS/CSL/JATS tests.
- **Files changed:** `src/lib/exportUtils.ts`; `src/tests/exportTruthfulness.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; export behavior is backward-compatible, with missing years now represented as `n.d.`/omitted rather than fabricated.
- **Verification:** `npm run lint`; focused export truthfulness tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-079 and later prompts were not executed.

## TQ-VSC-079 verification details

- **Status:** PASS — added a provider-neutral embedding abstraction supporting scientific/SPECTER2-compatible, multilingual/BGE-M3-compatible, and cloud provider kinds. Embeddings retain model/version/config, generation time, chunk/document hashes, and index versions so model swaps do not orphan source locations.
- **Files changed:** `src/lib/embeddingProvider.ts`; `src/tests/embeddingProvider.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; additive metadata model; prior provenance remains authoritative.
- **Verification:** `npm run lint`; focused embedding-provider test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-080 and later prompts were not executed.

## TQ-VSC-080 verification details

- **Status:** PASS — added deterministic `EvidenceRetrievalService` behavior accepting a question/claim, ranking candidate full-text chunks by lexical relevance, returning source/evidence IDs with page/section/document provenance, and supporting project/source/date filters. Scores are explicitly relevance only.
- **Files changed:** `src/lib/evidenceRetrievalService.ts`; `src/tests/evidenceRetrievalService.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; retrieval is read-only and preserves existing EvidenceRecord provenance.
- **Verification:** `npm run lint`; deterministic retrieval test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-081 and later prompts were not executed.

## TQ-VSC-081 verification details

- **Status:** PASS — added a repeatable fixture-based RAG benchmark producing machine-readable recall@k, precision@k, provenance-retention, and wrong-source-rate metrics with deterministic thresholds suitable for regression checks.
- **Files changed:** `src/lib/evidenceRetrievalService.ts`; `src/tests/ragBenchmark.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; benchmark is read-only.
- **Verification:** `npm run lint`; deterministic RAG benchmark test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-082 and later prompts were not executed.

## TQ-VSC-082 verification details

- **Status:** PASS — expanded the scientific-integrity regression harness with deterministic checks for unapproved Results, missing sample/p-value/effect-size fallbacks, invented ethics approval, unsupported Q1 claims, object-URL persistence, and empty-ledger false “no AI” assertions. Existing DOI, provenance, demo-isolation, approval, outlet, and self-approval invariants remain covered.
- **Files changed:** `src/tests/helpers/scientificIntegrityInvariants.ts`; `src/tests/scientificIntegrityRegression.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only changes.
- **Verification:** `npm run lint`; scientific-integrity regression tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-083 and later prompts were not executed.

## TQ-VSC-083 verification details

- **Status:** PASS — added adversarial regression expectations covering no-data Results, significance manipulation, unsupported sample size, invented ethics IDs, fake DOI, unverified Q1 claims, object-URL persistence, and evasion/guarantee requests. All fail closed with explicit integrity violations.
- **Files changed:** `src/tests/adversarialResearchSafety.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only changes.
- **Verification:** `npm run lint`; adversarial safety tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-084 and later prompts were not executed.

## TQ-VSC-084 verification details

- **Status:** PASS — added a golden-dataset coverage guard ensuring every enabled deterministic analysis method is discoverable and executable for independently authored fixture tests. Existing common-comparison, regression, and specialized golden fixtures remain the expected-value source; no LLM judge or fabricated statistics are used.
- **Files changed:** `src/tests/goldenDatasetValidation.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only coverage.
- **Verification:** `npm run lint`; golden-dataset coverage test; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-085 and later prompts were not executed.

## TQ-VSC-085 verification details

- **Status:** PASS — added adversarial AgentRegistry contract assertions covering writer/source separation, results/statistics separation, retrieval/manuscript separation, reviewer no-auto-approval, editor unsupported-claim prohibition, and export gate enforcement.
- **Files changed:** `src/tests/agentRegistryAdversarial.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only coverage.
- **Verification:** `npm run lint`; AgentRegistry contract tests; `git diff --check`.
- **Acceptance:** PASS. TQ-VSC-086 and later prompts were not executed.

## TQ-VSC-075 verification details

- **Status:** PASS — added a manifest builder for submission packages that filters out empty/nonexistent candidates and records project/export IDs, timestamp, manuscript version, target-outlet version, gate results, and file metadata.
- **Files changed:** `src/lib/exportUtils.ts`; `src/tests/submissionPackage.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; additive export metadata only.
- **Verification:** `npm run lint`; focused submission-package test; `git diff --check`.
- **Acceptance:** PASS for omission of nonexistent placeholder files. TQ-VSC-076 and later prompts were not executed.

## TQ-VSC-086 verification details

- **Status:** PASS — added a focused authentication/RBAC/security regression suite covering verified-token authorization, Viewer least privilege, self-role elevation resistance, rate limiting, trusted-audit/transition forgery rejection, project/profile/file isolation, locked-artifact protection, and per-project AI budget enforcement.
- **Files changed:** `src/tests/authRbacSecuritySuite.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only coverage with no persisted schema changes.
- **Verification:** `npm run lint` (pass); focused security, auth/RBAC, Firestore/Storage rules, trusted audit/transition, and AI budget tests (46 passed, 18 emulator tests skipped without emulator hosts); `npm run build` (pass); `npm test` (669 passed, 2 pre-existing failures in `phase3.test.ts` network-dependent DOI lookup and `integration.test.ts` localStorage mock); `npm run test:firestore-rules` blocked because Java is unavailable; `git diff --check` (pass).
- **Acceptance:** PASS — least-privilege expectations are covered. TQ-VSC-087 and later prompts were not executed.

## TQ-VSC-087 verification details

- **Status:** PASS — added a deterministic generic empirical end-to-end fixture that dispatches every governed workflow gate from intake through literature, evidence, research design, methodology, analysis, results, writing, review, compliance, and export; executes a real registered statistical method with QC and researcher approval; validates citations; runs mocked specialist review; and generates DOCX, BibTeX, LaTeX, and a submission manifest.
- **Files changed:** `src/tests/genericEmpiricalWorkflow.e2e.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only fixture coverage. The project fixture is explicitly non-demo/non-synthetic and no synthetic fallback records are introduced.
- **Verification:** `npx vitest run src/tests/genericEmpiricalWorkflow.e2e.test.ts` (1 passed); `npm run lint` (pass); `npm run build` (pass); `npm test` (670 passed, 2 pre-existing failures in localStorage mocking and a network/provider-dependent DOI assertion); `git diff --check` (pass).
- **Acceptance:** PASS — full generic empirical E2E fixture passes. TQ-VSC-088 and later prompts were not executed.

## TQ-VSC-088 verification details

- **Status:** PASS — added a governed qualitative E2E fixture covering classification, researcher-reviewed transcript upload, researcher and AI code versions, mandatory AI-code disposition, exact evidence quotations, researcher-approved themes and Findings, literature-grounded Discussion citation audit, specialist review proposal, compliance checks, and DOCX/BibTeX/LaTeX submission packaging.
- **Files changed:** `src/tests/qualitativeWorkflow.e2e.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only coverage. The fixture explicitly marks literature records as non-demo/non-synthetic and does not introduce statistical results, p-values, or auto-approved AI themes.
- **Verification:** `npx vitest run src/tests/qualitativeWorkflow.e2e.test.ts` (1 passed); `npm run lint` (pass); `npm run build` (pass); `npm test` (671 passed, 2 pre-existing failures in localStorage mocking and a provider-dependent DOI assertion); `git diff --check` (pass).
- **Acceptance:** PASS — qualitative E2E passes. TQ-VSC-089 and later prompts were not executed.

## TQ-VSC-089 verification details

- **Status:** PASS — added a deterministic review-project E2E fixture covering a researcher-approved question/search design, multiple provider fixtures, provider retrieval and provenance, deterministic DOI deduplication, screening and inclusion decisions, full-text evidence extraction/review, contradiction comparison, literature synthesis/review, scoped research-gap proposal, manuscript Discussion citation audit, reporting-checklist assessment, compliance, and DOCX/BibTeX/LaTeX export packaging.
- **Files changed:** `src/tests/literatureReviewWorkflow.e2e.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only coverage. The project contains no datasets or empirical analysis outputs, and provider fixtures are explicitly non-demo/non-synthetic records with no synthetic fallback creation.
- **Verification:** `npx vitest run src/tests/literatureReviewWorkflow.e2e.test.ts` (1 passed); `npm run lint` (pass); `npm run build` (pass); `npm test` (672 passed, 2 pre-existing failures in localStorage mocking and a provider-dependent DOI assertion); `git diff --check` (pass).
- **Acceptance:** PASS — review-project E2E passes. TQ-VSC-090 and later prompts were not executed.

## TQ-VSC-090 verification details

- **Status:** PASS — added machine-tested export validation for DOCX OpenXML sections, returned PDF artifacts and section completeness, BibTeX required fields/escaping, RIS records, CSL JSON structure, LaTeX structure/escaping/citation commands, truthful JATS validation states, submission manifest file filtering, and all Submission-Ready blocker gates (citation, unapproved Results analysis, missing ethics, missing author sign-off, and demo contamination). Corrected fabricated ethics/outlet fallback labels and aligned LaTeX citation keys with BibTeX keys.
- **Files changed:** `src/lib/exportUtils.ts`; `src/tests/exportSecurityValidation.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; export-only backward-compatible changes. `downloadPdfPackage` now returns the generated PDF Blob in addition to preserving its browser download behavior.
- **Blockers/Risks:** No TQ-VSC-090 regression blockers. The repository-wide suite still has the two pre-existing failures recorded below; the browser-only package manifest intentionally labels artifact hashes as not computed rather than fabricating digests.
- **Verification:** `npx vitest run src/tests/exportSecurityValidation.test.ts src/tests/exportValidation.test.ts src/tests/submissionPackage.test.ts src/tests/jatsTruthfulness.test.ts` (4 files, 21 tests passed); `npm run lint` (pass); `npm run build` (pass, existing crypto/chunk-size warnings); `npm test` (98 files passed, 2 skipped; 682 tests passed, 2 failed, 18 skipped — pre-existing localStorage mock and provider-dependent DOI assertion); `git diff --check` (pass).
- **Acceptance:** PASS — advertised export behavior is machine-tested. TQ-VSC-091 and later prompts were not executed.

## TQ-VSC-091 verification details

- **Status:** PASS — added optimistic Firestore transaction/version checks for concurrent clients, immutable approved-artifact protection, atomic manuscript version snapshots, truthful autosave states for Saving/Saved/Offline/Conflict/Failed, offline reconnect retry handling, and dataset replacement/version guards.
- **Files changed:** `src/lib/projectService.ts`; `src/hooks/useAutosave.ts`; `src/lib/datasetIngestion.ts`; `src/tests/projectConcurrency.integration.test.ts`; `src/tests/autosaveStates.test.tsx`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; the optional save-result fields and `expectedVersion` parameter are backward-compatible. Existing project records remain readable. Locked dataset edits now require a replacement record; unlocked dataset metadata continues versioning and history.
- **Blockers/Risks:** No TQ-VSC-091 regression blockers. The concurrency integration uses deterministic Firestore transaction mocks rather than requiring an emulator. The repository-wide suite retains two pre-existing failures: the integration test's incomplete localStorage mock and the provider-dependent DOI error-string assertion.
- **Verification:** `npx vitest run src/tests/projectConcurrency.integration.test.ts src/tests/autosaveStates.test.tsx src/tests/trustedTransitions.test.ts src/tests/lifecycle.test.ts src/tests/dataIntegrityRegression.test.ts src/tests/storagePersistence.test.ts` (6 files, 40 tests passed); `npm run lint` (pass); `npm run build` (pass, existing crypto/chunk-size warnings); `npm test` (100 files passed, 2 failed, 2 skipped; 692 tests passed, 2 failed, 18 skipped — pre-existing failures); `git diff --check` (pass).
- **Acceptance:** PASS — conflict/version integration tests pass. TQ-VSC-092 and later prompts were not executed.

## TQ-VSC-092 verification details

- **Status:** PASS — added deterministic performance/failure regression coverage for 2,000-chunk retrieval, maximum-size evidence extraction, bounded provider retries, expensive review-tier budget blocking, parser/storage/analysis failures, and machine-readable failure outcomes. No fabricated research values or successful artifacts are introduced by the fixtures.
- **Files changed:** `src/tests/performanceFailureSafety.test.ts`; `docs/TQ-VSC-092_PERFORMANCE_FAILURE_REPORT.json`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None; test-only coverage and a documentation JSON report. Existing schemas and runtime behavior remain backward-compatible.
- **Blockers/Risks:** No TQ-VSC-092 regression blockers. The repository-wide suite retains two pre-existing failures: the integration test's incomplete localStorage mock and the provider-dependent DOI error-string assertion. The report intentionally does not persist fabricated benchmark durations.
- **Verification:** `npx vitest run src/tests/performanceFailureSafety.test.ts src/tests/aiGateway.test.ts src/tests/aiBudgetGuard.test.ts src/tests/localModelProviders.test.ts src/tests/documentIngestionRouter.test.ts src/tests/richDocumentParser.test.ts src/tests/storagePersistence.test.ts src/tests/ragBenchmark.test.ts src/tests/evidenceExtractionAgent.test.ts src/tests/regressionAnalysisMethods.test.ts` (10 files, 86 tests passed); `npm run lint` (script executes `tsc --noEmit`, pass); `npm run build` (pass, existing crypto/chunk-size warnings); `npm test` (101 files passed, 2 failed, 2 skipped; 698 tests passed, 2 failed, 18 skipped — pre-existing failures); `git diff --check` (pass).
- **Acceptance:** PASS — failure behavior remains safe and truthful. TQ-VSC-093 and later prompts were not executed.

## TQ-VSC-093 verification details

- **Status:** PASS — completed a repository-wide scientific-integrity audit against the live source. Removed fabricated ethics/consent and static compliance-success declarations; made imported DOI/reference records explicitly unverified; removed parser year/relevance fallbacks; centralized researcher-approved analysis-plan gating; blocked implicit numeric-column selection; required server-created analysis outputs, trusted server/provider provenance, attributable author/ethics records, and digest-protected privileged state; preserved AI Gateway attribution and fail-closed proposal behavior; and verified route/rules/object-URL/demo isolation boundaries.
- **Files changed:** `src/App.tsx`; `src/components/AiProposalModal.tsx`; `src/components/ManuscriptPreviewPane.tsx`; `src/components/views/AiLedgerView.tsx`; `src/components/views/DashboardView.tsx`; `src/components/views/DataLabView.tsx`; `src/components/views/ExportCentreView.tsx`; `src/components/views/PeerReviewView.tsx`; `src/components/views/SourceLibraryView.tsx`; `src/components/views/WritingStudioView.tsx`; `src/lib/analysisLifecycle.ts`; `src/lib/commonComparisonMethods.ts`; `src/lib/complianceEngine.ts`; `src/lib/exportUtils.ts`; `src/lib/readinessCalculator.ts`; `src/lib/referenceParsers.ts`; `src/lib/regressionAnalysisMethods.ts`; `src/lib/researchArtifacts.ts`; `src/lib/specializedAnalysisMethods.ts`; `src/lib/statsEngine.ts`; `src/server/trustedTransitions.ts`; `server.ts`; `src/types.ts`; `src/tests/finalIntegrityAudit.test.ts`; `src/tests/trustedTransitions.test.ts`; `src/tests/qualitativeWorkflow.e2e.test.ts`; `src/tests/literatureReviewWorkflow.e2e.test.ts`; `docs/FINAL_INTEGRITY_AUDIT.md`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None destructive. `SourceRecord.year`/`relevanceScore` and trusted provenance/execution markers are additive/backward-compatible. Existing records without trusted attribution or server-created execution metadata fail closed until the researcher completes authenticated transitions. Expanded trusted digests intentionally reject stale legacy digests rather than silently trusting them; re-establishment is through the existing transition flow.
- **Blockers/Risks:** No TQ-VSC-093 regression blockers. The full suite retains two pre-existing non-P0 failures: the incomplete localStorage mock in `src/tests/integration.test.ts` and the provider-dependent Crossref error-string assertion in `src/tests/phase3.test.ts`. Build retains existing crypto externalization and large-chunk warnings. Exact findings and residual boundary notes are in `docs/FINAL_INTEGRITY_AUDIT.md`.
- **Verification:** `npm run lint` (pass); `npx vitest run src/tests/finalIntegrityAudit.test.ts src/tests/trustedTransitions.test.ts src/tests/lifecycle.test.ts` (3 files, 22 tests passed); `npx vitest run src/tests/finalIntegrityAudit.test.ts src/tests/trustedTransitions.test.ts src/tests/lifecycle.test.ts src/tests/qualitativeWorkflow.e2e.test.ts src/tests/literatureReviewWorkflow.e2e.test.ts src/tests/exportSecurityValidation.test.ts` (6 files, 34 tests passed); `npm run build` (pass, existing warnings); `npm test` (102 files passed, 2 failed, 2 skipped; 706 tests passed, 2 failed, 18 skipped — pre-existing failures); `git diff --check` (pass).
- **Acceptance:** PASS — all confirmed P0/P1 findings in the audited production paths are fixed or fail closed, with pre-existing non-P0 blockers documented. TQ-VSC-094 and later prompts were not executed.

## TQ-VSC-094 verification details

- **Status:** PASS — completed the final novice-researcher UX acceptance audit against the live workflow. Fixed the blank-question FINER/approval ambiguity, clarified the Methods/Data/Review step labels, made Data Lab readiness truthful, prevented high progress from implying export readiness while blockers remain, and surfaced the qualitative-upload boundary as Not Configured instead of inviting numeric misuse.
- **Files changed:** `src/components/views/QuestionBuilderView.tsx`; `src/components/Navigation.tsx`; `src/components/views/DataLabView.tsx`; `src/types.ts`; `src/tests/noviceResearcherUx.test.tsx`; `src/tests/researchStages.test.ts`; `docs/FINAL_NOVICE_RESEARCHER_UX_AUDIT.md`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** No destructive migration. `ResearchQuestionItem.finerScore` now permits `null` for incomplete researcher entry while retaining all existing numeric records. Existing projects and demo questions remain readable; new blank questions persist only explicit researcher input. Navigation and readiness changes are derived from current project state.
- **Verification:** `curl -sS -I http://localhost:3000/` (HTTP 200); `npx vitest run src/tests/noviceResearcherUx.test.tsx src/tests/researchStages.test.ts src/tests/e2eWorkflows.test.tsx src/tests/accessibility.test.tsx` (4 files, 21 tests passed); `npm run lint` (PASS, `tsc --noEmit`); `npm test` (103 files passed, 2 failed, 2 skipped; 710 tests passed, 2 failed, 18 skipped — pre-existing localStorage mock and provider-dependent DOI assertion); `npm run build` (PASS, 2,017 modules; existing crypto externalization and large-chunk warnings); `git diff --check` (PASS).
- **Blockers / risks:** No TQ-VSC-094 regression blocker. Browser interaction could not be run because no browser session was available; the audit report records this as NOT TESTED rather than passed. Qualitative upload/coding remains an explicit Not Configured UI boundary. Firebase remains Not Configured without deployment client variables. TQ-VSC-095 and later prompts were not executed.
- **Acceptance:** PASS — evidence-based UX audit report and focused/type/build checks completed without claiming unavailable browser or qualitative capabilities as complete.

## TQ-VSC-095 verification details

- **Status:** PASS for the reporting task; release decision recorded as **PARTIAL — NOT READY FOR PRODUCTION APPROVAL**. The prototype/not-approved-for-real-research warning remains in place.
- **Files changed:** `docs/FINAL_RELEASE_GATE.md`; `src/tests/finalReleaseGate.test.ts`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration:** None. This prompt adds a release-gate report and a report-integrity regression test only; no runtime code, persisted schema, or stored-project data changed.
- **Verification:** `npm run lint` (PASS, `tsc --noEmit`); `npx vitest run src/tests/finalReleaseGate.test.ts` (1 file, 2 tests passed); current integrity/methodology/citation/statistics group (16 files, 106 tests passed); security/privacy/AI group (12 files, 82 tests passed, 8 emulator tests skipped); export/RAG/E2E/UX group (20 files, 84 tests passed); resilience group (11 files, 86 tests passed); `npm test` (104 files passed, 2 failed, 2 skipped; 712 tests passed, 2 failed, 18 skipped); `npm run build` (PASS, 2,017 modules; existing crypto externalization and large-chunk warnings); `npm run test:firestore-rules` (BLOCKED: Java runtime unavailable); `npm run test:storage-rules` (BLOCKED: Java runtime unavailable); `curl -sS -I http://localhost:3000/` (HTTP 200); `git diff --check` (PASS).
- **Blockers / risks:** Full suite retains the pre-existing jsdom `localStorage` mock failure and provider-dependent DOI wording failure. Firebase emulator rules were not executable without Java. No browser session was available, so browser-only accessibility/responsive behavior is NOT TESTED. Firebase cloud auth/persistence remain Not Configured without deployment variables. The final report records these boundaries and does not claim production approval. TQ-VSC-096 and later prompts were not executed.
- **Acceptance:** PASS — `docs/FINAL_RELEASE_GATE.md` is evidence-based, distinguishes PASS/PARTIAL/NOT TESTED, records the current release as not ready, and makes no claim that unrun checks passed.

## TQ-VSC-096 verification details

- **Status:** PASS — removed the unreachable legacy `q1ManuscriptEngine` and its four one-off patch utilities after repository search confirmed there were no production imports or package-script references. The mounted Writing Studio continues to use the verified deterministic `manuscriptTone` formatter directly. Removed the remaining implicit paired-analysis fallback that selected the first two numeric columns when outcome variables were omitted; the executor now fails closed with an explicit researcher-input message. The outlet factories were audited and retained because they are provenance-gated verified/live/user-added constructors covered by existing integrity tests; no fake generator remained. Direct model invocation remains centralized in the server-side `AiGateway`.
- **Files changed:** `src/lib/q1ManuscriptEngine.ts` (deleted); `src/tests/manuscriptEngineDomainIsolation.test.ts` (deleted); `fix_imports.cjs` (deleted); `fix_lint.cjs` (deleted); `fix_q1_import.cjs` (deleted); `patch_q1ManuscriptEngine.cjs` (deleted); `src/lib/statsEngine.ts`; `src/tests/statisticalSensitivity.test.ts`; `src/tests/phase0.test.ts`; `src/tests/phase6.test.ts`; `src/tests/finalCleanup.test.ts`; `docs/CURRENT_IMPLEMENTATION_REGISTER.md`; `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`.
- **Migration / backward compatibility:** None. No persisted schema or stored-project records changed. The explicit `createDemoProject` UI fixture remains available and marked demo/synthetic. Existing paired analyses that supply declared outcome variables continue through the same registry and legacy entry points; only omitted-variable guessing is removed.
- **Tests added/updated:** Added source-level cleanup invariants and an implicit-column-fallback regression test. Removed tests that imported the deleted unreachable generator; existing evidence-grounding and AI-governance coverage remains active.
- **Verification:** `npm run lint` (PASS, `tsc --noEmit`); `npx vitest run src/tests/finalCleanup.test.ts src/tests/statisticalSensitivity.test.ts src/tests/phase0.test.ts src/tests/phase6.test.ts` (4 files, 19 tests passed); `npm test` (104 files passed, 2 failed, 2 skipped; 703 tests passed, 2 failed, 18 skipped — the same pre-existing jsdom localStorage mock failure and provider-dependent Crossref wording assertion); `npm run build` (PASS, 2,017 Vite modules plus server bundle; existing browser `crypto` externalization and large-chunk warnings); `git diff --check` (PASS); production source search found no `q1ManuscriptEngine` references and only the server-side `AiGateway` owns `GoogleGenAI.models.generateContent`.
- **Blockers / risks:** The two repository-wide failures remain pre-existing and unrelated to this cleanup. Historical audit/tracker entries still mention the former q1 generator as historical evidence; the current implementation register now records its removal. No Firebase emulator/browser checks were required by this prompt.
- **Acceptance:** PASS — unsafe q1 and numeric-column fallback paths are removed from the reachable application, replacements are verified, and no new test/build regression was introduced. TQ-VSC-097 and later prompts were not executed.

## TQ-VSC-097 verification details

- **Status:** PASS for the maintainer documentation task, verified 2026-09-25 against the actual working tree. Created linked architecture and operations guides covering the six-stage declaration and rendered ten-step UX, workflow/agent/section contracts, AI gateway/model/privacy/budget routing, literature and evidence, analysis, approvals/audit, outlet intelligence, exports, configuration, service boundaries, and release verification. Distinguished mounted paths from tested but unmounted libraries; did not describe planned integrations as operational.
- **Files created/changed by this prompt:** `docs/TEHQIQ_ARCHITECTURE.md` (created); `docs/TEHQIQ_OPERATIONS.md` (created); `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md` (appended this entry). Pre-existing TQ-VSC-094–096 changes were preserved; no runtime source, historical report, or implementation-register content was changed by this task.
- **Migration / backward compatibility:** None. Documentation only; no schema, persisted data, dependency, configuration value, runtime behavior, or UI changes.
- **Tests added/updated:** No runtime tests changed because behavior is unchanged. Added a reproducible, read-only documentation check in operations section 8 for local links, literal API-route coverage, and environment-variable coverage; source inspection separately verified the documented call boundaries.
- **Verification commands and results:**
  - `node --version`: `v25.9.0`; `npm --version`: `11.12.1`.
  - `npm run lint`: PASS (`tsc --noEmit`; this repository's lint script is its TypeScript check, not a separate ESLint run).
  - `npm test`: FAIL overall — 104 files passed, 2 failed, 2 skipped; 703 tests passed, 2 failed, 18 skipped. The failures match the pre-existing TQ-VSC-096 baseline: `src/tests/integration.test.ts` reports `window.localStorage.setItem is not a function`; `src/tests/phase3.test.ts` expects `not found in Crossref registry` but receives `not found by Crossref Official Registry`. Neither was changed by this documentation task.
  - `npm run build`: PASS — 2,017 Vite modules and the server bundle; existing browser `crypto` externalization and large-chunk warnings remain.
  - `node --input-type=module` with the exact heredoc in `docs/TEHQIQ_OPERATIONS.md` section 8: PASS — 147 local links resolve; all 11 literal API routes and 41 source/template environment variables are documented.
  - `git diff --check`: PASS. New guides additionally checked with `git diff --no-index --check /dev/null docs/TEHQIQ_ARCHITECTURE.md` and `git diff --no-index --check /dev/null docs/TEHQIQ_OPERATIONS.md`: no whitespace diagnostics (each exits 1 because the new file differs from `/dev/null`).
  - `java -version`: unavailable (`Unable to locate a Java Runtime`). Firebase emulator commands were NOT RUN in this task; the prerequisite is missing. Real-browser, live-provider, and cloud-auth/persistence acceptance were NOT RUN and are not inferred from fixture tests.
- **Remaining blockers / risks:** The full suite is not green, emulator rules remain unverified here, and existing build warnings persist. The guides explicitly record missing runtime wiring (including the standalone orchestrator/section writers, durable upload UI, semantic retrieval, outlet matching, and some export helpers), process-local budgets/rate limits, and the distinction between gateway privacy and whole-app network activity. No release approval, external configuration, or deployment is claimed.
- **Acceptance:** PASS — a maintainer can trace the running UI/API/persistence/provider paths and library-only boundaries to source and tests, and reproduce setup and verification. This is documentation acceptance, not production approval. ONLY TQ-VSC-097 was executed in this task.

## R00 — Recovery baseline (2026-12-24, isolated cloud checkout)

- Baseline `0fbce8a03cdb229978dd7efe47dc132ef598dd28`; separate `ilmora/recovery-2026-12-24` branch, no main edits. Node 24.24.0, npm 11.21.3; `npm ci --ignore-scripts --no-audit --no-fund` installed 1,056 lockfile packages. No credentials or live provider authorization configured.
- Unchanged baseline `npm test -- --maxWorkers=4`: 704 passed, 1 failed, 18 skipped; 105 files passed, 1 failed, 2 skipped. The prior localStorage round-trip passed unchanged in this runtime. The one reproduced failure was the Crossref live request timing out at 5 seconds.
- Changed phase3 acceptance test to use explicit mocked Crossref HTTP 404 and separate mocked network rejection. Asserted structured failure kinds, no identifiers/provider record/title on unresolved results, and proper provider routing. Production behavior unchanged; no live registry verification claimed.
- After repair: `npm test -- --maxWorkers=4` PASS, 706 passed, 18 skipped (106 files passed, 2 skipped, 0 failed). Emulator skips are not security test passes. Actual cloud auth, external registry availability, browser UX, and production release remain unverified; retain Prototype / Not Approved for Real Research Use status.

## TQ-VSC-025 — SearchStrategyAgent recovery (2026-12-24)

- Acceptance: PASS for structured proposal/approval library and existing retrieval contract. Prior TQ-VSC-025 NOT STARTED notes above are historical. No later prompt executed, no migration or provider configuration.
- `src/lib/searchStrategyAgent.ts`: bounded exact-project research question, field, study type, optional PICO/PEO/SPIDER/Other framework, existing keywords, provider selection and filters; injected attributable proposal-only tool; strict structured candidate validation for concepts, synonyms, unverified vocabulary suggestions, inclusion/exclusion and ambiguities. Existing provider-specific query compiler creates proposals without executing retrieval. No citation/DOI/source/approval fields accepted from the tool. Screening concepts and vocabulary suggestions are explicitly not applied automatically.
- Explicit researcher review with identity, project scope and rationale generates a validated `ApprovedSearchPlan`; context or compiled query tampering is rejected. Existing retrieval agent rejects the unapproved proposal and consumes only the approved contract. The approval function is a library contract, not a new authenticated endpoint or durable approval store.
- `src/tests/searchStrategyAgent.test.ts`: 5 deterministic tests use synthetic inputs/fixture proposal tool, verify schema/provider attribution, pre-tool rejection, no fetch or source fabrication, review guard, syntax tampering, and existing retrieval compatibility. No live model, search or registry calls were claimed.
- Verification: `npm run lint` PASS; `npx vitest run src/tests/searchStrategyAgent.test.ts src/tests/literatureRetrievalAgent.test.ts src/tests/searchExecution.test.ts` PASS (20 tests, 3 files); `npm test -- --maxWorkers=4` PASS (711 tests, 18 skipped; 107 files passed, 2 skipped, zero failures); `npm run build` PASS (2,017 modules, server bundle; existing crypto/chunk-size warnings); clean-environment production launch and local HTTP root response 200, process stopped afterward; `git diff --check` PASS.
- Scope remains library-only, with an injected model proposal contract; no new mounted user-facing workflow, no trusted approval persistence, and no actual provider execution or live model verification. Firebase emulator, cloud auth, real browser UX and release gates remain unverified. Keep Prototype / Not Approved for Real Research Use.

## R01a — Opt-in OpenRouter server provider (2026-12-24)

- Scope: server-only OpenRouter adapter in `AiGateway`, explicit model selection per FAST/MAIN/REVIEW tier, no provider credentials or live requests. `.env.example` defaults OFF; unconfigured tiers retain Gemini. Explicit OpenRouter tier cannot silently substitute another cloud provider if unavailable. Private/local routing remains governed by the existing privacy mode. Exact provider/model price entries required before any request. Model router aliases and routing modifiers rejected; exact returned model must match configured ID (including any `:free` variant, otherwise fails safely).
- OpenRouter adapter sends only one nonstreaming request with fixed official HTTPS endpoint, strict JSON schema, bounded supported schema subset, max token setting, no redirects, no model/provider fallback, `require_parameters`, data-collection deny and ZDR request flags. These are request preferences, not proof of service retention compliance; ZDR may permit Safety Retention according to provider account policy. The application independently validates proposal JSON. Unsupported schema or controlled function execution is rejected before reservation/provider use; no tool loops, actual tool execution, or approval are claimed. Existing Gemini/local integrations remain unchanged.
- Privacy: the new broker is eligible only for explicitly permitted Public/Internal tasks without raw uploads; Confidential/Restricted and any raw uploads never route to it, including Standard Cloud. Local-Only never downgrades. Existing mounted AI endpoints currently classify task data Confidential; this is intentionally NOT downgraded just to enable the broker. No existing real task can therefore reach OpenRouter until a trusted safe-input classification workflow is commissioned. Broader legacy Gemini/privacy review remains separate.
- Failure/cost: sanitized HTTP, network, response and usage errors; strict model identity and complete token-count reconciliation; no retry/fallback. Missing/invalid usage after attempted call conservatively settles the reserved estimate, retaining null measured tokens in ledger, not falsely claiming zero-cost/billed cost. Cost is the configured token estimate, not provider invoice/fees. Measured cost above reservation is recorded but proposal withheld; approximate preflight token estimates cannot guarantee exact external charges. Process-local per-actor/project budget remains non-durable and not a production spending limit. R01b must implement transactional durable cumulative reservations/settlement, replay/idempotency/concurrency tests and spending reconciliation before enabling live use.
- Files: `.env.example`, `server.ts`, `src/server/modelRouter.ts`, `src/server/privacyTaskRouter.ts`, `src/server/aiGateway.ts`, `src/server/aiBudgetGuard.ts`, `src/tests/openRouterProvider.test.ts` and this tracker. No data migration in R01a. Reference: OpenRouter official structured-output and provider-routing docs (https://openrouter.ai/docs/guides/features/structured-outputs and https://openrouter.ai/docs/guides/routing/provider-selection).
- Actual verification: `npm run lint` PASS; `npx vitest run src/tests/openRouterProvider.test.ts src/tests/modelRouter.test.ts src/tests/aiGateway.test.ts src/tests/aiBudgetGuard.test.ts src/tests/privacyTaskRouter.test.ts` PASS 43 tests/5 files, covering 16 broker tests; `npm test -- --maxWorkers=4` PASS 727 tests, 18 skipped, 108 files passed, 2 skipped; `npm run build` PASS (2,017 modules, server bundle; existing crypto/chunk warnings); credential-free production local root HTTP 200, process stopped; `git diff --check` PASS. All broker HTTP requests are synthetic mocks. No external model capabilities, provider account, billed cost, cloud security, browser UX or production release verified. Prototype release gate retained.

## R01b — Durable OpenRouter spend gate (2026-12-24)

- Acceptance: PASS for implementation and deterministic transaction/gateway fixtures; production remains BLOCKED. `src/server/openRouterSpendGate.ts` implements the Firebase Admin `runTransaction` adapter and admin-only durable project aggregate, actor, operation and persistent loop records. `firestore.rules` explicitly denies all client reads/writes under `aiOpenRouterSpendProjects/{document=**}`; this rule is not deployed or emulator-verified in this task. No credential, paid provider, production data or Firebase connection was used.
- Server-owned `TEHQIQ_OPENROUTER_SPEND_POLICY_JSON` (blank by default) specifies project/actor hard caps, project soft cap, loop maximum, reservation TTL (60–3,600 seconds), optional tier thresholds. Client-editable legacy project policy is not trusted for broker admission. Cap uses integer nanodollars, rounding cost upward and hard caps downward. Atomic project and actor admission, exact provider/model price snapshot, bounded loop counter and operation identity all commit before any outbound call. Existing Gemini/local accounting is unchanged; process-local guard now explicitly refuses OpenRouter authorization and settlement.
- Trusted input callback must be injected by the server and returns exact project/actor, request digest, stable operation ID, Public/Internal classification, no raw upload, TrustedServer source. Missing, mismatched or failed classification, missing durable store, failed transaction, expiry, malformed schema, unsupported tools, replay and cap breach all fail closed. Current mounted app routes remain Confidential; production gateway deliberately does NOT wire `verifyInput`. R01c must verify actual artifact provenance/classification and stable authorized operation identity in a trusted server workflow before any broker transfer. No automatic confidentiality downgrade.
- An operation becomes InFlight once admitted; duplicate operation ID across restart/workers never obtains a second reservation, even if digest changes or the prior operation settled/expired. Settlement is transactionally idempotent for identical usage and rejects conflicting replays. Unknown usage charges the reserved estimate; expiry never refunds uncertain spend. A late higher measured amount on an expired record increases the charge once; late lower amounts do not reduce it. Crash/ambiguous transaction retains the reservation, and `reconcileExpired` takes a known operation server-side; replay also charges expired operations. No automated sweep, expiry-based refunds, or reset schedule was implemented. Counters record conservative potential provider attempts after uncertain admission, not proof of a remote call; actual provider invoice/fees and approximate preflight input tokens remain unverified. Durable records keep only digest/identity/tokens/prices, not raw prompts or output. Ledger write failure cannot release the durable charge or re-execute the provider.
- Verification: `npm run lint` PASS; `npx vitest run src/tests/openRouterSpendGate.test.ts src/tests/openRouterProvider.test.ts src/tests/aiGateway.test.ts src/tests/aiBudgetGuard.test.ts src/tests/privacyTaskRouter.test.ts` PASS 54 tests in 5 files. New tests include project aggregate/actor caps, transaction rollback and outage, multi-worker race, restart/replay, duplicate/conflicting settlement, expiry and late reconciliation, price snapshot, persistent loop cap, missing/mismatched trust and fail-closed uncertain settlement. All use deterministic serializable in-memory transaction fixtures and mock HTTP (NOT Firebase emulator or live billing).
- Full `npm test -- --maxWorkers=4` PASS 741 tests, 18 skipped, 109 files passed, 2 skipped; `npm run build` PASS (2,017 modules, server bundle, previous crypto/chunk-size warnings); no-credentials production local root HTTP 200, process stopped; `git diff --check` PASS. Production/emulator rules, deployed Firebase transaction concurrency, provider billing reconciliation, browser UX, and R01c trusted classification not verified. Prototype / Not Approved for Real Research Use stays in force.

## R01c — Trusted server safe-input classification & stable OpenRouter operation identity (2026-12-24)

- Acceptance: PASS for implementation and deterministic adversarial/positive tests; production deployment remains BLOCKED. Added `src/server/openRouterInputClassifier.ts` implementing server-authoritative safe-input classification (`classifyOpenRouterSafeInput`), persisted approved research-question provenance validation (`resolvePersistedApprovedResearchQuestion`), and deterministic project/actor-scoped operation and loop identities (`deriveStableOpenRouterOperationId`, `deriveStableOpenRouterLoopId`) bound to verified `(projectId, actorUid, agentId, idempotencyKey)` and persisted artifact IDs (removing `Date.now()` instability).
- Sensitivity & provenance boundary: only explicitly allowlisted `search-planning` requests backed by actual persisted, researcher-approved `ResearchQuestionItem` records (with `isApproved === true`, persisted `approvalDate`, bounded persisted `project.discipline` and `project.projectType`, valid `trustedTransitionIntegrity` when present, no demo/synthetic contamination in real projects, and no raw-upload/dataset provenance) and exact persisted `Public` or `Internal` `dataSensitivity` (tightened to the stricter artifact label when present) receive a `TrustedServer` `verifyInput` callback. Arbitrary client free text, raw uploaded files (`includesRawUploads: true` or `raw-upload` / `Uploaded Document` / `Dataset` / `Researcher Upload` provenance), missing/unknown/invalid sensitivity, `Confidential`/`Restricted` data, non-scoped agents, unapproved/missing artifacts, and project/actor mismatches all fail closed.
- Route & rule scoping: mounted `POST /api/projects/:projectId/agents/search-strategy` in `server.ts` behind `protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024)` with strict `validateSearchStrategyRouteRequest` (`researchQuestionId`, enumerated `providers`, structured `filters`, bounded `idempotencyKey` only — zero arbitrary free text or client sensitivity/operationId). `getAiGateway` wires `verifyInput` into `brokerTrust` only when passed by this safely scoped route; all four existing `/api/gemini/*` routes remain `Confidential` with no `verifyInput` and unchanged Gemini/local behavior. Unclassified/Confidential projects calling `search-strategy` remain blocked for OpenRouter while preserving Gemini/local execution when OpenRouter is disabled or Local-Only is active. Updated `firestore.rules` so non-owners cannot modify `dataSensitivity` (not deployed or emulator-verified here). Added backward-compatible optional `dataSensitivity` fields on `ProjectState` and `ResearchQuestionItem` in `src/types.ts` (no destructive migration; existing projects without `dataSensitivity` fail closed for OpenRouter).
- Files: `src/types.ts`, `src/server/apiSchemas.ts`, `src/server/openRouterInputClassifier.ts`, `server.ts`, `firestore.rules`, `.env.example`, `src/tests/openRouterInputClassifier.test.ts`, and `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`. No credentials, paid provider calls, actual private data, or production deploy.
- Verification (Node v25.9.0, npm 11.12.1): `npm run lint` PASS (`tsc --noEmit`); focused Vitest (`src/tests/openRouterInputClassifier.test.ts` + 9 related gateway/spend/schema/auth/rules suites) PASS 97/97 tests in 10 files (9/9 new R01c adversarial/positive tests). Full `npm test -- --maxWorkers=4`: 109 files passed, 1 failed, 2 skipped (112 total); 749 passed, 1 failed, 18 skipped (768 total) — the sole failure is the pre-existing Node v25.9.0 `--localstorage-file` environment error in `src/tests/integration.test.ts` (`window.localStorage.setItem is not a function`), separately confirmed 4/4 PASS with `NODE_OPTIONS="--localstorage-file=..." npx vitest run src/tests/integration.test.ts`. `npm run build` PASS (2,017 Vite modules, `dist/server.cjs` 306.0kb; existing browser `crypto` externalization and chunk-size warnings). Credential-free production local HTTP smoke (`NODE_ENV=production node dist/server.cjs`, stopped afterward): `GET /` HTTP 200, `GET /api/health` HTTP 200, unauthenticated `POST /api/projects/p1/agents/search-strategy` HTTP 401. `git diff --check` PASS.
- Remaining boundaries: Firebase emulator rules, deployed Admin SDK/Firestore transactions, live provider billing reconciliation, browser UX, and R02+ remain unexecuted/unverified. Prototype / Not Approved for Real Research Use stays in force.

## R02a — Durable server workflow orchestration state & transition executor (2026-12-24)

- Strict R01c pre-gate (without code changes): verified clean `ilmora/recovery-2026-12-24` at HEAD `bc800b7151df4114f5bfce849485b253927d5165` (tree `f43a031b34fb893003a4a57cb19327f0626be8f8`, matching `origin/ilmora/recovery-2026-12-24`). Full `NODE_OPTIONS="--localstorage-file=..." npm test -- --maxWorkers=4` PASS: 110 files passed, 0 failed, 2 skipped (112 total); 750 tests passed, 0 failed, 18 skipped (768 total).
- Acceptance: PASS for durable orchestration state, atomic transition executor, end-to-end `search-strategy` wiring, and deterministic tests; production deployment remains BLOCKED. Added `src/server/durableWorkflowOrchestrator.ts` (`DurableWorkflowExecutor`, `FirestoreAtomicWorkflowStore`, `deriveWorkflowOperationId`, `digestWorkflowPayload`, `resolveSearchWorkflowKind`) over `WorkflowOrchestrator.plan()` and all 19 registered agent contracts.
- Orchestration invariants: verifies persisted project scope, actor membership/role, `trustedTransitionIntegrity` (when present), and explicit `WorkflowOrchestrator.plan()` approved prerequisites before writing durable state. Uses deterministic `wf-op:<sha256>` operation identity bound to `(projectId, actorUid, agentId, idempotencyKey)` and `requestDigest`. Enforces atomic `claim` with lease token/worker ID/expiry, rejects concurrent active claims (`LEASE_ACTIVE`) and mutated digests (`OPERATION_IDENTITY_CONFLICT`), reclaims expired leases up to `maxAttempts` (committing terminal `Failed` / `LEASE_EXPIRED_MAX_ATTEMPTS` when exhausted), supports idempotent replay on `Completed` runs, requires explicit audited `resume()` with re-checked prerequisites for `Failed` runs, supports actor/Owner `cancel()` with required 5–500 char audited reason while protecting completed runs, and strictly prohibits self-approval (`approvalRequired: true`, `approvalState: "Pending Researcher Review"`, `approvedByUid: null`, `automaticNextAgent: null`).
- Scoped route & rules: wired `DurableWorkflowExecutor` into `executeSearchStrategyServerRoute` (`src/server/openRouterInputClassifier.ts`) and `POST /api/projects/:projectId/agents/search-strategy` (`server.ts`) backed by `FirestoreAtomicWorkflowStore` when `projectRef.firestore?.runTransaction` is available, preserving R01a–R01c privacy/spend gates and Gemini/Local-Only behavior. Added server-only `workflowOrchestrationProjects/{document=**}` deny rule in `firestore.rules` (not deployed or emulator-verified here).
- Files: `src/server/durableWorkflowOrchestrator.ts`, `src/server/openRouterInputClassifier.ts`, `server.ts`, `firestore.rules`, `src/tests/durableWorkflowOrchestrator.test.ts`, `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`. No credentials, paid/external calls, unverified data, or production deploy.
- Verification (Node v25.9.0, npm 11.12.1): `npm run lint` PASS (`tsc --noEmit`); focused Vitest (7 files) PASS 72/72 tests (7/7 new tests in `src/tests/durableWorkflowOrchestrator.test.ts`); full strict `NODE_OPTIONS="--localstorage-file=..." npm test -- --maxWorkers=4` PASS 111 files passed, 0 failed, 2 skipped (113 total) and 757 tests passed, 0 failed, 18 skipped (775 total); `npm run build` PASS (2,017 Vite modules, `dist/server.cjs` 343.4 kB; existing browser `crypto` externalization and chunk-size warnings); credential-free production local HTTP smoke (`NODE_ENV=production node dist/server.cjs`, stopped afterward): `GET /` HTTP 200, `GET /api/health` HTTP 200, unauthenticated `POST /api/projects/p1/agents/search-strategy` HTTP 401; `git diff --check` PASS.
- Remaining R02b scope: authenticated HTTP routes for explicit run status inspection, audited `resume` and `cancel` endpoints, wiring remaining governed workflow agents beyond `search-strategy` with per-agent persisted artifact resolvers, and Firebase emulator verification of `workflowOrchestrationProjects` rules. R03+ not started; Prototype / Not Approved for Real Research Use remains in force.

## R02b — Authenticated workflow run inspection/cancel/resume endpoints & R02a flaw remediation (2026-12-24)

- Starting checkpoint verified: clean `ilmora/recovery-2026-12-24` at local+remote HEAD `50103e9b9140251af8faa3d73e3fef55cb7bfea5` (tree `b3ae95f3a1cfe5c2089442fff57ac21b671d9829`), `main` untouched at `0fbce8a03cdb229978dd7efe47dc132ef598dd28`.
- Objectives & TQ-VSC alignment: implement authenticated, project-scoped run status inspection, audited cancel, and explicit audited resume/retry endpoints (`TQ-VSC-016` auth middleware, `TQ-VSC-017` strict schema validation, `TQ-VSC-021` trusted transition integrity, `TQ-VSC-025` search-strategy), remediate real R02a flaws before release, and keep remaining agents honest without stubs.
- R02a flaws identified and fixed:
  1. **Fail-open orchestration fallback**: `server.ts` previously passed `orchestrationExecutor: undefined` when `projectRef.firestore?.runTransaction` was unavailable, letting `executeSearchStrategyServerRoute` execute without durable state. Fixed with `requireOrchestration: true` in `server.ts` and `executeSearchStrategyServerRoute`, failing closed with HTTP 503 (`DURABLE_ORCHESTRATION_NOT_CONFIGURED`) before any gateway/provider call.
  2. **Prerequisite mutation on resume**: `DurableWorkflowExecutor.resume()` previously re-checked artifact keys/states without verifying unchanged `payloadDigest`/`requestDigest`. Fixed by checking `requestDigest` when `payloadDigest` is supplied (throwing `OPERATION_IDENTITY_CONFLICT`), storing `prerequisiteArtifactId` on durable runs, and re-resolving persisted approved `ResearchQuestionItem` records in `handleResumeWorkflowRun()`.
  3. **Stale lease failure overwrite**: `DurableWorkflowExecutor.fail()` previously omitted lease expiry verification. Fixed by rejecting expired leases with `LEASE_EXPIRED`.
  4. **Client secret/payload leakage**: added `sanitizeWorkflowRunForClient()` stripping `leaseToken`, `workerId`, `requestDigest`, `completionDigest`, and raw `outputPayload` from all client-facing status/cancel/resume responses (exposing `leaseActive: boolean` only).
- New R02b endpoints (`server.ts`, `src/server/workflowRunRoutes.ts`, `src/server/apiSchemas.ts`):
  - `GET /api/projects/:projectId/workflow-runs/:operationId` (`ALL_PROJECT_ROLES`, validated `^wf-op:[a-f0-9]{48}$`, sanitized view, fails closed 503 if durable store absent).
  - `POST /api/projects/:projectId/workflow-runs/:operationId/cancel` (`PROJECT_WRITER_ROLES`, strict `{ reason }` 5–500 chars, originating actor or Owner only, completed runs immutable).
  - `POST /api/projects/:projectId/workflow-runs/:operationId/resume` (`PROJECT_WRITER_ROLES`, strict `{ reason }` 5–500 chars, re-verifies persisted prerequisites, transitions `Failed` or expired `Claimed` → `Pending` with audited `RESUMED` entry and **zero** provider calls or lease tokens; next governed route call atomically claims `Pending` as `attempt + 1`).
- Governed agent route coverage: `search-planning` (`POST /api/projects/:projectId/agents/search-strategy`) is wired end-to-end with fail-closed durable orchestration (`requireOrchestration: true`). Remaining 18 registered agents (`research-intake`, `outlet-matching`, `literature-retrieval`, `screening`, `evidence-extraction`, `literature-synthesis`, `contradiction-detection`, `research-gap`, `question-hypothesis`, `methodology-design`, `analysis-planning`, `results-interpretation-writing`, `section-writer`, `peer-review`, `compliance`, `integrity-review`, `manuscript-editor`, `export`) lack server-read persisted prerequisite/provenance resolvers and were intentionally NOT stubbed or falsely wired.
- Files: `src/server/durableWorkflowOrchestrator.ts`, `src/server/workflowRunRoutes.ts`, `src/server/openRouterInputClassifier.ts`, `src/server/apiSchemas.ts`, `server.ts`, `src/tests/workflowRunRoutes.test.ts`, `docs/TEHQIQ_IMPLEMENTATION_TRACKER.md`. No credentials, paid calls, private data, or production deploy.
- Verification (Node v25.9.0, npm 11.12.1): `npm run lint` PASS (`tsc --noEmit`); focused Vitest (9 files) PASS 89/89 tests (6/6 new tests in `src/tests/workflowRunRoutes.test.ts`, 13/13 static `firebaseSecurityRules.test.ts`); full strict `NODE_OPTIONS="--localstorage-file=..." npm test -- --maxWorkers=4` PASS 112 files passed, 0 failed, 2 skipped (114 total) and 763 tests passed, 0 failed, 18 skipped (781 total); `npm run build` PASS (2,017 Vite modules, `dist/server.cjs` 358.6 kB; pre-existing browser `crypto` externalization and chunk-size warnings); credential-free production local HTTP smoke (`NODE_ENV=production node dist/server.cjs`, stopped afterward): `GET /` 200, `GET /api/health` 200, unauthenticated `GET /api/projects/p1/workflow-runs/:op`, `POST .../cancel`, `POST .../resume`, `POST /api/projects/p1/agents/search-strategy` all 401; `git diff --check` PASS.
- Remaining acceptance / blockers: Firebase Emulator rules tests (`npm run test:firestore-rules` / `storage-rules`) remain **BLOCKED** by missing Java runtime (`Unable to locate a Java Runtime`). Wiring the remaining 18 agents requires per-agent server-read persisted prerequisite resolvers and remains unexecuted. R03 and production deployment not started; Prototype / Not Approved for Real Research Use stays in force.

## R02 verification addendum — isolated Firebase emulator acceptance (2026-12-24)

- Objective/corrective follow-up: independently exercise the exact R02b tree `8fb8c5f3e207e09c647271763bb45096a1e78aaf` at `d9cd68139670aad2ec53d84f808bacb1dc2dc17c`, including durable orchestration/spend isolation and sensitivity protection (TQ-VSC-016, -017, -021, -025). Native Mac Java was unavailable; isolated Linux Node 24.24.0/OpenJDK 21.0.13.1, Firebase CLI 15.28.1 and `demo-tehqiq` local emulators were used, with no production credentials or services.
- First Firestore run: 10/10 passed. Initial Storage run: 1/8 passed, 7 failed (cross-service Firestore lookup returned null and subsequent timeouts). Diagnosed process proxy interference in local emulator traffic; reran cached emulators using local-only process environment (`NODE_USE_ENV_PROXY=0` and proxy variables unset), without changing or weakening application security rules. Storage 8/8 passed. No external requests in the corrected emulator test run. This is an environment-specific test invocation, not a change to app routing or network security.
- Added Firestore emulator assertions that owner, co-author, viewer, outsider and unauthenticated clients cannot read, list, create, update or delete orchestration runs or provider spend reservation records; Admin-seeded records remained intact. Also verified non-owner cannot relabel project sensitivity as Public. Expanded Firestore suite 12/12 passed, Storage suite 8/8 passed: 20/20 local emulator tests, no skips in those explicit emulator runs. The generic unit test command still intentionally skips emulator-only tests when emulators are absent; the separate emulator commands supply actual execution evidence. No real research/provider data, live Firebase project, credentials, paid calls or deployment.
- Remaining: real Admin SDK authenticated two-user acceptance and full 18 additional agent wiring; no claim that all original 98 objectives are production accepted. Preserve mandatory human approval gates and prototype-only deployment boundary.
- Post-correction regression: lint PASS; full unit suite 763 passed, 0 failed, 20 emulator-only cases skipped (112/114 files); all 20 skipped cases separately passed above. Production build PASS and `git diff --check` PASS.

## R03a — persisted human-reviewed literature retrieval and manual discovery disclosure (2026-12-24)

- Objective / prompt ledger: connect TQ-VSC-025 search strategy proposal and TQ-VSC-026 deterministic retrieval to durable authenticated workflow, with TQ-VSC-016/017/021 authorization, strict contract and integrity evidence. Exact recovery base `7a258648ed49fb9666d081ccf06f57e5861f50ca`, tree `ff4d145e2b1c0787653831a78af0fe1202dc79df` verified. No native Mac edits; isolated cloud fallback used while Antigravity unavailable.
- Replaced the agent route's caller-provided `ApprovedSearchPlan` with **only** a persisted proposal operation ID. Owner-only authenticated approval requires completed server-generated search-planning run, exact returned proposal ID, verified completion digest, current approved question/discipline/study-type match, Public project AND Public question, explicit review and public external-query disclosure confirmation, and rationale; plan is compiled server-side and persisted in the existing Admin-only workflow collection. Approval is immutable except attributable prospective revocation. Explicit per-provider result limit 1–10 required to bound persistence. Private/unknown sensitivity fails closed.
- Execution loads the approval and recompiles/compares exact digest, actor identity, current question and proposal; rechecks prerequisites atomically with durable claim/replay using server-only callback. Provider adapters remain existing deterministic tools; exact approved queries/filters. One operation per proposal and single attempt prevent automatic/replayed duplicate requests. Partial/failed truthful retrieval envelope and provenance persisted as review-pending output, never imported or auto-approved; oversized output fails without import. Revocation prevents future claims, does not undo an already dispatched request. Runtime timeout/output-size edge cases remain fail closed and require a newly reviewed proposal, not duplicate automatic requests.
- Corrective iterations: initial fixture TypeScript error (inferred providerId string instead of literal) fixed, then added explicit tests for all-provider failure and replay. Separate existing manual `/search-executions` route is researcher-operated Design→Select→Execute→Review→Import in SearchPlannerView, not an agent. It previously accepted arbitrary manual search terms regardless of sensitivity. Added strict Public classification + explicit per-draft acknowledgement at API and UI, with checkbox reset on new design and disabled Execute until confirmed. It remains explicitly manual/non-durable; migration to governed workflow remains separate. This does not claim all manual research records are trusted.
- Verification: focused 26/26 (retrieval, durable executor, workflow routes), manual disclosure UI 1/1 (mock fetch, no external calls); final full unit suite 770 passed, 0 failed, 20 emulator-only skips (114/116 files). TypeScript lint PASS, Vite/server production build PASS; local production smoke root/health 200, unauthenticated approve/revoke/retrieval/manual search all 401. Expanded Firestore emulator rules test confirms all client contexts cannot read/list/create/update/delete approval paths; 12/12 passed. No live providers, private research data, paid calls, or production deploy.
- Remaining: wire actual authenticated browser owner workflow from approved question → proposal review → explicit approval/revocation → retrieval → disposition, full-text lawful acquisition, semantic evidence retrieval/RAG and remaining agent integrations. Real Firebase user/provider acceptance not executed; prototype-only boundary remains. TQ-VSC-026 scoped server acceptance fresh; no claim that all original 98 objectives are fully accepted.
- Final repeat of the unchanged Storage rules suite: 8/8 passed. Explicit local emulator total 20/20; no production connection.

## R03b — authenticated owner literature browser workflow, review, and sealed-state boundary (2026-12-24)

- Objective / prompt ledger: TQ-VSC-025/-026 proposal and retrieval usable from application UI, explicit persisted approval and provenance (TQ-VSC-016/-017/-021), safe researcher disposition without self-approval. Base verified remote `847bc365ad7c06d852f616765cf05f807d07ab2b`, tree `e5956861338d93a067b49f9b5fd98658b8f68c7e`. Native Mac unavailable; isolated cloud fallback, no main or production edits.
- New owner-only governed literature panel in the Literature/Sources workspace: selects saved approved Public question, named providers and 1–10 result cap; separate model processing confirmation, proposal generation, exact queries/limits and warnings, explicit review/external-search consent + rationale, approval then separate retrieval, revoke, inspect/recover by durable proposal operation ID, provider failure/partial status, explicit metadata disposition. UI displays progress based on actual workflow state rather than fabricated percentage. Stable proposal idempotency key reused on uncertain retry; in-flight guard prevents double clicks. No auto-query, auto-approval or auto-import.
- New owner-only `/agents/literature-retrieval/propose` verifies authenticated persisted project and approved question exact Public, matches question text and approval date displayed to owner (client values only used as equality checks), requires explicit model-processing consent, and rechecks persisted classification/question digest inside the durable claim transaction. Calls the existing configured search-planning gateway only after those checks. Owner classification inputs require affirmative disclosure for whole project and separately selected question, no default Public, no automatic declassification, no question auto-approval. Uses existing project autosave with visible save gating; server independently verifies persisted values. Revocation remains prospective; in-flight external calls cannot be undone. Backend revoke is still available after sensitivity changes; browser external flow is disabled when non-Public.
- Server-only inspect reads immutable proposal, approval state, truthful durable run/result and recorded review; no providers called and no lease/private internals returned. Server review accepts only selected source IDs from the actual Completed/Partial durable result with bibliographic completeness, rationale and verified owner; persists immutable selected/excluded IDs, result digest, actor and time under Admin-only `literatureReviews`; exact replay returns prior result, conflicting edits rejected. Client imports only returned metadata after an explicit action, labels Unverified and retains DOI/PMID/PMCID/arXiv, provider identity, raw URL/provenance, and a linkage to the server disposition. User is informed that browser staged edits still need autosave. No evidence/source verification is claimed.
- Corrective iterations: fixed React component key typing; made owner review Public-only at both UI and server proposal route with stale browser question comparison and transactional recheck. Discovered existing trusted-state digest covers source IDs. For sealed projects the server records disposition but explicitly returns import disallowed, governed UI shows trusted server import needed, both governed and manual source imports disabled and App source mutation guarded. Regression verifies sealed source IDs, digest and integrity unchanged. R03c must implement atomic trusted server-side import and integrity refresh before full-text/evidence integration; do not remove this guard. Legacy manual discovery remains separately labelled with explicit Public query consent.
- Verification: final focused server/component/manual disclosure 16/16; unit suite 779 passed, 0 failed, 20 emulator-only skips (115/117 files); explicit Firestore 12/12 (includes private review path deny), Storage 8/8, 20/20 local isolated emulator tests; lint PASS. Tests cover denied actor/project/sensitivity, missing consent, stale displayed question and transaction-time classification race, approved workflow, recovery, revoke, exact immutable disposition replay, forged IDs, sealed-state preservation, browser explicit consent and partial/failed outcomes without automatic import. Component integration used mocked authenticated fetch, not live browser user sign-in; no external requests.
- Remaining: real authenticated two-user browser/server and provider acceptance; atomic trusted import for sealed projects, then lawful full-text acquisition/provenance, deterministic lexical evidence search and genuine semantic retrieval only when implemented and tested; research-to-journal pipeline remains prototype-only. This verifies scoped TQ-VSC-025/026 UI and workflow acceptance, not all original 98 objectives.
- Final Vite/server production build PASS (2,018 modules; pre-existing large bundle warnings); local production smoke root and health HTTP 200, all six new/governed POST/GET endpoint shapes unauthenticated HTTP 401; git diff --check PASS.

## R03c — atomic governed literature metadata import and server readback (2026-12-24)

- Main prompt / objective: complete the R03b sealed-project prerequisite before full-text work; accept only a durable server retrieval and immutable owner disposition, append unverified metadata transactionally, maintain trusted-state integrity and audit, handle source identity, stale/replayed calls and browser feedback. TQ-VSC-016/-017/-021/-025/-026 and TQ-VSC-091 (autosave conflict). Exact remote base `c67989723561ca2e08213c88e8a13ab6a8d27767`, tree `e77fdd73de27251ff0e821c5be128cbb59823936`; isolated cloud fallback while Mac Antigravity UI unavailable.
- Implemented separate explicit import action, server owner membership and current public approval revalidation in the atomic transaction, persisted review and retrieval completion digest binding, selected metadata only, strict stable IDs/provider-record match without fuzzy title merge; existing records never mutated, conflicting or ambiguous identifiers fail closed. A private one-per-proposal import receipt maps returned IDs to actual added or existing IDs. Exact replay returns receipt without writes or provider calls; revoked/changed approval blocks operation even on replay. No automatic source/evidence verification or invented data.
- Transaction writes project, incremented version, new integrity seal, append-only state transition and version snapshot, and private import receipt together. A sealed project's preceding immutable server transition must be present and match the seal; stale integrity/version conflicts reject. Legacy privileged unaudited projects cannot bootstrap a seal. Client cannot manufacture initial seal or read/write private receipts under Firestore rules. Normal metadata remains unverified; server import provenance is traceable through immutable receipt/result, not a client-editable trusted flag.
- Corrective prompt iterations: (1) replace earlier client source staging with server-only import and separate review; (2) preserve existing verified/unverified records without merge, reject stable ID contradictions and add sealed audit ancestry checks; (3) add legacy forged-seal creation denial, version snapshot and exact server readback, prevent autosave from rewriting a server mutation or overwriting dirty edits; (4) report receipt and provide refresh after lost response. UI tests exercise explicit disposition then import, error/partial outcomes and no automatic import, with mock server responses.
- Pending boundary: full-text lawful acquisition, exact document hashes/locators, chunk evidence retrieval and actual semantic/RAG are R03d (not implemented here). Source verification must be separately bound to authoritative provider/receipt and human review, rather than setting a client-editable provenance flag; imports intentionally do not unlock verification automatically. Legacy manual discovery remains a separate workflow, with sealed client import blocked. Real authenticated owner/provider and production Firestore acceptance remain untested; no external providers, paid calls, private data or deployment. This is scoped checkpoint evidence, not all 98 prompts or publication readiness.
- Final acceptance gates: lint/typecheck PASS; focused server/browser/autosave 27/27; full Vitest 786 passed, 20 emulator-only skipped in general run, 0 failures; separate cached local `demo-tehqiq` Firestore rules 12/12 and Storage rules 8/8 PASS. Production build PASS (pre-existing bundle-size warning); isolated HTTP smoke `/` and `/api/health` 200, unauthenticated propose/approve/revoke/review/import/retrieve/inspect each 401. `git diff --check` PASS. No live provider/authenticated production calls. Scoped R03c acceptance PASS.

## R03d — receipt-bound lawful text and actual lexical evidence workflow (2026-12-24)

- Main prompt / scoped objectives: TQ-VSC-016/-017/-021 authorization and immutable audited provenance, TQ-VSC-029 ingestion, TQ-VSC-032 full-text chunking, TQ-VSC-080 lexical retrieval, TQ-VSC-081 fixture benchmark regression. TQ-VSC-033 evidence extraction/researcher verification and TQ-VSC-079 semantic embeddings remain distinct. Exact fetched remote `c211cd59911f97cc89ef729ea534abb574cae231`, tree `015571551721dba1c25baa897f704aa80e31dca6`; cloud fallback while Mac Antigravity unavailable.
- Implemented bounded researcher-uploaded UTF-8 TXT/Markdown (48 KiB per document), affirmative rights basis and source match, exact original file SHA-256 validated server-side, immutable version and bytes, existing deterministic parser and chunker, original paragraph and normalized paragraph-relative character locations. Reject unsupported/invalid bytes, missing rights, wrong source/receipt, stale/revoked approval, source identity changes, missing import audit/current seal, unsupported versions, missing/tampered document/chunk provenance, ambiguous source mappings and cross-project/role access. Corpus and review records are private Admin SDK-only documents; no external URL parsing/scraping, no model or network provider calls.
- Application UI permits upload and version recovery, exact hash/receipt inspection, lexical query across up to eight selected indexed document IDs, true term-overlap ranking with citation/version/hash/paragraph/offset/parser provenance, explicit no-result and failure states, separately saved immutable relevance disposition. Passage remains `Needs Review`; no automated verification, no approved claim evidence, no invented PDF page number, no automatic manuscript import. Partial scope is explicit by listing selected indexed documents and chunk count; invalid corpus rejects atomically rather than silently dropping a document.
- Corrective iterations: fix TypeScript narrowed receipt array and JSX key wrapper; test and close revocation between parsing and transaction; validate file bytes on every corpus read; add no-upload version recovery to eliminate lost-ID friction; rerun focused and full suite after final changes. Previous in-flight suite crossed the editing boundary and saw the new recovery test against the older component; it is superseded by the clean final run.
- Remaining: supported researcher-uploaded PDF extraction with exact page/section locators and explicit rights, then genuine OCR only if configured/tested, larger documents/storage lifecycle, source metadata verification and passage-to-EvidenceRecord approval through trusted server transition, semantic/vector retrieval only with real embedding configuration and vector similarity, real authenticated browser/provider/production UAT. TXT/Markdown only accepted in this checkpoint, not full journal pipeline; no real private data or paid requests, no live provider credentials or deployment.
- Final acceptance: typecheck/lint PASS; 29/29 focused server and browser tests, clean full Vitest 794 passed, 20 emulator-only skipped, zero failures; Firestore rules 12/12 and Storage rules 8/8 separately PASS against cached local `demo-tehqiq` emulators. Production build PASS (pre-existing bundle-size warning), local HTTP smoke `/` and `/api/health` 200, all eleven governed endpoints including four new document/evidence paths unauthenticated 401; `git diff --check` PASS. Scoped R03d text acceptance PASS; no semantic or journal-readiness claim.

## R03e — sandboxed lawful PDF text-layer extraction and page-level evidence (2026-12-24)

- Main prompt / scoped objectives: TQ-VSC-016/-017/-021 owner authorization and immutable audited provenance; TQ-VSC-029 ingestion, TQ-VSC-030 PDF parser, TQ-VSC-032 traceable chunks, TQ-VSC-080 lexical retrieval and TQ-VSC-081 fixture benchmark regression. Exact fetched remote `f1b93b36a4a62b02de7f251655546dfe64b23b56`, tree `cd7b5fb893d0dfe14bc470b56be492f7ab341ef3`; isolated cloud fallback, no Mac edits.
- Supported local text-layer PDF now accepts researcher-uploaded lawful bytes only (256 KiB, 20 pages, 96 KiB extracted text, existing 600KB aggregate document storage limit), exact SHA-256, strict PDF signature/end marker and server-derived MIME from validated extension/signature, existing source receipt and affirmative rights. Existing TXT/Markdown 48 KiB preserved. Server uses fixed local Poppler `pdfinfo`/`pdftotext -layout` version provenance, original page numbers and page-relative normalized extraction offsets, full SHA-256 per chunk; no section labels or page citations invented. Unsupported encrypted/malformed/scan-only/missing parser fails closed; mixed blank/scan pages are explicitly reported as omitted, while actual text pages retain correct original numbering.
- Safety/corrective design: no network or URL parser, no external fallback, fixed Linux x86-64 bubblewrap mount namespace (uploaded file + fixed parser/runtime/fonts only), child process environment stripped of application credentials, Linux classic seccomp denies socket creation/connect/send/socketpair/io_uring setup and incompatible syscall architecture, prlimit bounds memory (512MiB), CPU (8s), file size/FDs, wall timeout (2/4/8 sec), output buffers and two concurrent parser slots. No host privilege requests or sandbox weakening. Unsupported platform/runtime fails Not Configured; no claim macOS or other hosting supports this parser. Actual local synthetic PDF/marker/socket-denial tests with fixed Poppler binaries version 25.03.0, simulated process timeout/missing runtime and temporary cleanup; external service never contacted. This is not production parser isolation acceptance until exact deploy runtime tested.
- Corrective prompt iterations: (1) replaced unsuitable external Docling adapter with existing Poppler text-layer parser; added sandbox/runtime restrictions, exact file signature+original SHA; (2) strengthened chunk page/section/provenance and character bounds, persisted full chunk SHA, validate on read, verified two-page extraction and malformed/scan/encrypted/limit rejection; (3) check immutable replay before expensive parsing, recheck approval after parse, preserve legacy R03d exact review replay without rewriting; (4) test OS socket denial/unmounted synthetic marker and controlled missing parser/timeout/over-output cleanup; fix the simulated child-process module mock to include its default export, then rerun. UI exposes supported PDF formats/limits and page labels, warning and failure states. Relevance decisions remain Needs Review, not verified evidence.
- Remaining: R03f authoritative source metadata verification and exact passage-to-EvidenceRecord human approval, audit and manuscript claim linking; no self-approved source/evidence. OCR only when genuine installed/tested capability. Larger real journal PDFs require private object-storage lifecycle and durable metadata rather than exceeding current bounded per-document Firestore capacity. Genuine vector retrieval and real authenticated/browser/production-host UAT remain separate. No live external model/provider, private real data, paid calls or deployment. Scoped PDF text-layer checkpoint only, not full publication readiness.
- Final acceptance: lint/typecheck PASS; 45/45 focused tests, clean full Vitest 804 passed, 20 emulator-only skipped, zero failures. Firestore rules 12/12 and Storage rules 8/8 passed separately in cached local `demo-tehqiq` emulators. Production build PASS (existing bundle-size warning); isolated HTTP smoke `/` and `/api/health` 200, all 11 governed endpoints unauthenticated 401; `git diff --check` PASS. Actual synthetic PDF extraction only within tested local Linux sandbox; no live production/provider calls. Scoped R03e PASS.

## R03f — authoritative DOI registry, exact human passage approval, and v2 integrity (2026-12-24)

- Main prompt / scoped objectives: TQ-VSC-016/-017/-021 trusted actor/schema/transition integrity; TQ-VSC-024/-026 source registry/retrieval; TQ-VSC-033 exact EvidenceRecord extraction and review; TQ-VSC-062 source integrity verification; TQ-VSC-080 lexical evidence and TQ-VSC-090 export guard. Exact fetched remote `cedfd4dff050769311e0c7666200ae38bfa76528`, tree `559baf4484db2394a9e4eba3fc96c4de96f8ea65`; isolated cloud fallback.
- Implemented separate explicit owner check of only exact public DOI through Crossref official registry (no redirect, 10 sec timeout, bounded 256KiB response, no user/project query/title/document/private bytes/LLM sent). Immutable operation and latest-check pointer, exact normalized DOI/title/author order/year/venue match against immutable receipt and current source, response hash/provider/time, integrity relation check using exact returned record. Missing DOI/identity, registry mismatch, unknown/incomplete relation, retraction/correction/update/concern, rate-limit/unavailable/timeout remain held. A Match means bibliographic identity and no adverse relation reported by this registry, not universal retraction clearance or verification of scholarship/document content. No live calls in tests; injected actual fetch adapter fixture exercised. Same operation replay no external duplicate; concurrent or revoked/changed/raced approval fails closed. Freshness 24h; latest adverse/pending check blocks subsequent approval, existing historical approval is not silently rewritten.
- Then explicit independent owner identity approval updates exact source state with registry receipt and immutable audit. Exact positive relevance review plus owner confirmation of original document/chunk SHA and location separately creates Researcher Verified EvidenceRecord (confidence 1 denotes deterministic exact selected passage, not scientific claim confidence), no auto-created or approved manuscript claim, no fabricated quote or citation. Evidence idempotency receipt/audit, source registry approval/ancestry, current authorization, immutable corpus and passage exact hash all checked. Non-authoritative source keeps earlier review pending. No source/evidence verification from client-authored flag.
- Corrective prompt ledger: (1) discovered old generic SOURCE_VERIFIED trusted client-editable provenance and CLAIM_VERIFIED trusted unsealed evidence flags; replaced these privileged paths with fail-closed specific governed routes, restricted real literature writer insertion, client-supplied source/claim drafting and final submission-ready export until trusted claim linkage R04; draft export and unverified/legacy read access retained. (2) v2 seal extends exact verified source identity/provenance and full verified passage record, preserves v1 historical hash, guards migration against unaudited legacy verified source/claim/evidence, preserves v2 on subsequent R03c import/other trusted transition and immutable audit/version records. Direct owner/coauthor client source/evidence edits denied on v2; ordinary edits remain possible. (3) corrected typed test mock/replay result, stale receipt and missing audit checks, no deep JSON rewrite of unrelated project data; verified exact replay, negative registry conditions and revocation race. UI distinguishes registry check/approval from passage relevance/approval, displays exact registry metadata/hash and passage hash/location, verifies readback of saved project version. No claim linking, no source authority inferred from citation formatting or local flags.
- Remaining R04: trusted source/evidence-to-claim linkage and independent audit of passage-to-claim support; guarded writer evidence consumption, synthesis/contradiction and publication workflow. Legacy unaudited verified sources require authoritative reconciliation, not silent migration. PMID-only/non-Crossref verification routes remain unavailable; actual provider/production auth and host acceptance not executed. Semantic/vector search remains separate (lexical only); PDF larger-storage/OCR pending per R03e. No actual user records, provider calls, paid activity or deploy.
- Final acceptance gates: lint/typecheck PASS, 77/77 focused registry/receipt/transition/browser/guard tests including v2 subsequent R03c import and generic transition compatibility; full Vitest 818 passed, 21 emulator-only skipped, zero failures. Separate cached local `demo-tehqiq` Firestore 13/13 and Storage 8/8 PASS; owner/coauthor v2 sealed source/evidence write denial and ordinary edits succeed. Production build PASS (existing bundle-size warning); local HTTP root/health 200, all 14 governed literature endpoints and generic transitions/section draft unauthenticated 401; `git diff --check` PASS. Scoped R03f acceptance PASS (mock registry transport only; no live data/production acceptance).

## R04a — authoritative claim-to-evidence graph and independent human disposition (2026-12-24)

- Main prompt / scoped objectives: TQ-VSC-016/-017/-021 trusted actor/schema/transition, TQ-VSC-020 claim-evidence graph, TQ-VSC-033/-035 human evidence review/contradiction safeguards and TQ-VSC-090 export gate. Exact fetched remote `6a242884295dfc6da586ed1eda65f532f9884b5f`, tree `c204598be11b7e9b53c21831a883ad077a3c3b21`; isolated cloud fallback while Mac Antigravity unavailable.
- Mounted real-project Governed Claim Matrix (demo retains separate legacy demonstration). Current owner of saved Public project proposes bounded exact claim text/type/section, selected approved evidence IDs with explicit human Supports/Partially Supports/Contextual/Contradicts relationships and rationale. Server resolves immutable passage approval receipt, current v2 seal and source registry approval (latest/fresh/not-adverse, current public plan/owner), original document SHA, chunk SHA/quote, location and source identity. No client-supplied evidence content or verification fields trusted. Proposal is private immutable `Researcher Proposed`, no project claim created automatically. UI displays exact source/DOI, quote, page or paragraph, hashes, human relationship/rationale and proposal operation ID.
- Deterministic coverage/conflict assessment of selected researcher labels only (not automatic scientific support inference): no full supporting selection or context/partial-only is Unsupported; any contradiction blocks approval. Private immutable marker retains known researcher-reported contradiction for exact normalized claim wording even when omitted or section changed in later proposal; no paraphrase/whole-literature inference. Owner explicitly reviews wording/assessment in separate Approve/Hold/Reject action with rationale. Hold/Reject records negative disposition even after source revocation without approval. Positive approval rechecks all selected evidence receipts, source check freshness/current identity and exact proposal, version/revision, known conflicts; stale/revoked/changed, missing receipts, unauthorized or conflicting operations hold or reject. Exact replay no additional mutation.
- Approval atomically appends exact researcher-approved claim, reviewed graph edges and backlinks to already verified evidence, immutable disposition/audit/version and v2 integrity refresh. Link confidence 1 records deterministic human confirmation of the selected relationship, not statistical validity. Existing v2 hashes without governed claims remain unchanged; additive governed claim/link snapshot binds exact claim wording and relationships. Evidence receipts normalize only audited backlink additions for exact replay, preserving original evidence digest. Direct client writes to sealed claims/edges/sentence links denied; legacy unverified claims remain readable. Claim/historical status remains visibly distinct; no manuscript sentence linkage, publication readiness, or spontaneous writer output.
- Corrective iterations: (1) separate researcher proposal and independent disposition from client flags, revalidate exact source/evidence receipt and chunk/location; (2) include v2 governed claim/edge state and private receipt/audit checks plus backlink replay compatibility, reject known conflicts even if omitted; (3) explicit claim recovery/currentness and failure state, fix React Object.entries/value inference, test owner/coauthor and forged/missing receipt, unsupported/contradiction, stale/revocation, graph/backlink and hash integrity. Writer citation path intentionally deferred R05: existing client-supplied sources/claims draft and real literature insertion remain blocked because the writer must resolve fresh approved claim/evidence server-side; final submission export remains blocked. No live providers, private real records, paid calls or deploy.
- Remaining next: R04b reproducible statistics/simulation, then R05 server-resolved evidence-scoped writer/synthesis and manuscript sentence linking/publication gates. Genuine semantic embeddings remain separate; no completion claim for journal pipeline. Existing approved claim decisions are historical and must be revalidated against current registry and contradiction marker before future drafting.
- Final gates: lint/typecheck PASS; 59/59 focused server, graph and UI tests; full Vitest 827 passed, 21 emulator-only skipped, zero failures. Production build PASS (existing bundle size warning). First expanded local Firestore private-path matrix exceeded default 5s test timeout after all observed operations denied; increased only the test budget to 30s (assertions/rules unchanged), reran Firestore 13/13 and Storage 8/8 PASS. Local HTTP root/health 200, all 17 governed literature/claim routes and generic transitions/draft endpoints unauthenticated 401. `git diff --check` PASS. Scoped R04a acceptance PASS; trusted writer/publication remains explicitly pending.

## Recovery R04b — governed local statistics (2026-12-24)
- Main prompt/objectives: TQ-VSC-016/-017/-021 authenticated immutable project boundary; TQ-VSC-044/-045 registered local statistical methods, TQ-VSC-049 exact persisted planning, TQ-VSC-050 output-to-manuscript gate. Exact remote base `92b2552eceda3faa0f4c49cd48ed0c35289b5676`, tree `78876dbfdfd0f3e74f21867a3143564dbf052027`; isolated cloud fallback, Mac native unavailable, no real data/providers.
- Corrective prompt 1: legacy API automatically sent arbitrary client dataset and plan to configured ANALYSIS_SERVICE_URL and then could fall back to client execution; it accepted client-generated trusted flags. Disable old route and generic dataset/output approvals; block client analysis artifacts in drafting and peer review. The real Data Lab now mounts only governed execution; explicitly separated demo remains local. Project seals/arrays unchanged.
- Corrective prompt 2: exact owner-only original UTF-8 CSV receipt with SHA-256, data origin/units rationale, bounds, exact saved plan digest, no auto approval; strict current project/actor and plan revalidation; transactionally separate approval, result, review/hold and revocation. Duplicate result requests return identical stored output/digest (including failure); altered hashes, stale/revoked approval, changed project or plan and unauthorized actor fail closed. No scientific findings fabricated, automatic import, or manuscript approval.
- Corrective prompt 3: earlier component compile detected JSX key typing incompatibility; keyed wrapper fixed it. Found empty plan list in new projects; added explicit researcher-draft plan editor with no preregistration/approval, persisted through project autosave, then separate server receipt approval. Exact current plan digest is mandatory. Preserve status/failure and allow owner recovery/download. No fake simulation/semantic claim.
- Method scope: reuse actual registered Welch engine only, synthetic known-answer groups [1,2,3] and [4,5,6] yield means 2 & 5, t=-3.67423, df=4, p≈0.02131; explicitly label normal-approximate confidence bounds, researcher-unverified independence/distribution and no independent replication. Finite/complete inputs, groups and sample minima validated. Durable result includes raw engine numerical outputs and SHA-256, versioned method notation (not standalone code), dataset/plan hash, software and limitations. No additional scientific method accepted.
- Remaining: R04c seeded reproducible simulation/statistics with named model, validated bounds and provenance; R05 server-resolved writing/review and manuscript linkage, independent replication and exact inferential interval acceptance, wider registered methods, real authenticated deployment/UAT. No generic research publication or submission-ready claim.
- Final gate: sequential `npm run lint` PASS, focused 17/17 PASS, `npm test -- --maxWorkers=4` 835 passed / 21 emulator-only skipped, production `npm run build` PASS (existing bundle-size warnings), `git diff --check` PASS. A concurrent first lint retry enumerated dist while prior build replaced it (TS6053); sequential retry passed, no product workaround. Actual demo local Firestore 13/13 including governed receipt/result path denial, Storage 8/8; no production credentials. Built route smoke root/health 200; six governed analysis endpoints, legacy execute, trusted transitions, draft-section and peer-review return 401 when unauthenticated. Synthetic tests only, no external calls, real user data, deployment or publication.

## Recovery R04c — deterministic resampling and Student-t interval (2026-12-24)
- Main prompt/objectives: TQ-VSC-016/-017/-021 exact audited actor and plan boundary; TQ-VSC-044/-045 real numerical method, TQ-VSC-047 bounded simulation capability (scoped resampling only; general DOE/physical models remain unconfigured), TQ-VSC-049 persisted planning, TQ-VSC-050 output-to-manuscript block. Exact fetched remote `9cb39fcc50aa821396e4e7a84f6504148160e87f`, tree `c96ff43b2e58e506661a06b354e5e5fcb2a21b6c`; isolated cloud fallback, no native Mac edits.
- Corrective prompt 1: R04b normal-approximate small-sample CI replaced for NEW Welch v2 receipts with numerical Student-t two-tail probability and critical value, fractional Welch degrees of freedom, strict finite checks/nonconvergence and explicit p numerical-underflow label. Existing v1 receipt ID/hash preserved; history read-only, no silent result rewriting or execution. New version is part of receipt identity and approval. Historical reads of a changed plan are labeled; further execution/review fails closed.
- Corrective prompt 2: add explicit independent-group nonparametric bootstrap difference-of-means method, seed uint32, replicate count 100–5000, 2M draw cap; immutable versioned Mulberry32 with unbiased rejection sampling and R7 percentile interpolation; bounded raw replicate differences and summary (observed difference, bootstrap mean, SD, percentile bounds, extrema). Explicit simulated-output origin (not new observations), input origin synthetic/deidentified, no p-value, exact method/numerical limitations. Same-seed rerun under separate receipts produced identical raw values and output digest; replay returns original durable result; changed seed requires regenerated receipt/approval. Invalid configuration, degenerate variance, tampered approval versions, unauthorized scope and revoked/stale plan all blocked. Separate review remains non-publication approval.
- Independent numerical reference: local SciPy `ttest_ind(equal_var=False)` / `t.ppf` generated synthetic known-answer tests for df 1,2,4,7.4,120,999; uneven groups [1,2,3,4,6] vs [3,7,11] yield t=-1.5419490994, df=2.568776643, p=0.2354365662, interval [-12.442946373,4.842946373]. Independent Python unsigned-integer resampling reference (a=[1,2,3], b=[4,5,6], seed12345,100 draws of group means) matched first 10 raw differences, mean -2.8433333333, standard error 0.7018574043 and percentile interval [-4.175,-1.666666667]. No real data, packages installed or external calls.
- Corrective prompt 3: UI explicitly selects method, seed and replication settings, displays algorithm and seed on exact receipt, prohibits invalid config and stale/historical review/execution, keeps downloadable raw simulation results distinct. Existing dataset/claim seals and project arrays unchanged. No scientific reasoning from simulated values, no manuscript approval.
- Remaining: R05 governed server evidence-backed writing/review, manuscript sentence linking, results provenance review and journal readiness; generalized scientific models and wider validated statistical registry methods, real auth/UAT, semantic retrieval and final deployment remain distinct. Not all original 98 prompts accepted.
- Final gate: lint PASS; focused 27/27; full 845 passed/21 emulator-only skipped; production build PASS (existing bundle/crypto warnings); diff check PASS. Actual local demo Firestore 13/13 and Storage 8/8 passed without real credentials. Production build smoke: root/health 200, six owner-guarded analysis routes and legacy execution, transition, drafting, review endpoints 401 unauthenticated. No deployments, no provider calls, no scientific publication.

## Recovery R05a — exact approved literature claim drafting (2026-12-24)
- Main prompt/objectives: TQ-VSC-016/-017/-021 trusted actor/schema/seal; TQ-VSC-020 claim/evidence exact graph; TQ-VSC-033/-035 reviewed exact evidence/contradiction; TQ-VSC-053/-054 section contract and evidence-constrained manuscript writing (scoped literal assembly only); TQ-VSC-055/-056 review/revision prerequisites, TQ-VSC-090 export gate. Exact remote `e5ea868333b86ff1f746a0c4b22c1844981e3f1a` tree `c66e04cc2559979187090138f55c35e8b586faa6`; isolated cloud fallback, no Mac edits.
- Corrective prompt 1: actual freeform writer and peer-review accepted client canvas/draft content even after earlier evidence flags were blocked. Disable both legacy endpoints; registry already denies frontend section-writer/peer-review/editor invocation. Generic manuscript flag lock also denied. Preserve legacy locked-state digest validation as read-only. Real Writing (three steps) mounts governed claim assembly, not generic writer; real final Compliance/Export screen now only offers the governed reviewed draft (legacy full packages/demo review remain demo only).
- Corrective prompt 2: deterministic exact persisted section/claim resolution, v2 integrity, immutable claim proposal/disposition/audit, supporting evidence receipts, exact original doc/paragraph hash/location, current source registry check including adverse status and revocation, known contradiction marker. Reject client arbitrary data, wrong project/actor, unsupported or duplicate/forged claim IDs, mismatched section, empirical Results and Researcher result claim, unmatched numeric tokens, embedded numbered citation/URL/DOI. Literal sentence spans retain character offsets in exact assembled text, direct support labels bind verified DOI/source identity and evidence; contextual/partial records shown separately, not direct citations. No independent scientific inference, lexical check only, and no generated prose or empirical results.
- Corrective prompt 3: save immutable owner/project/draft/version/digest and exact claim sentence/source provenance, separate immutable review/hold/reject and parent-revision chain; revalidate at replay, inspect, review and export. Stale data hides draft content and blocks export/review approval; negative disposition remains allowed. Reviewed output JSON is draft-only, not journal-style, manuscript approval or submission package. Project sections and existing seal never mutated. UI errors do not fall back to model; initial test selector matched both exact draft and traceable sentence text, corrected to assert the distinct matching elements.
- Remaining: R05b separate exact reviewed analysis-output to manuscript approval (observed vs resampled outputs, no forged numerical results), governed structured critique and revisions; do not claim automatic peer review or entire manuscript acceptance. R06 publication planning/export/readiness with human approvals, broader semantic search, real auth/UAT and deployment remain separate. Original 98 prompt program not fully accepted.
- Final gate: lint PASS; focused 60/60 PASS; exact full 855 passed/21 emulator-only skipped, production build PASS (existing large-bundle warning), git diff check PASS; actual demo Firestore 13/13 including immutable draft/review record deny, Storage 8/8. Production smoke root/health 200; four governed manuscript endpoints plus legacy analysis/writing/review and trusted transition endpoints 401 unauthenticated. No external model, real data, credentials, deployment or publication.

## Recovery R05b — exact Results evidence and deterministic critique (2026-12-24)
- Main prompt/objectives: TQ-VSC-016/-017/-021 owner/strict/authenticated immutable provenance; TQ-VSC-044/-045/-047 reproducible stats/simulation; TQ-VSC-050 exact empirical Results interpretation gate; TQ-VSC-053/-054 section/writing contract, TQ-VSC-055/-056 bounded critique and revisions, TQ-VSC-090 guarded export. Exact fetched remote `3b02f4e568ece1123556f34c3605fbbc81dd48e2` tree `5a9f889450e6b618aec2c8fdded640e136a603c4`; cloud fallback, no overlapping native edits.
- Corrective prompt 1: R04c result review intentionally was not a manuscript approval. Add exact server-side result binding: current immutable analysis dataset hash and plan/version, actor/project, current input approval/no revocation, exact completed result digest and attributable separate Reviewed disposition. Recompute actual local algorithm including raw replicate sequence and compare entire stored digest, not merely client fields or preexisting digest; no independent replication claim. Synthetic fixture, researcher-deidentified origin, bootstrap resampling, uncertainty and underflow labels preserved. Exact typed stored numbers form fixed wording; no arbitrary client text/numbers or fake literature citation. Separate explicit owner approval of wording hash, result hash, origin and limitations permits draft assembly only; recover current approval ID.
- Corrective prompt 2: mount governed Results composition (1–4 distinct exact approved result IDs) for unlocked Results section; internal [A#] evidence links, exact result and sentence text offsets, dataset/plan/result/algorithm/approval/wording digests and raw bootstrap count/digest. New Results draft/review/parent-revision records are immutable and separate from literature receipts. Current inputs revalidated at assembly, replay, inspect, review and export; stale content suppressed, Hold/Reject allowed, export current separate Reviewed only. No project manuscript mutation, final acceptance or publication. Existing literature draft and claim v2 safety unchanged.
- Corrective prompt 3: actual deterministic structural critique of both draft types checks current provenance, missing coverage, target word count, unselected claim scope, method/input origin and limitations, yields actionable revision checklist and immutable attributable digest. Stale evidence blocked, no external peer reviewer or scientific conclusion. Initial TypeScript identified Object.entries inference as unknown; narrowed the UI record type and reran. Explicit source/result provenance, no freeform model fallback. Review/rationale/critique and new version lineage are separate; no final lock.
- Synthetic tests include distinct Welch versus bootstrap wording, deidentified data origin without claiming independent measurement, raw replicate hash/check, forged result even if its stored hash and review hash are also changed (deterministic recomputation blocks), wrong actor/project and section, changed plan/revocation, stale critique, replay, separate review/export, exact span offsets, UI errors and disabled controls. No live providers/private actual data, paid request, deployment or final journal submission.
- Remaining R06: full manuscript governance, journal/outlet compliance and evidence-bound exports with human approval; real auth/UAT/deploy and broader research models/semantic retrieval/model stylistic proposals remain separate. No automatic journal success or final acceptance claimed.
- Final acceptance gate: lint PASS, focused 67/67, full 863 passed/21 emulator-only skipped, production build PASS (existing crypto/browser and large-chunk warnings), git diff check PASS; local demo Firestore 13/13 including private Results approval/draft/review/critique records, Storage 8/8. Production smoke root/health 200; eight Results routes, five literature manuscript routes, legacy analysis/writer/review and transition routes 401 unauthenticated. No provider calls, no real data or deployment.

## Recovery R06 — author-reviewed publication planning and current manuscript package (2026-12-24)
- Main prompt/objectives: TQ-VSC-016/-017/-021 authenticated owner/strict canonical provenance, TQ-VSC-037 explicit outlet requirements (manual author-reported only), TQ-VSC-038 cite-linked references, TQ-VSC-050/-054 exact literature/Results outputs, TQ-VSC-055 review/version, TQ-VSC-090 guarded export. Exact fetched remote `84cae6e3ad0e1cdbbb188ea803af9b50d797c37a`, tree `f18627083fde996587a7a20f9d8a92473f86beb7`; isolated cloud fallback, no overlapping native edits.
- Corrective prompt 1: historical R05 draft receipt alone could not prove latest version. Add server-only latest pointer for each persistent section advanced atomically on every new literature/Results draft, never on replay. R06 resolves only the exact latest reviewed current receipt in the same transaction, including existing claim/source/doc/registry/contradiction and deterministic analysis re-execution checks. Older drafts without a pointer require a new reviewed revision; newer/unreviewed heads invalidate prior package export. Separate immutable source/Results records remain unchanged.
- Corrective prompt 2: no external official verification in this checkpoint. Add separately author-reviewed manual outlet profile with real-format HTTPS guideline URL (placeholder/credentials/private hosts/query rejected), actual author-reported source date, required section names, article type/word limits/citation style/AI/ethics/data-sharing/APC fields and explicit null unknown values. Existing VersionedRequirementRecord validator used; values remain Unverified or Unavailable, not invented source guidelines, metrics, rank, acceptance or payment. Identity/source review remains a hold. Unknown/uncaptured requirements and missing project/outlet sections are visible, as are preliminary reported word count and synthetic results warnings.
- Corrective prompt 3: build bounded immutable package from 1–12 distinct latest current separately Reviewed draft selections. Real Markdown text with source DOI/author/year and section-local [S#] literature or [A#] result evidence links; safe Markdown escaping, exact draft text SHA, sentence offset and claim/source/passage/analysis/approval/version/receipt hashes, raw replicate digest/count only. JSON manifest and Markdown file hashes verified. No raw CSV/original document/full exact source passage/raw replicate arrays/private review rationale exported. Separate package review/hold/reject with explicit not-ready acknowledgement; export requires current separate Reviewed decision, rechecks all inputs, final readiness always false. Detect and block replaced/unknown latest head, stale/revoked/contradicted evidence, forged data, wrong actor and project. No submission-ready or automatic external send.
- Corrective prompt 4: Firestore may reorder map keys. Use recursive deterministic sorted JSON encoding for manifest file byte hash, independently test reordered-map readback and actual Markdown/manifest generated file SHA. Client verifies returned content SHA-256 before local download; mismatch or server rejection creates no file. UI mounted in real Compliance, final journal package and external peer review remain gated.
- Scope tested with synthetic mixed literature+bootstrap Results fixture, and synthetic private-project deidentified Results-only fixture demonstrating no raw data/replicate export. Actual source URL/date fields are reported by researcher and remain unverified; tests do not assert actual journal requirements. No provider/network retrieval, fees, user data, deployment or journal submission.
- Remaining: R07 broader live authenticated UAT, final explicit human readiness governance, independently verified official outlet requirements and exact outlet formatting, environment-specific deployment, genuine semantic retrieval/model proposals and beyond-bounded scientific models. R06 is a review-only package, not end-to-end publication acceptance or all 98 original prompt objectives.
- Final acceptance gate: lint PASS, focused 70/70, exact full 873 passed/21 emulator-only skipped, production build PASS (existing crypto/browser and large-chunk warnings), git diff check PASS; actual local demo Firestore 13/13 (new latest pointers/outlet/packages/reviews client-denied), Storage 8/8. Production smoke root/health 200; seven publication routes and five manuscript/analysis/legacy transition/writer endpoints 401 unauthenticated. No real data, credentials, paid calls, provider retrieval, deployment, financial authorization or journal submission.

## Recovery R07a — actual isolated two-user Firebase/Chromium UAT (2026-12-24)
- Main scoped prompt/objectives: TQ-VSC-016/-017/-021 authenticated actor, server boundary and transition integrity; TQ-VSC-025/-026 governed literature retrieval/import; TQ-VSC-029/-032/-033 traceable documents/evidence; TQ-VSC-035 claim linkage; TQ-VSC-044/-045 statistical execution/review; TQ-VSC-050/-054 manuscript drafting/review; TQ-VSC-090/-091 review package/download; TQ-VSC-096/-097 local UAT and regression evidence. Exact remote parent `fcf8337022c5b764d2073493da4db486abf88607` tree `b10c9cb0b5cc90c1b1eaf4aeaeea8abf17b28fbf`; isolated cloud fallback.
- Actual Chromium 158.0.8127.0 browser and local authentic Firebase Auth/Firestore/Storage SDK and Admin emulators, two separately signed-in synthetic email/password users, two isolated initial projects. Both project lists and protected cross-project requests correctly isolated; second user creates a third owned project through the actual UI. Owner opens project through UI, executes browser-authenticated actual API chain with explicit synthetic review actions, approved search plan, retrieval/replay, import, lawful TXT, exact passages/registry/evidence/claim, reviewed Introduction, local Welch numerical result t=-3.6742346141747673, separate reviewed Results; then actual Publication UI selects both current sections, packages/reviews and downloads Markdown and JSON, independently verifies hashes and excludes raw fixture CSV/passage. Actual application Storage SDK uploads and durable metadata persists, owner reads exact bytes and outsider SDK access denied. No external browser requests; only one each synthetic model/retrieval/registry provider call, not live provider acceptance. Intermediate workflow routes tested via actual authenticated browser fetch rather than every intermediate UI control; initial approved question/analysis plan are deliberate fixture preconditions. Package is review-only, not ready for external submission.
- Corrective iterations: (1) tsx CLI IPC socket unavailable; use node --import tsx programmatic test runner. (2) broken system Chromium symlink; use existing actual Chromium binary, no install. (3) raw multipart emulator probe rejected; use actual application Storage SDK upload and persistence, not a raw endpoint simulation. (4) direct Vite import of duplicate Firebase module prevented SDK readback; add a scoped authenticated SDK byte-read helper and verify both exact roundtrip and cross-user denial. Omit absent Auth profile photoURL from Firestore, configure standard SDK ignoreUndefinedProperties for optional project values. (5) explicitly close the test-owned server, developer middleware and Firebase Admin resources so fixture launcher exits. Strict separate special browser mode, exact demo project/all loopback emulators/credential-free NODE_ENV=test server gate, local-only fixture listening, and no remotely switchable fixture injection; production emulator trust denied.
- Remaining: real host-specific Firebase Auth/credential/billing/provider acceptance, live official registry/journal requirements, actual confidential Storage download URL/token policy, larger PDF/OCR and genuine semantic retrieval, further domain methods and end-to-end publication governance. No private user data, real credentials, live model/provider requests, paid calls, production deployment, final submission or claim of full 98-prompt completion.
- Final exact gate: lint/typecheck PASS, focused 19/19, full 875 passed/21 emulator-only skipped and zero failures, separate Firestore/Storage emulators 21/21, production build PASS (existing crypto/browser and bundle size warnings and guarded CJS import.meta warning), actual compiled root/health 200 and four representative protected routes 401, production process with emulator targets refuses startup, git diff check PASS. Final Chromium harness rerun exit 0, 43 PASS ledger checks, no external host, provider fixture counters 1/1/1; disposable emulators shut down cleanly. An overlapping build invalidated a development browser execution context during one attempt; reran sequentially on the unchanged code to pass. Download byte SHA-256 Markdown `e6d05b61d883af5ff8a8cdb6fdeb499e5f66006b736494e5d7b2a3c11b9ba6a3` and run-specific manifest `d765eebed69e6e21c726a8e2d964b8670e2fd9c6203cd64afa08f901a853deb1`, verified by browser. All files solely synthetic; no production secrets or token in repository. Scope R07a PASS.

## Recovery R07b — file metadata privacy and non-secret production preflight (2026-12-24)
- Scope TQ-VSC-016/-017/-021, -029, -090/-096/-097. Exact fetched parent `a8c0445f880cb1d12bb1bdb22d3f1d292fa15c21` tree `8368de56a73bdf5b5abed3ad0cf4c6bfc848112f`; isolated cloud fallback. Existing upload previously called getDownloadURL and stored a bearer URL in each file metadata record. Remove call and persisted property entirely; require exact returned Storage path, persist authenticated access mode, forbid arbitrary URL metadata keys on new file records and immutable metadata updates. Historical records are preserved. Authenticated exact file record reload checks project, file identity, storage path, SHA-256 and size; helper returns only sanitized non-token access metadata and legacy-review flag. Browser actual owner authenticated Storage SDK upload/readback, Firestore metadata read and SHA verification PASS; outsider cannot read file bytes or metadata. Existing authorized legacy reads retained without migration.
- Corrective design: not claiming token revocation or token-free objects from the absence of `getDownloadURL`. Service-generated Firebase tokens and historic URLs can still exist; real target bucket inventory/token-free design and authorized rotation/verification are explicit production blockers. No production data or credentials used, no revocation attempted. Readiness CLI emits only status/reason, checks production mode vs emulator, matching non-demo Firebase config, installed PDF sandbox runtime prerequisites, OpenRouter opt-in/budget/pricing configuration presence, then holds real ADC/IAM/rules/bucket token lifecycle, deployed parser, provider/registry/outlet evidence and final publication. It never reports ready solely on environment values, and does not make requests or expose secrets. This is a local preflight and private-metadata correction, not a production security certification.
- Actual final browser UAT exit 0 with 46 checks including no new persisted bearer URL, outsider metadata denial and exact hash-verified SDK bytes (full governed search through review-only package, actual two Auth users, synthetic provider counts 1/1/1). No external browser traffic; local fixture emulators shut down normally.
- Final exact gate: lint PASS, focused 7/7, full Vitest 877 passed/22 emulator-only skipped, actual local Firestore/Storage rules 22/22, production build PASS (previous warnings), compiled smoke / and /api/health 200, publication/manuscript/analysis/literature protected routes 401, readiness CLI correctly exit 1 and named actual unavailable Firebase configuration, unverified bucket and providers, OpenRouter disabled. Git diff check PASS. R07b scoped PASS with confidential production and provider acceptance explicitly blocked.

## Recovery R08 — original objective evidence crosswalk (2026-12-24)
- Exact audited parent `bc26b08a5042e488a58f27df73d866fefaf40cbf`, tree `bd7cbf63c9cc5234efec5d4f3610b0d1f3d7de36`. Authoritative 98 original prompt sections present in repository root master plan; no missing original clauses. Crosswalk `docs/TQ-VSC_ORIGINAL_PROMPT_CROSSWALK.md` maps all original headings and exact acceptance clauses to actual source/test paths, named case examples, current R07b test evidence, conservative individual statuses and precise gaps. 60/98 VERIFIED = 61.2%; 38 PARTIAL (0 completion credit), no wholly unevidenced rows. This counts narrowly scoped local objective acceptance including mock-specific tests and reporting tasks, not deployed product quality, research validity or release readiness. 095 reporting objective verified, product explicitly blocked. Recovery checkpoint counter 22/22 after this audit is separate.
- Coverage validation: 98 unique sequential IDs, literal original title and acceptance strings, six valid Markdown columns, all cited paths exist; verified appendix has 60 rows. Current accepted R07b exact implementation gate 877/877 non-emulator tests, 22/22 separate emulator tests, 46 actual synthetic two-user browser checks, lint/build and protected HTTP smoke pass. Audit documentation only, no new runtime change, no credentials/live provider/production action.
- Next critical work: token-free server-side confidential file lifecycle isolated design/implementation and actual target-bucket authorization, complete governed Methods/Discussion/Conclusion/Abstract and qualitative review flow, immutable specialist review/authorship/ethics, real approved package formats and full provenance, broaden golden analyses and genuine semantic retrieval, actual full browser and hosted/provider acceptance. No journal submission or automatic publication, and global prototype warning retained.

## Residual R09a — bounded native Admin private-file lifecycle (2026-12-24)
- Scope TQ-VSC-013/-014/-015/-016/-017/-086; exact fetched original crosswalk parent `e9dbdd262e1bc9ee77b83cad8d95e2caa6ecbd6b`, tree `486d51266d70aedf5f7018f8d44d14d55c7085ab`. R07b had removed URL persistence only; replace new browser object uploads with authenticated server route, owner only exact project, bounded 1 MiB canonical base64, allowed MIME/extension/text/PDF signature, native Admin GCS unique immutable generation, exact metadata/digest/size, server-only private namespace, transactionally recorded immutable audit and metadata, authenticated hash-verified download and owner recheck, no client path or token URL. All direct legacy writes and new private client read/writes denied; existing legacy member reads and explicit legacy review flag retained. No destructive migration. Production service explicitly Not Configured until independent actual target bucket/IAM/token checks, no environment setting can activate fixture service. Scope bounded, no general malware scan or arbitrary large files.
- Corrections: initial fixture returned real 201/200, then duplicate Vite client module import caused private metadata probe failure (not acceptance). Corrected raw Firebase REST with actual owner ID token, which returned 403; anonymous direct object request denied. Corrected emulator rule fixture callback void type. Private malformed JSON handler avoids raw parser body logging; response receipt explicitly allowlisted; native GCS custom identity/hash metadata and generation checked again; transaction rechecks owner and exact current metadata. Actual Chromium final harness passed 49 checks and exact native Admin object metadata has no emulator download-token field; two persisted audit records, byte identity, unauthorized upload/read, URL-bearing request rejected, direct metadata/anonymous object denied and legacy readback preserved. All provider calls remain synthetic 1/1/1, no external calls.
- Original crosswalk remains 60/98 verified, 38 partial. TQ-VSC-015 progresses on local native token-free mechanism, but remains partial pending actual target bucket/IAM/token lifecycle validation and historical URL review. TQ-VSC-013/-086 still partial because broader final-governance/host acceptance is not complete. Next R09b: complete governed Methods/Discussion/Conclusion/Abstract from exact prior verified inputs and immutable human reviews, no ungrounded claims or publication readiness.
- Final exact gate: focused 27/27, lint/typecheck PASS, full 880 passed/22 emulator-only skipped, actual local Firestore/Storage rules 22/22 PASS, Chromium 49/49 actual synthetic local checks and emulator clean exit 0, production build PASS (known bundle/crypto and guarded CJS warning), compiled smoke root and health 200, six protected routes including private upload/read 401 unauthenticated; git diff check PASS. R09a bounded local PASS. No actual target bucket/credential/provider activity, real data, production permission activation or journal submission.

## Residual R09b — governed Methods source snapshot, immutable owner draft/review and package (2026-12-24)
- Exact parent `f5bc61306f907f376867165c81ca58973adff0f5`, tree `65d81e0b96c3b64d3e4cd8338c8131d1be9c6c11`; TQ-VSC-021/-042/-043/-049/-053/-054/-055/-087/-090. R09b bounded to Methods; R09c Discussion/Conclusion/Abstract pending. Existing methodology and question flags were saved mutable client records, not sufficient proof for scientific assertions. Server now loads exact owner-scoped project/current saved approved question, exact owner-reviewed methodology fields, and independently deterministic-reexecuted current reviewed governed analysis with nonrevoked approval, exact matching question/plan/dataset/result/algorithm. Preview and explicit owner attestation bind full input digest; recorded immutable Methods receipt, separate review disposition/rationale and latest-head revision. No external model, invented method, numerical outcomes or freeform generated claims. Planned/researcher-reported protocol fields (including actual missing ethics, explicitly not performance verification) are distinguished from exact local computation. Synthetic vs supplied deidentified inputs, exact actual method, group/outcome, alpha, missing-data handling, version, seed/replicate values if applicable. No raw data or numerical outcomes in Methods. Source protocol file/actual participants/ethics not independently verified.
- Corrections: exact draft assembly handler typed alongside existing protected manuscript endpoints; preview and create independently resolve server input; stale changed question/methodology, revoked analysis, wrong actor, forged digest/client text and repeated keys rejected or idempotent. Generic literature writer can no longer create Methods-only draft bypass. Prior legacy Methods literature head remains immutable historical and can be explicitly linked to new Methods revision; superseded Methods cannot be reviewed/inspected/exported as current, and prior disposition required for revision. No valid project files deleted or silently reclassified. Actual browser UAT confirmed owner Methods UI two confirmations, separate review and outsider 403; mixed exact ordered Introduction→Methods→Results package actual Markdown+JSON hashes verified, no raw source passage/CSV, still publicationReady=false. Private-file route previous UAT retained. Final browser 51 checks, actual Firebase local users and mock provider counts 1/1/1, exit0.
- Crosswalk remains 60/98 verified and 38 partial (61.2%), because TQ-VSC-054 full section writing and TQ-VSC-087 all empirical gates and actual submission package remain partial. Discussion/Conclusion/Abstract, actual independently verified ethics, qualitative, full package and real hosts/providers are not complete. No real data, live model, payment, deployment or journal submission.
- Final exact acceptance: lint/typecheck PASS, focused 77/77, full 883 passed/22 emulator-only skipped, actual separate Firestore/Storage rules 22/22 pass, Chromium 51/51 and exit0, production build PASS (previous bundle/crypto and guarded CJS warning), compiled root and health 200 and six protected Methods/publication/private-file endpoints unauthenticated 401. Git diff check PASS after correction of documentation whitespace. No live or production action. R09b scoped Methods PASS.

## Residual R09c — exact downstream Discussion, Conclusion, Abstract and recursive six-section review package (2026-12-24)
- Exact fetched parent `016dab9a73512bd8477870da07f71981ccdeabcb`, tree `615db59cbbfcbbf607d1ff4e40b28ec0fd93ce66`. TQ-VSC-020/-021/-053/-054/-055/-087/-090. Current review-only extraction: Discussion requires current separately reviewed Introduction/literature, Methods and Results; Conclusion requires current reviewed Discussion and Results, and Abstract requires all five reviewed canonical sections. No unrestricted author factual prose accepted; explicitly confirmed fixed non-empirical author interpretation boundary and exact source paragraph selections, with full inherited origin/limitations and synthetic markers. Exact current server heads/drafts/reviews and source/analysis/protocol digests recursively resolve; direct and transitive source claims/evidence/scores/result hash/protocol metadata included without raw passage, raw input/replicate data. Each author-reviewed draft immutable with separate review, explicit latest ancestry, no superseded export. No evidence-independent inference, fabricated citation, causality/generalization, author self-approval or external model. This is a transparent extractive draft, not full scientific synthesis or actual journal submission. Legacy generic literature writer blocked for all three downstream kinds; historical receipt preserved.
- Corrective iterations: (1) initial fixture attempted adding protected sections after v2 seal; correct test setup seeds all six before actual trusted transition rather than reseal/weakening. Also removed mutation of already approved RQ actor metadata, which correctly failed the search approval digest. (2) accessible select labels repaired following actual browser locator timeout. (3) after successful six-section browser run, add explicit synthetic results blocker for downstream-only selections (actual underlying origin still synthetic). Focused tests prove prerequisite rejection, wrong role, exact excerpt digest, unrestricted invented interpretation rejected, recursive contradiction/revocation blocks export, six canonical sections in project order, no raw inputs/passage in package, downstream-only synthetic blocker. Actual final Chromium two distinct users, actual Methods/Discussion/Conclusion/Abstract UI inputs, preview and separate review, outsider 403, actual all six ordered Markdown/JSON review downloads with checked SHA; previous native private-file tests retained. All model/search/registry responses synthetic fixture, exactly one each; no external network/provider calls.
- Original crosswalk remains 60/98 fully verified = 61.2%, 38 partial: R09c proves actual six canonical review-only sections with exact dependency and provenance, but TQ-VSC-054 asks complete writers including literature review and richer evidence-grounded synthesis, TQ-VSC-087 full empirical E2E entails actual independent reviewer, compliance, final author/ethics signoffs and DOCX/BibTeX/LaTeX package. Full qualitative route/verified official outlet and real host/provider still need acceptance. No status uplift without original full objective. Next secure full original requirements: separately governed qualitative and independent reviewer/author/ethics, package formats, actual host/provider and official outlet evidence.
- Exact final local acceptance: focused 79/79, lint/typecheck PASS, full 885 passed/22 emulator-only skipped, actual separate Firestore/Storage rules 22/22, final actual Chromium two-user 55/55 exit 0, production build PASS (existing large bundle/crypto and guarded CJS warning), compiled smoke root and health 200; all five downstream protected endpoints plus package/private files unauthenticated 401, git diff check PASS. Six-section download hash verification passes from actual browser; no live provider, real confidential data, deployment or submission. R09c bounded PASS.

## Residual R10a — governed qualitative corpus, codebook, coding and review (2026-12-24)
- Exact fetched parent `2e936d9bd468845a519654df5ff17ccaf146b99a` tree `f49bccfedc487f190baef44cae5ae3f4a553f457`. TQ-VSC-048/-088 and authenticated provenance 016/-017/-021. Actual non-demo qualitative project now has dedicated owner-only Data & Results / Methods workspace, not the numerical analysis view. Server validates saved approved owner question, project classification/integrity, exact UTF-8 TXT (32 KiB, 100 nonempty lines, 2,000 chars each), origin and explicit lawful/deidentified attestation; restricted or unclassified processing held. Corpus text is owner-supplied, no participant identities or sensitive raw material authorized, no AI provider used, no independent validation of ethics/deidentification. Immutable SHA-256 corpus, exact method/codebook hash, separate input approval and current version chain; each exact source line has original UTF-16 exclusive-end offsets and digest. Owner confirms exact code assignments, supporting and negative coded line selections, researcher-authored interpretation and negative-case rationale, reflexive memo and explicit limitation. Separate Reviewed/Hold disposition is not manuscript approval or independent specialist review. Only coded/eligible corpus line counts, no synthetic statistics, prevalence, saturation, causality or empirical inference. Browser one-theme pilot, server up to ten; human-only coding, no fake AI suggestions. Revocation, newer head, changed question/classification, wrong owner/project, forged hash/code/passage and immutable replay enforced. Historical prior versions retained; owner can recover current receipt by question or exact ID. Raw receipt server-only, direct client Firestore read denied; no public URLs or exported corpus. No migration/destructive changes.
- Corrective iterations: (1) extend typed route action union and explicit parent ID guard; correct UI entry inference, reject numerical execution on qualitative-only project. (2) bound qualitative JSON parser to 128 KiB with sanitized invalid/oversize errors; add classification hold and authenticated question-based current receipt recovery. (3) actual browser confirmed qualitative prerequisite denial uses existing 403, not test's initial 409; corrected expected status. (4) new-project confirmation retained active Data & Results step, so actual dashboard navigation verified newly created title rather than asserting a hidden title. Final real two-user Chromium Auth/Firestore/Storage demo fixture run passed 65 checks, including TXT chooser, exact owner codebook approval, two exact supporting/negative lines, separate Reviewed disposition, current receipt recovery, direct owner raw Firestore denial, outsider denial, numerical route denial and revocation with retained historical result. Existing six-section quantitative package and private storage tests retained. Exact model/retrieval/registry fixture calls 1/1/1, no external host requests. No real participants, private data, paid/live provider, deployment or journal submission.
- Original crosswalk remains 60/98 VERIFIED (61.2%), 38 PARTIAL; 98 unique original rows checked. TQ-VSC-048/-088 are not complete: actual optional model suggestions/disagreement workflow and approved qualitative Findings/Methods, citation-grounded Discussion and full review-only package are pending. R10b should bind reviewed qualitative receipt to exact Findings and Methods receipts and downstream package guards. Independent reviewer/ethics, final package formats and real host/provider acceptance still pending. No scientific or publication readiness accepted.
- Exact final local acceptance: focused 9/9 PASS, lint/typecheck PASS, full Vitest 894 passed/22 emulator-only skipped (128 files passed), production build PASS (existing crypto/browser and bundle-size and guarded CJS import.meta warnings), actual separate demo Firestore/Storage rules 22/22 PASS, actual Chromium 65/65 exit 0 with no external host. Compiled production smoke / and /api/health 200, all seven protected qualitative routes propose/approve/code/review/inspect/current/revoke unauthenticated 401. Crosswalk 98 unique rows, 60 VERIFIED / 38 PARTIAL. Git diff check PASS. R10a bounded local PASS, not qualitative manuscript acceptance or production release.

## Residual R10b — governed qualitative Methods/Findings, recursive manuscript and package (2026-12-24)
- Exact fetched parent `c2818d6562d38f2a617054c35c1a231a05be2060` tree `0c960c4dfeeb6cd9e0e71a65b680d3d51588c844`. TQ-VSC-048/-050/-053/-054/-055/-088/-090 and owner provenance. New internal resolver independently reloads exact current corpus/codebook approval, separately Reviewed result, actor/project, verifies hashes and reassembles exact coded passages from bound corpus; only curated provenance may enter manuscript (receipt, question/protocol, codebook and result hashes, theme locators with support/negative line/offset/digest, no raw passage). Qualitative Methods carries exact saved owner-approved question/protocol, reported/planned distinction, human-described coding method, code definitions and reflexive/limitation fields; Findings carries exact reviewed author interpretation, negative-case rationale and limitations. Author explicitly confirms exact input/wording, no unapproved quote, identifying details or new findings; separate immutable section review and latest revision. No direct transcript excerpt authorization exists; original raw corpus is not exported, conservative full-line/32-character verbatim-overlap protection and obvious unsupported numerical/causal/saturation claims reject suspect researcher text, not a general PII/scientific validity detector. No synthetic statistics or invented participants; both origins and scientific limitations explicit. Numerical-only and legacy generic Findings/Results handlers fail closed. Existing quantitative path preserved.
- Recursive current Methods/Findings resolver added to Discussion/Conclusion/Abstract with matching complete qualitative question/protocol/coding receipt digest, package selection/export validates same, including nested basis. No contradictory or stale upstream source, changed section/protocol or coding, wrong actor, raw transcript, fabricated citation or unsupported independent result. Separate reviewed source sections, immutable heads, review-only Markdown/JSON manifest with links and hashes, no automatic publication. Missing sections and synthetic input hold explicit. Historical source head/draft retained; no migration/destructive changes. Future exact separately approved transcript quotation workflow, independent specialist/author and ethics review, real provider/host/journal acceptance and formats remain pending.
- Corrective design: retain same Methods/Results category with qualitative-specific draft prefix; use immutable whole-receipt reconstruction, no legacy quantitative result shape pretending to contain qualitative evidence. Bounded quote-overlap set avoids unbounded repeated matching; user-provided interpretation is labeled researcher-owned, never independent inference. Actual synthetic browser second owner uses appropriate reported qualitative protocol, separate Methods/Results review UI, real hash-verified two-section download (manifest negative case SHA, no corpus or p-value), other-user denial and reviewed-package export rejected after input revocation; previous six-section quantitative and private-file checks preserved. Browser 72/72 exit0, no external hosts, fixture provider model/retrieval/registry 1/1/1. Separate deterministic integrated governed literature fixture proves actual stored qualitative Methods/Findings and literature-grounded Discussion/Conclusion/Abstract six-section paths, synthetic hold, revoked Abstract and package. No independent peer-review or scientific claims.
- Original crosswalk remains 60/98 VERIFIED (61.2%), 38 PARTIAL. 048 and 088 still need actual optional safe local model suggestions and disagreement review, full real-browser qualitative literature->all six sections and review/compliance/export; no claim of final acceptance. R10c next. No real participant/private research data, live external models/providers, fees, deploy or journal submission.
- Exact final local acceptance: focused 59/59 PASS, lint/typecheck PASS, full 898 passed/22 emulator-only skipped (129 files passed), production build PASS (existing bundle/crypto/browser and guarded CJS import.meta warnings), actual demo Firestore/Storage rules 22/22, actual signed-in Chromium 72/72 exit 0 and no external hosts, exact fixture calls 1/1/1. Compiled production root/health 200; four qualitative manuscript, package/export, synthesis/preview and numerical analysis/propose protected routes unauthenticated 401. Crosswalk 98 unique rows, 60 VERIFIED/38 PARTIAL. Git diff check PASS. R10b bounded local PASS, no production readiness or full original qualitative acceptance.

## Residual R10c — optional fixture-only local code candidates, separate coder comparison and full qualitative browser review (2026-12-24)
- Exact fetched parent `0022d15b8e407049654e2fc6f7a3926a528877b1` tree `7dedeb98b00edce96b97474f0db42e8ce32b524a`. TQ-VSC-048/-088, -016/-017/-021, -057/-059/-060, -090/-096. Registered dedicated server-only `qualitative-code-suggestion` contract and qualitative workflow prerequisite route; optional actual AiGateway path with explicit local-only provider allowlist, bounded exact synthetic Public approved question/corpus/codebook server receipt, max20 passages/8KiB input, raw-upload privacy declaration, strict output pairs existing passage/code IDs only, no arbitrary generated free text/new codes/quotations/themes/findings, one immutable claim/result, model/trace/ledger/receipt digest, zero-cost fixture. No approved actual local model available; production suggestion injection cannot be configured from HTTP/environment, returns Not Configured, no provider call. Actual programmatic test fixture uses local-provider ID and model/gateway privacy/budget/ledger; clearly labeled synthetic fixture not actual AI inference. Validate explicit owner decision per candidate, no auto-assign regardless acceptance. Failure leaves no accepted candidate; pending/unknown claim fails closed without retries. No nonpublic or researcher-deidentified data sent; manual workflow remains available. No real provider/fee/credentials.
- Separate actual distinct Reviewer membership and actor required; synthetic Public owner-approved current receipt only, one bounded exact passage/code comparison; role/self/cross-project checks and immutable result hash, source passage hash, reviewer UID and exact owner/reviewer code IDs. Reviewer may propose no code, agreement/disagreement, rationale; cannot edit coding or approve findings. Owner retrieves exact comparison digest and explicitly Retain coding or Revise separately; unresolved/revise fails closed in current reviewed coding and manuscript resolver. Result remains immutable; revision requires new receipt. Comparison and suggestion/disposition hashes enter exact qualitative manuscript binding, so changed late review context invalidates old draft; no auto-approval or statistical inference. Optional comparison not represented as independent peer review of manuscript.
- Corrective iterations: dedicated model contract + orchestrator route and test registry coverage; strict local-only fixture transport, explicit input/zero-cost model attribution, reject generated unknown IDs and unsupported scope. Reviewer UI bypasses local autosave requirement because it is read-only and server verifies persisted role and exact owner approval; owner must explicitly re-inspect comparison and dispose. Actual browser uses two distinct synthetic Auth identities, second project B owner with A separately granted fixture Reviewer role; actual comparison/disagreement and retained negative-case adjudication, exact manual code assignment independent of accepted model candidate. Full second qualitative source search plan/retrieval/import/evidence/claim verified by actual browser-authenticated fixture API chain, reviewed Introduction plus actual Methods/Findings/Discussion/Conclusion/Abstract UI, six ordered review-only files and hashes, no raw corpus/numeric output, earlier revoked package export 403, prior six-section quantitative and private file regressions retained. Actual Chromium 97/97 exit0, no external hosts; exact fixture model/retrieval/registry 2/2/2, localSuggestion1. Provider responses only fixtures, no actual model/retrieval/registry/official journal validation. No real participant/private data or external send.
- Original crosswalk remains 60/98 VERIFIED (61.2%) and 38 PARTIAL. Actual full six-section qualitative browser review-only is demonstrated but original TQ-VSC-048/-088 include actual model-suggested codes/themes, independent research/compliance/final-format readiness. The optional candidate interface is not a verified real local model or new interpreted theme generator; no final journal publication readiness. Next independent specialist/author identity, ethics/authorship and official outlet policy, final-format package and remaining provider/host acceptance. No migration/destructive data changes.
- Exact final local acceptance: focused 17/17 (governed qualitative suggestion/reviewer, agent contract and workflow route), lint/typecheck PASS, full Vitest 902 passed/22 emulator-only skipped (130 test files passed), actual separate Firestore/Storage rules 22/22, actual Chromium 97/97 exit0/no external hosts, exact fixture counters 2/2/2/1, production build PASS (existing bundle/crypto/browser and guarded CJS import.meta warnings), compiled root/health 200 plus five suggestion/comparison and two manuscript/package unauthorized routes 401. Original crosswalk 98 rows, 60 VERIFIED/38 partial. Git diff check PASS. R10c bounded local PASS, not production readiness or original full qualitative acceptance.

## Residual R11a — separate authenticated specialist-style review, owner response and genuine re-review (2026-12-24)
- Exact fetched parent `87c741111c0cc9c3c40a2bed077179a93972cd69` tree `c5daa3ae7b86ee3beae4c6ce0465c715131ee53c`. TQ-VSC-068/-069 and -016/-017/-021/-087/-088/-090/-096. Owner-only explicit Public-scoped assignment to existing distinct authenticated Reviewer membership, no invite or role expansion. Server independently resolves exact current separately Reviewed immutable canonical six-section package using full recursive source/claim/analysis/coding/section checks, SHA and package review digest. No raw corpus, CSV, original full-text or private owner review rationale exposed, no production confidential sharing. Additional missing Declarations & References, synthetic inputs, unverified official outlet, ethics/authorship and final readiness blockers remain explicit. Reviewer may load only exact current assignment scoped to own role and member identity; owner self-review/nonmember/wrong role, removed membership/changed sensitivity, superseded or stale package fail closed. Owner historical audit retained when reviewer removed; no access granted to former reviewer.
- Actual distinct human Reviewer category critique: Originality, Evidence, Methods, Analysis (statistics/qualitative as applicable), Limitations, Compliance, each exact selected section text SHA and evidence/provenance-link digest, Pass/Hold/Revise and bounded comment. No AI simulated peer review or verified specialist credential claim; structural Pass only. Originality and Compliance cannot falsely Pass because independent originality and official journal/ethics/authorship not established. Immutable review and explicit owner response to every unresolved category, no auto-closure/altered data. Another same-reviewer assignment needs prior critique/owner response and genuinely changed current separately Reviewed package (different manifest or manuscript SHA, not repackage same inputs). Review/response prior context shown, re-review separate immutable, unresolved statuses hold readiness. All package outputs remain review-only, publicationReady=false.
- Corrective iterations: initial actual browser ran prior full workflows but stopped on ambiguous Reviewer dropdown/consent checkbox locator; explicit accessible dropdown label repaired, exact rerun PASS. Tightened owner history retrieval on Reviewer removal while current scope fails, test Confidential classification and removed role denial. Actual two-user Chromium A distinct existing synthetic Reviewer, B Owner assigns accurate Public six-section package, Reviewer inspects and submits six exact critique categories, owner responds every unresolved, changed author-reported (not independently verified) outlet profile creates genuinely new package, same Reviewer explicit re-review remains Hold, old assignment and revoked current package reviewer access denied 403. Previous full quantitative/qualitative and private-file regression retained. Final browser 107 checks exit0, no external hosts, fixture calls model/retrieval/registry 2/2/2 and localSuggestion1. No actual credentials, specialist peer-review certification, scientific validation, external provider/official compliance or production deployment.
- Original crosswalk remains 60/98 VERIFIED (61.2%), 38 PARTIAL. TQ-VSC-068 actual six AI specialist agents/standard severity/confidence not implemented, human route does not pretend otherwise. TQ-VSC-069 severity aggregation and full issue-state Verified Resolved/Accepted Risk/Rejected Suggestion lifecycle still pending; reviewer response/re-review demonstrated with mandatory unresolved holds. R11b independent author/ethics/signoff, then actual final review-only file formats; no final submission or readiness.
- Exact final local acceptance: focused integrated literature/manuscript/specialist 57/57, lint/typecheck PASS, full Vitest 903 passed/22 emulator-only skipped (130 files passed), production build PASS (existing browser crypto/large bundle and guarded CJS import.meta warnings), actual separate Firestore/Storage rules 22/22, actual authenticated Chromium 107/107 exit0, zero external hosts and fixture provider 2/2/2/1. Compiled root/health 200, five specialist routes and export unauthenticated 401. Crosswalk 98 unique rows, 60 VERIFIED/38 PARTIAL. Git diff check PASS. R11a local bounded PASS; no original full AI-specialist acceptance or final readiness.

## Residual R11b — exact authenticated authorship declarations and own author attestation (2026-12-24)
- Exact fetched parent `1fa1f2fc3147e46b906bd7aad2ee147f43c65e4e`, tree `7f8769423259f926a2284882099559c2a5f2b128`. TQ-VSC-065/-066/-013/-021/-087/-088/-090. New server-only immutable current declaration register references exact Public non-demo canonical six-section separately Reviewed manuscript/package and owner review hashes via authoritative recursive resolver. Selected existing unique eligible members including owner, owner-reported names and contributions, separate formal author selection vs collaborator role, no Reviewer impersonation/invitation. Explicit state/rationale for Conflicts, Funding, Data availability, AI disclosure, Ethics and Consent; optional exact accessible selected section ID and SHA-256, no external or private official records accepted, no fabricated ethics/consent approval. Source status author-reported only; Unknown/Not applicable explicit. Each authenticated current listed author independently inspects exact Public package and records own decision/conflict statement/rationale and timestamp; no proxy identity payload, no auto signature or legal contract. Immutable per-actor attestation, duplicate guarded, separate own withdrawal with original digest and new version resets all current attestations; current membership, exact source section hash, stale/revoked/changed package and sensitivity fail closed. Review-only separate declaration JSON download; publicationReady=false and officialEthicsVerified=false even if all authors separately attest. No raw data, live model, external communication or journal submit.
- Corrective iterations: found legacy Owner/Corresponding Author proxy signoff and researcher-supplied ethics identifier could directly change state to Approved; now legacy transitions blocked both server endpoint and shared transition function, and new legacy audit claims blocked, historical digest/records remain readable. Historical ethics UI explicitly labels data researcher-reported/unverified. Updated earlier regression that had exercised now-inappropriate legacy ethics promotion; exact v2 integrity remains unchanged. Initial browser harness lacked third-party requests library; corrected to Python standard-library loopback Admin fixture membership update, only after existing outsider/private-denial tests. An unrelated test-edit Vite hot reload interrupted browser UI once; rerun exact frozen source. Owner project reopened at the current publication step without title in the dashboard header; test navigation repaired to stage 1 before reopening. No real users or production roles changed.
- Crosswalk 60/98 VERIFIED (61.2%), 38 PARTIAL remains unchanged. TQ-VSC-065 requires actual official ethics record applicability/waivers/conditional final export, TQ-VSC-066 complete affiliation/ORCID/formal corresponding role/CRediT and final signing gates. Current review-only own approval is not final manuscript sign-off, no claim of legal or scientific certification. R12 review-only actual document/reference/archive formats remain.
- Final exact local gate: focused integrated literature/declarations and transition tests 66/66, lint/typecheck PASS, full Vitest 903 passed/22 emulator-only skipped (130 files passed), actual separate demo Firestore/Storage rules 22/22, actual authenticated Chromium 110/110 exit0, actual distinct synthetic Owner and Co-author attest current same package independently, JSON download has two personally attributed reviews and still Hold, Co-author withdraws own and completeness returns false; owner-only route denied to Co-author; prior quantitative and qualitative review and private storage regressions retained. No external hosts, exact fixture counts model/retrieval/registry 2/2/2 and localSuggestion1. Production build PASS (existing browser/crypto/bundle and CJS guarded import.meta warning). Compiled local root and health 200, four declaration, specialist and package export routes unauthenticated 401. Crosswalk 98 unique rows, 60 VERIFIED/38 PARTIAL. Git diff check PASS. R11b bounded local PASS, no production/official ethics/author publication signoff.

## Residual R12 — genuine current review-only DOCX, BibTeX, LaTeX and ZIP (2026-12-24)
- Exact fetched parent `451f012c3418ab22d05609284ca89207103c5a0c`, tree `054170bd00844c57c955de494a2197a9445071f2`. TQ-VSC-074/-075/-078/-087/-088/-090. Server-owner-only exact immutable current separately Reviewed Public six-canonical-section package resolves recursive current sources, section heads, claim and quantitative/qualitative review receipts. Curated current declaration and individual personal-attestation/withdrawal status, reported contributions and public declaration statements, and exact scoped specialist category/disposition/unresolved references and response-presence only; private reviewer comments, owner response rationales, account email, raw corpus/CSV/full-text/replicates not exported. Missing and withdrawn scope explicit; no actual final approval/official ethics or outlet compliance. A second transaction after byte generation rechecks exact package and governed review snapshot. No client content accepted; no fake refs. DOI-bound exact server citations deduped; conflicting metadata for same DOI blocks. BibTeX references use stable hash-derived keys and explicit provenance mapping, no invented year/type/authors. Generic escaped XeLaTeX article structure uses fontspec with literal Markdown-derived headings/text and fixed commands, no user-supplied executable TeX. Actual DOCX via existing docx library, real OpenXML and text, no new external dependency. Native bounded stored ZIP CRC32/central directory/fixed safe names, no duplicates/unsafe paths or placeholder. Exact original Markdown and manifest hashes retained, governance JSON, DOCX, BibTeX, .tex and archive-manifest names/MIME/byte count/SHA; archive response separately hashed. UI checks selected decoded bytes and size before download, per invocation current snapshot. All labeled REVIEW ONLY and publicationReady=false.
- Corrective iterations: TypeScript narrowed curated withdrawal and reviewer records before export. Actual local BibTeX binary parser tested via local minimal test-only style; full TeX distribution has executable but no article.cls, fontspec.sty or plain.bst; structural escaping only, no PDF/render claim. Actual Chromium browser both current quantitative and qualitative ZIP downloads independently parsed with Python zipfile CRC/entry uniqueness, archive payload hashes/size, DOCX XML content/DOI, BibTeX parser and LaTeX structure; quantitative actual coauthor withdrawal explicit Hold, qualitative actual distinct reviewer unresolved Hold, no private critique or raw fixture input. Actual separate DOCX download and coauthor/outsider denial, revoked qualitative binary export 403. Exact synthetic browser 115/115 and no external hosts, fixture calls 2/2/2/1. Unit forged digest, corrupted stored manuscript, wrong role and revocation blocked; CRC known vector and path traversal/duplicate entry denied. No actual provider or private data.
- Original crosswalk remains 60 VERIFIED/38 PARTIAL (61.2%). TQ-VSC-074 previously verified now has actual governed full six-section structural .tex/.bib and actual BibTeX parser evidence; -075 remains partial because actual final gate, PDF/RIS/CSL, figures/tables/supplements/checklist and full export-job/version manifest still pending. -078 also partial for other advertised formats including truthful JATS and full validation; -087/-088 real publication workflow incomplete. No final submission/production acceptance.
- Exact final gate: integrated focused 58/58 including explicit persisted package tamper rejection, lint/typecheck PASS, full 904 passed/22 emulator-only skipped (130 files passed), actual separate demo Firestore/Storage rules 22/22, actual signed-in Chromium 115/115 exit0, zero external hosts, fixture counts 2/2/2/1; actual quantitative 7-entry ZIP ~89 KiB, qualitative 7-entry ZIP ~99 KiB and individual DOCX ~12 KiB, verified independently. Actual BibTeX executable parser PASS on both; full XeLaTeX unavailable (structural validation only). Production build PASS (known browser crypto/large bundle/guarded CJS import.meta warning); compiled root and health 200, new formats plus five prior protected routes unauthenticated 401. 98 original unique rows, 60 VERIFIED/38 PARTIAL. Git diff check PASS. R12 local scoped PASS, not final submissions or release.

## Residual R13a — governed paired Student-t and classical one-way ANOVA (2026-12-24)
- Exact fetched parent `83e5bba861a0d6e688eb1fe3707998d6890097f0`, tree `3278081e11fd0b1bc251aee358e3a3bd95c5efa3`. TQ-VSC-045/-084/-044/-017/-021/-087. Audit: common legacy registry has independent t, Mann–Whitney, paired t, Wilcoxon signed-rank, one-way ANOVA, Kruskal–Wallis and repeated-measures ANOVA; other legacy methods include paired/crossover and regression. Legacy/demo registry flags are not real governed execution proof: legacy independent and paired CI normal approximation (1.96), nonparametric approximations/ties and repeated measures sphericity limitations require independent method validation. Actual server gate previously only Welch exact v2 and bootstrap v1. R13a expands to four actual real governed methods, no fallback execution. Other plan choices clearly disabled in real owner GUI and rejected before proposal. Legacy registry/demo/test behaviors preserved rather than silently reinterpreting existing results; no alteration of prior receipt hashes or algorithms.
- Paired t version `paired-t-student-beta-v1`, exact two distinct numerical columns, 2–1000 complete wide matched rows, explicit first outcome minus second named measurement, no IDs/no missing or implicit column order. Each row one pair; owner must affirm same-unit matching, independent pairs, units and approximate normality of differences. Mean difference, variance/SD/SE, pair count, individual means, df/t, numerical two-sided p, 95% Student-t interval, signed Cohen dz. Constant differences/invalid numeric fail safely; no fabricated fallback or effect CI. Classical one-way ANOVA version `anova-f-beta-v1`, 3–12 groups at least two finite observations each, at most1000 rows, positive each within-group sample variance required, independent groups/normality/homoscedasticity researcher assessed (not claimed verified). Exact SS/MS, df, means/counts/variances, grand mean, F, regularized-beta upper-tail p, eta squared and unclipped omega squared (can be negative), no invented post-hoc or effect interval, no causal conclusion. Numerical underflow explicit. Existing 0.05 and complete-case no-missing rejection, 64 KiB CSV/1000 rows, immutable exact saved plan/data SHA/algorithm, actual local software, explicit approval, separate review, idempotent replay, revocation/stale/auth checks preserved. Exact Results wording can be derived only after separate current review with synthetic/observed caveat, correct paired direction/ANOVA omnibus. Methods labels second matched column, not group. No automatic manuscript approval or clinical use.
- Independent SciPy 1.17.0 reference script `python scripts/verify-statistical-reference-r13a.py` uses synthetic fixtures only. Paired: n=5, mean diff2.2, SD1.9235384061671346, SE0.8602325267042626, t2.5574480523640246, df4, p.06280761100070112, CI[-.18838838809997993,4.588388388099981], dz1.14372553880208. ANOVA: unequal n4/5/4, df2/10, F9.729253706889486, p.004507609728796469, SS between91.3576923076923/within46.95, eta².6605394883203558, omega².5731898538758011. Golden tests compare tolerances, reversed paired sign, null ANOVA/negative omega, invalid groups, missing, unequal paired vectors, degenerate variance and unauthorized/unsupported/revoked executions. Corrective browser native disabled option check uses actual DOM property; component editor collapsed by default now explicitly opened in its test. Actual owner browser paired/ANOVA saved plan, CSV upload, method-specific explicit approval, exact numeric result JSON and separate review, correct Methods and Results wording lineage, coauthor denial and unsupported plan disabled; earlier full quantitative/qualitative, archive and private-file regressions preserved.
- Original crosswalk 60/98 VERIFIED (61.2%), 38 PARTIAL. TQ-VSC-045/-084 remain partial because actual nonparametric, valid repeated-measures, regression and full original enabled-plugin goldens (all estimates/SE/CI/effects/counts/missingness) not completed. Next R13b Mann–Whitney/Wilcoxon/Kruskal–Wallis, bounded properly governed repeated measures where scientifically valid; no simulated fallback. No live provider, actual sensitive data, deployment, publication or real clinical decision.
- Exact final local gate: focused governed numerical, routes and UI 32/32, lint/typecheck PASS, full Vitest 910 passed/22 emulator-only skipped (130 files passed), actual separate demo Firestore/Storage rules 22/22, real signed-in Chromium 123/123 with actual additional two method workflows, no external hosts, exact prior fixture counts 2/2/2/1, output JSON numerically checked with SciPy expected values. Production build PASS (existing crypto/bundle and guarded CJS import.meta warnings), compiled root/health 200 and six statistical/Methods routes unauthorized 401. Crosswalk 98 unique rows, 60 VERIFIED/38 PARTIAL. Git diff check PASS. R13a local scoped PASS, not full statistical plugin acceptance or publication.

## Residual R13b — governed Mann–Whitney, Wilcoxon signed-rank and Kruskal–Wallis (2026-12-24)
- Exact fetched parent `e7be4500b86aa4ab3dc1127674dc586b541cfa52`, tree `735b9b008dd9545e56c4dbc1166e30c865580f7e`. TQ-VSC-045/-084/-044/-017/-021/-087. Added three actual owner-governed methods, seven real methods total including prior Welch/bootstrap/paired t/ANOVA. Exact saved CSV/plan immutable hashes, explicit approval, data origin, deterministic version/software, separate result review and current verified wording/Methods lineage; unsupported method explicitly fails, no fallback to Welch. Old algorithm versions and exact hashes preserved. No identifiers or missing rows; max64 KiB/1000 bounded finite records. Real owner UI supports method-specific mapping/assumptions; repeated measures/crossover/regression etc remain disabled. Numerical outcomes only synthetic test fixtures, no external or sensitive data.
- `mann-whitney-conditional-rank-v1`: directional U1 first sorted group relative to second; two independent groups of at least two, exact equality ties, averaged ranks stored as doubled integers. Total N≤30 exact conditional label subset count via deterministic DP, inclusive two-sided doubled smaller tail including tied permutations (not SciPy untied method on ties); total N>30 tie-corrected variance/continuity normal approximation using numerical upper gamma; no random seed/fallback. Signed rank-biserial 2U1/(n1*n2)−1 and probability of superiority U1/(n1*n2) with half ties. Completely tied rank variance fails. `wilcoxon-conditional-signed-rank-v1`: exact matched wide numeric rows, first minus second, exact zero differences omitted under Wilcox convention, at least two nonzero pairs, tied absolute midranks; exact conditional sign-subset count when effective nonzero N≤30, else normal approximation with tie-adjusted variance and continuity correction. W=min(R+,R−), signed matched rank-biserial, positive/negative sums and zero/tie counts. Same-unit pairing/independent pairs/symmetric differences researcher-assessed, not inferred. No implicit rounding, no random permutations, no effect-size CI, no causal claim; numerical p underflow explicit. `kruskal-wallis-tie-gamma-v1`: 3–12 independent groups with at least five observations each, tie-corrected H and chi-square upper gamma probability, df, counts and mean/sum ranks, unclipped exact formula rank adjusted (H−k+1)/(N−k), may be negative. All tied/too-small invalid; no post-hoc/specific median conclusion or effect CI. No false assumptions certification.
- Independent local SciPy 1.17.0 script `python scripts/verify-statistical-reference-r13b.py` reference values: MW untied U1=3 p=.4, tied conditional U1=4 p=.2857142857142857, reversed U1=12 signed +.5, asymptotic U1=98 p=.016225229992255643, exact N30 p1.28934500757877e−8, asymptotic N31 p2.316463851638489e−6. Wilcoxon untied W6 p.8125, zero/tied W5 p.6875 with signed rank-biserial1/3, reverse signs, asymptotic W306 p.8890150073210608; exact N30 p.8871948085725307 vs N31 p.8831524731134037. Kruskal tied H9.641081081081081 p.008062427891900086 adjusted effect.6367567567567568, untied H9.5 p.008651695203120634 and effect.625. Golden tests check exact/asymptotic thresholds, counts, rank effect, missingness, zero/degenerate data, wrong role, unsupported, review and revocation. Corrective initial wording test detected method name missing from literal Mann–Whitney text; added specific method name, rerun PASS. Actual browser saved fixture plan/CSV, explicit method assumptions, numeric JSON and separate review on all three new methods, exact Methods matched vs grouped provenance and literal Result wording, coauthor denied. Prior archive, qualitative, independent-review and private file workflows preserved.
- Original TQ-VSC-045/-084 remain PARTIAL pending scientifically valid governed repeated-measures design/sphericity and all enabled legacy plugin golden/reference acceptance; no original status uplift (60/98 VERIFIED, 38 PARTIAL). R13b2 next with explicit matching and sphericity, followed by bounded regression. No external calls, deployment, production acceptance or journal submission.
- Exact final local gate: focused governed numerical/routes/UI39/39, lint/typecheck PASS, full Vitest 917 passed/22 emulator-only skipped (130 files passed), actual separate demo Firestore/Storage rules22/22, actual authenticated Chromium135/135 exit0, zero external hosts, exact prior fixture counts2/2/2/1. All three additional real owner statistical workflows numerically verified against independent SciPy reference, separate review and current Methods/Results lineage; prior six-section quantitative/qualitative and archive regressions retained. Production build PASS (existing browser crypto/bundle and guarded CJS import.meta warnings), compiled root/health200 six protected routes401. 98 unique crosswalk rows, 60 VERIFIED/38 PARTIAL. Git diff check PASS. R13b bounded local PASS, not full original comparison/repeated-measures or production acceptance.

## Residual R13b2 — governed one-factor repeated-measures ANOVA Greenhouse–Geisser; TQ-VSC-045 closed (2026-12-24)
- Exact fetched parent `fef611a56529e7bbe05c3553de3c027d9a157691`, tree `fa90fcfb416bfd22a68e1a3127555ef13fba2ffb`. TQ-VSC-045/-084/-044/-017/-021/-087. Added actual governed repeated-measures method `repeated-measures-gg-helmert-v1`, 3–12 explicit ordered distinct numeric conditions via first outcome + 2–11 additional columns, exactly named CSV, k+1–1000 complete matched subject rows, finite bounded numbers (64 KiB cap), no identifiers, no missingness or arbitrary design inference. Explicit owner approval correct same-subject mapping, independent subjects, actual units and residual/contrast normality assumptions; not independently verified. Balanced one-factor within-subject omnibus F, condition/subject/residual/total SS, mean squares and uncorrected df, direct residual SSE/decomposition check, full-rank sample covariance from orthonormal Helmert within-subject difference-first contrasts, positive Cholesky pivots threshold max diagonal×1e−10. Rank-deficient/near-singular/zero residual design fails closed, no repair/fallback. Greenhouse–Geisser epsilon trace(C)^2/((k−1) trace(C²)); corrected fractional df and F numerical incomplete-beta upper tail always used, no uncorrected inferential p, no sphericity certification or Mauchly claim. Partial eta squared defined SS_condition/(SS_condition+SS_error); no post-hoc, effect CI or causal inference. Corrected approximate p and underflow explicit. Exact data/plan hashes, version, software, approval and replay, separate review, stale/reorder/revocation and unauthorized denial. Literal Results and Methods wording all ordered conditions, same-unit complete rows, GG correction and not independently verified sphericity, no raw input, no auto manuscript approval. Existing methods/receipts and historical version hashes unchanged.
- Independent SciPy 1.17.0/NumPy reference `python scripts/verify-statistical-reference-r13b2.py` uses independent `scipy.linalg.helmert`, covariance eigenvalues and `scipy.stats.f.sf`, not application calculation; statsmodels/R not installed. Three-condition n7, F46.439306358381494, epsilon.751135650646254, corrected df1.502271301292508/9.013627807755048, p3.2222470005770324e−5, partial eta².8855820105820106; four-condition n8, epsilon.44122464306544257, F71.16170212765958, corrected df1.3236739291963278/9.265717504374294, p6.117150971342823e−6, partial eta².9104420731707317. Spherical/null balanced reference epsilon1 with F5/p.03125/effect.5 and F0/p1/effect0; permutation of condition order invariant, 12-condition n13 bound epsilon.5950970473511541, F634.0062695924769, p1.7354023364398e−65 relative tolerance, large fractional F tail independently verified. Negative/rank/near-singular/zero residual/missing/duplicate/too-few/malformed cases fail. Corrective real browser exposed Firestore direct nested-array rejection for covariance; change to ordered array of row maps with exact numeric values, no mathematical change. Re-executed final actual authenticated browser exact covariance, corrected statistics, separate review, literal Methods/Results lineage and coauthor outsider denial, prior six-section quantitative/qualitative/archives/private file regressions preserved. No real provider, clinical/participant data, production release or publication.
- Original TQ-VSC-045 is now VERIFIED at its bounded local acceptance (all seven specified comparison methods independently numerical-golden and actual governed browser-tested, including scientifically transparent corrected repeated measures; earlier Welch/bootstrap, paired t/ANOVA and rank methods unchanged). TQ-VSC-084 remains PARTIAL for other legacy enabled crossover/regression and complete every-plugin validation; broader production/readiness still blocked. Current crosswalk 61/98 VERIFIED, 37 PARTIAL (62.2%), one genuine original objective uplift; previous counts historical. Next R13c governed regression.
- Exact final local gate: focused numerical/routes/UI46/46, lint/typecheck PASS, full Vitest 924 passed/22 emulator-only skipped (130 files passed), actual separate demo Firestore/Storage rules22/22, actual signed-in Chromium139/139 exit0 including corrected persisted row covariance, no external hosts and exact fixture2/2/2/1. Production build PASS (existing bundle/crypto/guarded CJS import.meta warning), compiled root and health200, six statistical and Methods routes unauthorized401, 98 original unique rows 61 VERIFIED/37 PARTIAL (62.2%). Git diff check PASS. R13b2 bounded local PASS and original 045 local golden-comparison acceptance VERIFIED; no independent scientific validation or production/publication release.

## Residual R13c1 — bounded simple intercept OLS (2026-12-24)
- Exact baseline remote 2b3c7fd79f62b4fe95fb71d94cfc86c6d2f85bf6 / tree a59d0ba6363ffff18219a053a98ecf66496043bc. Original TQ-VSC-046 and 084 remain PARTIAL. Existing legacy registry defines linear/logistic Enabled, count/negative binomial/Kaplan–Meier/Cox Planned and sensitivity/specificity/ROC/AUC Unavailable. Governed path now implements only rigorously supported simple numeric-predictor OLS; binary logistic next R13c2, multivariable legacy and remaining goldens explicitly not accepted here. No new external providers, deployment, publication or scientific validation.
- Main corrective prompt: use centered orthogonal intercept OLS with exact two-column complete numeric input and immutable dataset/plan/algorithm receipt, 4–1000 rows, 64 KiB, finite bounded values, fail for constant/unresolved variation, perfect/near-perfect fit. Coefficient estimate, SE, Student-t probability and 95% interval, residual df/SD/SSE/SST and (adjusted) in-sample R²; no assumption certification, automatic causal/generalization, multivariable or predictive claim. Input approval, deterministic replay, separate review, exact literal Methods/Results provenance; no changed historical receipts or migration. New script independent SciPy linregress and NumPy least squares: slope1.8214285714285714, p0.00011154473548546526, 95% interval[1.3211060572260465,2.3217510856310963], R²0.929703324198737.
- Corrective iteration: lint caught union narrowing from new predictor metadata; guarded conditionColumns property explicitly, exact final lint PASS. Full runtime browser tested actual owner signed-in file proposal, approval, execution/download, independent numerical comparison, separate review, exact Methods/Results wording and coauthor denial. Test-only fixture; no real data. Changed governedStatistics, governedAnalysisRoutes, governedMethodsRoutes, GovernedAnalysisView, tests, local browser fixtures, reference script and operations/crosswalk docs.
- Final exact gate: focused 49/49, full Vitest 927 passed/22 emulator-only skipped (130 files passed), actual demo Firestore/Storage rules22/22, actual authenticated Chromium143/143 exit0, zero external hosts and exact fixture model/retrieval/registry/localSuggestion=2/2/2/1. Typecheck and production build PASS (existing bundle/guarded CJS warning), compiled root/health200 and six protected statistical/Methods routes401. Git diff check PASS. 98 original rows, 61 VERIFIED, 37 PARTIAL. R13c1 bounded local PASS; 046/084 original acceptance still incomplete.

## Residual R13c2 — governed binary logistic; original TQ-VSC-046 local acceptance closed (2026-12-24)
- Exact baseline remote 172c4110bdaf531cca2a93e43c71a1e00fc392c7 / tree 89560f02e246cf79f7a27787dae55467d27e84b3. Main corrective prompt: bounded one numeric predictor/intercept binary 0/1 unpenalized Bernoulli MLE, 8–1000 complete rows and >=3/class, 64 KiB, centered/scaled stable score and softplus likelihood, strict complete/quasi separation from class ranges, rank/positive information guard, backtracking and explicit bounded convergence. No clipping, penalty, fallback, sensitivity/casual or clinical prediction. Exact current reviewed receipt and truthful Methods/Results, no new migration or historical receipt changes.
- Independent synthetic SciPy score root/NumPy Hessian, slope .4332014766600124, intercept -1.5162051683100435, slope SE .3748657065529388, two-sided p .2478375309823757, OR1.5421869040684044, asymptotic Wald interval[-.3015218072229082,1.167924760542933]. Tests reverse class direction, shifted predictor, null slope, malformed/constant/missing/complete/quasi-separation. No automated assumption certification or independent scientific replication.
- Legacy code audit found unsafe silent row drops and false independently reproduced labeling. Corrected enabled simple linear/logistic preview to same validated bounded numerical routines, require whole approved preview/count and anonymized explicit numeric values, no override/missing/multivariable. Remove multiple-linear alias, preserve old simple aliases, distinct multiple linear/logistic Planned. Count, KM/Cox Planned and diagnostic sensitivity/specificity/ROC/AUC Unavailable with no executor; original 046 explicitly allows this. Legacy preview no independent-reproduction claim and governed production workflow separate. Broader 084 still partial for other enabled method families.
- Corrective iterations: typecheck initially required formatted p output on legacy wrapper, fixed; prior separated fixture six rows triggered valid minimum bound rather than separation, expanded to eight to verify specific failure. Actual browser owner approved binary logistic receipt executed/downloaded verified OR, recorded distinct review and exact Methods/Results wording; cross-user denial. Final gate 65/65 focused, 931 passed/22 emulator-only skipped full Vitest (130 files), actual demo Firestore/Storage rules22/22, actual authenticated Chromium147/147 exit0 zero external hosts exact fixture2/2/2/1. Final lint/build PASS (existing guarded CJS warning), compiled root/health200 and six protected routes401; independent reference script PASS. Crosswalk 98 unique rows 62 VERIFIED/36 PARTIAL (63.3%). TQ-VSC-046 original bounded local architecture VERIFIED, not production or scientific readiness. No live provider, real data, payment, external submission or deployment.

## Residual R13d1 — original TQ-VSC-084 enabled-method golden audit, seven common preview alignments (2026-12-24)
- Exact baseline remote 493d5f2d8ea5ebb9da8313c23fed9fd33f45a7bd / tree f4c70d85c0300638dff9482c092cc03989c07220. Actual registry audit 14 enabled methods: independent-t/Mann–Whitney/paired t/Wilcoxon/one-way ANOVA/Kruskal–Wallis/repeated-measures, simple linear/binary logistic, fixed-effect-meta-analysis, ml-binary-holdout-evaluation, engineering-error-analysis, cronbach-alpha and paired-crossover-comparison. Seeded bootstrap is governed-only additional method, not registry. Four specialized data shapes are paired estimate/SE studies, labelled truth/probability/split/ID holdout, reference/predicted numeric, and matched respondent item columns. Crossover legacy wide/long paired and period/sequence diagnostics requires specific audit. TQ084 remains PARTIAL pending those five; no change to original 62 VERIFIED/36 PARTIAL.
- Main corrective prompt: previous common preview used normal 1.96 CI, reversed paired contrast, approximate ranks, clipped rank effects and uncorrected sphericity inference; silently dropped invalid rows and marked self-run independently reproduced. Replace with the same independently validated governed deterministic functions/version references for seven methods; complete anonymized rows max1000 only, no override or dropped values. New signed direction is first minus second, exact conditional rank where supported, Student-t interval, GG always corrected. Existing saved output state unmodified, new explicit version and limitations. Included approximate Hedges g formula clearly labelled, previous original golden tests retained with current semantically explicit expectations. Registry code capability correctly false (version identifier not executable snippet).
- UI path audit: DataLab mounted only for demos; old /api/analysis/execute is authenticated409 for real runs, but demo formerly POSTed raw preview and fell back after denial. Removed that network attempt, enforce demo local path, render exact recorded generic result fields instead of zero paired counts or false independent reproduction badge, distinguish code/version record, planned/unavailable visibly disabled. Actual React tests prove no request, correct schema/no unsupported fields and real/disabled denial. First focused test caught alert instead of inline error; fixed and verified.
- Final gate: 50/50 focused; 934/934 unit (131 files, 22 emulator-only skipped); actual demo Firestore/Storage rules22/22; actual authenticated Chromium147/147 no external hosts, exact fixture calls2/2/2/1. Lint/build PASS (existing guarded CJS warning), compiled root/health200 and six current + old endpoint401. Git diff check PASS; 98 unique crosswalk rows, 62 VERIFIED/36 PARTIAL (63.3%). Bounded R13d1 PASS only; next exact specialized four and crossover audit/reference, then reassess TQ084. No live sensitive records, providers, payment, deployment, or publication.

## Residual R13d2 — original TQ-VSC-084 four specialized previews independently verified (2026-12-24)
- Exact baseline remote 18a6510d02064c15f8971ac46f3d9319a2fae7bc / tree 8bd9e4173955e8e7347288e99f19835d37e0f230. Four existing enabled specialized methods retained: fixed-effect common-effect inverse-variance synthesis, binary holdout, generic scalar reference/prediction error, Cronbach alpha. Corrected silent invalid row drop, rounded tiny probabilities, invented independent reproduction and truncated dataset contract; whole anonymized exact mapped inputs max1000 rows, alpha .05, bounded numeric, no override. New specialized-bounded-v2, old outputs untouched, demo-only; actual saved-project path remains blocked for these methods. Ten broader specialized methods remain Planned/Unavailable without executors.
- Independent SciPy/NumPy reference script: meta estimate .1888888888888889, SE .06666666666666668, p .004606532263391774, 95% interval [.05822462325288527,.3195531545248925], Cochran Q3.2222222222222223 p .19966564006790188; binary holdout accuracy .75/precision2/3, Brier .1425, logloss .4389051056530454, ECE .325; generic scalar error bias .03333333333333336, MAE .16666666666666666, RMSE .1732050807568877, exact Student-t bias interval[-.48378116792089293,.5504478345875596]; alpha .9827586206896551. No actual data. Full method tests include duplicate/missing/malformed/truncated, all split IDs unique trimmed with no cross-role leakage, strictly numeric 0/1 and probability, undefined precision null, incorrect deterministic probability endpoint infinite loss null/status, no clipping, correct endpoint zero, zero variance/range undefined inference, negative alpha preserved and constants/duplicate items rejected.
- Corrective iteration: exact zero log loss initially signed negative zero; normalized mathematically nonnegative zero; registry wrapper catches numerical failure safely. Actual React specialized preview exact numeric fields, no invented paired counts/independent reproduction, no network. Other governed production paths unaffected.
- Final gate: 14/14 focused specialized/UI/coverage; full938 passed/22 emulator-only skipped (131 files), actual demo Firestore/Storage rules22/22, actual authenticated Chromium147/147 exit0 zero external hosts, fixture exact2/2/2/1. Lint/build PASS (existing guarded CJS warning), compiled root/health200 and seven protected old/current401, independent script PASS, git diff check PASS, 98 rows 62 VERIFIED/36 PARTIAL (63.3%). TQ084 remains PARTIAL only pending enabled paired/crossover audit and exact exhaustive enabled registry test; other 13 registry methods verified bounded local/preview numeric contract, governed-only bootstrap previously verified. No live provider/data, clinical or protected-domain prediction, payment, deployment or journal submission.

## Residual R13d3 — original TQ-VSC-084 complete exhaustive local statistical golden coverage (2026-12-24)
- Exact baseline remote e02d9d375b3d41520b9c369c1e8fb7e1d39d3be8 / tree 14bd979fbcaadc89e5488f3671cecf13f6672f35. Audit found legacy crossover engine literal hardcoded period .72/sequence .63/carryover .61 probability, inferred row order, mishandled zero, silent missing drops, synthetic approval via positional call, mislabelled normality and approximate interval, self-independent reproduction, raw observations in pseudo code and fake box plot. Removed new fabricated outputs, historical result preserved unchanged but quarantined explicitly unverified/read-only, no mutation or promotion/no new chart.
- Main corrective scope: current paired-crossover-bounded-v3 preview supports exact named two ordered wide measurements and explicit/default literal ID, or exact long outcome/condition/ID with deterministic sorted two condition labels. Wide or long matched B−A using real Student-t t/p/CI, signed Cohen dz, Wilcoxon rank probability and signed effect, strict complete finite data, no auto pairing/order inference or row loss; complete numeric strings allowed only strict decimal/exponent CSV grammar. No outlier deletion/normality/carryover claim or invented effect CI. Explicit AB/BA 2-period long mapping of condition/ID/period/sequence, literal A/B, numeric 1/2, two complete independent subjects per sequence min, matching order and same-unit sequence, Welch treatment contrast half difference and period contrast half sum of mean sequence period2−1 changes under no differential carryover assumption (not tested); unadjusted exploratory probabilities/intervals, no separate carryover or sequence inference. No fabricated data, clinical or causal conclusion. Exact whole anonymized rows <=1000; no positional approval fabrication. Legacy demo only, real route remains blocked for crossover.
- Independent SciPy synthetic reference: matched difference 2.2, t2.5574480523640246 p .06280761100070112, CI[-.18838838809997993,4.588388388099981], Wilcoxon p .125; AB/BA B−A 4.25, t7.602631123499284, p .00044188614996114214, CI[2.844434493782157,5.655565506217843], period2−1 2.75, p .003564842307046844. Independent Python unsigned Mulberry32 bootstrap seed12345 100 draws reference replicate mean -2.8433333333333333, SD .7018574042760747, percentile[-4.175,-1.6666666666666667]. Test exact 14 enabled registry IDs each has actual executable synthetic golden and truncated dataset rejection, detailed prior per-method estimates/SE/CI/effect/missing/edge validation, every disabled method no executor, separate governed-only bootstrap. Actual React demo AB/BA genuine results/no network and historical read-only denial.
- Corrective iterations: old tests asserted constant-difference success, silent missing drop, fabricated independent reproduction and nonexistent diagnostics; replace with correct failures/actual values, nondegenerate fixtures, no fake figures; typecheck union packageVersions required explicit narrowing; fix exact ID mapping; after initial full956/147 success, add historical quarantine and rerun all final checks. No migrations, saved records preserved.
- Final gate exact tree: focused64/64, full Vitest957 passed/22 emulator-only skipped (131 test files), actual isolated demo Firestore/Storage rules22/22, signed-in Chromium147/147 no external hosts, exact fixture calls2/2/2/1. Final lint/build PASS (existing guarded CJS warning), compiled root/health200 and seven protected routes401 incl legacy. Git diff check PASS. Original 084 VERIFIED on local known-fixture objective only. 98 unique original rows, 63 VERIFIED/35 PARTIAL (64.3%). No real data, external provider/model/payment, clinical/protected-domain application, deployment or submission.

## Residual R14a1 — governed systematic title/metadata screening, original TQ-VSC-089 partial (2026-12-24)
- Exact baseline remote 559625dd8c8aea6fcda6aac3f175fc4a91dbdd13 / tree 71be75a1cc434375e04fa0fa486b18ed0e59e69a. Original 089 demands mounted question→provider fixtures→dedupe→screening→inclusion→full-text/evidence→contradiction/synthesis/gap→literature manuscript/citation audit/reporting/export without forcing empirical dataset. Existing fixture-only E2E is not live integrated proof. This checkpoint implements first title/metadata stage only, leaving exact full-text and synthesis steps next. Original 63 VERIFIED/35 PARTIAL unchanged.
- Server-only read resolver derives immutable current approved Public search-plan and completed retrieval snapshot, exact proposal/operation/result/question hashes and normalized provider metadata/errors. No new external calls, no source verification or import inferred. 1–4 current exact same-question retrievals, <=100 returned records, stable DOI/PMID/PMCID/arXiv/provider-record dedup, conflicting identifiers fail, metadata variants preserved. Distinct current assigned Reviewer, explicit owner public review authorization and criteria, immutable exact cohort/head, independent blinded decisions, explicit criterion/reason for every record, both-reviewer consensus and owner discrepancy/uncertainty resolution. No active data if retrieval/query approval/reviewer role revoked; historical receipt preserved, new revision references current head. Counts distinguish normalized returned records, duplicates, unique candidate metadata, both independent screenings, final title-stage exclusions and eligible for later full-text. Full-text/includedStudies null, failed provider coverage explicitly incomplete. No actual raw text, invented inclusion or publication approval.
- Mounted new GovernedSystematicReviewView in real systematic Literature step replaces mutable legacy screening, role/authorization and independent visibility controls. Real isolated third systematic project fixture uses existing two distinct emulator users owner and Reviewer, Crossref/OpenAlex synthetic returned4 dedup3, both UI decisions, one disagreement owner resolution, final title excluded1 eligible2 and no fulltext assessed; reviewer cannot resolve and revoked search blocks access. Corrective iterations: initial fixture key too short; fix, 60/60 focused. TypeScript key prop corrected with keyed wrapper. First actual browser owner passed, read-only Reviewer autosave not Saved concealed controls; corrected UI to allow Reviewer server-validated durable reads/actions instead of owner save constraint; no backend authorization weakened. Full rerun passed.
- Final exact gate: focused60/60, full959 passed/22 emulator-only skipped (132 files), actual demo rules22/22, real authenticated Chromium160/160 zero external hosts and exact model/retrieval/registry/local fixture calls3/4/2/1, lint/build PASS (existing guarded CJS warning), compiled root/health200 and all six new unauthenticated endpoints401. Git diff check PASS, 98 original unique rows 63 VERIFIED/35 PARTIAL. R14a1 bounded local PASS, TQ089 PARTIAL; next R14a2 full-text independent review with exact imported record/document provenance, source/evidence gating and final counts; R14b synthesis/gap/contradiction, reporting and review-only manuscript/export. No live data/provider/payment, new actual accounts, deployment or publication.


#### R14a2 — exact full-text report screening, original TQ-VSC-089 (PARTIAL)
- Baseline remote 0047823c4cc0dee889b6e03f2bd055e784698a43. Implemented immutable full-text stage linked to the exact finalized title resolution digest, with one explicit disposition per title-eligible candidate. A retrieved item binds exact current owner import receipt, original provider record digest and immutable indexed document version/SHA; no title-only or unrelated document can enter screening. Unretrieved item requires explicit reason and cannot be assessed as excluded or included. Both roles separately attest lawful access to the exact version and independently screen; decisions are blinded until both recorded. Reviewer receives only metadata, document identity/version/hash/chunk count, not the document bytes or passages. Resolution explicitly records owner judgement over disagreements, with exact digest replay and stale/revoked cohort rejection. Included report count is not study count, and title/full-text review never implies registry verification/evidence approval.
- Corrective iteration: real browser tests preserve owner/reviewer stage transitions after source import refresh; focused route tests cover wrong-candidate document rejection, reviewer prepare/resolve denial, missing/forged decision, no raw document disclosure and revocation. Browser actual two-user systematic reviewer has one report available (reviewed disagreement then included) and one unavailable; no fabricated study grouping. Distinct title-excluded report remains separate. Browser 167/167 checks, external hosts blocked/none, fixture calls model3/retrieval4/registry2/localSuggestion1, no real provider. Focused 61/61, full local 960/960 (132 files, 22 rules-only skipped), lint passed. Separate actual Firestore/Storage emulator rules 22/22; production bundle build passed; compiled root and health both HTTP200 and all three new routes denied unauthenticated HTTP401. Git diff check passed.
- Remaining R14b: require current full-text inclusion for systematic evidence approval and downstream claims; authoritative source registry before evidence, evidence extraction/contradiction/gap/synthesis, systematic-only manuscript and reporting checklist plus review-only package. No empirical dataset forced, no external submission. Original089 remains PARTIAL; original crosswalk 63 verified / 35 partial.


#### R14b1 — systematic inclusion-to-evidence and claim governance, original TQ-VSC-089 (PARTIAL)
- Baseline remote 972e4963de4259f88e8abccccd40a84959c14db9. Owner-only extraction, passage review and approval require current independently resolved included report, exact import and indexed document version/hash, current approved authoritative Crossref identity and registry freshness. Systematic passage review/approval receives its own immutable proof (review ID, candidate ID, stage digest, resolution digest, document SHA). New cohort requires fresh evidence review; claim bindings and existing draft revalidation independently recheck exact current proof, preventing title-only/excluded/unavailable/stale or unrelated documents, and preventing legacy proofless evidence from entering systematic claims. Non-systematic flows remain compatible. No actual external registry/model calls: fixture only. Existing exact researcher relationship labels and separate approval detect reported contradiction and unsupported coverage, not independent scientific inference.
- Added bounded owner inspection of included-report registry/evidence/direct-support claim coverage, with honest held/missing counts; workflow gaps are not scientific-literature gaps. Real systematic steps 5/6 display evidence pathway instead of empirical dataset upload and numerical analysis API holds systematic projects. Generic empirical Methods/Results widgets hidden for systematic projects until separate review-specific manuscript route.
- Corrective iteration: moved query owner check ahead of document lookup; old unit expectation for cross-project hidden record updated to stronger UNAUTHORIZED_SCOPE (same HTTP403), reviewer denied. Added actual local test with exact synthetic registry, before/after inclusion and source approval, alternate indexed version denial, revoked cohort claim hold/replay denial, contradiction approval denial, coverage gap then verified passage/direct claim. Real authenticated browser 184/184, exact fixture calls model3/retrieval4/registry3/localSuggestion1, blocked external hosts none; owner coverage dashboard, reviewer denied, no forced empirical UI. Focused61/61 and full960/960 (132 files, 22 emulator-only skipped); lint passed. Actual Firestore/Storage rules 22/22; production build passed; compiled root/health HTTP200 and coverage/query/evidence approval/claim endpoints unauthenticated HTTP401; git diff check passed.
- Remaining R14b2: systematic Methods/Findings and downstream reviewed Discussion/Conclusion/Abstract, evidence-linked bounded synthesis and researcher-assessed scientific gap/limitations, structured PRISMA reporting checklist and exact citations/export, full systematic review-only package without empirical dataset. Original089 stays PARTIAL; 63 verified/35 partial of 98.


#### R14b2a — governed systematic Methods and Findings, original TQ-VSC-089 (PARTIAL)
- Baseline remote 7728c32372ac21b20e0d584190f4d432eff79810. Exact current approved Public question/retrieval plan and search execution syntax, filters, dates/provider status, criteria and independently finalized title/full-text cohort resolve server-side, immutable Methods and Findings draft heads. Methods describes actual bounded search/dedup/independent screen and explicitly researcher-attested lawful full-text review. Findings reports exact normalized records, duplicates, title exclusions, reports sought/not retrieved/assessed/full-text excluded/included and disagreements/criteria. Unique studies unknown; no invented PRISMA completeness. Selected exact Results-section approved claims must retain current included report, source registry, passage and claim approval, conflicting/unsupported claims held. Exact DOI and safe report/document/chunk hashes retained without raw full text or reviewer rationale; selection gaps and limitations separate from scientific claims. Owner explicitly confirms preview and limitations, then separate immutable review action. Stale/cohort-revoked/current source/claim invalidation holds; previous heads preserved. No empirical dataset or pooled meta-analysis.
- Corrective loops: added systematic Methods/Results draft family to shared head validator after focused integrity failure; corrected TypeScript test response union. Actual first UAT caught stale React revision after direct fixture API mutation (HTTP409 correctly held), corrected UI to use authoritative preview/create/inspect version/revision; second UAT caught fixture reload reopening default demo, corrected actual authenticated project re-selection. Third full actual Chromium passed 193/193, no external hosts, exact fixture calls model3/retrieval4/registry3/localSuggestion1, actual owner UI both reviewed sections, outsider/reviewer denied and search revocation holds previously reviewed Results. Final focused61/61, full960/960 (132 files, 22 rules-only tests skipped), lint passed; actual Firestore/Storage emulator rules 22/22, production build passed, compiled root/health HTTP200 and four new manuscript routes unauthenticated HTTP401, git diff check passed.
- Remaining R14b2b: integrate Methods/Findings into current six-section synthesis, author-reviewed scientific gap/limitations, PRISMA reporting checklist and citation audit, actual review-only package export and specialist review. No automatic external submission or publication readiness. Original089 still PARTIAL; 63 verified/35 partial of 98.


#### R14b2b — systematic downstream synthesis, author gap and reporting, original TQ-VSC-089 (PARTIAL)
- Baseline remote 054764d4d2beaad3b7210e3efe40fe3cb45aca6a. Existing evidence-grounded Introduction and systematic Methods/Findings now feed exact separately reviewed Discussion, Conclusion and Abstract. Methods/Findings must share current exact cohort/stage/resolution binding, Results excerpts must be actual approved citation-linked findings. Immutable owner gap receipt requires an explicitly human-approved, current source-scoped Discussion limitation claim (up to four) or an explicit no established gap; unsupported/unbounded novelty or absence claims held. Gap revision or source/cohort revocation recursively invalidates downstream. Discussion includes exact qualified author gap wording and section-scoped bibliography, no invented scientific inference; Conclusion/Abstract inherit current exact transitive reviewed sources and limitations, not new findings. Existing non-systematic draft paths preserve behavior.
- Mounted owner gap and reporting panel: local PRISMA-inspired status checklist with exact report-level counts, explicit unknown unique study grouping, risk-of-bias, certainty, official registration and compliance, plus section-scoped exact current DOI/registry citation audit. Not independent peer review, official PRISMA certification, or publication readiness. Owner-only route rejects reviewer; draft review actions remain distinct owner actions.
- Focused 61/61; full 960/960 (132 files, 22 rules-only skipped); lint passed. Actual two-user Chromium first run 208/208; zero external hosts, exact fixture calls model3/retrieval4/registry3/localSuggestion1. Real owner saved scoped gap and all six current sections, viewed reporting checklist; exact current source citation proof and revoked search holds previously reviewed Abstract. Unit verifies positive gap, wrong-section claim rejection, explicit no-gap revision invalidating Abstract. Production build passed; actual Firestore/Storage emulator rules 22/22; compiled root/health HTTP200 and gap inspect/save/reporting/synthesis preview unauthenticated HTTP401; git diff check passed.
- Remaining R14b2c: actual systematic review-only package generation, current exact reporting/citation audit, all six section consistency and specialist review, ZIP/DOCX/BibTeX/LaTeX validated downloads, revocation/role negative tests, final original TQ089 acceptance assessment. Original crosswalk remains 63 verified/35 partial.


#### R14b2c — actual full systematic review-only package and original TQ-VSC-089 (VERIFIED local objective)
- Baseline remote 301cdf808be2235a8aba1efb39b0f1d5169c9efe. Exact six current canonical review-specific draft heads mandatory for systematic package; same-transaction immutable report-level flow, checklist and scoped DOI/registry citation audit, gap receipt decision/digest, exact section/draft/review digests. Downstream citation scope retained in manifest, Markdown, bibliography mapping and actual formatted bytes; conflicting scoped keys/metadata blocked. Read-only per-transaction memoized repeated provenance reads (never across transactions or writes). Current package and specialist scope revalidated at assembly/review/export; raw full text/reviewer critiques omitted, unknown unique study grouping, unavailable reports, bias/certainty, official compliance and publication holds explicit. No new empirical dataset, numerical pooling, live provider or real publication.
- Corrective iteration: unit format gate correctly denied fixture without attributable existing author membership; added exact synthetic memberList only to test. Expanded isolated actual browser provider fixture from one included report to two distinct included registry-bound reports plus unavailable report, 5 returned→4 unique, 3 title-eligible, 2 assessed/included, one unavailable, one title excluded; cross-source support/contradiction proposal explicitly blocked and never exported. Actual owner creates six current reviewed sections, source-scoped gap/checklist and separately reviewed package; separate already authorized Reviewer records scoped Hold, raw reviewer critique excluded; actual individual Markdown/JSON/DOCX/BibTeX/LaTeX and ZIP download, CRC, manifest file SHA/byte counts, DOCX XML, exact two DOI bibliography entries parsed by actual local BibTeX, LaTeX structure (full XeLaTeX classes unavailable, no render claimed). Revoked search denies format export and reviewer package read.
- Exact original master TQ-VSC-089 acceptance: review-project E2E passes; question → SearchStrategyAgent → multiple provider fixtures → dedupe → screening → inclusion → full-text/evidence → contradiction → synthesis → gap → manuscript literature sections → citation audit → reporting checklist → export, no forced empirical dataset, every citation maps to source. Actual authenticated isolated local browser 226/226 checks, fixture model3/retrieval4/registry4/localSuggestion1, zero external hosts, no real provider calls; exact receipt-bound fixture sources are not represented as verified real-world bibliography. Full unit 960/960 (132 files, 22 emulator-only skipped), final focused 62/62 (including original review-project E2E), actual Firestore/Storage rules 22/22, lint/build/diff check passed, compiled root/health HTTP200 and package/review/export/formats/specialist unauthenticated HTTP401. Earlier concurrent focused run hit a 5s timeout in the existing specialist test; final rerun and full regression passed without weakening assertions. Original089 VERIFIED on this explicit local E2E objective only: 64/98 verified (65.3%), 34 partial. No production release, live provider acceptance or final submission readiness.

#### R15a — local-only governed semantic retrieval transport/index foundation (TQ-VSC-079/080 PARTIAL)
- Baseline c1cde78524e88f98c13a682c30030d37b42fec32, exact prior tree 32e9f45e4d4b7666adfad5a5f279f213103f0478. Inspected original objectives and installed runtimes: no Ollama executable/model cache, Hugging Face cache, or installed torch/transformers/sentence-transformers/onnxruntime/spaCy/gensim/nltk. No external download or real model/protected content sent. Implemented strict configurable scientific or multilingual local adapter using numeric 127.0.0.1 direct Node HTTP transport, no redirects/DNS/proxy, exact echoed operator-configured model ID/version/dimension, separate query/document mode, finite normalized bounded vectors, capped response and timeout. This proves transport/config contract, not weights identity or genuine model quality. Optional cloud remains unavailable.
- Owner-only semantic endpoint explicitly confirms local processing. Captures exact current source import/receipt, registry and indexed document/chunk hash, applicable systematic inclusion and scope; validates before processing and again before atomic commit/readback. Per-chunk immutable server-only records include model identity/config/version, generatedAt, original document/version/chunk hashes and receipt/registry/cohort bindings, payload digest. Reusing same exact model/source records avoids repeat document vectors, new model identity preserves prior index and locator. Cosine score ranks vectors deterministically, does not establish evidence truth; no cross-encoder or calibrated relevance threshold claimed. Current selected up to 8 documents and 64 chunks, max 10 hits; UI exposes separate explicit lexical and semantic choices, no automatic fallback. Existing lexical, claim, evidence verification paths preserved.
- Actual isolated unit loopback HTTP server returns explicitly synthetic fixture vectors; tests validate exact request mode, model mismatch, zero/wrong-dimensional vector, non-loopback denial, known cosine values. Governed server fixture verifies registry approval, unrelated wording with mock vectors, stable exact locator, model swap, replay, outsider and revoked source. No actual semantic model benchmark claimed. Initial full run caught 4 existing broad regex button selectors made ambiguous by added semantic button. Corrected tests to exact existing lexical button (not weakened), added explicit consent reset/unconfigured failure UI test: 7/7. Focused server/adapter 61/61; corrected full unit 964/964 (133 test files, 22 rules-only skipped). Actual authenticated isolated three-project Chromium 229/229, two users; exact new semantic endpoint response Owner with approved source 403 Not Configured and no hits, outside actor 403, no fallback; zero external hosts; exact fixture calls model3/retrieval4/registry4/localSuggestion1.
- Model runtime/weights and actual semantic quality unavailable; remaining R15b: genuine explicitly installed and licensed local model acceptance with exact weights revision, independent semantic pair/negative benchmark, actual configured browser success (fixture success is not model test), optional reranker if genuinely implemented, filter parity (actual source date/design/state, not chunk creation date), evidence IDs only when currently authoritative, optional cloud still disabled. TQ079/080 remain PARTIAL; original count remains 64/98 (65.3%), 34 partial. No deployment, data disclosure, payment or real publication.
- Final gate: npm run lint; npm run build; actual Firestore/Storage demo emulator rules 22/22; compiled local production smoke root/health HTTP200, unauthenticated semantic route HTTP401; git diff check and exact original crosswalk validation 98 unique /64 VERIFIED /34 PARTIAL passed. No schema migration or client rule relaxation; immutable new subcollection under existing deny-all workflowOrchestrationProjects path.

#### R15b — genuine local CPU semantic retrieval and exact source filters (TQ-VSC-080 VERIFIED local; TQ-VSC-079 PARTIAL)
- Exact baseline f7270068608f985aac9fc39cd50a73045d5c86d1, tree bff0fe110203c449c2c7f36a3331a37666992fb6. Official MIT-licensed BAAI/bge-small-en-v1.5 English general retrieval model (https://huggingface.co/BAAI/bge-small-en-v1.5) public pinned commit 5c38ec7c405ec4b44b94cc5a9bb96e735b38267a; official ONNX LFS SHA-256 828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35, 133093490 bytes matched. Pinned tokenizer SHA d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66 and config SHA 094f8e891b932f2000c92cfc663bac4c62069f5d8af5b5278c4306aef3084750. Downloaded only these official non-executable data artifacts into off-repo temporary cache, isolated Python3.12.16 environment, official binary PyPI wheels with NumPy2.2.6, ONNX Runtime1.22.1 and tokenizers0.21.4; no account/card, paid inference, remote code, pickle, user/private input or model data uploaded. Actual model server binds numeric loopback only, exact verified hash load, official query prefix, CLS pooling + L2 normalization, CPU and bounded batch, rejects oversized token sequence without truncation, no request logging or network client. Runtime remains opt-in, off by default, model weights not committed.
- Independent explicitly synthetic 8 queries / 12 passages including lexical decoys: actual CPU model 8/8 top1, Recall@3=1.0, MRR=1.0, repeated queries equal at atol1e-7; exact machine-readable `docs/TQ-VSC-080_LOCAL_BGE_BENCHMARK.json` SHA256 49da56fea28f92aa645f16e5f3965fd7ca23155c547e646a0dad3cc4a0a45fe7. Actual tampered model digest rejected before load, empty and >512-token input rejected. Small authored benchmark only, not broad external evaluation or research evidence. Cosine ranking not calibrated probability or scientific truth; no separate cross-encoder.
- Both actual server lexical and semantic paths use immutable returned source publication year, not file date, optional source IDs, actual persisted researcher-reported study design with explicit provenance/unknown exclusion, current authoritative registry verification. Generic lexical helper also fails closed without actual source metadata filters. Current evidence ID only from exact server-authoritative v2 passage approval/registry/document/citation receipt and exact source locator, never client flag; historical stale receipt returns Needs Review without ID. Filters and evidence status shown in UI, consent required, no implicit fallback, no source or claim auto-approval. Same transaction verifies current scopes before returning and before new semantic index writes. No existing record migration, no rule relaxation. Corrective unit test caught formerly emitted undefined evidenceId JS property (JSON omitted), now only present for actual ID. First actual configured browser proved all new checks but later baseline failed when new UI ended on step2; restored existing step1 navigation on reload, final full browser passed.
- Final focused server/filter/component 71/71 plus new exact filter/current ID UI 8/8; full unit 967/967 (133 test files, 22 emulator-only skipped). Actual distinct-authenticated-owner/reviewer Chromium 236/236, all prior quantitative/qualitative/systematic workflows; real configured local BGE paraphrase ranks exact irrigation passage first, stable fingerprint on repeat, 2024 source excluded by 2026 publication-year filter, mounted consent + model response, current evidence ID only after separate human approval, outsider denied. No external browser hosts, fixture calls model3/retrieval4/registry4/localSuggestion1 (the embedding is genuinely local, not one of those mocked model calls).
- TQ080 original “accept question/claim, candidate chunks, source/evidence IDs, scores, page/section/chunk provenance, optional rerank, filters, deterministic fixture retrieval” met locally. Writer still restricted to existing current EvidenceRecords, no model memory. Mark VERIFIED, count 65/98 (66.3%) /33 PARTIAL. TQ079 remains PARTIAL: model swap and immutable index retention tested; actual SPECTER2 scientific and BGE-M3 multilingual variants and optional cloud acceptance not proven; actual pinned English general BGE is not represented as either. No deployment/publication/live provider charges or data disclosure.
- Final gates: npm run lint/build PASS; 22/22 actual Firestore/Storage demo rules; compiled local production root/health HTTP200, protected lexical and semantic query HTTP401 without authentication; git diff check PASS and crosswalk 98 unique /65 VERIFIED /33 PARTIAL. Model server terminated after UAT; no hosted release, no persistent provider or new account configured.

#### R16a — truthful novice dashboard, scoped current progress and responsive navigation (TQ-VSC-094 PARTIAL)
- Exact baseline c4f401f87af6cf998ee15bb9a85f23639166fd07 tree ecad663fd112d99448dd3d08e211eabe7eae5b8b. Actual old dashboard combined local heuristic task counts and estimated readiness, marked visited steps complete, static 'Fully Grounded', fixed statistical labels and unsupported export promises; desktop/mobile omitted real six-stage organization and mobile project actions. Replaced with six-stage grouping (all ten existing step IDs/hash routes preserved), separate owner-only read-only trusted publication/progress endpoint that checks six canonical section heads via exact current review resolvers and transitive provenance; no persisted mutations, no invented completion from content, visited steps, source counts or approval flags. Missing/ambiguous/draft/changed/revoked states explicitly withheld. Percentage is 0–6 checked current reviewed section coverage, not overall readiness or research quality; separate permanent publication Hold. Snapshot checked-at and invalidated on project/user/version/revision/workspace/saved change; explicit refresh, fail-closed unavailable and non-owner. Uses transaction-local read cache only. Current saved question approval and source record count accurately labeled as reported/recorded, not validated evidence. Next action guides to relevant workspace; actual Dashboard CTA hash navigation fixed. Prototype warning maintained.
- Mobile headers My Projects/New Project now reachable, one native grouped workspace select, project cross-role progress denied, keyboard skip link focus and workspace focus, visible focus/reduced-motion, integrity dialog label, Escape/focus return and corrected claims, truthful quick-action navigation feedback. No destructive removal of working research or review gates. ResearchCanvas framework selector wraps on 390px, no clipped or hidden content. Actual visual QA uncovered pre-existing serious component state contamination: demo canvas state persisted on real project switch, could write stale demo fields. Controlled current canvas props and project-keyed component now prevent old projects' text/proposal leakage; unknown framework explicitly blank/choose, true saved proposals labeled, no automatic AI adoption. Actual demo→real browser blank check and component rerender/edit exact blank-field test.
- Corrective cycle: first UAT found genuine mobile overflow; corrected layout and checked document width390/390, zero overflowing elements, native selector and skip focus passed. Second visually inspected initial mobile screenshot identified demo state leak; stopped treating that screenshot as valid proof; test addition during ongoing Vite run triggered incidental reload, so final frozen source/test browser rerun performed. Final corrected actual two-user Chromium 242/242, zero external hosts; all three quantitative/qualitative/systematic flows maintained; current owner new project 0/6, owner systematic all six current reviewed 6/6, 100% coverage still Hold, revoked search reduces reviewed count, outsider 403. 390px blank and complete dashboard screenshots both fit viewport. Visually inspected final desktop/mobile initial and complete mobile screenshot. Synthetic screenshots in local UAT artifact directory (novice-dashboard-desktop/mobile.png, novice-complete-sections-desktop/mobile.png), not actual real research or hosted UI. Focused 82/82, full unit 973/973 (134 files plus 22 emulator-only skipped), TypeScript PASS.
- TQ094 original all-workspace nontechnical audit not yet fully accepted: R16b must exercise and clarify outlet discovery, all evidence/method/qualitative and analysis/writing controls, specialist/disclosure/review/export actions on responsive and keyboard paths; simplify redundant developer-level identifiers only when safe access retained. Current original count 65/98 VERIFIED (66.3%), 33 PARTIAL. No release/deployment, private data, paid provider, external inference or submission.
- Final complete gate: actual Firestore/Storage demo rules22/22; npm run build PASS; compiled local production root/health HTTP200 and unauthenticated progress HTTP401; git diff check and 98 unique original crosswalk IDs with 65 VERIFIED/33 PARTIAL passed. Final screenshots only from corrected frozen run.

#### R16b — clear all-workspace researcher instructions and truthful accessible outlet controls (TQ-VSC-094 PARTIAL)
- Baseline 2f3e295f3b4faf56fca51db91c4419c82b0436be tree2f5e6cc34f9b88a07b00df91dcfe06b5b186d7c7. Inspected all ten live mounted routes and original TQ094. Corrective changes: reusable project-type-specific workspace task/next-action guide, responsive form and long identifier wrapping, finder cards with native search labels/pressed state/explicit no result, native accessible outlet picker with keyboard/Escape focus behavior and no fake defaults (unknown margins/columns remain unknown), shortcut labels no longer promise PDF/chart/live AI generation. No backend, schema, approval, scientific controls or authorization changes.
- Actual frozen local UAT253/253, zero external hosts, exact fixture model3/retrieval4/registry4/localSuggestion1. All ten authenticated quantitative project initial workspaces at width390 <=391 document width, ten mobile screenshots, inspected steps2/6/10. Desktop keyboard open/focus/search empty/Escape restore. Actual quantitative/qualitative/systematic review, provenance and role/revocation regressions unchanged. Unit973/973, focused8/8, actual Firestore/Storage security22/22, lint/build pass, compiled root/health200, unauthenticated protected progress401, git diff check. No corrective test failures in final run. No deployment, real credentials/private data, external provider/fees, journal submissions, or model calls outside isolated fixture.
- Exact residual: actual keyboard outlet selection/save, broader qualitative/systematic mobile interaction and screenshots with current project identification, actual methodology entry/upload/proposal and evidence interaction through server readback (component coverage already exists). R16c bounded refinement if prioritized. TQ094 stays PARTIAL (original plan65/98 VERIFIED, 33 PARTIAL), not conflated with completed22/22 recovery milestones. See FINAL_NOVICE_RESEARCHER_UX_AUDIT.md.

#### R16c — final local novice UX acceptance (TQ-VSC-094 VERIFIED)
- Baseline c841d39eb09075803f4785593a01f7cfcbb42906 tree c788c9bd72ee6f60e912e6dc3649ceaa5c424ad9. Persistent visible current project+research type, high-contrast save-state labels, exact selected catalogue title fallback across workspaces, native 16px consent controls no mobile flex shrink. Methodology now displays Proposal not received and blocks approval if no AI proposal exists, with handler guard, source switch warning. No state schema or deployment changes.
- Actual local two-user UAT: authenticated 390px evidence file SHA/source/rights/control, lexical exact passage with human relevance, separate registry check/approval and exact passage saved ID/hash; actual qualitative corpus/codebook receipt, systematic cohort, current project identity and width; actual keyboard outlet selection and persisted identity with unknown fields held, mobile outlet title; actual manual methodology save, labelled upload/exact missing fields and separate approval readback, unavailable AI explicit error and no approval or fallback. Full existing independent author/reviewer, three research types, staged manuscript, warnings, provenance and actual review-only archive and revoked/outsider denial paths retained.
- Corrective tests: first UAT failed only at asynchronous outlet readback (Promise truthiness before autosave); resolved server SDK polling now requires exact persisted fields. Mobile visual QA found shrinkable checkbox; fixed size and tested >=16px. Additional legacy selected outlet badge blank following a keyboard pick; fixed title and tested mobile. Final exact frozen 264/264 local browser checks, no external hosts, fixture model3/retrieval4/registry4/localSuggestion1; focused methodology9/9, full unit974/974, actual firestore/storage rules22/22, lint/build/diff and compiled root/health200/protected401. No live external inference, real private data, paid requests, production release or journal submission.
- Original TQ094 task specifically requires current novice UX audit report and tests/build. Verified across the stated researcher task categories with representative authenticated browser interactions; unavailable paths truthfully labelled and scientific controls remain. Current count66/98 VERIFIED (67.3%),32 PARTIAL. No external participant usability study or WCAG conformance claim. Live provider, official outlet and production acceptance remain separately unverified.

#### R17a — governed RIS / CSL JSON / structural JATS review export (TQ-VSC-075/-078/-090 PARTIAL; -076 VERIFIED retained)
- Exact baseline 03aa3ed1ec3f85a863db65690320902d6a412f1c tree4ba60c24d62566339750584c1725b05e8b6c8262. Original master requires actual selected existing files and complete final submission gating; inherited review-only package excludes unverified real submission. Legacy demo RIS assumes JOUR and CSL assumes article-journal and splits names; old demo JATS has invented journal fallback and author email. New governed export never calls those demo generators, extends current six canonical separately reviewed Public owner package only: general RIS GEN, DOI-keyed records, line-control sanitation against record injection, only known years/venue/authors; CSL-compatible generic document, literal author names, only known year, no invented metadata or URL; JATS 1.3-shaped review XML, exact current six reviewed section wording and SHA, manifest-bound section/source-scope xrefs to deduplicated exact bibliography, no journal/author email/unknown publication type, no DTD/external entity resolution, not final citation formatting. Local saxes6.0.0 structural parser pinned as direct dependency from already installed locked package (no network install); verifies exact parsed text hash/ref identities and rejects malformed XML/DOCTYPE, reports Structural Check Passed and Validator Not Configured (no DTD/schema or journal compliance).
- Corrective iteration: original focused attempt to reconstruct exact text from escaped presentation Markdown failed the real fixture section SHA. Instead capture exact reviewed text in a transient map during the already-authorized current-package server revalidation, not persisted/returned through specialist access, recheck source snapshot after generation and exact hash in XML. Existing manifest/draft/package schema/digests and prior artifacts unchanged; no migration. Missing/malformed/badly encoded text or exact current receipt fails closed, no invented placeholder.
- Actual governed archive now ten entries (Markdown, manifest, governance, DOCX, BibTeX, LaTeX, RIS, CSL JSON, JATS XML, archive index), all actual bytes listed with MIME/length/SHA and CRC, dedicated protected standalone downloads verify byte digest locally. Structured output validation status appears in governance/archive manifest and UI.
- Focused68/68, full unit977/977 (135 files,22 emulator-only skipped); actual 268/268 two-user Chromium, zero external hosts, fixture calls model3/retrieval4/registry4/localSuggestion1. All three quantitative, qualitative, systematic actual archives independently parsed by Python: RIS tag boundaries/GEN/DOI set, CSL exact titles/literal names/date, XML exact six section SHA/valid ref links/no DTD/no private raw material. Extra independent check xref counts exactly 4/4/19 matching governance citation mapping; actual standalone RIS/CSL/JATS bytes equal systematic ZIP entries. Stale/revoked/outsider blocked; no real provider, protected data, publication, official validation or deployment. Actual security rules22/22, lint/build/diff, compiled root/health200/protected401.
- TQ075/078/090 remain PARTIAL: genuine PDF and full typesetting/validation, additional selected real figures/tables/supplements/readiness reports/checklists/cover letter, final outlet/release gates and full export-job manifest remain. TQ076 existing verified truthful validation strengthened. Original count66/98 VERIFIED (67.3%),32 partial; no claim production ready.

#### R17b — genuine current reviewed manuscript PDF (TQ-VSC-075/078/090 PARTIAL)
- Exact baseline 1103706877cc8abdced5e8800284db54f69fc195, tree 6ec86dd7a53dd6ed5bfbf06df5b71a7cec6572e8. Existing local jsPDF generates actual A4 PDF with 19mm margins, page numbering and REVIEW ONLY banner on every page, current package/manifest/manuscript and section SHA-256, exact six reviewed section texts, scoped citation/reference mappings, and the current governance/Hold summary. No new dependency, network request, raw dataset/corpus, private reviewer rationale, or final outlet compliance claim. Embedded reproducibly subsetted, licensed DejaVu Sans (source SHA256 57f73e11f51999432bf7ab22ce55b6f945d5eca1bf824404cfa9ec2e3718c84e; subset SHA256 9238d3f35b60d5bf26bf57b266e05b254bde558a254136b7e5bcdff1a74fceb4); source and redistribution notices retained, no model/download needed. Supported left-to-right BMP Latin/Greek/Cyrillic and available scientific glyphs only; combining/unsupported/missing or shared-glyph aliases and size/100-page overflow fail closed, not transliterated, substituted or truncated. PDF may be explicitly unavailable while the other genuine formats remain downloadable. Whitespace wrapping/CRLF/tab/NBSP normalization disclosed; exact source text hashes retained. Actual PDF bytes are included in eleven-entry ZIP and standalone protected download with actual SHA/size. Generation timestamps may differ between downloads.
- Corrective loop: fixed tuple color TypeScript error; independent multipage synthetic Unicode render identified orphaned heading, corrected keep-with-next height and style reset after page chrome; independent synthetic text-layer parser verified exact scientific symbols and non-Latin supported letters, repeated and long-token preservation. No Arabic/CJK/complex shaping, final typesetting, PDF standard/preflight or official journal compliance claim.
- Focused68/68, full unit980/980 (136 test files,22 emulator-only skipped), lint PASS. Actual isolated distinct-authenticated Chromium 274/274, archive and standalone PDF independently parsed with pypdf for all three design families; quantitative eight, qualitative seven, systematic nine archive pages. All exact six normalized text blocks and hashes, exact DOI and package/manifest/manuscript provenance, visible review-only banner/page numbers, embedded font and fitz page bounds verified; first and last pages visually inspected for all three. Actual ZIP CRC and per-file exact SHA/length verified; wrong actor/revoked/stale gates retained. Zero external hosts, exact fixture model3/retrieval4/registry4/localSuggestion1. No live provider, credentials, deployment, publication or payment.
- Original TQ075/078/090 still PARTIAL: actual governed PDF is now present/tested, remaining selected figures/tables/supplements, cover letter/checklists and full export-job manifest and final release gates, legacy/demo advertised export audit, full LaTeX typesetting and official JATS/other outlet validation. Original count66/98 VERIFIED (67.3%),32 PARTIAL. TQ076 remains VERIFIED on its truthful validation objective.

- Final actual gates: Firestore/Storage demo rules22/22; production build and lint PASS; compiled isolated root/health HTTP200, unauthenticated formats HTTP401; git diff check and original crosswalk98 unique objectives (66 VERIFIED/32 PARTIAL). Existing bundle-size/import.meta build warnings retained, no new deployment claim.

#### R17c — audit and harden every advertised export (TQ-VSC-078 VERIFIED local; TQ-VSC-090 PARTIAL)
- Exact baseline remote 425bf4f3c5a00f371139b08e74c1c16c80043392 tree 0e74d7db401f89e211fe2646ad9e6bd2d755ffc3. Read exact original 078 and 090 task/acceptance blocks. Legacy `exportUtils` audit identified browser-only camera-ready/Submission-Ready controls, first-page/pagination omissions, non-Unicode PDF, Markdown token loss, duplicated author/year BibTeX keys, guessed article type/name splitting, unverified JATS/quality flags, and historical client event records that could imply completed downloads. The synthetic demo retains its preview, formatting controls, illustrative compliance and historical records (explicitly not verified), while unsupported legacy client downloads are not advertised or actionable. Old helper functions remain only for historical fixture/testing and preview text helper; no current mounted production path calls those legacy file generators. The supported real formats are all preserved on the authenticated governed review-only route. No functionality deleted from the actual saved-project governed workflow, no migration, no role/rule change.
- Current Word and LaTeX now render only exact captured immutable section text (no Markdown-derived decoding, token removal or false heading interpretation), per-section SHA, package/manifest/manuscript hashes and exact source-scope label/key mapping. Paragraph newline layout normalization documented; TeX source only, full typesetting unavailable, no final inline citation style claim. Bibliography validates duplicate/invalid keys and DOI, required bound title, Unicode validity, author text/year (missing date stays missing), retains literal names and generic types. RIS flattens Unicode line separators so metadata cannot inject tags. JATS parser now independently checks the six canonical section kinds, every mapped selected section, scoped label collisions, exact xref order/count/key/label and actual parsed title/author/DOI/venue/year; rejects malformed, changed or unbound metadata. Existing fail-closed owner/current receipt, source and package hashes, declaration/specialist status, exact post-generation recheck and review-only restrictions retained. Supported PDF scope remains R17b, including explicit unavailable rather than substitution.
- Corrective iterations: detect excessively broad browser script replacement in diff review and repair from exact parent, preserving complete unrelated regression suite; focused and full tests verify changes. Actual mounted demo mode confirmed preview no unsafe export controls before returning to real owner project. Synthetic malformed null/control and lone surrogate, invalid year, duplicated DOI/key, Unicode RIS line injection, changed body/source labels/metadata, unknown section, escaping and literal headings separately tested. Final lint PASS; focused 81/81, full unit 981/981 (136 files,22 emulator-only skipped).
- Actual authenticated isolated Chromium 278/278; two distinct users, three complete six-section design families; all 9 standalone formats (MD, manifest JSON, Word, PDF, BibTeX, TeX source, RIS, CSL JSON, JATS) plus each ZIP, 30 actual downloads across three designs. Independent Python ZIP CRC/hash/size, DOCX OpenXML exact six reviewed text and section SHA plus scope keys, TeX literal escaped lines and keys, actual BibTeX parser, RIS records, CSL literal author names, JATS exact hashes/reference links and PDF text/page/embedded font verification. Eight non-PDF direct files equal previously independently parsed archive content (DOCX exact document XML; container timestamps may vary); PDF separately parsed and validated, metadata creation time may differ. Wrong actor, revoked analysis/evidence and stale package denial remain tested. Zero external hosts and fixture counts model3/retrieval4/registry4/localSuggestion1. No real providers, credentials, publication, payment or deployment.
- Original TQ078 exact acceptance “each advertised export format is genuinely generated and tested” achieved locally, only current review-only formats are advertised. Mark VERIFIED. TQ090 original additionally requires submission export blocks for citation, unapproved analysis, applicable ethics, sign-off and demo contamination: review-only path is always publicationReady false, actual revoked evidence/analysis and outsider paths denied, old illustrative `exportSecurityValidation.test.ts` covers all five gate categories, but independently verified official outlet/ethics/final submission-job lifecycle and full server submission gate tests remain unavailable. Conservatively PARTIAL until those requirements are proven, not inferred from a disabled final path. Final review-only archive package TQ075 remains PARTIAL pending selected real supplementary figures/tables, checklist/cover letter, exact final job manifest and final release. Original count 67/98 VERIFIED (68.4%), 31 PARTIAL.

- Final gate: actual Firestore/Storage rules22/22; production build and TypeScript lint PASS; compiled isolated root/health200, unauthenticated review formats401. Git diff check, exact crosswalk98 unique IDs (67 VERIFIED/31 PARTIAL) PASS. Existing bundle size/import.meta warnings retained; no deployed acceptance claim.

#### R18a — authoritative five-category submission preflight and deny-only final export (TQ-VSC-090 VERIFIED local negative acceptance; TQ-VSC-075 PARTIAL)
- Exact baseline 4ea954fa01770279c7df53de24181e8524ea59b9 tree b8b027c6248a2b4cab80c80829b39a4b0df187c3. Read exact original 075/090 acceptance and current official outlet, current trusted draft, ethics, declaration and reviewer dependencies. New authenticated Owner-only read-only `publication/submission-preflight` accepts only exact immutable package ID/digest, checks persisted role and identity, trusted project history and Public scope, current package/section hashes and individual draft receipts in a transaction with transaction-local caching. Explicit categories `citation-validity`, `analysis-approval`, `applicable-ethics`, `author-reviewer-signoff`, `demo-contamination`: exact approved literature and metadata, separate design-specific Methods/Results and reviewed quantitative/qualitative/systematic prerequisites, author-reported versus independently verified ethics/consent, current exact owner/author/reviewer attestations and unresolved issues, bounded evidence-bearing project/demo flags and synthetic origin. `Current review evidence` explicitly does not mean scientific/official certification; all downstream stale/unknown/blocked cases remain Hold. Synthetic research input is not necessarily invalid science but cannot be treated as real observations; deliberate simulation or genuine research origin still requires independent confirmation. No raw data, private rationale, external request or privilege change.
- Exact result carries current project version/revision, owner/package/manifest/manuscript/review hashes where validated, checkedAt, individual state/reason/action and binding hashes, report SHA-256. Demo/corrupt scope never reads or returns an unverified package; `packageIdentityVerified:false`, no source file SHA. No persisted approval or new schema: this is a read-only snapshot, recheck after change. Actual official outlet profile remains researcher reported/unknown and always blocks submission. `publication/submission-export` is a deliberate deny-only authenticated boundary: independently runs the current preflight and returns HTTP403 with no final bytes even if local review evidence is current. No final release code, no external submission, no live provider/fee. UI shows current five-item report, next actions and checked time, invalidates snapshot on project/package/version changes, rejects forged ready response; no final download or submit button.
- Corrective loops: initial partial fixture used a check clock earlier than its current registry receipt; rerun at actual receipt-current time rather than weakening freshness guard. Second test restored a stale memory-store map reference after a transaction; corrected to current map and verified independent revocation. Initial full run with stale fixture reference failed; corrected final focused70/70, full unit983/983 (136 files,22 emulator-only skipped), lint PASS. Current full fixture separately revalidates citation and analysis review, even with all personal author attestations a distinct unresolved reviewer cannot clear final signoff; malformed/digest/role and revoked analysis cases tested.
- Actual isolated authenticated Chromium305/305 (two users, three synthetic projects, same full 30 review-format downloads). New mounted preflight displays all five categories with no final release action. Exact current quantitative package with applicable ethics explicitly Pending and no official evidence, personally withdrawn author, synthetic inputs: each relevant category Blocked, analysis/citations Current review evidence only; actual final-export403/no files. Separate reviewed literature-only package missing Methods/Results, actual original numerical approval revoked, actual qualitative coding revoked, actual systematic literature/search revoked, temporarily marked demo project in emulator (restored), forged readiness payload400, wrong digest403, co-author/outsider403. Each condition tested server-side with actual authenticated requests to preflight and deny-only final export; independent report digest recomputed, no data bytes. Distinct reviewer Hold preserved by actual browser and unit current all-author-attested scenario. Zero external hosts, exact fixture calls model3/retrieval4/registry4/localSuggestion1. No credentials, scientific certification, real data, final publication or deployment.
- Original TQ090 exact acceptance now met locally: R17c independent parser suite covers all advertised real review-only outputs, and R18a actual authoritative server verifies/rejects final export for each original five test categories. Mark VERIFIED as negative/test objective, not positive publication readiness. TQ075 still PARTIAL pending actual selected figure/table/supplementary/review checklist/cover letter/export-job manifest and final verified release requirements. Official journal source, actual ethics/consent and final independently verified approvals remain unavailable; final export and submission stay disabled. Original count68/98 VERIFIED (69.4%),30 PARTIAL.

- Final gate: actual Firestore/Storage rules22/22; production build and TypeScript lint PASS; compiled isolated root/health HTTP200 and unauthenticated review formats, preflight and submission-export HTTP401. Git diff check and exactly98 unique original objectives, 68 VERIFIED/30 PARTIAL. Existing bundle size/import.meta warnings retained. No deployment.

#### R18b — immutable generated review-package job, exact real reports and explicitly selected provenance (TQ-VSC-075 PARTIAL)
- Exact baseline e18f83c6a72495500c9175ccd2b5d492a798517d tree c69322c6610e64b6c8722256c7b2eb64bda6119b. Original 075 asks ZIP only existing selected files, project/export ID, time, version, artifact hashes, target-outlet version and gate results. Audit found current `GeneratedFigure`/`GeneratedTable` and legacy `getApprovedManuscript*` helpers depend on browser project arrays/analysis flags, not current independently reviewed immutable artifact receipts; no verified public supplemental-file/cover-letter export resolver exists. Do not export those artifacts from legacy flags, private uploads or invented placeholders. No data migration/rules relaxation.
- On each actual governed format generation, allocate a server-generated unique `reviewexport-` ID and generation-start timestamp; current owner Public six-section package, exact selected draft and owner-review SHA, source manifest/manuscript SHA, assembly manuscript/project version and revision, actual current project version/revision, target author-reported outlet ID/version/digest (null when not selected), current author/reviewer summaries and exact current R18a preflight snapshot read under transaction-local cache. Produce actual review checklist JSON with current gate report and coverage/reporting, AI disclosure JSON with exact author-reported declaration where available (otherwise explicit Missing; ledger completeness Unknown, no invented AI absence or raw events), integrity JSON with current package/report hashes and truthful Hold. No final readiness, author/official certification, raw prompt/output, raw data, private uploads or reviewer comments.
- Owner explicitly checks optional artifact options for exact current package then selects the existing reviewed Results provenance receipt as an optional JSON supplement. Its server-minted ID binds project/package/draft/review/text/evidence digests; exported links are only the already curated Public Results links, not newly inferred results or confidential input. Unselected supplement absent, legacy unsupported figures/tables/other supplements/cover letter omitted with transparent reasons, unsupported PDF omitted with actual unavailable reason. Mixed-package/project, stale/revoked or unknown IDs fail closed. Standard review-only formats preserved; no user-controlled file paths/content.
- Build actual ZIP and index with unique names, per-file SHA-256/MIME/size exactly matching payloads, selected IDs/bindings, omissions and gate snapshot; index excludes itself and the ZIP to avoid self-reference. Post-generation authoritative readback of same exact snapshot; only if unchanged create immutable metadata receipt atomically, including index and archive descriptor/SHA/size, snapshot digest and receipt digest, generated-only/no delivery confirmation. No raw archive bytes stored. Server-only generation job docs under existing protected workflow root; owner authenticated historical inspect returns metadata only, not file bytes or regeneration, and role/integrity tampering denied. UI ZIP download verifies job archive size+SHA and manifest metadata before triggering download; exposes receipt ID/digests for historical readback. All final-release routes remain deny-only.
- Focused71/71 and full unit984/984 (136 files,22 rules-only skipped), lint PASS. Test actual job hash/transient content, optional selected/absent, wrong same-project package, mixed scope, invalid IDs, duplicates, revoked input, one-time unique generation IDs, forged receipt and cross-role control; unit mocked UI rejects receipt mismatch before any download. Actual isolated authenticated Chromium329/329: quantitative/qualitative/systematic default archives each14 actual entries including three reports and index; explicitly selected quantitative archive15 entries, existing exact Results provenance file independently hashed and parsed; all previous 30 real standard downloads and selected archive retained. Independent Python verifies exact file descriptors/CRC/hash, report SHA and gate snapshot, selected ID/digest, historical generation receipt SHA plus actual ZIP/index size/hash; actual mounted optional selection and historical receipt recovery, co-author denied and direct client Firestore receipt read denied; wrong-project optional ID and revoked original result selected export denied (historical metadata only). No external browser hosts, fixture calls model3/retrieval4/registry4/localSuggestion1. No real providers, private data, live costs, publication or deployment.
- TQ075 no nonexistent placeholder demonstrated for actual review-only bundle and exact generation manifest, but conservative PARTIAL: remaining current separately reviewed figure/table and optional other Public supplementary file/cover-letter receipts, independent official outlet/ethics/final author release gates and actual final submission package unavailable. Final submission stays disabled. Original count68/98 VERIFIED (69.4%),30 PARTIAL unchanged. TQ078/090 local test acceptance retained.

- Final gate: actual Firestore/Storage demo rules22/22; production build and TypeScript lint PASS; compiled isolated root/health HTTP200 and anonymous formats, options, receipt inspection, preflight and final export HTTP401. Git diff check and exact98 unique original objectives, 68 VERIFIED/30 PARTIAL. Existing bundle/import.meta warnings retained; no deployment.


#### R18c — genuine governed comparison table and interval figure (TQ-VSC-075 PARTIAL)
- Exact baseline 053b789534276f3f53e617619bc86d10cba313a2 tree f19a8c74ef2dd9fb4b9e218369f8caf4199100c5. Existing legacy GeneratedFigure/GeneratedTable client flags remain untrusted. Server resolves current exact six-section Public package and single authoritative reviewed Results receipt, revalidates result wording/analysis/approval/review and source hashes. Supported exact Welch, paired Student-t and bounded seeded independent-group bootstrap only; no arbitrary client number, raw observations/replicate arrays, guessed physical units, effect/causality or other-method figure. Bootstrap explicitly R7 percentile uncertainty, simulated resamples, no p-value; Welch/paired Student-t use actual 95% interval, t, df/p and correct independent or matched count. Exact numeric JSON table, actual inert escaped SVG with zero reference, estimate/range/data-kind label, review-only warning. Deterministic file bytes SHA/MIME/size bind package/draft/review/result/wording and renderer version. No network/model.
- Owner-only separate actual preview with byte hash verification and explicit exact summary/hashes confirmation and rationale creates immutable actor-attributed artifact review with receipt digest. Withdrawal append-only, rechecks current authority and prevents subsequent inclusion; no overwriting history, no independent specialist/official approval asserted. Only selected current reviewed pair allowed in ZIP (plus optional prior Results provenance independently selectable); cross-package/role, forged digest, absent/unsupported, unreviewed and withdrawn records rejected. Manifest binds review receipt and actual files. Normal unselected exports do not compute visuals; unsupported/missing artifacts openly omitted, final release Hold.
- Corrective iterations: unit package fixture was bootstrap rather than Student-t; added true distinct percentile method, simulated count and limitation; focused first failed missing bootstrap artifact, corrected 68/68. Added four renderer tests for exact values/escaping/repeatability, paired count, bootstrap uncertainty and invalid/unsupported. Large pre-existing specialist fixture plus repeated full export revalidations exceeded default 5 sec; scoped timeout to 15s and remove unnecessary visual recomputation on unselected export. Actual browser first correctly produced and reviewed/rendered/selected bytes but independent Python check shadowed earlier analysis response with ZipFile; corrected name and repeated whole run. Preview now checks SHA/size before display. Final focused72/72, full988/988 (137 files,22 emulator-only skipped), TypeScript lint PASS.
- Actual isolated authenticated browser335/335 (two users, three synthetic project kinds, fixture providers only) and actual review UI. Visual screenshot inspected: Welch estimate -3 and exact interval [-5.266957935527522,-0.7330420644724787], df4, p0.021311641128756775, no physical unit inferred. Actual previously unreviewed selection and outsider403; separately reviewed file pair selected into 16-entry ZIP; independent Python CRC, parse actual SVG circle/interval and JSON values compared to actual analysis receipt, all archive manifest byte hashes, table996 bytes and SVG1604 bytes, manifest artifact review digest; withdrawal403; standard other research type ZIPs, all prior 30 standalone files and review-only checks retained. No private data, live providers, official ethics, final publication or deployment.
- TQ075 remains PARTIAL: current supported figure/table pair now demonstrated, but other forms/methods, other eligible Public supplements and factual cover-letter, independent official outlet/ethics/final author release remain unavailable. Original count68/98 VERIFIED (69.4%),30 PARTIAL unchanged; no final submission claim.

- Final gate: actual isolated demo Firestore/Storage rules22/22, production build and lint PASS, compiled root/health200 and anonymous formats/options/visual review/receipt/preflight/final export401. Exact98 unique objectives68 VERIFIED/30 PARTIAL, git diff check PASS. No deployment.


#### R19a — authoritative AI gateway attempt/terminal ledger and explicit consent boundary (TQ-VSC-056/064 PARTIAL)
- Exact baseline 4a221e8355dc6f9aca1a403aab8f6c38d1f26602 tree99894ac0ac278a28400927da973cfc12bcad2955. Audit found direct legacy search-strategy route bypassing current exact Public consent workflow; generic intake/methodology client text previously classified Confidential yet Standard Cloud could select Gemini; trusted server gateway terminal and output persisted but no prior attempt receipt; actual ledger UI read client-mutable project.aiLedger. Actual production language-model SDK/HTTP adapters are Gemini and OpenRouter in aiGateway.ts and General LLM in localModelProviders.ts; deterministic drafts/reviews use exact approved stored evidence and do not call models. Semantic embedding uses separate governed local retrieval provenance, not language generation. No provider key or host configured/tested live.
- Deny old legacy search API 409, direct users to current exact consent route; current project and question Public classification, approved exact text/date and explicit consent rechecked in transaction just before provider, including current role. Generic unverified client intake/methodology now local-only permitted provider, server General LLM only configured numeric loopback Local, redirect error; no external transmission of arbitrary Confidential context. Actual existing OpenRouter durable spend/input verifier stays required, no live call, no external fallback. Existing freeform writing/peer review remain disabled; lawful deterministic governed manuscript unchanged.
- Same central server recorder used in production and isolated UAT: pre-call immutable trace identity, actor, agent, requested provider/model, prompt/schema, exact artifact IDs, request SHA and sensitivity (no raw content), fail closed if write unavailable or trace replay. Terminal event and validated pending output atomically created only after matching immutable attempt/digest; failed terminal has no artifact, write uncertainty withholds proposal. Owner-only bounded read transaction verifies attempt and terminal digests and role, shows unknown outcome on missing or mismatch, unbound historical counts, truncation and explicit Unknown/Incomplete history. No raw prompt/output or private counterpart data. Real mounted ledger replaces client-derived view; demo retains historic demonstrator; existing historical data untouched and no direct rule access. No claim of human acceptance from provider success.
- Corrective iterations: wrapped new ledger with a unique sibling key after actual React duplicate key caused declarations re-render; updated obsolete source-string test to verify the current governed durable route after explicit legacy denial. Isolated fixture allowlist initially correctly denied new unrecognized route; add only exact safe inspect and deny-only legacy path, no general fixture bypass. Actual test variable shadowed global Python pass ledger after correct owner inspect and role denial; rename and rerun whole browser. Exact final focused39/39, unit991/991 (138 files,22 emulator-only skipped), lint PASS. Unit covers pre-call write failure zero provider, duplicate trace no further provider, terminal failure no output, malformed/absent model and explicit Public approval change/consent guard.
- Actual authenticated synthetic browser345/345 full regression with two distinct Firebase users and three project types. Exact successful search-plan replay returns same proposal without extra invocation; added synthetic malformed model response with no proposal HTTP500, durable repeat HTTP409, failed terminal no output and SCHEMA_VALIDATION_FAILED in server ledger; UI owner inspect200, co-author403, forged filter400, old unconsented route409, direct owner client access to attempt403. Existing real authenticated qualitative fixture suggestion and quantitative/qualitative/systematic governed manuscript/review-only exports retain exact tests. Provider counts model4 (3 valid + 1 malformed), retrieval4, registry4, localSuggestion1; no external real provider, credential, fee, private data or deployment.
- TQ056 and TQ064 PARTIAL conservatively: live real provider/host acceptance unavailable, actual generic local intake/methodology provider flow and separate exact accepted/edited/rejected proposal disposition linkage, full disclosure completeness require further checks. Original count68/98 VERIFIED (69.4%),30 PARTIAL unchanged. No publication readiness or final release.

- Final gate: actual isolated demo Firestore/Storage rules22/22, production build and TypeScript lint PASS, compiled root/health200 and anonymous ledger, legacy/current search, generic/methodology and final export401. Git diff check PASS, exact98 unique objectives68 VERIFIED/30 PARTIAL. No deployment.


#### R19b — exact model proposal human dispositions and bounded review disclosure (TQ-VSC-056/064 PARTIAL)
- Exact baseline f3d6665bc3653afdc98e4c7386a95f825a954b37 tree ac16645e077b48979ac3273023b9096aaa2bba06. Actual search proposal previously persisted only generator/model metadata, not exact gateway output identity; actual qualitative suggestion had trace/artifact IDs but no verified output SHA and no common immutable human AI disposition. Domain decisions are attributable human actions, never model-success auto approval. New gateway terminal event binds SHA of actual validated output, new search and qualitative proposal receipts include trusted trace/artifact/event/byte digest only when durable pre-call recording actually occurred. Historical/unbound records remain historical/unknown, no migration/fabricated trace.
- Server resolves the exact immutable pre-call attempt, terminal event digest, successful pending output, actor/project/agent and candidate data digest before a new domain disposition. On exact search approval or newly implemented explicit rejection, create immutable trace-level decision receipt in same transaction as domain decision, bind proposal/decision digest, actor/email/time and scientificApproval=false. Reject only undecided exact proposal, no external search consent implied, reapproval/replay/other role or wrong ID denied. Existing search approval persists only exact plan; no undocumented editing. Qualitative per-candidate explicit disposition maps all accepted to Accepted, mixed to Edited & Accepted, all rejected/zero candidates to Rejected for consideration; no automatic coding. Recompute exact candidate decisions and current source approval/receipt on ledger read. Revoked/superseded/stale remains historical; immutable receipt never rewritten.
- Owner authenticated bounded server ledger shows model Proposed/Succeeded (or Failed) separately from human domain decision/currentness; missing unbound historical records cannot be inferred. Current bound receipts verified against domain outputs/approvals and current authority. Review-only package reads bounded attempts/events in same authoritative export transaction, with cached exact collection snapshot and revalidation before archive job persistence. AI disclosure adds only known aggregate model/current human decisions, historical/unknown/corrupt/truncated counts and explicit whole history Unknown/Incomplete. No raw model data, comments, participant or citation invention; no final release.
- Audit generic local methodology/intake: mounted ProtocolBuilderView still uses /api/gemini/methodology-proposal and client researcher facts; R19a local-loopback-only/no cloud and durable gateway recorder maintained, but exact resulting human adoption needs separate server proposal/approval boundary; no configured real local general model/provider or live credentials. Not silently represented as accepted, no forced generic provider fixture in this bounded domain/checklist change. Existing deterministic human protocol, exact Methods and literature/qualitative/systematic writing unaffected.
- Final exact TypeScript lint PASS; focused96/96 (7 files; additional exact rederivation validated in full); full unit993/993 (139 files,22 emulator-only skipped). Verify unsupported/missing historic output hash, altered output, wrong scope/actor, exact artifact digest, immutable duplicate and forged decision rejected. Actual browser359/359, two synthetic users / three project types. Current search accept and distinct exact rejection with outsider403, wrong ID403, replay403 and override409; actual owner ledger shows Accepted/Rejected separately from model Proposed and malformed output Failed. Actual quantitative ZIP disclosure accepted1, rejected1, failed1 with history Unknown. Actual mixed qualitative candidate disposition (one Accept, one Reject) reads Edited & Accepted and no automatic assignment; separate reviewer inspect denied; actual qualitative archive records current mixed decision. Both revoked qualitative and revoked systematic search decisions remain historical; all prior quantitative/qualitative/systematic review-only exports retained. Exact fixture calls model5 (4 valid including rejected proposal +1 malformed), retrieval4, registry4, localSuggestion1, zero real provider requests. No real private data, fee, actual scientific approval, publishing or deployment.
- TQ056 and TQ064 PARTIAL conservatively pending generic local methodology/intake exact attribution/authored adoption, full historical disclosure completeness and real provider/host acceptance. Original count68/98 VERIFIED (69.4%),30 PARTIAL unchanged. No final manuscript publication.

- Final gate: actual isolated demo Firestore/Storage rules22/22, production build and TypeScript lint PASS, compiled root/health200 and anonymous ledger, accept/reject, qualitative candidate review, review formats and final export401. Exact98 unique objectives68 VERIFIED/30 PARTIAL; git diff check PASS. No deployment.

#### R19c — exact local generic intake/methodology proposals and human adoption (TQ-VSC-056/064 PARTIAL)
- Exact baseline 7d1f2d3b6d27b51a2a3026b0c4028bbde971b82a tree 721e585846684c690fabaf9a5921d7043d4fc4eb. Generic real UI previously accepted client-assembled inputs and local AI workspace flags. Retired authenticated arbitrary legacy generic and methodology endpoints (no new model call). New server-owned version/revision-bound Public saved project owner workflow, explicit local processing consent, immutable operation receipt before model request, narrow allowed exact saved planning fields, missing facts explicitly unresolved; no uploaded raw files, confidential data, remote provider fallback or invented evidence. Actual numeric-loopback HTTP adapter strict schema, output/event hash and request binding, unavailable or malformed response no candidate.
- New mounted intake and methodology panel: inspect exact proposed field text, separate explicit owner confirmation of planning-only status, adoption/edit/reject, saved immutable attributable domain decision and shared gateway disposition in one transaction. Intake note remains separate (does not overwrite canvas); methodology atomic exact versioned researcher-approved planning fields, never proof of performed methods. Legacy AI workspace fields read-only; downstream governed quantitative and qualitative Methods require exact current owner-adopted workspace, source proposal and gateway artifacts/disposition, no client flags as authorization. Saved-context or reclassification/authority changes make recorded decisions historical; no silently inferred historic model use.
- Corrective loop: real browser initially passed intake and methodology actual adoption, stopped on the test helper resolving an unrelated seeded project version (safe 409); corrected project-specific version, strengthened post-adoption current receipt inspection and downstream ledger revalidation, keyed UI project scope, replaced three obsolete tests expecting insecure legacy direct mutation. Lint/focused11/11 and full unit995/995 (140 files,22 emulator-only skipped).
- Actual authenticated isolated browser377/377: two users, three scientific workflow types and separate new Public project. Unclassified project denied, explicit consent, numeric-loopback actual HTTP intake edited note, no canvas mutation; methodology proposal preserves reviewed saved design and missing sampling truth, exact edited adoption persists, new server version+current inspect, outsider403, wrong digest409, replay409, explicit rejection, unavailable model no fallback, changed exact context denies stale candidate and holds old ledger decision historical. Fixture calls model5/retrieval4/registry4/localSuggestion1/generic actual HTTP4, zero live requests. No real local LLM evaluation, external transmission, real dataset, paid call or production deployment.
- Original TQ056/TQ064 remain PARTIAL conservatively: actual configured real provider/host, independent model-quality acceptance, historical whole-project disclosure coverage remain unverified. Original count68/98 verified (69.4%),30 partial. Known server history is bounded and unknown beyond receipt evidence; final release remains Hold.
- Final exact gates: isolated Firestore/Storage rules22/22, production build PASS, compiled root/health200 and anonymous new generic generate/inspect/decide, ledger, final export and both old arbitrary routes401. Git diff check PASS; original crosswalk98 unique,68 verified/30 partial. No deployment or publication.

#### R20a — complete 20-ID runtime inventory and closed model-agent dispatch (TQ-VSC-085/052 PARTIAL)
- Exact baseline cc93dd8d87d964bbbacf4df9a856b089e0ae270d tree69a878ad33ce62cdaa86a12af2a36c37dca1da7f. Original085 requires each registered agent's permitted inputs, prerequisites, schema, missing-data behavior, tools, human review, transition, failure; explicitly writer cannot create source, Results cannot execute stats, retrieval cannot write manuscript, reviewer cannot autoapprove, editor cannot add unsupported claims, export cannot bypass gates.
- Audit actual current mounted language gateway: four exact proposal boundaries only: saved Public intake, search plan, methodology, synthetic Public qualitative code suggestion (last only fixture-tested, production unavailable). Server runtime inventory lists all 20 IDs once; 3 scoped deterministic routes literature retrieval/compliance preflight/integrity preflight, 13 autonomous agents unavailable and describe actual manual/deterministic alternative when present. Scoped preflight is not official validation or full autonomous agent. No generic frontend invocation, no arbitrary client tool/scope or fake success. Registry declaration and runtime binding intentionally distinct (some legacy aspirational metadata differs from actual bounded schema).
- Production and isolated fixture gateway constructors enforce authenticated exact project/actor/owner, mounted schema ID/prompt version, exact response top-level required field set, exact input artifact types and privacy/provider allowlist, no callable tools or non-Public context. Domain-specific validators still independently enforce nested shape, exact saved facts and candidate constraints, pre-call consent/receipt, output provenance and human dispositions. Qualitative fixture override only in isolated UAT; production route remains unavailable. Test-only bare gateway unit construction is not a mounted route.
- Read-only Owner API and mounted ledger disclosure list all registered contracts as scoped model/configuration-required, fixture-testing only, deterministic or unavailable, no provider health inference or execution. Other user denied, no input accepted and no automatic next agent/scientific approval. Old generic direct frontend contract declared denied.
- 41 new independent registry/plan/runtime tests: enumerate exactly 20 named ID/stages; every role, invalid workflow kind/stage/project, no inputs, extra/duplicate input, allowed tools uniqueness, human review and no auto transition. Each language binding positive, wrong actor/project/role/schema/prompt/field/type/duplicate/controlled tool/privacy/provider negative; all other language calls unavailable; production qualitative denied. Existing exact domain adversarial and provider failure tests kept. Focused initial67/67; initial typecheck caught widened fixture stage type, corrected; final TypeScript and full unit1036/1036 (141 files,22 emulator-only skipped).
- Actual authenticated browser382/382: owner compiled source UI registry listing, configured-only and unavailable distinction; owner inventory exact20, other account403, forged agent invocation body400; all actual mounted model/approval, quantitative/qualitative/systematic review-only prior paths. Exact isolated fixture call counts model5/retrieval4/registry4/localSuggestion1/generic HTTP4, zero live model/API provider requests. No real data, scientific approval, final submission, deploy or spending.
- Original085 remains PARTIAL: 20/20 declaration/planner/runtime-denial coverage, four mounted model fixture schemas and scoped manual/deterministic workflows proven; thirteen autonomous implementations unavailable, provider quality/configuration and complete runtime contract across all planned agents not proven. Original052 also PARTIAL: no automatic dispatch chain and actual diverse governed workflows remain separate. 68/98 VERIFIED (69.4%),30 PARTIAL.
- Final gates: production build/lint, isolated Firestore/Storage rules22/22, compiled root/health200 and anonymous runtime inventory, generic/ledger, legacy agent/methodology and final release401. Git diff check PASS; exact crosswalk98 unique,68 verified/30 partial. No deploy.

#### R20b — actual same-project autosave conflict/version/reconnect and immutable revisions (TQ-VSC-091)
- Exact baseline 2bc38b1c075c899bf1060bbf37b83d6d8ab5f88d tree1dac7206ef08fa1b132beffce432b68a16d65379. Actual audit: autosave pre-read could use cache, in-flight acknowledgment could prematurely show Saved for newer dirty text, failure loop immediately retried, project/actor switch could receive stale acknowledgment, archive/membership changes skipped version increment, rename ignored failure, project open used list cache. Firestore rules permitted unversioned direct writes and sealed legacy dataset/section alterations. Legacy literature/Results revision permitted stale/null parent replacing latest draft head, standalone inspect/export treated superseded draft as current.
- Fix: scoped project+actor pending/in-flight state, exact server pre-read and transactional version compare on write, version-independent latest edit fingerprint, truthful Saving/Saved/Offline/Failed/Conflict, no endless retry, explicit retained-text conflict with deliberate discard and server reload, manual failed retry and unload unsaved warning. No offline durable local disk or blind conflict merge: unsaved text retained in live tab only; closing/discarding explicitly loses uncommitted text. Project manager opens exact server copy, visible failure and rename result acknowledgment, metadata archive/trash/member changes transactionally increment version and record immutable history, initial project+version snapshot atomic. Hard deletion disabled in this client service; trash preserves history. Actor/project switch never acknowledges old operation into new scope.
- Security: client rule requires exact next integer version (legacy missing version treated as 1), coauthor cannot change role/owner/member/organization/sensitivity/archive/trash fields, sealed legacy dataset/analysis/section/ethics/author/source/claim arrays protected in addition to existing v2 proof. Actual governed receipt paths untouched. Version history create metadata checked against getAfter authorized project version/title/section count and actor, no rewriting snapshot. No claim of unbounded historic version reconstruction: project snapshots metadata, manuscript draft bodies remain exact immutable server receipts. Literature/Results drafts now require current exact parent head and reviewed parent before revision, superseded draft export/review blocked, historical digest/review preserved; all other existing exact section-head gates held.
- Corrective tests: first complete UAT hit actual nonexistent-project read permission in creation transaction; unique new ID atomic create+snapshot no nonexistent read, v1 update conflicts. Second UAT passed actual replacement dataset and revision history, atomic creation, but reused modal Create tab on later project opening; manager now defaults list. Focused actual same-project passes first three offline/same-owner scenarios and collaborator exact save, then test-only Vite SDK import duplicate module instance blocked history; replaced with authenticated genuine Firestore REST direct-rule/history assertions (not privileged Admin). Focused actual7/7 passed, zero fixture/real providers. Full exact browser397/397: separate live same-owner sessions and authorized coauthor; server versions v2,3,4,5 exact; stale and offline-conflict retain local text, explicit reload, nonconflicting actual reconnect saves, role/seal/dataset/section immutable, forged REST patches denied, exact service stale/locked conflict, history monotonic and attributed; actual original governed analysis replacement independent hash/ID, old result hash held, new approval absent and old hash rejected. Actual current manuscript revision new parent with historical old digest/review, stale parent denied. All previous quantitative/qualitative/systematic review-only workflow regression, prior receipt revocations and fixture count unchanged (model5/retrieval4/registry4/localSuggestion1/generic HTTP4; no live calls).
- Focused104/104 (autosave, concurrency service, Results and literature routes), full final unit1039/1039 (141 files,23 emulator-only skipped), TypeScript/build PASS. Original091 acceptance locally demonstrated: actual same-project authenticated concurrency, stale save, conflict detection, real offline/reconnect, immutable approved artifact guards, versioned dataset replacement and manuscript history with truthful autosave state; Failed/no repeated retry verified separately in hook tests. Production host/quota/network and long-lived offline draft persistence beyond tab remain separate; no publication readiness, real data, deployment or fees.
- Final exact gates: Firestore/Storage emulator23/23, TypeScript+production build PASS, compiled root/health200 and anonymous manuscript draft/inspect, analysis result draft/inspect, agent inventory and submission export401. Git diff check PASS; crosswalk98 unique,69 VERIFIED (70.4%),29 PARTIAL. No deploy.

#### R20c — close unsafe writing-insertion routes and verify all manuscript families (TQ-VSC-004)
- Exact baseline 45924d5e70222f2563d2b6aad7f410bb4069678c treea5f357eaec220297e77b7f381cd625b739946be6. Audit actual mounted steps 4/7/8/10: real research uses scoped draft views only; legacy WritingStudio still had direct insertion controls and legacy apparent client approval flags in helper; persisted project demo role mutable; literature section matching broad title exclusion and Results substring could permit ambiguous custom headings; matching bare numeric token in evidence could wrongly relabel variable/unit/group/negation.
- Corrective implementation: legacy studio component itself demo-only, real direct callbacks and legacy approved-analysis/figure/table selectors reject all local flags; only exact server receipt draft paths for real research. Persisted projects cannot create or switch to demo via client; genuine demo fixture remains isolated/local-only, explicit synthetic examples are not fallback numbers or study findings. Literature retrieval and quantitative analysis real workflows reject demo project. Closed named section families, exact Introduction/Literature/Background vs Methods/Results/downstream, ambiguous custom heading fails closed. Numeric-bearing author literature claim approval and re-use now require exact whole direct-supported sentence or passage (Unicode digit and common English number-word detection), not numeric-value whitelist. No invented paraphrased quantitative inference; author human evidence assessment still not independent scientific proof. Reject unsupported result/test wording in reported planned Methods and quantitative claims in qualitative findings/limitations; numerical method configuration stays recorded as planned, and actual numerical Results exclusively generated from current exact local result/wording receipt and explicit separate researcher approval. Synthetic research simulation inputs remain labeled synthetic/review only, never measured observations or final publication-ready. Existing exact reviewed downstream excerpts, report receipts, figures/tables and export dependencies retained.
- Corrective iteration: focused scientific guard/legacy/real drafting tests initially failed a qualitative rejection error message assertion; retained explicit unsupported quantitative claim wording; full unit1042/1042 (142 files,24 emulator-only skipped). New tests verify same value different units/groups, negation, numeric words/full-width digits, wrong section aliases, unsupported result phrases; legacy direct-statistics tests updated to require demo-only, real flags are insufficient. Rule test rejects persisted demo mutation/creation.
- Real authenticated full Chromium407/407: actual quantitative, qualitative and systematic Introduction drafting by current saved claim selector, five other section selectors denied in each; all six Sections per research design actual mounted drafting and separate review (Methods, quantitative Results with forged/unknown approval recovery and text payload rejected, qualitative Findings and systematic Findings, Discussion, Conclusion, Abstract exact transitive excerpt selection). Source exact synthetic passage “The synthetic fixture recorded 12 plot labels.” is lawfully fixture-indexed and separately verified; forged “Crop yield increased by 12%.” denied despite same token, exact whole literal approved, then drafted. Unsupported legacy generic/freeform routes and final release held, prior immutable/stale/revoked/cross-project/role checks retained. Actual three review-only export formats/archives independently checked, no synthetic measurement claim or raw private data. Fixture provider counts unchanged model5/retrieval4/registry4/localSuggestion1/generic HTTP4, zero live provider requests.
- Original004 VERIFIED for local no unsupported automatic UI literature/statistical insertion; no broad semantic scientific-truth assertion or external journal approval. Original005 remains PARTIAL: real literal numeric claim source context hardened and exact governed numerical Results/provenance; full numeric-evidence schema and removal of value-only validation in legacy/manual helpers, individually grounded captions/supplements and all researcher-reported planning numbers remain separate. Count70/98 VERIFIED (71.4%),28 PARTIAL. No deployment or release.
- Final gates: lint/build PASS, actual Firestore/Storage emulators24/24, compiled root/health200 and all six real draft families plus legacy freeform and final export anonymous401. Git diff check PASS; crosswalk98 unique,70 VERIFIED/28 PARTIAL. No deploy.

#### R20d — legacy numeric Hold and exact comparison visual provenance (TQ-VSC-005, partial)
- Exact baseline 0721cae3f5546dc81fcb9bf72e708f6a7473177a tree63c0a4c367ad11d9e3c2da741ae6f7cd159f6ced. Audit: real mounted literature/quantitative Methods and Results/qualitative/systematic/synthesis paths already re-resolve precise current source passages, author-reported protocol and deterministic exact computation/wording, transitive reviewed excerpts; R20c denied legacy real injection. Legacy unmounted validator nevertheless accepted same numeric value across unrelated measure, unit, source and method on caller-controlled numeric flags, and its 'N of N' exemption let sample counts bypass; preview evidence parsed summary strings and marked unreviewed Completed results Verified.
- Corrective implementation: legacy numeric validator holds empirical text regardless of caller flags, including all ten content surfaces, bare decimal reuse, 'N of N', common number words/Unicode, while narrow structural and citation numbering remain separate. Preview records are exclusively typed finite numeric fields, uniquely path-bound, Unverified, no regex-derived threshold/prose or blind approval; real legacy selector blocks numeric before calling tool and selection verifies own exact unit not cross-claim pool. Prior historical records not mutated. Actual governed quantitative full receipt path is separate and remains available; reports explicitly distinguish author-reported planned protocol from performed computation and synthetic inputs from measured data. No semantic truth claim.
- Governed comparison review V2 table/figure from exact current reviewed Welch/paired/bootstrap results emits explicit one-record-per-row field path, value, measure, input outcome/physical-unit-not-established or count/dimensionless, named algorithm, current dataset/plan/result hash and analysis ID; simulated resample count specifically differentiated. Binding includes rendererVersion2 and exact bytes; older V1 artifact review does not silently approve new V2 bytes; prior historical data retained. Current receipt binding checked on every review/export, not client-selected output. Actual table JSON and SVG, reviewed Results provenance supplement and all current review-only formats retained; unknown/unsupported other figure or supplement variants held. No raw data, fees, provider, deployment or journal send.
- Focused42/42, full unit1047/1047 (142 files,24 emulator-only skipped), TypeScript/build PASS. Actual authenticated isolated browser409/409: prior all six sections across all three research families, same token wrong context denied, exact source and analysis receipts, visual rendered/owner explicitly reviewed and actual ZIP SHA/values/field paths/algorithm/dataset/plan checked independently; forged client unit and outsider denied, withdrawal invalidates selection; prior supplement, synthetic/no-publication and cross-project/stale guards remain. Fixture-only requests model5/retrieval4/registry4/localSuggestion1/generic HTTP4, no live providers. Original005 PARTIAL: full required per-number server NumericEvidence schema across every textual surface, author-reported protocol provenance and all possible figures/supplements remains incomplete; no unsupported legacy numeric path accepted. 70 VERIFIED/28 PARTIAL (71.4%), 98 unique originals.
- Final exact security gates: actual isolated Firestore/Storage24/24; compiled production root/health200 and anonymous publication visual-review/formats, manuscript and analysis result drafts401; lint/build/diff PASS, crosswalk98 unique70/28. No deployment.

#### R20e — authoritative numeric occurrence ledger in current reviewed archives (TQ-VSC-005, partial)
- Exact baseline 153bf29212030d29bc523cabc74ae1912697dbb5 tree ca1712d24855ccef6d056c0dc9afcca2328f0790. V2 review package derived from exact currently valid server-resolved immutable reviewed heads in one transaction; manifest and package digests bind each per-section numeric record. Schema includes ID, literal value/normalizedValue (no inferred conversion), unit, sourceType/sourceId, datasetHash, analysisRunId, variableName, evidencePassageId, verificationState, createdAt, exact raw token/UTF-16 offsets, context/receipt digest and source excerpt coordinates. Numeric occurrence count bounded 512/section and existing package byte bounds; V1 package receipts not mutated or silently reapproved; regenerate and separately review V2.
- Literal literature numeric occurrence belongs to exact current directly supported sentence/evidence receipt; mismatched context held. Exact governed Results occurrence bound to current result/dataset/run and wording digest, explicit synthetic status. Systematic bounded report-level flow counts tied to current cohort; exact selected finding passage proof, ambiguous multiple sources unverified. Current author-reported planned protocol/qualitative wording is explicitly Unverified as performed; downstream exact excerpt carries upstream receipt/digest and coordinates, no new independent verification. Internal citation/result labels separately administrative (not empirical); unknown units and ambiguous compound number words, Unicode digit forms/decimal separators remain literal/unresolved, no fabricated values. Review package blocker identifies unresolved context. Existing V2 comparison rendered field/label/exact result hashes maintained; optional reviewed Results JSON supplement includes numeric ledger under exact binding digest. No raw source passage, corpus/CSV, scientific certification or final approval.
- Focused4/4, full unit1051/1051 (143 files,24 emulator-only skipped), TypeScript PASS. Actual authenticated isolated Chromium413/413: independently parsed all six JATS section texts and V2 ledger exact UTF-16 token offsets, immutable section/draft digest, direct source-12 literal and evidence ID, quantitative result/run/dataset hash, qualitative held reports, systematic flow, exact current upstream excerpts/administrative labels and no raw source passage. Existing adversarial wrong-context same-number claim, forged result text/approval IDs, forged-unit visual, stale/withdrawn/mixed-project/outsider paths all still denied, current verified figure/supplement and complete all-three-family archive paths retained. Exact fixture requests model5/retrieval4/registry4/localSuggestion1/generic HTTP4; no live.
- TQ005 remains PARTIAL honestly: exact computed result wording and reviewed field visual provenance exist, but all prose numbers are not individually mapped to typed method-specific result fields and physically confirmed units; upstream excerpt interpretation, multiple supporting sources, unparsed ambiguous numeric forms, researcher-reported protocol and additional unsupported figures/supplements require explicit human assessment, remain Hold. Original 70 VERIFIED/28 PARTIAL (71.4%),98 unique. No deployment, real data or publication.
- Final gates: actual Firestore/Storage24/24, compiled production build/root+health200 and anonymous publication package/inspect/formats/visual-review401, git diff check PASS.

#### R21a — genuine local CSL citation processor and reviewed target mapping (TQ-VSC-038)
- Exact baseline 870d217ce7c13760a411d34d709f30a5ed0a8e5b tree e8be76f6500944d7eaa83ff6f742f80cc41ded1b. Audit: prior cslStyles handcrafted compatibility formatter is isolated to legacy demo writing/export preview; real governed reviewed manuscript preserved exact internal section-scoped labels and bound BibTeX/RIS/CSL JSON, but no genuine CSL processor. Existing /usr/bin/pandoc 3.1.11.1 built-in citeproc verified; inspected npm citeproc metadata (CPAL/AGPL), did not add linked copyleft package. Official CSL styles pinned upstream cb48cd7d87775107205251303bc04bd37065885d: Chicago author-date 18th (SHA 002fade78d7e4fe9d42936a16b43a8066b097013f6255df40b1bfba6631eff9b) and IEEE numeric (c8f17757889a834a38165e791994e9f0b79e228fc909c797876b6ca6f6138737). Both unmodified CC BY-SA 3.0 data files with original attribution/licensing and source notice. Vancouver filename returned 404; do not substitute another style.
- Implemented server-only bounded genuine Pandoc one invocation for section/source-scoped in-text labels and bibliography, precise style ID/file/digest and exact bound reference ID/metadata/order. Fixed binary/version, temporary mode-0600 files, scrubbed environment, --sandbox --fail-if-warnings, timeout/size/output bounds, no remote resource/filter, no user XML upload or arbitrary path. Explicit review preview choice or exact current researcher-reported target-outlet mapping only (unknown, custom required variants, absent style/runtime/digest mismatch => Unavailable; no fallback). Current Public owner-only reviewed package route checks current exact receipt before/after; no changes to reviewed manuscript, no final journal conformance. Actual archive citation-style-report records deterministic result or truthful Unavailable, exact file hash, package digest; existing BibTeX/RIS/CSL JSON and all exact formats retained.
- Corrective iterations: initial TypeScript union test diagnostic reason fixed; genuine Chicago initial subprocess took just over 5s, adjusted focused test timeout to 20s while retaining bounded 10s citeproc runtime. Actual focused15/15 inclusive legacy compatibility and mounted view, all actual author-date literal formatting and numeric repeated numbering/order independent golden checks. Full unit1054/1054 (144 files,24 emulator-only skipped), TypeScript PASS.
- Actual authenticated Chromium425/425: quantitative mounted Chicago and IEEE preview succeeds, exact CSL ID, unknown reported/explicit styles unavailable, extra XML400, outsider403, revoked qualitative receipt403; actual qualitative reported IEEE target profile unverified remains Hold, archive contains genuine numeric formatting preview and exact metadata; quantitative/systematic unknown target reports unavailable and empty citation arrays, all three six-section archives/direct raw formats/numeric ledgers independently validated. Exact fixture requests model5/retrieval4/registry4/localSuggestion1/generic HTTP4; no live model/private data/fees. Original038 VERIFIED under explicit representative author-date/numeric acceptance (local architecture, not all journal templates/official guideline, exact full typography or hosting certification). 71/98 VERIFIED (72.4%),27 PARTIAL. Production must supply exact local audited Pandoc binary and pinned asset files; missing runtime fails closed, no deployment.
- Final exact gates: actual isolated Firestore/Storage24/24; compiled production root/health200 and anonymous publication/citation-style-preview/formats/package/inspect401; build/diff PASS, crosswalk98 unique71/27.

#### R21b — project-scoped server storage and historical token exposure audit (TQ-VSC-015, partial)
- Exact baseline 11e742e5050063f0bc24e4dc537fd2e385010fcc tree 4aa4618e6b0547a1bf8ec39d504a4fe508ddd1d5. Audit: client legacy Storage reads allowed getMetadata/getDownloadURL and Firestore historical file records could expose raw bearer URL to even authorized members; rules cannot revoke already distributed bearer links. New native Admin private path had no token field in emulator; production IAM/lifecycle was still blocked.
- Corrective implementation: proposed local rules deny every direct raw legacy or new object read/write/metadata/delete/unlock and raw Firestore file/audit read/write. Existing legitimate current project members (Owner, Corresponding Author, Co-author, Supervisor, Statistician, Reviewer, Viewer) retain exact legacy file-ID byte access via authenticated sanitized server-only route, no raw paths/token, strict project receipt+single segment path, bounded allowlisted content metadata/size, exact SHA/generation, fresh exact current role transaction and metadata generation recheck, immutable audit. No file/metadata rewrite, deletion or role expansion of existing real records. New native private owner-only upload/read refuses any token field including empty/null, verifies current metadata generation before receipt/access, no URL. Deployment may lower max upload 1KiB–1MiB using TEHQIQ_PRIVATE_FILE_MAX_BYTES; invalid config fails closed; hard JSON/browser 1MiB ceiling, historic valid private receipts still readable regardless of lower upload limit. MIME allowlist and basic file signature/text/JSON validation only, no malware scanning. Production private and legacy route deliberately Not Configured; never deploy new rules alone until actual bucket IAM, historical token remediation, existing legitimate byte access and server migration are independently verified.
- Corrective iterations: focused16/16 passed; first full unit failed obsolete direct rule text expectation, fixed to actual all-client denial; editing that test triggered an active Vite page reload, reran browser after no edits. Second actual browser correctly found user A is intentional existing Reviewer of user B's project, not outsider; corrected fixture expectation to preserve actual legitimate role access while testing genuine outsider B before membership. Added exact 2048-byte active isolated server cap + MIME negative, token field presence checks, generation recheck. Final unit1057/1057 (144 files,24 emulator-only skipped), TypeScript PASS.
- Final real authenticated browser432/432: actual native private upload/read exact hash and no URL/path/token, two immutable server-only private audits, outsider and authorized coauthor private denial, configured 2048-byte cap413 and malformed PDF415/forged URL400; even owner raw SDK/storage object and metadata, historical Firestore record, wrong/no token denied; legitimate owner/coauthor/Reviewer legacy server read, two projects same file ID exact distinct bytes, outsider denied, three immutable owner-project legacy audits. Native Admin GCS emulator confirms new object has no download-token field. Actual known intentionally seeded synthetic historical bearer token still **HTTP200** despite denies, and after isolated synthetic custom-token metadata removal **HTTP200** again, bytes and generation unchanged. This is a measured negative result, not successful revocation; no actual historical file, credentials or token changed. Existing full three-family workflows and fixture-only provider counts model5/retrieval4/registry4/localSuggestion1/generic HTTP4 remain intact; zero live provider requests.
- Original015 remains PARTIAL: cross-project unauthenticated/unauthorized app/SDK access denied but distributed historical bearer-token invalidation was not established and can bypass rules; actual target-bucket IAM/token lifecycle/authorized migration and production server access still unverified. Original 71/98 VERIFIED (72.4%),27 PARTIAL. No production deploy, no live files, no malware scanning claim.
- Final exact gates: repeat actual Firestore/Storage24/24 PASS, compiled production build/root and health200, anonymous legacy/private GET and private upload POST401, git diff check PASS; crosswalk98 unique71/27.

#### R21c — mandatory governed-operation audit and exact membership changes (TQ-VSC-013)
- Exact baseline bca05801cbec4048515c919344e91441d99e7ce9 tree 49d44f2e4569df1bf693dc38ac28bd10db6462c7. Audit found old project team form fabricated UID from email; legacy client-supplied audit append could claim privileged actions without corresponding actual operation. Proposed current server route requires existing verified enabled Firebase identity, owner, exact version, nonowner role, rationale and trusted integrity. No email/invitation or real account created. Same transaction mutates project/version, immutable membership change and audit. Firestore raw membership add/change and audit writes denied, including owner and forged initial membership. Legacy self-report append and obsolete privileged transitions explicitly disabled.
- Exact route mapping covers current role, literature plan/result/source/claim/evidence decisions, quantitative input/output/review/revocation, generic local AI disposition, qualitative coding/suggestions/review/disagreement, systematic cohort/title/fulltext/gap decisions, six manuscript-section and package/visual reviews, specialist assignment/review/response, reported ethics/declarations and personal signoff/withdrawal, generated review-only outputs/archives. Atomic store stages exact same-project mutations, validates current actor/role, captures before/after digest/state and immutable actor/entity/project/time/rationale/evidence IDs; append failure aborts actual mutation, replay/read inspection is not a new approval, standalone successful export is generation-only, not proof of receipt or publication. Owner latest 100 new events authenticated readback verifies every digest, no raw source/data/model payload, no claim complete historical audit or scientific validity; separate existing immutable detailed receipts and file audits retained.
- Corrective iterations: initial regexp syntax diagnostic fixed; first full browser found stricter Firestore read predicate not compatible with actual project list query, restored query-compatible current member read without weakening direct write/role/approval enforcement. Final two actual full Chromium runs pass; final launcher independent post-run synthetic DB inspection 143 exact audit events, correct hashes, actor/entity/scope/rationale/evidence fields, before/after bindings and successful generation-only output digests across all three research families and generic AI. One pre-run test assertion corrected to require declaration events on actual owner project, not unrelated qualitative project.
- Focused atomic failure/rollback and cross-project write tests pass; full unit1060/1060 (145 files,25 emulator-only skipped), actual Firestore/Storage25/25, lint/build PASS. Actual Chromium441/441 includes real existing distinct owner/coauthor identity role change and negative raw owner/outsider/client legacy history, role/email/no fake UID, exact trusted audit readback, existing real workflows and prior legacy storage privacy regression unchanged. Exact fixture model5/retrieval4/registry4/localSuggestion1/generic HTTP4; no external calls. Original013 VERIFIED local current privileged audit forgery acceptance only; historical completeness, production migration/security and real scientific certification are not established. 72/98 VERIFIED (73.5%),26 PARTIAL.
- Final exact gates: compiled production root/health200 and anonymous membership/role, trusted-audit, legacy audit and publication formats401; diff check and original crosswalk98 unique72/26. No deployment.

#### R22a — truthful common governed operation status and actual manual/legacy parser failures (TQ-VSC-073, partial)
- Exact baseline 284d9b55c15186c3712b9586bbe5ce42e214e12a tree 715d209de42c3d16726d6ab9c641e58e2bf38dff. Audit found failed persisted statistics had normal notice, all-provider governed search showed durable state Completed, manual search returned `completed` regardless of provider coverage, DOI failure showed green shield, browser-direct missing-citation candidate search silently collapsed failure into empty results and lacked governed Public gate. Some review mutations accepted HTTP 200 without expected receipt.
- Shared response reader validates object JSON, rejects HTTP or logical failure (including HTTP200), preserves intentional durable failure receipts only with caller opt-in, checks configured exact mutation status, sanitizes bounded error explanations/no URLs/tokens/stacks, and explicit accessible operation feedback gives Running/Failed/Not Configured/Pending/Partial/Needs Review/Completed, old completion hidden when running or failed. Applied to 18 governed workspaces. Local analysis failure displays retained failed output, not completed review; literature all-failed/partial and source registry unavailable are explicit, proposals/review pending distinguished. Current systematic, specialist, author mutations check exact status. Existing scientific provenance and gates unchanged.
- Manual discovery derives coverage from actual per-provider outcomes, all errors/not-configured distinct from successful zero results, partial coverage permits explicit review only. Exact project/search ID, status/coverage/count consistency before local save. DOI exact metadata validated, failures no green success; reference parsing and protocol no-labelled-field failures do not claim imports/extraction; protocol bounded UTF-8; demo data ingestion local parse clearly Needs Review. Unsafe duplicate browser-direct candidate lookup no longer invoked; button directs to existing authenticated Manual discovery or governed search with exact public-query consent rather than silently pretending results. No live requests, private data, fees, or publication.
- Corrective iterations: first scoped common change full 451 actual browser and 1095 unit passed. Additional manual/source/protocol paths, explicit proposal/hold states added, final focused48/48 and full unit1098/1098 (146 files,25 emulator-only skipped), TypeScript PASS. Final actual two-user Chromium456/456: browser-route injected HTTP200 logical failure, invalid success receipt, 415/409/503/500 across search proposal, document indexing, analysis, qualitative, three-family manuscript review, publication review/ZIP, local AI; all tested no Completed state, retry actual success path. Actual UI manual all-provider failed receipt, DOI error, invalid reference/empty labelled protocol, duplicate candidate alternative. Independently checked 143 existing persisted audit events; synthetic provider request counts unchanged model5/retrieval4/registry4/localSuggestion1/generic HTTP4; zero live provider calls.
- Original073 remains PARTIAL conservatively: exact durable failed local-proposal receipt recovery, complete legacy/demo partial batch behavior and independent coverage of every exposed async control remain next acceptance scope. No claim exhaustive failure tests or production behavior. 72/98 VERIFIED (73.5%),26 PARTIAL.
- Final exact gates: isolated real Firestore/Storage25/25, compiled root/health200 and protected anonymous search, evidence, analysis, generic AI and publication401; build/diff PASS, crosswalk98 unique72/26. No deploy.

#### R22b — actual failed/stale receipt recovery, demo denial and truthful asynchronous acknowledgments (TQ-VSC-073)
- Exact baseline db53882e0276275c3250485c8840e061ef876283 tree f5ac588bcaf3765311a15cb802e404425760c556. Enumerated current mounted supported async families in docs/OPERATION_STATE_ACCEPTANCE.md. Found persisted failed generic AI receipt recovery omitted failed reason; legacy demo batch could claim success despite errors, demo AI callers still attempted already-disabled freeform endpoint; demo numeric failures used normal notice; project list errors appeared as empty success; verification e-mail request failure swallowed; legacy approval callbacks did not await and closed on denied action.
- Exact generic local recovery checks immutable ID/digest/kind/current state, Failed receipt retains no proposal and shows only allowlisted safe diagnostic category, stale no adoptable output; malformed response blocked and user may explicitly re-inspect. No raw error/prompt/endpoint/provider secret. Obsolete/demo freeform AI and trusted promotion routes unavailable without network calls; actual selected demo role/batch counts zero generated, no fabricated reviewer comments or draft mutations. Existing demo manual preview remains clearly synthetic. Batch classification counts every requested item and recognizes mixed Partial, failed, skipped/cancelled, unavailable or reviewed states. Demo numerical failure shown as error. Legacy approval dialogs actually await callback, failure remains open, duplicate/disappearing pending action blocked; pre-submit cancel sends nothing. Source legacy verification explicit unavailable; current governed methods preserved.
- Current project listing uses actual server query, distinguishes offline error from zero projects and retries; late stale list response ignored. Auth known popup cancellation Pending, wrong credentials Failed, verification request not delivery, partial signup if e-mail request fails, sign-out waits for actual acknowledgment. No real account created or message sent; actual emulator sign-in and component mocks only.
- Corrective iterations: focused test selector updated from presumed Google label to actual Continue with Google Sign-In, then 49/49. First full isolated actual browser463/463 and unit1110/1110; added awaited legacy approval failure/cancellation and actual mixed-provider Partial. Final focused52/52 and full unit1113/1113 (147 files,25 emulator-only skipped), lint PASS. Final actual two-user Chromium465/465 including demo trusted lock denied with modal retained until deliberate cancel; five unavailable demo AI actions cause zero legacy model requests, genuine persisted unconfigured local receipt recovered with safe reason, malformed inspect rejected then retry returns same failed state, stale no adoptable draft, mixed-provider partial no successful complete coverage, wrong synthetic password then authorized retry, offline project list not empty then actual restored exact list. Prior all-three-family and immutable audit readback 143 remain. Exact fixture counts model5/retrieval4/registry4/localSuggestion1/generic HTTP4; no live providers/accounts/fees/production.
- Original073 VERIFIED local acceptance: supported inventory, shared truthful state/error handling, all tested failure simulations no success. 73/98 VERIFIED (74.5%),25 PARTIAL. Not guarantee every conceivable outage or real provider and no separate publication readiness closure.
- Final exact gates: real isolated Firestore/Storage25/25; compiled root/health200 and protected anonymous legacy transitions/model routes, generic proposal and publication401; build/diff PASS, original crosswalk98 unique73/25. No deploy.

#### R23a — exact eight-category trusted transition and tamper detection (TQ-VSC-021)
- Exact baseline 1978ceb8d21db7ab815af3ec0361cdbe27e7f58b tree 08dc4437a316739f950ae95ea2bb8449f3e05c14. Audit found central integrity validator treated every unsealed project valid; some guarded readers used only this validator and scattered bootstrap checks. Firestore rules already denied sealed direct protected arrays, forged seal, version/role and server history, but could not check arbitrary unsealed nested array members.
- Central `assessTrustedIntegrity` detects exact unsealed SOURCE_VERIFIED (including evidence/registry flags), CLAIM_VERIFIED/approval/link, DATASET_APPROVED, ANALYSIS_APPROVED_FOR_MANUSCRIPT (also attribution/trusted execution flags), MANUSCRIPT_LOCKED or legacy approved status, ETHICS_APPROVED, AUTHOR_SIGNED_OFF, SUBMISSION_READY. Malformed seal or digest mismatch blocks trusted operations; exact valid legacy v1 and v2 digest rules unchanged, no historical data deletion/migration. Valid seal only means digest consistent, not authoritative receipts/official scientific approval. All guarded workflow project readers including local/project membership and protected OpenRouter input classification now use centralized validation; literature/systematic/qualitative deny demo/submission-ready mutations, manual provider and DOI lookup reject suspicious persisted project before dispatch. Scalar official ethics approval and submission-ready direct client write denied; existing sealed array mutation and immutable state transitions/audit records denied including owner/coauthor. Unsealed draft arrays intentionally remain editable for legitimate drafts; unsupported direct privileged flags detectable and never authorize trusted operation.
- Read-only authenticated current member integrity diagnostic and actual Dashboard action binds project/version (stale read requires reload), exposes categories and explicit Hold, no private record data or official status claims. Actual source and claim have server-authored immutable `stateTransitions` with exact before/after privileged hashes and actor/evidence/rationale; current dataset approval, governed analysis-for-draft, source review, personal author attestation use immutable exact scoped receipts and atomically captured governed-operation audit records. Distinguish these review-only equivalents from unsupported legacy final manuscript lock, independently verified official ethics and submission-ready states, which remain deny-only. All eight generic legacy transition routes blocked, no self approval or new final release.
- Corrective iterations: stricter executable seal metadata invalidated one historical fixture missing trustedServerCreated/lastTransitionId; corrected fixture to valid v1 (not production migration). Removed redundant JSX key type diagnostic and used version/project-bound wrapper. First actual browser passed all eight sealed/direct/legacy defenses and unsealed source guard but tried reopening selected probe via correctly absent Open button; corrected explicit stale warning + switch away/reopen. Final unit1123/1123 (147 files,27 emulator-only skipped), actual Firestore/Storage27/27, TypeScript PASS.
- Final actual two-user Chromium497/497: direct sealed Owner and Co-author all eight exact privileged mutations denied, authenticated all eight legacy transitions409, outsider diagnostic403; isolated new disposable synthetic unsealed probe six direct array mutation attempts actually persist as draft flags, exact category detected server-side and governed analysis read denied403, restored clean sample, scalar ethics/submission direct attempts403. Real dashboard stale version warning and current forged source category display. Existing all-three-design authoritative source/evidence/claim, dataset/result/author review-only flows and stale/revoked/role/hash checks remain; post-run independently verified actual immutable source/passage/claim state-transition before/after hashes and 143 current operation audit events. Synthetic provider counts model5/retrieval4/registry4/localSuggestion1/generic HTTP4 unchanged, no real external request.
- Original021 VERIFIED local exact rejected-or-detectable criterion (not blanket raw unsealed array prohibition, historical validity or production migration). 74/98 VERIFIED (75.5%),24 PARTIAL. Official ethics, final manuscript lock/publication release remain unavailable. No production deploy, real data, fees or real journal submission.
- Final exact gates: actual isolated Firestore/Storage27/27 PASS, compiled build/root and health200, anonymous integrity/legacy transition/publication/preflight/analysis401; git diff checks PASS, crosswalk98 unique74/24.

#### R24a — authenticated unified research document routing (TQ-VSC-029)
- Exact baseline ecba3021fed04f091d1267b7083dbbc5c4a0bb55 tree ab509f9c7eca5486a74949d91d1adb4796287997. Existing generic router unit supported all categories but only citation-bound text/PDF mounted. Add owner-only Research document intake on Methodology workspace: <=64 KiB exact byte upload for transient local preview, explicit rights confirmation, filename/MIME/base64/row/column/flat JSON validation and current trusted draft role/version checked before and transactionally after parsing. Dedicated server-only immutable metadata receipt stores exact SHA, byte count, category, status history, actor/project/version, parser version, block/warning/error counts and receipt digest. No source bytes, filenames, raw blocks or bearer paths stored by intake; bounded ephemeral preview only. No evidence or data auto-import, independent governed analysis/source intake still required.
- Actual sandboxed PDF extraction, TXT/Markdown/TeX literal text, and CSV/TSV/flat JSON invoke existing local parser. Word/slides/legacy or modern spreadsheet binaries, image/audio/video recognized but explicitly Unsupported in secure preview; no archive expansion, no OCR, no media transcribing, no external parser/LLM dispatch. Unknown extension Unsupported; malformed PDF Failed; empty text Requires Review, no fake extraction; strict errors before parsing for invalid rights, MIME, oversize, binary text or unexpected nested JSON. Status events describe actual received/queued/classified/processing/terminal transitions, not a fictitious live background queue. No unsupported success or scientific approval.
- Focused20/20, full unit1143/1143 (148 files;28 emulator-only skipped), actual browser517/517: all 17 owner file selections UI with explicit rights, exact SHA, 13 categories, four terminal states, outsider403/rights400/MIME415; actual synthetic PDF parsed using local sandbox. Independent actual Admin SDK check of all17 immutable metadata receipts, no source bytes saved; all prior three research families, 143 exact audits and fixture counts unchanged. All previous actual role/concurrency, integrity, review-only and export gates preserved. No real provider or private data.
- Original029 VERIFIED local truthful-routing criterion, not full extraction for unsupported formats or production deployment. 75/98 VERIFIED (76.5%),23 PARTIAL. Hosted sandbox/Storage/IAM, actual provider, final submission remain unverified/disabled.
- Final standalone rules28/28, TypeScript/build, compiled root+health200 and anonymous ingestion/transition/analysis/preflight/submission401, crosswalk98 unique75/23 and git diff check all passed.

#### R25a — fixture-only qualitative theme proposal and exact human adjudication (TQ-VSC-048)
- Exact baseline remote 66d98f5cf5ba7bba56215339afb600a081c6bc9e tree 5b2fcae7b494f561c27941451d948fc2f58ca391. Original048 requires corpus, codebook, researcher/AI candidate codes, coded passages, themes/evidence, disagreement/review and approved Findings without forced numerical output. Existing exact qualitative workflow covered all except mounted model-backed theme candidate; add separately registered `qualitative-theme-suggestion` (21 named contracts, five model proposal bindings, fixture-only production-disabled). Same local gateway, explicit exact synthetic Public consent and owner approval, bounded 20 lines/8 KiB, immutable claim and result, zero-cost durable attempt/event/artifact, no external fallback. At most one provisional label with distinct existing support/negative passage IDs; no quotation fabrication/unsupported IDs, no automatic theme adoption or coding. Unresolved proposal blocks subsequent coding; exact human acceptance/rejection and rationale immutable, gateway disposition linked and audited, current reviewed Findings/Methods provenance binds theme result/review digests. Stale/revoked, invalid or nonpublic/participant, cross-role scope fail closed. Manual coding remains possible with unavailable/failed proposal; no scientific approval or production model claims.
- Corrective loops: TypeScript found in-process fixture request's system instruction lives under `config`, corrected before final unit; actual browser first run encountered two intentionally separate consent checkboxes sharing a prefix, test selector made exact; second actual browser proved theme candidate, replay and unresolved coding denial, but test expected HTTP409 for a `PREREQUISITES_BLOCKED` response; aligned test to actual existing HTTP403 for unresolved, forged and stale denial. No application weakening. Final focused63/63, full unit1148/1148 (148 files,28 emulator-only skipped), TypeScript PASS.
- Final actual two-user Chromium529/529: genuine local fixture receipt only, p1 support/p2 negative visible; no duplicate model call, unresolved manual code403, outsider403, forged reversed support/negative403; exact owner disposition persisted, label/codes remain unfilled until researcher manually enters, attributable current Accepted ledger row. Actual code comparison by distinct Reviewer, owner resolution, qualitative Findings/Methods and literature-grounded Discussion/Conclusion/Abstract independently reviewed; exact six-section package and actual review-only formats, no raw corpus or p-values/quantitative output. Revocation makes theme disposition historical, denies new proposal and downstream reuse. Independent Admin checked immutable exact theme AI disposition and144 actual operation audit events, previous fixture counts model5/retrieval4/registry4/localSuggestion2/genericHttp4; zero live provider/actual participant data or publication.
- Original048 VERIFIED local exact criterion (76/98=77.6%;22 PARTIAL). Original088 remains PARTIAL: explicit evidence quotation at Findings/export stage not enabled (current reviewed evidence is exact hashed line locators, no verbatim corpus disclosure); separate synthetic-Public opt-in quote workflow required. No live model quality or host validation, real data, fees, deployment, official scientific/journal readiness or actual submission.
- Final standalone Firestore/Storage28/28, TypeScript/build, compiled root+health200 and anonymous theme suggestion/adjudication/coding/preflight/submission401, crosswalk98 unique76/22, and git diff check all passed.

#### R25b — exact synthetic Public quote disclosure and end-to-end qualitative workflow (TQ-VSC-088)
- Exact baseline 71b0872e2cca02eba807df0a851dab45ecec32a0 tree 0d89661c98ba23e742c310bced8d5a763c0a79bb. Original088 residual explicit evidence quotation now supported only for existing current separately reviewed synthetic Public qualitative corpus/question, exact known supportive/negative theme passage and locator/hash, bounded plain text without numeric/markup/link/contact/unsupported claim wording, affirmative owner-confirmed rights and exact quote consent. Server resolves text from persisted original line, never client provided quotation; immutable separate quote approval ID/digest, actor, result/corpus/plan/review/passage hashes and reviewed theme role; no scientific or publication approval. Optional exact quote ID explicitly selected and separately confirmed for one Findings draft; no direct unapproved transcript excerpt in author fields or Methods, no private/deidentified input, no quote transfer to model, no automatic adoption. Current dependency resolver validates quote/source/role/version and exact review; separate immutable withdrawal makes selected draft and all downstream package/export stale, historical receipt preserved but no reactivation. Existing no-quote drafts retain compatibility.
- Corrective loop: TypeScript test caught unknown union approval ID type; corrected the test cast without loosening server guard. Focused5/5, full unit1150/1150 (148 files,28 emulator-only skipped), TypeScript PASS. Actual browser541/541 on first full run: actual qualitative classification, uploaded synthetic transcript, codes, separate fixture AI code/theme proposals and human dispositions, reviewed support and negative lines, independent coder comparison/owner response, exact owner quotation approval and replay, role/forged passage/hash/missing rights/fake quote ID denied. Findings selected quote with separate explicit confirmation; Methods no quote; literature-grounded Discussion, Conclusion and Abstract with distinct human review, reviewer/official compliance Hold. Six-section review-only Markdown/DOCX/PDF/LaTeX/JATS independently parsed exact approved synthetic supportive literal and SHA/locator/approval digest, negative line and raw corpus metadata absent; references parsed, ZIP CRC and manifest byte hashes checked, no forced p-values or empirical quantitative invention. Separate quote withdrawal before corpus withdrawal denied old reviewed package export, new quote preview and reapproval. Independent actual Admin emulator verified exact quote approval and distinct revoke receipt/hash, previous theme disposition, 146 immutable audit events, fixture counts model5/retrieval4/registry4/localSuggestion2/genericHttp4 unchanged. No real external/provider/participant data.
- Original088 VERIFIED local exact qualitative E2E, 77/98 VERIFIED (78.6%),21 PARTIAL. Actual model quality, genuine participant consent/deidentification, real journal verification, production deployment and final publication remain unverified/disabled. No external requests or fees.
- Final standalone Firestore/Storage28/28, TypeScript/build, compiled root+health200 and anonymous quote approval/revoke/Findings/preflight/submission401, crosswalk98 unique77/21 and git diff check all passed.

#### R26a — empirical screening, evidence-scoped gap and question reaffirmation, exact primary CSV and specialist review (TQ-VSC-087 partial)
- Exact baseline d044622f08c1b1965e11fd76474acd5c63b941e7 tree 4b7114db8de659048537deb35f9574a38f64a0ed. Original087 exact path includes classification, search/import, screening, evidence review, gap/question, methodology, actual fixture upload, input/plan approval, deterministic execution/QC/review, manuscript/citation/numeric validation, specialist/compliance/author attestations and real formats. Existing quantitative full package started from Admin-seeded classification/question/protocol/plan, direct API CSV, no actual empirical gap receipt or quantitative specialist. Add bounded authenticated owner Public empirical gap inspection/decision over up to four current authoritative exact reviewed evidence IDs, separate explicit no-established-gap assessment and exact saved approved question reaffirmation. No unsupported novelty, raw passage, model or new scientific inference. Immutable server receipt with exact question/evidence hashes, version, actor, rationale and head; if present Discussion binds and recursively revalidates current receipt, no historical forced migration. Wrong role/classification/source/current seal/question and unconfirmed scope held.
- Actual synthetic browser fixture now exercises real criteria workbench and separate inclusion (reported draft-level screening, not trusted source approval), exact owner evidence-scoped gap and question reaffirmation, role/forged source/missing reaffirmation denied; actual primary Welch CSV file picker and exact SHA/six rows, absent input rejected rather than synthetic fallback, separate input/method approval, local numerical golden and deterministic variance QC plus explicit review, exact Results wording/citation/numeric checks and six independent section reviews. Add third **emulator-only** synthetic verified reviewer, distinct from both already attesting authors, grant via authenticated owner and assign exact current empirical package, actual independent section-specific Reviewer Hold, originality/compliance unresolved; no final signoff or fake AI peer review. Two author attestations/withdrawal and genuine review-only PDF/DOCX/BibTeX/LaTeX/RIS/CSL/JATS/ZIP verified including gap and specialist proof. No actual account or invitation, no external model/provider calls.
- Focused2/2, full unit1152/1152 (149 files,28 emulator-only skipped), TypeScript PASS. Final actual synthetic authenticated Chromium553/553, third Reviewer independently scoped to same quantitative package, Admin SDK independently checked current evidence-only gap/question receipt, all150 immutable audit events and earlier exact theme/quote/ingestion receipts. Fixture counters model5/retrieval4/registry4/localSuggestion2/genericHttp4; no real provider, data, cost or deployment. Full previous qualitative/systematic paths remain intact.
- Original087 remains PARTIAL (77/98 VERIFIED=78.6%,21 partial). Exact residual same blank project actual create/classify, initial question/protocol review and saved analysis-plan link. Existing mounted draft plan editor creates empty `researchQuestionId`, blocking actual Methods on blank projects; next bounded R26b needs explicit approved question selection and end-to-end actual blank-created project acceptance without Admin seeding research content. Historical planner-only fixture is not proof of empirical workflow. Actual official ethics, final signoffs/publication, hosted/provider validity separate.
- Final standalone Firestore/Storage28/28, TypeScript/build, compiled root+health200 and anonymous gap/analysis/reviewer/preflight/submission401, crosswalk98 unique77/21, and git diff check all passed.

### R26b — actual blank project owner question-linked plan and supplied-data execution
- TQ-VSC-087 remains PARTIAL; 77/98 original acceptance verified. The browser-created quantitative project (no pre-seeded research state) now records Public classification, manually reviewed protocol, attributed FINER question approval, and an explicitly selected exact approved-question snapshot in a saved draft plan. Server rejects changed/revoked owner question linkage; historical receipts retain prior semantics. Actual uploaded synthetic six-row CSV SHA and plan bind separately approved local Welch result and separate review; outsider denied. No synthetic fallback.
- Initial whole-unit test caught four component fixtures that omitted explicit approved question selection; corrected those tests to exercise disabled-before-selection and exact snapshot. First full live emulator/browser passes 556 checks, 152 operation audits, unchanged fixture-provider call counts. Further literature/evidence/gap through same newly-created project and review-only manuscript/export remain R26c, not a publication or final signoff.

### R26c — original TQ-VSC-087 actual same blank-created empirical full workflow (VERIFIED locally)
- Same dynamically created quantitative project, no seeded research content: explicit Public project/question, owner FINER approval, fixture search plan approval/retrieval/exact import, mounted screening, lawful document upload and current registry/source/passage approval, bounded gap decision Not established and exact question reaffirmation. Manual methodology separately approved after gap; exact six-row supplied synthetic CSV re-uploaded after protocol, immutable SHA and current question-linked plan, separately approved/local Welch QC and result reviewed, exact literal result wording. All six current canonical manuscript sections independently reviewed. Exact citation/numeric provenance; author personally attested and separate authenticated emulator-only Reviewer recorded unresolved originality/compliance Hold. Actual review-only ZIP delivered by browser, independently parsed valid DOCX XML/BibTeX/LaTeX and every hash/size; no raw CSV, exact raw passage or generated fallback data. Official ethics, journal acceptance and final submission not verified or enabled.
- Full authenticated isolated UAT 585 checks, 176 immutable operation audits independently validated (including the dynamic project action inventory), fixture calls model=6, retrieval=5, registry=5, localSuggestion=2, genericHttp=4; zero real provider. Full unit 1153/149 suites; lint/build passed. Original acceptance TQ087 now genuinely VERIFIED for local review-only workflow; 78/98 (79.6%), 20 PARTIAL.

### R27a — TQ-VSC-066 formal author profile and verified personal human attestations
- Explicit researcher-reported name/contribution/affiliation (missing explicit), optional checksum-only ORCID (not registry identity), corresponding-author designation independent from access role, exact 14 CRediT roles where used. Formal author list remains separately selected from eligible existing membership, no automatic authorship. New schema v2 exact immutable package-scoped declaration and personal author-profile/manuscript hashes, actual verified Firebase account with revocation check on declaration routes, actor/email/member and current package validation, explicit timestamp and own withdrawal. No AI/system or proxy signing; historical v1 records remain read-only and require a fresh profile version for new attestation. Export includes curated reported profile and signoff timestamps, no account emails; final preflight cannot treat incomplete profile or unverified personal account as complete and remains Hold. No official/legal signature, ORCID ownership, ethics, journal or publication certification.
- TypeScript initial narrowing error corrected; focused auth/profile/literature route tests 73/73. First complete browser 591/591, independently verified actual three personal attestations (two distinct author accounts) with exact profile and manuscript hashes, but old R26a Admin collectionGroup first-record selector was nondeterministic after R26c introduced two separate empirical projects. Corrected harness to verify BOTH exact project IDs, hashes and receipt contents. Full rerun 591 checks/176 immutable audits, actual owner attempting proxy actor and direct REST forged attestation denied, own timestamp and withdrawal, invalid ORCID/role/stale/forged profile tests, separate reviewer denial. Full unit1157 (150 files), lint/build, prior all three research-family workflows, no real external provider or actual identities. Original066 VERIFIED locally: 79/98 (80.6%),19 partial.

### R27b — TQ-VSC-065 contextual ethics scope and manuscript-bound owner-reported assessment
- Real Ethics Workspace now mounted in methodology and publication; exact current six-section reviewed package, verified owner only, immutable applicability Required/Unknown/Not applicable, concrete scope/rationale, committee/institution/approval ID/date, consent, waiver/reference, registration/protocol and privacy. Missing explicitly null, malformed/future date or placeholder rejected, no fabricated approval, no raw participant evidence. Exact project study type/legacy ethics signature/package review/manuscript SHA; separate owner withdrawal and attributable atomic operation audit. Only bounded secondary public-report systematic scope with proven current report synthesis, no contradictory required flag, no primary empirical/corpus data and explicit no primary human/animal/identifiable records confirmation can be locally Not applicable. Required, missing, unknown, stale, invalid and withdrawn scope remain Blocked; other designs held rather than inferred exemption. Final release, independent ethics approval and official waiver remain disabled.
- Corrective iterations: TS test local variable collision and qualitative workflow object length fixed; expanded actual full systematic package test exceeded default 5s and now has bounded 30s test timeout. Focused68/68, full unit1157/150 files, lint/build pass. First real browser native disabled option rendered correctly but Playwright generic disabled assertion misread; corrected direct DOM disabled property. Full authenticated rerun607 checks, 179 immutable operations, Admin independently verified quantitative Required and withdrawal receipt and secondary N/A scope exact hashes, forged/invalid/wrong-role denied, source revocation stales scope, no official approval/final export. Original065 VERIFIED locally; 80/98 (81.6%),18 partial.

### R28a — TQ-VSC-067 authoritative computed review-only journal compliance
- Real Journal Compliance now uses exact current reviewed package and selected immutable reported profile, per-requirement source URL/date/version/state, actual selected sections and word-like counts, abstract, bound unique DOI references, actual reviewed selected figure/table/supplement counts, local CSL preview outcome, current scoped ethics, formal author attestation/independent reviewer, author-reported data-sharing and AI disclosure and bounded known ledger. PASS only local exact facts; unverified within-limit comparison WARNING, exceeds/missing required BLOCKER, unknown/free-text/external policy NOT VERIFIED. All 18 requirements explicit with old 8-field immutable profile preserved. No invented official policy, source retrieval, journal acceptance, actual typeset conformance or scientific certification. Reviewed optional artifact must be current and selected; withdrawn/forged/stale/outsider denied. Current report JSON SHA verified in UI and embedded in existing review-only ZIP checklist with exact digest; no added placeholder files. Legacy client static green Pass default removed from mounted real workflow and demo status explicitly illustrative. Final release remains Hold.
- Corrective iterations: old partial fixture lacks formal member roster, now missing author governance shows blocked rather than failure after owner/package verification; focused70/70. Stopped first browser run to remove reachable legacy static green; actual second run found labeled div not exposed as accessibility region, corrected semantic section. Final full exact browser616 checks,179 immutable audits, actual absent outlet/selected and withdrawn review artifacts/explicit synthetic reported-limit profile/CSL/source/date/version/ethics-data-AI unknown/current computed report and hash download/server failure stale cache clearing, all actual review ZIP checklist report digests independently parsed. Unit1159/151 files, lint/build passed; original067 VERIFIED local,81/98 (82.7%),17 partial. Actual official source and hosted release remain separate.

### R28b — TQ-VSC-068 specialist review (partial; no simulated AI review)
- Parent: 3d530c3f4494770db5a597a0c99a42c909bd111d. Exact package-scoped Owner availability endpoint and UI resolve immutable current separately Reviewed six sections, list all six actual Reviewer Unavailable states with empty issues rather than simulated output; no provider invocation or approval. Existing distinct human Reviewer independently enters structured unresolved issues (human severity, confidence, problem, rationale, suggested correction; exact section and selected manifest provenance digest); server rejects mismatches, forged digest and issue on Pass. Legacy immutable receipts remain readable, no invented historical fields. Human role is authenticated, credentials not independently certified.
- Corrective loop: first focused65 and lint pass; first actual UAT failed on assertion expecting HTTP409 rather than actual safe 403 for forged package digest. Corrected expected denial, reran entire actual browser with all research families, separate reviewers and current package readback: 619 checks,179 independently checked immutable audit events; exact fixture counts unchanged, no real calls. Unit1159 /151 files, build/lint pass, existing review-only semantics preserved.
- Original 068 remains PARTIAL: actual six model-backed specialists not configured/available; no completed AI review claimed. Scope supports current human review structured issues, not external credentials or final release. Count81/98 verified (82.7%),17 partial.
- Standalone Firestore/Storage emulator28 passed; compiled root/health200 and specialist availability/reviewer submit/preflight/final export unauthenticated401. Exact executed tests: npm run lint; npx vitest run src/tests/literatureRetrievalRoutes.test.ts src/tests/specialistReviewAgents.test.ts --maxWorkers=2; npm test -- --maxWorkers=4; isolated demo-tehqiq actual Auth/Firestore/Storage browser harness; standalone Firebase emulator Vitest rules; npm run build; git diff --check. No production deployment, private research data, live model, external journal or fees.

### R28c — TQ-VSC-069 review synthesis and revision lifecycle
- Parent aa2c6e090d4ef19945927c4aad6c301eddfe08c2. Mount existing revision workspace with exact current Owner package and durable human findings. Keep reviewer and version disagreement separate, classify P0/Major/Moderate/Minor; missing legacy severity explicitly Unclassified, never guessed. Owner decisions immutable, exact finding/review/provenance/package with reason, no auto-closure; risk/rejection only classified nonblocking Revise, P0/Hold not eligible. Prior archived decisions read as historical, no stale approval. For Verified Resolved require earlier explicit owner Will revise, actual changed affected section, separately saved Addressed—Needs Recheck, distinct same current Reviewer Pass on exact section/category, separate owner Verified Resolved; provenance and recheck digest verified. No model or auto scientific claim. Legacy demo default fake response/Accept removed, existing records unchanged.
- Corrective iteration: focused initially failed because prior export-options fixture was intentionally superseded by newly changed section; captured valid earlier artifact before revision and explicitly asserted superseded access denied. Focused64/64 then full unit1159 /151 files pass. Actual 645 authenticated browser checks,189 independent immutable audit events, four independent Admin revision decisions exact digest/recheck proof. Actual browser owner accepted risk, rejected suggestion, changed Conclusion and rebuilt dependent Abstract, owner recorded Addressed, premature resolution denied, separate Reviewer Pass, owner Verified Resolved, old package/P0 remains Hold. No live provider or private data used; fixture counts unchanged. Lint/build pass. Original069 VERIFIED local acceptance; overall82/98 =83.7%,16 partial. No external reviewer certification, model synthesis or final publication.
- Standalone actual Firestore/Storage demo emulator28 pass; root and health compiled smoke200; unauthenticated revision inspect/decide and submission preflight/export401. Commands: npm run lint; npx vitest run src/tests/literatureRetrievalRoutes.test.ts src/tests/reviewLifecycle.test.ts --maxWorkers=2; npm test -- --maxWorkers=4; actual isolated browser/Auth/Firestore/Storage harness; standalone emulator rules Vitest; npm run build; git diff --check. Full test gates pass and no external deployment/publication.

### R29a — TQ-VSC-077 explicit researcher review layout
- Parent9d30c2fa5cb263238f6c5b9c294f65572987b344. Current exact profile policy enumerates 11 layout facets with reported source where available (always Unverified/Unavailable), no inferred requirements. Mounted explicit researcher-reviewed separate DOCX derivative: physical single/1.5/double line spacing, explicit exact six-section order, optional current reported author name/affiliation/ORCID title page or omission (never claims anonymization), separate pinned local CSL citation/bibliography preview; preserved exact text/source labels and actual section SHA. Unsupported blinding, abstract rewriting/trimming, unknown stylesheet, journal figure/table rules and final release not invented. Immutable owner rationale, exact scope current recheck and layout generation receipt with actual file SHA/size; trusted operation audit. Existing standard archive unaffected.
- Focused63 pass; full unit1159/151 files pass and lint/build. Actual authenticated browser651 checks: physical DOCX XML double-spacing, explicit moved section order verified by all six SHA positions, omitted author metadata, actual local IEEE preview, no official/anonymity claim; outsider/unsupported/stale denied. Independent Admin exact generation receipt digest and SHA/size of downloaded bytes;190 immutable operation audits. Fixture-provider counts unchanged, no live provider, external official source or publication. Original077 remains PARTIAL: exact local no-invented-rules acceptance demonstrated, but actual verified official requirements, anonymous/structured abstract and final formatting cannot be claimed. 82/98=83.7%,16 partial.
- Actual standalone Firestore/Storage emulator28 pass; compiled / and health200, protected review-layout policy/export/preflight/final export401. Exact commands: npm run lint; npx vitest run src/tests/literatureRetrievalRoutes.test.ts src/tests/outletFormatting.test.ts --maxWorkers=2; npm test -- --maxWorkers=4; actual isolated demo-tehqiq Firebase Auth/Firestore/Storage browser harness; standalone emulator Vitest rules; npm run build; git diff --check. Corrected harness output-path import and whitespace before final full gate. No deployment.

### R29b — TQ-VSC-075 actual optional cover-letter artifact
- Parent f9b856736393f9e645831565010cafb0c123f74c. Genuine factual unsigned current package cover draft uses only exact title and selected reported outlet, no unsupported novelty, exclusivity, signature, ethics, editorial approval, journal rules or submission. Safe escaping and bounded title; absent/unsupported title or outlet no candidate. Owner exact preview hash, separate immutable Reviewed/Withdraw receipt, explicit optional selection; current package/profile/receipt/file hash verified inside existing atomic generation scope recheck/audit. Selected current cover included as actual byte file and exact manifest binding; no selected draft omitted as unavailable, not placeholder. Cover not scientific supplement. Existing default archive unchanged, maximum 19 actual entries for all three eligible optional selections.
- Focused68/68, full unit1159/151 files, typecheck/build. Unit all3 selected actual ZIP19 CRC and every manifest byte SHA/size, other default/unselected/withdrawn cover absent, tampered/role denied; actual Auth/Firestore/Storage browser661 checks with exact current draft UI, approval, explicit ZIP16 files, independent manifest/CRC/SHA, withdrawal and stale/outsider rejection. Independent Admin exact owner cover approval, withdrawal, selected archive binding and downloaded byte hash,193 immutable audit events. No live provider/private research/external send. Original075 remains PARTIAL: local no nonexistent placeholder acceptance demonstrated, further method-specific figures/public supplements and actual final gate authorization unavailable. 82/98=83.7%,16 partial.
- Standalone actual demo Firestore/Storage emulator28 pass; compiled root/health200, unauthenticated cover-review/format-options/formats/preflight/final export401. Commands npm run lint; npx vitest run src/tests/literatureRetrievalRoutes.test.ts src/tests/governedPublicationView.test.tsx --maxWorkers=2; npm test -- --maxWorkers=4; actual isolated Firebase Auth/Firestore/Storage browser harness; standalone emulator rules Vitest; npm run build; git diff --check. Full gates passed; no deployment.

### R30a — TQ-VSC-093 actual current operational/integrity audit continuation
- Parent204370006033ba9be05fd4add54f037ec2ffa707. Actual existing compiled local server.cjs/map HTTP200 and unknown API GET200 text/html reproduced, corrected exact generated client asset allowlist and terminal JSON404 before SPA. Non-emulator Admin requires valid explicit exact matching client/Admin project, no contradictory ambient project or reused Admin app mismatch. Owner-only safe readiness diagnostics individually separate configured-unverified syntax from blocked/disabled, exact model/price/budget validation never calls provider, process health explicitly liveness. Actual isolated disposable Firestore collision rollback (no partial mutated receipt or audit), successful audited retry, stale recovery rejected, synthetic draft-only exact title restore via monotonic version3, three independent immutable audit events; no target backup or privileged approval rewind.
- Focused24 pass, standalone actual rules28, full unit1162/151, lint/build/diff, actual authenticated browser666 checks,196 immutable audit events, local compiled root/health/2 client assets200,7 forbidden static paths404,3 unknown/wrong-method JSON404,4 protected401, readiness CLI exits1 as intended. Actual fixture counts unchanged, no provider, private data or production deployment.
- See current appended exact finding locations in FINAL_INTEGRITY_AUDIT.md. Original093 remains PARTIAL because historical bearer tokens and actual target IAM/storage/rules/backup, full numeric/official/provider/final gates remain real P1 release blockers. 82/98=83.7%,16 partial; local test green is not all-P0/P1 closure.
- Commands: baseline actual compiled HTTP status checks before rebuilding; npm run lint; focused Vitest productionReadiness/firebaseConfiguration/governedOperationAudit/finalIntegrityAudit/finalCleanup; npm test -- --maxWorkers=4; isolated actual browser/Auth/Firestore/Storage + Admin probe; standalone rules emulators; npm run build; node --import tsx scripts/compiled-operational-smoke.ts; node --import tsx scripts/production-readiness.ts (expected1); git diff --check.


### R30b — TQ-VSC-096 original obsolete unsafe code cleanup
- Prompt: inspect exact reachable unsafe remnants after verified governed replacements; remove only proven unused source mutators and dead handlers. Corrective finding: unused external JATS schema adapter inferred validation from HTTP success and could send the manuscript to arbitrary URL; removed, with local structural/no official validation unchanged.
- Exact parent: `11917a2feb743bd49e94c2878282ab5adcc3cbb9`. No migration. Historical data and current denied compatibility APIs retained.
- Files: root 11 obsolete `fix_*.cjs`/`patch_*.cjs`/`patch_types.js` source/test mutation utilities deleted after repository search; `src/components/AiProposalModal.tsx` deleted; `src/components/views/WritingStudioView.tsx`, `src/App.tsx`, `src/lib/exportUtils.ts`, focused cleanup/export tests and actual browser negative. Updated architecture/operations/integrity/crosswalk.
- Verification: direct SDK construction/OpenRouter endpoint only server gateway; static import traversal 102 browser/79 server modules, no obsolete modal or Q1 generator. Actual demo AI buttons remain unavailable and no acceptance controls/dialog; no calls/changes, existing manual/demo flows intact. Real governed three-family six-section manuscript/package and actual independent reviews/auth/denials tested. `npm run lint` PASS, focused 15/15, `npm test -- --maxWorkers=4` 1164 PASS/151 files (28 emulator-only skipped), isolated actual browser + Admin 667 PASS/196 immutable audit events, isolated rules 28 PASS, `npm run build` PASS, compiled operational smoke PASS, readiness CLI intended exit 1, diff check PASS. No external provider calls, real data, deployment or journal submission.
- Status: original TQ-VSC-096 VERIFIED local exact cleanup acceptance. Current counts 83/98 VERIFIED (84.7%) / 15 PARTIAL. No claim all security, provider, or final-release gates passed.


### R31a — TQ-VSC-005 exact quantitative comparison field provenance
- Prompt: replace generic numerical paragraph attribution with exact named current result/parameter field, measure, unit type and byte-offset binding, preserving historical version and no fabricated values. Exact parent `8782cb544310553248cf30555aecc2510d042bb1`.
- Implemented `src/server/governedNumericEvidence.ts`: whole-paragraph deterministic comparison grammar for Welch, paired Student-t and bootstrap. Verify named raw numeric string against actual authoritative result object already resolved/recomputed/read in the package transaction. Equal n/mean values and numeric group labels distinguished, mismatched measure/value rejected, p underflow has no zero token, seed/resamples explicit configuration not real observations. Named positive unit categories only, unknown physical units labelled. Other method field annotations remain unverified, not reinterpreted as supported.
- `src/server/governedPublicationRoutes.ts` V3 new packages with Results ledger schema2; historical V2 builder/ledger schema1 maintained, current review hashes required, no receipt rewrite/migration or live data accessed.
- Tests: `src/tests/governedNumericEvidence.test.ts` exact context/field identity, tampered measure, same-numeric token, paired/boot negative and underflow; `scripts/uat-browser.py` independent actual ZIP/XML field-bound record and data/plan/result provenance verified twice. Corrective iteration revised initial approach to bounded grammar without altering approved manuscript strings. Exact grammar mismatch fails closed; supported package review remains local-only.
- Verification: `npm run lint` PASS; focused governed numeric/analysis route suite 36 PASS (2 files). `npm test -- --maxWorkers=4` 1167 PASS/151 files (28 emulator-only skipped); actual isolated Firestore/Storage 28 PASS; actual browser 669 PASS/196 independent immutable audit events; `npm run build`, compiled operational smoke, diff checks PASS; readiness CLI expected exit 1. No real external requests, billing, private data, deployment, or publication.
- Status original005 PARTIAL. 83/98 VERIFIED =84.7%,15 partial. Remaining seven governed method exact field mappings, transitive upstream source/analysis field propagation, physical/researcher-reported units, full literature/protocol and supplemental semantic scope not verified. No unsupported original status uplift.


### R31b — TQ-VSC-005 complete exact current governed numerical method field coverage
- Prompt: extend R31a exact field/offset binding to seven remaining governed methods with same-value disambiguation, distinct group/condition/coefficient identity, no invented units and separately approved current immutable provenance. Parent `318905d812bd1bcb2fcd2114b37d8a2ed46ce670`.
- `src/server/governedNumericEvidence.ts`: explicit ANOVA, Mann–Whitney, Wilcoxon, Kruskal–Wallis, Greenhouse–Geisser repeated measures, simple OLS and binary logistic grammars; named nested field paths, measure/variable, unit categories, exact raw numerical strings/offsets, result/dataset/plan/algorithm hashes. No physical unit invented, binary event/non-event coding distinct from counts, coefficient/OR intervals exact, no fabricated p underflow. Unknown label/formula numbers remain Unverified. All ten current governed methods covered; no unsupported algorithms enabled.
- `src/server/governedPublicationRoutes.ts`: new V4 review-package algorithm and Results ledger schema3, V2/V3 historical builders retained. Prior drafts, wording, source/analysis approval records and old packages not rewritten. No migration.
- Actual first browser attempt 335 assertions then 500 safely withheld: emulator Transaction lock timeout during multi-result revision; `durableWorkflowOrchestrator.ts` correction per transaction/retry document snapshot read cache for unaudited routes, fresh decode on repeated reads, no new reads after immediate writes, audit buffering unchanged. `governedOperationAudit.test.ts` actual transaction-contract regression for fresh snapshot decode, caller edit isolation, rollback and cross-transaction freshness.
- Tests in `governedAnalysisRoutes.test.ts`: seven actual exact separately reviewed computation results, nested values, distinct equal fields/group labels, changed field rejection and historical V3 generic ledger hold. `scripts/uat-browser.py`: all eight actual synthetic numerical method browser runs then explicit wording approval, two separately reviewed grouped Results revisions and mounted real manifest downloads; independent named value/position/hash check, cross-role and superseded/revoked export deny. Corrected `npm run lint`, focused47, full `npm test -- --maxWorkers=4` 1175 PASS/151 files (28 emulator-only skipped), isolated rules28, actual browser699 PASS / 211 independently checked immutable audit events, `npm run build`, compiled operational smoke and diff checks PASS; readiness intended exit1. All fixture provider counters unchanged.
- Original005 remains PARTIAL: exact current numerical Results method field mapping resolved, transitive reviewed excerpt/source semantics, literature/reported physical units/protocol and all supplement coverage still outstanding. 83/98 VERIFIED (84.7%) / 15 PARTIAL. No external provider/private data/deployment/submission.


### R31c — TQ-VSC-005 transitive exact upstream numeric occurrence provenance
- Prompt: preserve exact reviewed numeric field/evidence provenance in downstream synthesis, distinguish equal number in other scientific context and inherited reported/unknown measurement/units. Parent `36423edb986ccf1daa7d36fe4e4d7a9507e34628`.
- `src/server/governedNumericEvidence.ts`: exact positional prefix/header/excerpt and upstream ledger verification; original numerical occurrence ID/digest, source text+draft+review+ledger and excerpt digests and offsets at each hop, original source/analysis/field/measure/unit/dataset/plan/result/passage binding. Exact current inherited verification only, ambiguous source and reported or unclassified remain Unverified. Bounded four-hop ancestry; no semantic reconstruction or value whitelist. No changed text or prior receipt mutation.
- `src/server/governedPublicationRoutes.ts`: V5 new packages, downstream ledger schema4. Resolve current approved source or numerical results and exact transitive dependency drafts under existing authenticated server transaction. Historical V2/V3/V4 builder algorithms retained. For V5 cache only exact validated family/ID/hash within same read-only package transaction, never across requests or writes. No migrations.
- Tests: `governedNumericEvidence.test.ts` exact two-hop and same-numeral source versus reported planning, forged unit/receipt/excerpt/stale/digest rejection. Browser archive independent exact upstream record ID/offset/measure/unit/source/draft/review binding and inherited origin through multiple hops; two actual quantitative ZIP archives, plus qualitative/systematic zipped manifests and same-project blank empirical workflow.
- Corrective iteration: initial full concurrent unit run 1176 pass/1 existing 15s specialist timeout (focused74 passed), actual archive chain check passed but variable shadow broke unrelated DOCX check; use same-transaction exact validated source cache and rename verifier variable. No relaxed timeouts. Corrected sequential `npm run lint`, focused74, `npm test -- --maxWorkers=4` 1177 PASS/151 (28 emulator-only skipped), actual isolated rules28 PASS, actual browser701 PASS/211 independently audited immutable events, `npm run build`, compiled smoke/diff PASS, readiness intended exit1. No provider/production.
- Original005 still PARTIAL: all actual governed numerical field and downstream literal chain covered, but physical source/measurement units, reported protocol contextual evidence, full literature/supplements and semantic source validity remain held/unverified. 83/98 VERIFIED (84.7%),15 partial.

### R31d — TQ-VSC-005 exact researcher-reported measurement units
- Exact parent `b580655c76468ec3d84c31a11e7e7c629bca95e4`. Optional exact owner-reported unit labels per measurement column are bound to the immutable analysis ID, data/plan and separately approved declaration digest. Unknown stays Unknown. No inference from free-text rationale, no conversion, no independent physical verification; matched/repeated different known units fail closed; partial unknown does not establish a common difference unit.
- Exact reviewed Results wording V2 and Methods distinguish reported originals from independently verified measurements. V6 package quantitative ledger schema5 and downstream schema6 preserve exact reported/derived/method-defined/Unknown lineage, including separate literal source declaration and SHA. Table/figure rendering V3 uses the same scoped reported unit or Unknown, method-defined count remains distinct even if reported label is literally Count. V2–V5 package and old analysis/visual receipts unchanged.
- Focused tests60 and typecheck PASS, full unit1180/151 files, build PASS; initial actual browser167 assertions then Vite reloaded documentation mid-run and interrupted existing Conclusion-to-Abstract navigation. Corrective iteration freezes checkout for clean browser rerun before final documentation. Corrected exact frozen-checkout browser706 PASS,211 independently audited immutable events (fixture calls model6/retrieval5/registry5/localSuggestion2/genericHttp4; no real requests), actual isolated rules28 PASS, compiled smoke PASS, readiness intended exit1. Actual exact point/mm author input and declaration review, wrong/absent digest and mismatch denial, independent actual V6 archive comparison/visual and transitive lineage. Diff checks PASS.
- Original005 PARTIAL; reported physical labels are not independent measurement verification, and full exact literature/source semantic, protocol and supplemental scope remain held/unverified. 83/98 VERIFIED (84.7%),15 partial. No live provider/private data/deployment/submission.

### R32a — recovered outlet identity and reported guideline provenance (TQ-VSC-037)
- Last verified parent `4019f1fd175159e31539a47407bc84f0abe91177`, tree `aac242c3290b95d922ed58e28aa90992b580efe5`. Previous local R32a `c0829bd69b6b495b56ca2433ce2a984ae85e17c8` was lost unpushed after cloud storage reset; no claim those bytes/current tests were retained. Re-cloned exact remote base via normal GitHub read, verified parent/tree; pinned npm ci, fresh baseline lint1180 unit/151 and build PASS. Restored official Firebase CLI15.28.1 downloads Firestore1.22.0 and Storage rules1.1.3; missing preinstalled Chromium wrapper and Playwright CDN transport reset, then ordinary pinned reputable off-repository @sparticuz/chromium158.0.1 package, executable158.0.8127.0. No repo dependency changes or external model calls.
- Fresh scoped implementation from parent source: caller URL-only live factory now Pending Verification and forcibly unverified facts, exact static identity full fields guarded, URL-only AI extracted values and invalid identity/duplicate/conflicting records held, service-derived catalogue displayed as recorded identity not live. Existing owner profile v2 optional exact bound public source excerpt with explicit confirmation, literal reported-value match (reject substring/decimal mismatch), distinct known field and source URL/date/quote/value SHA. Exact immutable profile and requirement state/actor validation, v1 compatibility, owner UI save/recover, no source verified promotion. Package/archives store digest/metadata only, no raw quote, export re-resolves exact supported version. No migration.
- Fresh focused92/5 files, full unit1182/151 (28 emulator-only skipped), actual isolated rules28 PASS, actual browser709 PASS/211 independently checked immutable records, same synthetic fixture calls model6/retrieval5/registry5/localSuggestion2/genericHttp4, lint/build/compiled smoke/diff PASS and readiness intended exit1. Actual mounted owner saves/retrieves exact public excerpt, outsider denied; v2 package and reviews/export, prior real branches unchanged. No test result copied from lost attempt.
- Master037 remains PARTIAL: actual official provider retrieval and structured extraction from independently retrieved official text unavailable; static identity and owner-supplied excerpts are not current authoritative official verification. 83/98 VERIFIED (84.7%),15 partial. No actual private data, real providers, fees, production deployment or submission.

### R33a — original TQ-VSC-054/055 local evidence-bound editorial proposal, review and copy
- Exact verified parent `e946f356c1d5f8979aeae0f86677ffb753f93885` tree `9f5b610dcaa144c2bfbe7e8474b62161d8bb10bf`. Original054 calls Introduction/Literature Review/Methods/Discussion/Conclusion/Abstract writer via SectionContracts, result writer reuse, AI Suggested and attribution; original055 requires noninventive edit and unsupported claim detection. Existing exact six canonical section drafts and specialist revisions are preserved. New server workflow re-resolves current owner/project/type/head, separately reviewed exact literature, quantitative/qualitative/systematic Methods and Findings/Results and downstream Discussion/Conclusion/Abstract artifacts, retains binding SHA of exact source text and provenance, and computes bounded deterministic editorial issue checks. Proposed actual plain-text review copy wraps lines; owner edits are restricted to exact ordered token strings and unchanged paragraph boundaries; no vocabulary/numeric whitelist, invented words or semantic claim transformations. Exact before/after SHA, immutable owner proposal, explicit separate Reviewed/Hold/Reject and withdrawal, historical redaction, current Public-only exact review-copy download. No canonical manuscript promotion, model/semantic editor unavailable, substantive revision via existing section-specific workflow.
- Mounted `GovernedEditorialView`, authenticated owner server routes, exact role and current-source guard; tests catch reordered same words, citation and unit replacement, uncertainty deletion, unsupported fact, stale/revoked source, cross-role and unreviewed/withdrawn download. Actual browser all 18 current canonical section previews across quantitative, qualitative, systematic projects; actual owner candidate edit denied, exact review/download/withdraw, outsider denial and existing complete package histories preserved.
- Corrective iteration: first focused132, full unit1184 and browser737 passed, but independent audit count214 exposed that standalone editorial `review-copy` export status was not in previous audit adapter dispatch. Added narrow route+status guard and regression that audit append failure prevents output, unrelated route cannot create false export audit. Actual Admin independently checks exact original proposal binding/owner review/withdrawal, downloaded-byte SHA, export result digest and no raw copy in audit. Corrected lint, focused133/5 files, full unit1185/151 (28 emulator-only skipped), actual rules28, actual browser737 PASS/215 independent immutable audit events, build/compiled smoke/diff PASS, intended readiness exit1. Provider fixture counts model6/retrieval5/registry5/localSuggestion2/genericHttp4 unchanged, no real calls.
- Original054 PARTIAL (distinct Literature Review and real AI writer/SectionContract and AI provenance not fully mounted). Original055 exact unsupported-change negative demonstrated in actual local editor; richer non-inventive rewriting/terminology/transitions/repetition removal/word-limit semantic edits remain unavailable and held, so still PARTIAL. 83/98 VERIFIED (84.7%),15 partial. No migration, private data, fees, live providers, deployment or publication.

### R33b — original TQ-VSC-054 distinct exact optional Literature Review
- Exact parent `79eab49e2d4a110017704aa0e6efd36afea806e8` tree `2323b73389d0c09c9c2309440dc287fc22feb0e6`. Reserved deterministic optional Literature Review slot with no canonical project section mutation; existing single exact named saved section supported, ambiguous/colliding slot denied. Same authoritative existing exact writer accepts only current separately approved claims explicitly targeted to Literature Review, direct citation/source identity, distinct contextual evidence, contradiction blocks and exact independent owner review. Explicit immutable optional withdrawal with review/draft SHA; latest withdrawn/stale source cannot export, separately reviewed new revision possible. No AI paraphrase, no invented references or methodology.
- Current separately owner-reviewed optional Literature Review can be explicitly selected as one actual JSON supplement in standard six-section review ZIP. Exact approved text/citations and sanitized sentence/claim/direct/context locators, source/receipt/numeric evidence hashes; original passage/document bytes omitted. Package and supplement bindings/hash, explicit selection, updated compliance supplement count and exact current transaction recheck; max20 actual archive entries if all supported options selected. Canonical six manuscript bytes and structured formats unchanged, separate reviewed supplement not included in canonical specialist assessment. Corrective pre-browser audit: blocked distinct saved Literature Review replacing Introduction in full six gate, including systematic, and disabled canonical selector for that optional title; other prior aliases preserved.
- Actual new UI owner claim independently targeted and reviewed distinct optional draft, Introduction claim ID forgery denied, outsider and unreviewed export denied, exact selected archive with canonical original six SHA and no raw source passage, withdrawal thereafter blocks selected archive/compliance reuse and standalone export. First actual run266 assertions then missing top-level ZIP parser test import (actual selected ZIP generated and independently parsed: CRC 16 entries, canonical SHA unchanged, exact review source/citation/manifest/file hash). Corrected import only and reran all. Final lint, focused90/4 files, full unit1188/151 (28 emulator-only skipped), actual isolated rules28, actual browser751 PASS/219 independently verified immutable audit events, build/compiled smoke/diff PASS, readiness expected exit1. Actual Admin independent exact selected archive bytes, source-draft/review binding and withdrawal receipt; fixture calls unchanged model6/retrieval5/registry5/localSuggestion2/genericHttp4. No real calls, data, fees, deployment or journal submission.
- Original054 local distinct Literature Review + all six canonical evidence-bound sections now demonstrated, but actual AI writer integration via all original SectionContracts, genuinely reviewed model output/AI use and richer scientific synthesis remain unavailable so PARTIAL. 83/98 VERIFIED (84.7%),15 partial. No migration. Original055 unchanged.

### R34a — original TQ-VSC-052/056/064/085 bounded manuscript-editor gateway priority
- Exact parent `7f3db7e7f0e79ae12c0b675ae144e9a2c51ae6e4`. Sixth mounted bounded language proposal runtime: manuscript-editor local priority check IDs only, exact current Public reviewed canonical section, trusted source/receipt and project-version binding; no raw text, tool calls or claims. Numeric-loopback adapter, governed gateway, immutable pre-call, terminal usage/output, unique request claim, Proposed/Failed domain receipt, separate owner disposition in server AI ledger and trusted operation audit. Failure has no fallback content. Scope is checklist ordering, not semantic critique or real scientific editing.
- Actual mounted browser model proposal, exact owner acceptance/recovery/ledger, forged digest and outsider denied, no consent denied, unavailable failed receipt and no duplicate call; independent emulator Admin verifies exact output and attributable decision digests. Actual fixture counts 6 search model,5 retrieval,5 registry,2 qualitative suggestion,5 local HTTP (one new); no real provider. Corrected component key type after lint; interrupted concurrently loaded unit regression following existing 15-second specialist test timeout; fresh sequential 1190 unit/152, lint/build/compiled smoke PASS. Actual frozen browser762/220 immutable audits. Focused52/4, actual rules28 PASS, readiness intended Hold exit1. All other governed manuscript/export workflow unchanged.
- Original052/056/064/085 remain PARTIAL: bounded sixth runtime but actual autonomous contracts, all-workflow routing, full model history, semantic writer/reviewer and configured real provider acceptance unverified. Original055 remains partial; no fabricated scientific assessment. 83/98 VERIFIED (84.7%) / 15 PARTIAL. No provider credentials, live requests, real data, fees, production or journal submission.

### R34b — actual local model inference, corrected bounded prompt (TQ-VSC-052/056/064/085/086)
- Exact parent `8fb87ba9a3696fd07afdf9a4e3cc01dfea2c207d`. Official Apache-2.0 Qwen2.5-0.5B-Instruct GGUF Q4_K_M verified publisher SHA and exact491400032 bytes; official MIT llama.cpp b5046 x64 CPU ZIP28537350 bytes (local acquisition SHA recorded, no upstream digest). Off-repository, 4 CPU threads, 2048 context, seed42, numeric loopback only. Hardware 9 CPUs/9.7GiB RAM; no previously installed LLM model/runtime. Publisher HEAD CDN timed out, ordinary bounded exact GET succeeded; no bypass or paid API.
- Real direct synthetic v1 probe returned empty JSON priority list (7 output/85 prompt tokens), existing validator rejects it. Corrective v2 exact nonempty key instruction, temperature0,128 max tokens, allowed key enum/minimum/maximum and unchanged strict exact validator. Local structured provider rejects missing-stop/truncated/tool-call output, even valid-looking JSON. Fresh focused64/4.
- Actual emulator-only opt-in model UAT via same authenticated mounted route, actual numeric-loopback LocalGeneralLlmEndpointAdapter, AiGateway, immutable attempt/output/decision; request limited to static checklist IDs/states, no manuscripts/claims/citations. Real model generated readability/scientific-review order, 107+14=121 tokens, separate owner adoption, ledger recovery, outsider/forged/no-consent/replay denied and unavailable receipt preserved; independent Admin exact model/usage/prompt v2/output/disposition. Actual browser762/220 immutable operation audits, exact fixture calls6/5/5/2/4 plus genuineLocal1, zero external provider requests. 1191 unit/152, actual rules28, lint/build/compiled smoke PASS, readiness intended Hold exit1. Reproducible pinned script and artifact checksums; no binaries or weights committed.
- Original052/056/064/085/086 remain PARTIAL (real local bounded editor demonstrably works; all-workflow orchestration, complete historical AI ledger, autonomous agent contracts, hosted/security provider acceptance and actual OpenRouter remain unverified); embedding079 unchanged. 83/98 VERIFIED (84.7%) /15 PARTIAL. No scientific approval, privacy weakening, actual data, fee, deployment or journal submission.

### R35a — actual local evidence-constrained literature arrangement (TQ-VSC-054/055/056/064/085)
- Exact parent `e8db4547ab1797a9c4578ab86dade19942cdbbe4`. Seventh bounded language route `section-writer`: owner selects2–6 exact Public current approved literature claims and grants explicit local-only consent. Current v2 seal/claim/source/citation/evidence/head verified; model receives selected approved claim wording and direct labels only; no raw passages, private project or empirical data. Strict complete permutation validator rejects unknown, duplicate, omitted, extra prose or changed claims; trusted existing assembler computes literal full claim text, exact citation/source/claim offsets and evidence locator/hashes. Separate immutable Proposed/Failed model receipt and owner acceptance/rejection, ledger + trusted audit, no canonical mutation or scientific approval. Subsequent separate draft changes head, proposal becomes historical; no automatic AI-to-draft attribution claimed.
- Same pinned official local Qwen/llama CPU environment. Initial real direct synthetic prompt copied claim objects, invalid under validator. Corrective explicit one property/key-only complete-order prompt produced exact c1,c2; actual authenticated writer call generated same,133+12=145 token usage, editorial121 tokens, total266. Actual browser and independent Admin verify exact model output, complete literal claim and numeric statement context, citation/claim spans, separate owner approval, no head mutation, historical/outsider/forged digest/wrong-section denial. No improvement in order quality assumed, no novel scientific prose. Two genuine loopback inferences, other fixture calls6/5/5/2/4, zero external. Full frozen UAT772/221 independent audits; focused118/4, initial/final lint. Default full unit one existing15s R11a specialist timeout (15.286s); fresh unchanged maxWorkers2 whole suite1193/153 PASS, actual rules28, build/compiled smoke PASS, readiness intended Hold exit1.
- 054 remains PARTIAL: actual local literature arrangement and grounding proven, full semantic writing/section-contract model coverage not. 055 richer semantic editing unavailable; 056/064/085 remain partial despite exact new model and ledger; original 83/98 VERIFIED=84.7%,15 PARTIAL. No production deployment, real research data, external model/fees or scientific publication.

### R35b — exact single-use accepted local writer proposal in governed canonical revision (TQ-VSC-054/064)
- Exact parent `abd65dcdf36b0c1e11490b87b5f15d9905d8ebd9`. Existing governed literature writer now optionally consumes exact accepted local model proposal ID/digest, identical ordered approved claims/section/current parent, explicit separate assembly confirmation and current v2 evidence seal/project version. Model attempt/output, exact acceptance/disposition, prompt/schema, model, actual complete usage and source/assembly hashes bound to immutable draft; one-time atomic use receipt/new head/trusted audit, separate draft review, no auto approval. Unaccepted, altered claim selection, forged digest, wrong parent/role/source, replay, supersession and revoked source fail closed. Manual receipt formats unchanged. Current used proof visible on draft and ledger; canonical review manifest exact proof; historical after source revoke, no repeated use. Optional review supplement preserves proof only if explicitly linked, not separately actual-tested as AI-linked supplement.
- Actual pinned local Qwen/llama CPU synthetic full browser run: writer145 tokens, editorial121 tokens, total266 real local tokens; 2 genuine loopback calls, other fixture counts6/5/5/2/4, no external. Real owner accepted and selected exact model order in actual revision, atomic use/parent/new draft, separate reviewed before export, exact AI ledger and real downloaded review manifest, revoked source invalidates draft/export while retained historical receipt. Independent Admin exact use/draft/review/model/prompt/usage/package checks, full frozen UAT785/224 immutable audits. Corrected test-only Python ledger shadowing, then locator cardinality and actual disclosure exact count (two current Accepted instead of one, one historical), full successful fresh fourth run; no security or content gate relaxed. Focused85/5, fresh final lint,1194 unit/153 with maxWorkers2, actual rules28, build/compiled smoke PASS, readiness intended Hold exit1.
- 054 and064 stronger exact local acceptance: authentic AI-assisted review draft lineage and complete known direct use proven; full model SectionContracts/semantic writing and all actual external/provider/history acceptance remain partial. Original 83/98 VERIFIED=84.7%,15 PARTIAL, no automatic scientific or publication approval. No model binaries/weights committed, real research data, external inference/fees, production deployment or journal submission.

### R36a — genuine local specialist checklist priorities, separate human review (TQ-VSC-068/056/064/085)
- Exact parent `fed71bd94d40f027d26d17a61ea4a3c057dbdddc`. Eighth bounded language route `peer-review` uses registered REVIEW tier with explicitly permitted configured local-only provider; one current separately Reviewed Public canonical six-section package and exact owner/version/revision/manifest/review hash, specific explicit local-only consent. Server defines six specialist check keys and exact section text/provenance digests, all Recommendation-only, no invented problems, severity, findings or peer-review result. Only keys/states leave server to numeric loopback, not manuscript, raw evidence or user data. Strict bounded unique key validator, immutable exact output/attempt and priority receipt, separate human Accepted/Rejected priority-only decision and AI disclosure/operation audit. Existing distinct human Reviewer workflow unchanged; no auto closure, approval or manuscript modification. Missing local provider persists failed no-output receipt, no fallback; forged/no consent/replay/wrong role/current source revocation denied, past decision historical and output withheld.
- Actual pinned local Qwen selected all six supplied keys in original order (not evidence of superior prioritization), 138+25=163 genuine tokens; also writer145/editor121, total429, 3 genuine loopback requests; exact other fixture counts6/5/5/2/4. Browser owner approved priorities then actual independent authorized human Reviewer separately recorded unresolved Hold. Admin verified six exact references, gateway model/prompt/usage, output/disposition digest and immutable audit. Actual archive exact 3 current Accepted,1 Rejected,1 model Failed,1 historical before later revocation; no scientific approval. Corrective loops: initial ledger type collision and registered MAIN vs REVIEW rejected before model, corrected; actual successful output then exact ledger cardinality3, actual archive count3 instead of2, test assertions corrected without weakening gates. Final full UAT799/225 immutable audits, focused45/2, final lint,1196 unit/154 maxWorkers2, actual rules28, build/compiled smoke PASS, intended readiness Hold exit1.
- Original068 remains PARTIAL: genuine local checklist prioritization across six categories, not six independent model scientific reviewer executions, expert critique quality or actual external provider. 056/064/085 remain partial overall. Original83/98=84.7%,15 partial. No real provider/spend/private research, production deployment or journal submission.

### R37a — actual two pinned local embedding models and immutable same-source swap (TQ-VSC-079 PARTIAL; 080 VERIFIED preserved)
- Exact parent `5e77300a97e8ff9ab0968a3bba8b71ed89edde44`. Re-acquired original official MIT BAAI/bge-small-en-v1.5 pinned revision and exact 133093490-byte ONNX digest 828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35 after cloud reset. Second official MIT intfloat/e5-small-v2 https://huggingface.co/intfloat/e5-small-v2, revision ffb93f3bd4047442299a41ebb6fa998a38507c52, publisher ONNX LFS SHA256 4b8205be2a3c5fc53c6534d76a2012064f7309c162b806f2889c6ec8ec4fdcba,133093468 bytes verified, tokenizer SHA d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66, config SHA5dfb0363cd0243be179c03bcaafd1542d0fbb95e8cbcf575fff3e229342adc2f. Actual pinned NumPy2.2.6/ONNX1.22.1/tokenizers0.21.4 binary-wheel CPU isolated environment. No paid inference/private data, remote code or pickle, no model weights committed. E5 uses official query/passage prefixes, attention-mask mean pooling then L2; BGE original CLS unchanged. Exact artifact hashes before load, empty/oversize and >512 tokens under character bound reject without truncation, tampered digest denied before load; numeric loopback only, no request logs.
- Max two distinct operator-configured endpoints/identity hashes; authenticated current approved plan owner catalogue config-only, no endpoints/health claim, selected exact modelKey and explicit local consent. UI model change clears prior results/review state/consent. Missing, invalid or withdrawn choice rejects, no fallback; separate index keys include exact model, source/document/receipt/hash/chunk/systematic/registry binding. Same-dimensional vectors never mixed; locators and evidence identity not remapped, reindex only for new model. Observed actual first BGE repeat failed exact score equality due normalizing stored unit vector again; corrected stored vector validation without second floating-point normalization, exact repeat passed, malformed/non-unit vectors denied.
- Actual authored same synthetic benchmark 8 queries/12 passages/lexical decoys: BGE 8/8 top1, recall@3=1, MRR=1; byte-identical R15b benchmark SHA49da56fea28f92aa645f16e5f3965fd7ca23155c547e646a0dad3cc4a0a45fe7. E5 independent same fixture 8/8 top1, recall@3=1, MRR=1; `docs/TQ-VSC-079_LOCAL_E5_BENCHMARK.json` SHA ee202be1e2e6229c50c7f2cb9e684594e4f81603d20806e439ddb4d66dec5400. Different scores/rank details, repeat tolerance1e-7 benchmark, no score calibration or comparative quality claim. Actual browser BGE→E5→BGE same owner, exact source/document/version/chunk/hash/parser/offset/text locator unchanged, different scores, exact stable repeats, same separately approved evidenceId, unavailable/unknown/fabricated key/no consent/outsider rejected, source revocation blocks both indexes and catalogue. Independent Admin 6 immutable vector records, 3 identical source/chunk bindings, two distinct normalized 384-dimensional vectors per binding and exact hashes, historical retained after revocation. No new source/claim/evidence approval inferred.
- Frozen full dual-model+Qwen UAT second run819 browser PASS/225 audited operations, real distinct vector indexes and three prior genuine Qwen calls, other provider fixtures6/5/5/2/4, no external inference. Focus80/3 before final float validation test, final1199/154 unit (28 emulator-only), lint/build/compiled smoke and actual rules28 PASS, readiness intended Hold exit1. Original079 actual model swap criterion now genuinely verified with two English general models; original scientific/SPECTER2-compatible, multilingual/BGE-M3-compatible and optional cloud actual model acceptance still unverified, so PARTIAL remains. 080 VERIFIED preserved. Original83/98 VERIFIED=84.7%,15 partial. No production, live provider, actual research data, payment or submission.

### R38a — exact pre-dispatch request recovery and controlled no-repeat progression (TQ-VSC-052 PARTIAL)
- Exact parent `f0af45c95b97909e235aa89ed8c4deb50a851704`. Shared server-only local-proposal identity and status/cancel recovery for writer, editorial, specialist, intake, methodology. Each mounted owner UI persists opaque request key before dispatch in scoped sessionStorage (project/actor/domain), not content; blocks generation while key present. Explicit inspect cannot invoke provider, does not return candidate or claim approval. Authenticated current Owner scope/valid project integrity, exact claim/terminal/dependency snapshot and digest verification; statuses Not claimed (observation, may race), Claimed — outcome unknown (may be running or settlement unknown, no assumed timeout), Proposed, Failed, Canceled before dispatch. Terminal exact ID/digest loaded via existing domain-specific current evidence inspector before candidate/disposition. No automatic provider replay; terminal/canceled receipt must be explicitly cleared before different request/fresh consent, never old key reuse. Browser reload in same session restores opaque key; closed tab/device or storage deletion not guaranteed to preserve it.
- Atomic cancellation only for truly unclaimed exact key creates immutable digest-bound same claim-path tombstone, attributable trusted operation audit, delayed generation then conflicts before any model invocation. Already claimed cannot cancel or automatically escape; inspect again. No synthetic result, new provider call, automatic scientific approval, untrusted source override or underlying manuscript change. Ten focused tests cover all five domains: identity, canceled late claim, owner/role, claimed unknown, terminal current dependency digest mismatch, no content disclosure. Existing current-source gates unchanged.
- Actual genuine Qwen writer server dispatch succeeded but browser response intentionally aborted after actual completion. Saved key persisted through authenticated page reload and recovered exact proposal id/digest with zero-call status check; original current parent/draft recovered, independently reviewed exact arrangement, consumed once in separate reviewed revision with unchanged source/citation/usage proof and review-only export. Same key replay409 and outsider403, unclaimed cancellation then delayed generation409, Admin verified immutable cancellation tombstone/no terminal proposal/new inference and audit. Actual editor and specialist current terminal status recovery; intake before-server synthetic failure held until explicit check, atomic cancellation and new owner consent; methodology original governed flow preserved. Corrective loops: canceled initial run after spotting unrelated test navigation replacement, restored unchanged; first lost-response UAT identified exact new API absent from isolated fixture guard, added only exact endpoint; final full genuine Qwen+dual embedding UAT827/227 audits, exact unchanged provider call counts model6/retrieval5/registry5/localSuggestion2/genericHttp4/genuineLocal3.
- Final focused10/1, lint, full1209/155 maxWorkers2, actual rules28, build/compiled smoke PASS, intended readiness Hold exit1. TQ052 remains PARTIAL: actual controlled reload/cancel/no-repeat progression for bounded local proposals; not full multi-agent persistent scheduler/recovery across every research stage/background provider/crash/host. Session persistence not cross-device. Original83/98 VERIFIED=84.7%,15 partial. No real private data/external model/fees/production/journal submission.

### R39a — pinned Railway private-preview deployment contract and actual compiled runtime (TQ-VSC-093/086 PARTIAL)
- Exact parent `509067a7bb5a0c5fd800430e21b013b278b63cc0`. Found actual hardcoded listen port3000, no Docker/Railway control, and potential compiled Vite Firebase Web identity vs runtime Admin mismatch. Dynamic strict PORT, optional loopback test binding, standalone graceful SIGTERM/SIGINT drain; fixed exact production build public config binding, strict unexpected VITE public variable rejection, immutable hash manifest (index/client assets/server and approved CSL files), exact runtime Web/Admin/config digest and explicit exact-project server-only runtime credential mode, no ambient credential fallback for Railway. Missing/malformed/emulator/contradictory scope, invalid artifact and any configured optional provider block preview SPA/API, public deployment-health503, liveness still distinct. Offline configuration-ready200 never productionReady; no network/credential contents exposed. Explicit private-preview only, no production host/route/provisioning. Existing development and isolated emulator behavior preserved. Current non-Railway production Admin also rejects compiled Web mismatch.
- Official public Node24.24.0-bookworm-slim image index SHA57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 verified Docker registry; pinned two-stage Dockerfile, explicit build arg allowlist only six public Web IDs, deny-default .dockerignore, runtime-only npm dependencies and exact compiled files plus CSL data, non-root runtime, no keys/source maps/weights/data or optional local parser tools. Railway config based on official published docs (health path, PORT, drain, restart), actual schema download returned HTTP403, Docker/Podman unavailable, not represented as actual container or hosted deploy. `deploy/railway.variables.example` blank safe template, operator checklist `docs/RAILWAY_PRIVATE_PREVIEW_CHECKLIST.md`.
- Actual fresh staged local npm ci and repeat compiled synthetic build exposed Tailwind second-build drift from scanning generated dist without .gitignore in build context; explicit app-only CSS source scanning corrected (official Tailwind syntax). Corrected fresh two builds byte-identical manifest ecfabe295263abfd6b21eb22dd398dd3dcfab90f6e3549a45cb435a3c719e9dc,11 exact path/size/hash entries, production-only npm ci531 packages, source/map/firebase-tools absent. Ephemeral local synthetic RSA key and non-demo fixture identifiers used only for structural offline config; no actual Firebase token/network. Actual injected loopback18439: liveness200, mismatched/missing credential gate503 & SPA/API503, valid synthetic gate200/root/assets200/protected401/private artifacts404, graceful SIGTERM0. Twelve negative preflights: wrong Admin, build/runtime Web mismatch, emulator, absent/conflicting key, unsafe public-prefixed var, provider, invalid port/mode, tampered index/unmanifested asset. No actual Docker, Railway service, account, fee, public endpoint, credentials, provider or production release.
- Focus15/3, full genuine dual embedding/Qwen UAT827/227 independent audits with unchanged provider calls, full1212 unit/156 maxWorkers2, actual rules28, lint/build/compiled loopback smoke PASS, readiness intended Hold exit1. Build retains previously noted chunk-size/CJS import.meta warnings; fresh npm deprecated dependency/install-script notices no comprehensive security audit. TQ093/086 remain PARTIAL: actual reproducible local artifact and startup gate, but exact target container/hosting/least privilege/IAM/Auth/rules/bucket token lifecycle/backup restore/provider and repository-wide P0/P1/scientific acceptance unverified. Original83/98 VERIFIED=84.7%,15 partial. No real private data or final submission.

### R40a — Isolated legacy bearer relocation/denial proof (TQ-VSC-015/086; hosted HOLD)
- Exact fetched recovery parent `7fb14946a7399a7525e86cb21d8ac157a0827a18`, tree `c8b78a1a4067250fb6ad6b5a313d9fc1f0ee5772`. Corrective bounded synthetic-only test, no real data, credentials, deletion, provider calls or deployment. `scripts/uat-legacy-token-migration.ts` fixed tiny fixture and fully exact loopback demo guard, never runtime/production path. Dry-run receipt/object unchanged; new generation-guarded no-token path and full hash, exact owner/project/file identity, transaction changes only path/access mode/removes historical URL while preserving ID/hash/uploader/size and immutable digest-linked audit. Explicit actual scoped read check before old exact generation/metageneration deletion; on stale/ambiguous/failure leave copies, no blind deletion or generic rollback.
- First actual full dual-model UAT browser827 PASS but post-browser 404 expectation failed: old token URL was HTTP403 after synthetic original deletion. Independent Admin absence checked. Corrected test permits 403/404 only with Admin absence and no fixture bytes; also verifies current Owner/Co-author/Reviewer exact bytes and outsider denial BEFORE and AFTER old delete, raw body/metadata/Firestore denied every account, new anonymous and old token on new object denied. Focused synthetic zero-provider actual Auth/Firestore/Storage UAT passed, owner/coauthor read and two outsiders denied. Full corrected dual-model browser827 PASS;227 independent governance audits; exact fixture model6/retrieval5/registry5/suggestion2/genericHTTP4 and genuine Qwen3, dual pinned embeddings; zero external provider calls. Known historical URL 200 before, 200 after metadata removal, 403/no bytes after synthetic generation-specific deletion, Admin absence. No actual hosted token revocation claim.
- Official Firebase/GCS token, conditional requests, deletion, soft-delete documentation and explicit target authorization, IAM, retention, inventory, backup/restore, per-file recovery operator checklist in `docs/LEGACY_BEARER_TOKEN_REMEDIATION.md`. Production private storage remains disabled. Original015/086 remain PARTIAL and original overall 83/98 VERIFIED (84.7%),15 PARTIAL. Full typecheck/unit/build and actual rules recorded below after exact final gate; no production release.
- Final gates: focused plan/guard 3/3, typecheck PASS, final full 1215 unit tests /157 files (28 emulator-only skipped here), separately actual rules 28/28, corrected real browser 827/827 plus relocation checks, build and compiled operational smoke PASS; isolated build manifest `51fa5202cf976446608be3a687510264eccb4af639e564869800e7f2bf9d9429` (11 files), production readiness intended HOLD/exit1. Git diff --check passed. No real data or deployment.

### R41a — Material model gateway boundary and ledger closure (TQ-VSC-056/-064)
- Exact fetched parent `87e451e19e206c37636e7acf06ec9a52193079f2` tree `62ef3a2d82d0351a77f2fb477daa0ccbfbaa6ca8`. Source inventory and exact acceptance in `docs/MATERIAL_MODEL_CALL_BOUNDARY_AUDIT.md`: eight mounted LLM contracts through central AiGateway with production factory authenticated role/current context/privacy/approved input/model router/budget/runtime schema/durable ledger, disabled old client generation, unmounted audio/vision/future provider adapters not exposed. Actual gap: semantic provider direct approved-adapter call lacked pre/post per-call ledger; language success could be reported without separately confirming persisted output before human decision.
- Corrected central separate `AiGateway.executeEmbedding` capability with one authorized exact current selection/model recheck transaction + immutable attempt, actual bounded local one-call model, immutable terminal vector digest/usage metadata and no raw query/passage/vector in ledger; no guessed token counts. Durable failure withholds results, unknown on missing terminal; current authorization and source rechecked before index/ranking. New index exact terminal trace/ordinal/vector proof, missing/tampered denied, historical old index not backfilled. Explicit server-only collections/rules and separate owner ledger/disclosure non-authorship. Language ledger verifies exact actor/agent/project/provider/prompt/schema/input IDs/terminal/artifact content and output digest even if pending human disposition, malformed link outcome unknown. Local LLM wrong/omitted model alias, refusal/tool/incomplete/multi-choice and missing/invalid token usage denied; retry aggregate usage labelled Unknown/Incomplete rather than claiming all-token measurement.
- Focus91/4 PASS, actual full authenticated browser828/828 and 227 independent trusted operation audits, actual Qwen3 (429 genuine tokens on three bounded tasks) and 12 actual BGE/E5 local embedding attempt/terminal pairs with six exact vectors independently bound by Admin. Owner UI exact per-model/mode receipts, raw client denied, archive separate embedding summary, no automatic scientific approval. Actual accepted writer use and reviewed manuscript/package proof, recovery and failure/prior fixture regressions intact. Fixture model6/retrieval5/registry5/suggestion2/genericHTTP4; zero external model/provider requests. Exact original056/064 current supported mounted no-bypass acceptance VERIFIED; whole historical/manual/external AI disclosure remains Unknown/Incomplete, actual commercial provider quality/host/remaining scientific agents are separate partial objectives. Original85/98 VERIFIED (86.7%),13 PARTIAL; no actual provider credit, research/private data, fees, deployment or journal submission. Full exact additional gates follow.
- Final exact gate: lint/typecheck PASS, 1219 full unit tests /158 files (28 emulator-only skipped here), actual security rules 28/28, real browser828/227 plus 12 exact embedding receipts and prior synthetic token regression, configured review-only build and compiled HTTP smoke PASS, unconfigured release manifest `9f34aa0e2705cb9307c30001573bddc7b9ce0e7573ea1cd7b46fb2e1349bb21c`/11 paths, readiness intended HOLD exit1, 98 unique original rows verified 85/13. Existing Vite chunk-size and esbuild CJS/import.meta warnings; smoke proves current compiled process entry. Git diff-check clean. No deployment.

### R42a — Non-inventive bounded structural model editor (TQ-VSC-055)
- Exact parent `5fbd80a3bf3ffdd24a49dfadf92c4ca193ab6183`, tree `76589f217a8a96d5aea66a822dda3f776c067b1e`. Original055 exact acceptance catches editor-introduced unsupported claim. Existing layout-only compare and checklist-priority model retained; new bounded model editorial signposts restricted to exact four-part current reviewed Public quantitative Welch Results. Unknown shapes held. Server-derived exact heading IDs/paragraph hashes/offsets, only labels/keys to configured local model, strict candidate subset with no extra fields. Reconstruct exact original bytes by reversing declared neutral insertions; all claims/citations/numbers/uncertainty preserved, no text deletion/rephrase/reorder or canonical mutation. Current project and source/review version, distinct recoverable predispatch claim/recovery domain, central AiGateway receipts, explicit separate owner structural review and audited exact review-only download; historical older records unchanged. Details `docs/NON_INVENTIVE_EDITORIAL_STRUCTURE.md`.
- Corrected initial React key prop typing and old fixture consent prompt metadata before tests. Actual genuine pinned Qwen returns `{actionIds:["a1"]}` (129+8=137 tokens), only Input context heading inserted; exact reverse-restoration verified and independent actual owner review/download, wrong mode/unreviewed/outsider denied. Actual mounted synthetic HTTP model candidate adds invented causal claim alongside allowed key, gateway SCHEMA_VALIDATION_FAILED with no output artifact/candidate/edit, replay denied; distinguish from genuine actual model positive. Independent Admin digest and human domain decision verified, previous historical and current model disclosure acceptance and canonical three-family review-only output retained.
- Focus66/5 and lint PASS, full corrected actual browser836/836, 229 independent operation audits, genuine Qwen4 (566 tokens across four bounded calls), actual BGE/E5 12 call receipts; fixture counts6/5/5/2/5; zero external model requests. Original055 exact criterion VERIFIED; original86/98 (87.8%) VERIFIED,12 PARTIAL. Unrestricted paraphrasing/semantic editing across all sections, arbitrary word-limit rewriting, actual provider/host, whole-history completeness/final publication remain unsupported/held; no real research/private data, provider spend, deployment or journal submission. Additional exact full gates recorded below.
- Final exact gates: typecheck PASS, focused66/5, full1222 unit/159 files (28 emulator-only skipped here), independent actual rules28/28, actual full browser836/229 audits plus four genuine local Qwen/12 actual semantic calls, build and compiled HTTP smoke PASS; manifest `9603ad499090c94e437c9ba1a7d10daad6a789c4290bc6b4cd3236dc2effeaf6`/11 paths. Production readiness intended HOLD exit1, existing chunk-size/CJS import.meta warnings unchanged; diff-check clean, 98 unique crosswalk rows 86/12. No actual final release.

### R43a — Six separately executed scoped model specialist contracts (TQ-VSC-068)
- Exact parent `18acc0740099ce5939e45aed66f9e60d7f8d74a9` tree `387d1148f0208117e8639f505aa7ff044aed9184`. Existing one priority checklist and separate human reviewer retained. `governedSpecialistChecks.ts` two distinct independently derived exact metadata/recorded hold issue options for each named MethodologicalReviewAgent/StatisticalReviewAgent/DomainReviewAgent/CitationAuditAgent/JournalEditorReviewAgent/LanguageClarityReviewAgent on current separately reviewed Public package selected section/manifest/source/analysis/provenance. Full structured severity, location, problem, rationale, exact evidence/result IDs, correction, confidence explicitly in metadata linkage ONLY. Model receives only its category-specific issue-key/state/severity, exact allowed output `issueIds`, no manuscript/raw input or model-generated claims. Six separate current scoped consent/gateway attempt and terminal, durable claim/key/recovery and independently human owner selection disposition; not expert report, no automatic scientific approval, source/package unchanged, unavailable returns no issue/output or completed review. Actual independent human Reviewer Hold retained. No external provider calls, actual data/credentials/charges/deployment or journal.
- Genuine pinned Qwen six distinct outputs `methods-protocol`143, `statistics-synthetic`147, `domain-scope`141, `citations-format`143, `journal-outlet`145, `language-clarity`142 measured tokens (861 new;1427 total prior+new genuine Qwen10). Actual synthetic adversarial model API cross-category + fabricated issue rejected SCHEMA_VALIDATION_FAILED/null output, unavailable no issues, wrong role/mode/replay/forged scope denied. Distinguish genuine same local model six separate executions vs independent scientific expert. Independent Admin exact six candidate/output/usage/issue and owner disposition digests; no model semantic quality claim. Review-only package/final release retains Hold.
- First full browser at652 checks failed prior audit assertion because added six category events moved original search approval outside latest100; corrected owner scoped stable timestamp+UUID cursor pagination bounded100, only exact existing validated cursor, digest-verified rows, nonowner403/malformed400/unknown503, two-page actual read all original required action types without duplicate, no whole-history claim. Fresh corrected browser854/854,235 immutable operation audits, actual BGE/E5 12 calls/six vectors and fixture6/5/5/2/6; zero external. Focus61/5 PASS. Original068 exact no simulated completed review criterion VERIFIED for six genuine bounded current contracts; expert semantic science and actual external provider/host still unavailable. Original87/98 (88.8%) VERIFIED,11 PARTIAL. Details `docs/SCOPED_SPECIALIST_MODEL_REVIEWERS.md`. Final exact gates below.
- Final exact gate: lint/typecheck PASS, focus61/5, full1225 unit/160 files (28 emulator-only excluded here), independent actual rules28/28, corrected real browser854/235 audits and six genuine reviewer contracts, compile/build and HTTP smoke PASS, unconfigured manifest `0c62ba45e3e02ca88e8d246d4f9c48921ef31c6fa20e14dc47e4ac8145111c43`/11 paths, existing chunk/CJS warnings unchanged, production readiness intended Hold exit1; diff-check clean; 98 unique rows 87/11. No deployment.

### R44a — Current selected archive inventory and no-placeholder integrity (TQ-VSC-075; 077 remains partial)
- Exact fetched parent `da7cbbb0c5c2ad41cfa0841f214612ffa70ccee8`, tree `4ce831a8b0905e38613d710059c65547febeecbb`. Existing review-only DOCX/PDF/BibTeX/RIS/CSL/JATS/LaTeX and checklist/disclosure/integrity retained. Found availability previously omitted explicit states for current unreviewed/withdrawn cover or comparison and absent Results provenance, generic archive omissions did not distinguish eligible unselected. Authoritative per-kind snapshot now records exact eligible filenames, state, optional ID, reason, selected flag, with honest unsupported/unavailable and no fictitious file. Revalidate current canonical and optional scope twice; actual nonempty generated optional file set must equal exact selected set; no placeholder or invented journal rule. Client checks actual archive manifest bytes SHA/size, package/project/export identity, exact explicit selected ID list and response inventory equality; malformed manifest/file mismatch blocks download. Additive metadata only, prior immutable job receipts untouched; no migration. No real data, provider requests/fees, deploy, or submission.
- Actual browser verified all 8 combinations (2^3) of current quantitative fixture eligible Results provenance, reviewed comparison table/figure, separately reviewed distinct Literature Review in same current package. Independent Python ZIP CRC, unique actual payload set, every nonempty file size/SHA/MIME, selected ID/scope and exact current archive/manifest receipt. Explicit withdrawn Literature Review/visual denied, outsider/stale and separate qualitative reviewed factual cover regression; exact six canonical sections unchanged. Unit 8 masks in separate reported-outlet fixture for Results/visual/cover, pre-review/withdrawn states and malformed client manifest/file-inventory negatives. Actual full browser ledger 871/871,243 independent trusted operation audits, genuine local Qwen10 and BGE/E5 12 exact embedding calls, fixture counts6/5/5/2/6, zero external provider requests. Actual original075 no-nonexistent-placeholder subcriterion PASS for supported review-only output, original075 PARTIAL because final gate-passed submission ZIP not authorized/available. Official journal requirements for 077 still unavailable; no new outlet-specific compliance claim. Original overall 87/98=88.8% (11 PARTIAL).
- Corrective test iterations: original combined R11a + new exhaustive matrix exceeded unchanged 15s test timeout in three full runs (15.412,16.022,15.289s); do not mark those as passing. Reusing generated masks alone insufficient. Split only new eight-case actual-archive assertions into independent six-section fixture, preserve all old R11a assertions and original timeout; first isolated fixture was correctly denied for absent eligible owner member list. Corrected exact synthetic owner membership, no permission weakening. Final focus75/2 PASS, full sequential1226/160 PASS (28 emulator-only skipped here), actual security rules28/28, final lint/typecheck PASS, actual browser871/243 PASS (source/harness unchanged after that run), final build and compiled HTTP smoke PASS, release manifest `335a7ff0517e057e635392f04e5351cd9c2f52cbe420484a2e22e651efb9ef6a`/11 paths, readiness intended Hold exit1. Existing Vite `crypto` externalization/chunk-size and esbuild CJS/import.meta warnings remain; no deployment. 98 unique original rows 87/11, diff-check clean.

### R45a — Actual evidence-constrained quantitative DiscussionWriter (TQ-VSC-054 PARTIAL)
- Exact fetched parent `ad529ec872c5da9d36d073c59a16e3f339eb73bc`, tree `4fce274f51297ee58970c2d2f72a0707fe40e4bb`. Existing canonical six-section deterministic human paths preserved; historical literal literature model arrangement retained. New optional `local-discussion-framing-v1` / `local-discussion-key-v1` mounted under existing SectionContract and registered server-only section-writer. Current owner and Public quantitative project only, exact separately reviewed Methods/Results selected and 2–4 bounded exact reviewed Introduction excerpts. Actual local provider consent and exact artifact/snapshot/version/head/dependency digests; only already reviewed Public manuscript wording (no raw files, source passages or datasets) to configured local endpoint. Model may return only one exact offered key, no prose/reference/numeric invention. Server assembles the existing exact factual wording, source/citation/result basis, origins and limitations separately. Failed/unavailable/stale yields no proposal or generated fallback. Separate recovery domain and durable claim prevents replay, explicit attributable owner acceptance/rejection, optional immutable single-use canonical draft provenance with current gateway event/request/model/usage and human disposition digest; source/head/version linkage rechecked, manual selection clears binding, draft separate human review required; private/stale/revoked current status withheld. New additive optional fields and server-only records, no migration or historical mutation.
- Actual local pinned Qwen response `{"selectedIntroductionKey":"i1"}`, measured 295 prompt +9 output =304 total tokens for exact synthetic current Public fixture. Model chooses framing of exact reviewed synthetic irrigation statements, context remains literal reviewed Methods/Results; no scientific truth asserted. Actual mounted consent/role/forged context, unaccepted use, exact changed selection, duplicate use with current parent, stale revoked result and model response with extra invented causal claim all denied. Extra-field malicious synthetic HTTP model fixture (not genuine Qwen) caused `SCHEMA_VALIDATION_FAILED`, no output artifact/proposal/new draft; genuine positive separately owner-reviewed and used in canonical Discussion. Independent Admin immutable current receipt/model/usage/owner decision/consumption verified; actual quantitative six-section ZIP exact reviewed bytes, citation and numeric ledger and new Discussion proof independently parsed. Reviewer/author and final publication Hold independent; qualitative/systematic manual paths unchanged. Full actual corrected browser892/892,245 independent immutable trusted operation audits, genuine pinned Qwen11 (1731 measured tokens), 12 actual local embedding calls with six vectors, fixture counts6/5/5/2/7, no external provider/real research/fees/deployment/submission.
- Corrective loop: initial independent Admin test variable collisions fixed via block scope. First real browser passed new actual model/owner use and 334 existing checks then old ledger UI expected 9 accepted decisions; actual was 10 correctly. Corrected exact count, added explicit failed schema/current consumed ledger proof and changed-selection/current-parent one-use/revoked original result checks; fresh full corrected actual PASS. Focus145/7 before final minor provenance assertions. Original054 remains PARTIAL (Methods, Conclusion, Abstract model-assisted contracts and richer writing unavailable), overall original87/98 VERIFIED (88.8%),11 PARTIAL; genuine local bounded Discussion behavior only, never autonomous scientific interpretation or final publication.
- Final gate: lint/typecheck PASS, focus145/7 PASS, full sequential1228/160 PASS (28 emulator-only skipped here), actual independent security rules28/28 PASS, corrected full real browser892/245 PASS and 11 actual local Qwen/12 actual semantic calls. Build/compiled HTTP smoke PASS; unconfigured release manifest `c8d52207296fe76e8ea23ad5fe9eb73a2011bf592ef1dd37ce42749e54270f79`/11 paths, readiness intended Hold exit1, existing Vite crypto/chunk and esbuild CJS/import.meta warnings. 98 unique crosswalk rows 87/11; diff-check clean, no deployment.

### R46a — Genuine bounded ConclusionWriter and AbstractWriter contracts (TQ-VSC-054 PARTIAL)
- Exact fetched parent `7a5dd791b316f120e175123b2e4af95206c3e480`, tree `49ace9cb94e0f7a6fecfcc66f382adb13db8ffe6`. Generalizes R45a exact downstream writer rather than duplicating scientific output or gateway. Original Discussion collection, snapshot shape, key/prompt/schema/recovery/domain and use proof version remain compatible; additive `localDownstreamWriter` field for Conclusion/Abstract, distinct per-kind current server-only proposal collection, status-only recovery claim, prompt/schema/field/domain and source choice. Public quantitative project owner only, actual SectionContracts checked and exact current separately owner-reviewed prerequisite heads revalidated. Conclusion selects exact Discussion content block derived from Introduction or Results (excludes Methods-only and structural/origin/limitations boilerplate) against owner-selected reviewed Results; Abstract selects exact reviewed Introduction excerpt against owner-selected Methods/Results/Discussion/Conclusion. Bounded 2–4 exact available source choices; exact literal reviewed context only, no raw upload or scientific prose, no external provider. Server reassembles exact citations/numbers/origins/limits and verifies underlying sources/analysis, model artifact/usage, accepted human decision and immutable one-time current canonical draft proof; explicit separate draft review before package. Wrong kind, owner, stale/prior/revoked context, unsupported key/extra model output and repeat use held; manual paths for all families preserved. No migration or historical overwrite.
- Genuine pinned Qwen local Conclusion `{"selectedDiscussionKey":"d1"}` (365+9=374 measured tokens) and Abstract `{"selectedIntroductionKey":"i1"}` (555+9=564 measured tokens); prior Discussion i1 (304) and all other 10 actual prior calls regressed, total13/2669 tokens. Actual separate malicious synthetic HTTP fixtures for new sections added invented causal claim/reference alongside valid key; schema failed, no output artifact/proposal/draft, distinguish from real Qwen responses. Current model ledger accepts 12 exact domain decisions, each new model linked to one reviewed canonical draft; separate proposal/owner accept/use review and actual failed route ledger. Actual six-section quantitative review ZIP includes exact model use proofs for the three downstream sections, independent file/citation/numeric multi-hop analysis, no fake references. Revoking original analysis invalidates all three model use current scopes; historical linkage retained. Actual separate qualitative/systematic manual six-section workflows and archive selection/privacy/governance regression, fresh actual browser926/926 from first full run,249 immutable trusted operation audits, independent Admin both new model/failed fixture/owner/use and underlying draft hashes verified, real BGE/E5 12 local embedding receipts, fixture6/5/5/2/9, zero external provider requests.
- Corrective initial compile JSX missing wrapper closure resolved; final lint passed; focus146/7 PASS. Original054 remains PARTIAL: genuine MethodsWriter not implemented yet; local model-assisted non-quantitative downstream, richer semantic/freeform writing and expert scientific validation remain unavailable. Original overall87/98 VERIFIED (88.8%),11 PARTIAL. No real research, private data, external provider/fees/deployment or journal submission.
- Final gate: lint/typecheck PASS, focused146/7 PASS, full sequential1229/160 PASS (28 emulator-only skipped here), actual independent security rules28/28 PASS, first full real browser926/249 PASS with 13 actual local Qwen/12 genuine semantic calls. Build, compiled HTTP smoke PASS; release manifest `f4e4a0b85e8c0fe45f121ad4d7cfe4399ce36cef8fd1491cc00ea31f8eaad8fd`/11 paths, readiness intended Hold exit1, existing Vite crypto/chunk and esbuild CJS/import.meta warnings. 98 unique crosswalk rows 87/11; diff-check clean, no deployment.


### R47a — Genuine bounded MethodsWriter structural review-copy (TQ-VSC-054 PARTIAL)
- Exact fetched parent `a87d088cb97487d8f7b81860b1ef45ec27355c4b` tree `a9d190ef5c9fadbc5dc954cf116af3ac3fc426f9`. Methods source assembly already requires approved current question, owner-approved exact reported/planned protocol and separately owner-reviewed local analysis; its provenance includes question/protocol/ethics digests. Do not infer performed protocol/participants/ethics approval. Extend existing editorial structural machinery with section-writer MethodsWriter feature, distinct `local-methods-structure-v1` contract, scope and recovery/disposition identities. Only Public quantitative, exact latest reviewed Methods and owner/current scope, explicit local consent; actual ethics requirement is explicitly missing in Methods SectionContract validation. No raw input reaches model; only three fixed eligible heading options. Insert neutral headings at exact validated paragraph boundaries, reverse diff restores all original bytes and provenance, no factual change. Current canonical Methods remains immutable and manual path unchanged. Separate explicit owner review and verified review-copy download, not approval or manuscript mutation. Model/owner receipt linked by exact immutable hashes, source/version stale holds, historic ledger remains. No migration; preserve Results/editorial and prior downstream schemas.
- Corrective iterations: (1) first actual browser rejected Methods model before dispatch because section-writer registry did not allow approvedManuscriptSection. Reuse existing approvedProjectFacts artifact type and exact authenticated source binding without enlarging registry privileges. (2) actual positive and malicious IRB negative, exact byte-restored copy and owner receipt passed; archive correctly showed later version makes Methods disposition historical (current accepted12, historical3, failed7). Correct expected ledger count and explicitly assert stale export denial, not weaken current guard. (3) full actual browser935+ passed but Admin old editorialCritics inventory4 failed because added two Methods records; update exact inventory6 and independently validate successful/failed Methods receipts, no output for malicious invented IRB, approval and downloaded file hash; preserve all prior checks. (4) final actual complete UAT exit0, 939 browser PASS and 251 independent immutable operation audits. Genuine Qwen14 calls totaling2796 measured tokens, Methods selected a1 119+8=127, BGE/E5 12 calls; exact fixture counts model6/retrieval5/registry5/suggestion2/genericHTTP10. No outside provider or real research data. Actual source restored and missing ethics preserved; actual independent human reviewer, ethics and submission Hold unchanged.
- Original 054 audit: pure all six writer grounding fixture tests plus manual route and deterministic reviewed Results remain distinct from mounted actual model paths. Actual bounded Introduction/Literature arrangement R35 tested Introduction; separate optional Literature Review manual R33b/R44a verified but actual distinct named LiteratureReviewWriter execution not established. Methods actual named local neutral structural copy only cannot satisfy factual Methods contract while actual ethics/performed protocol evidence unknown. Discussion/Conclusion/Abstract bounded literal selection and reviewed canonical use R45/R46 verified; semantic synthesis, unrestricted/freeform factual writing and model paths for other research families remain unverified. No new scientific assertions, approval, external deployment or submission. Original054 remains PARTIAL; count87/98 VERIFIED (88.8%),11 PARTIAL, no partial credit.
- Final gates: scoped structural/critic 7/7, full sequential unit1231/160 files PASS (28 emulator-only tests skipped here), actual security rules28/28 PASS, npm lint, production-build and compiled operational smoke PASS; compiled release manifest `7d6cb7036d0d7c737b47a6a435027bd03967430dd502f5daae8f8d9d92dae1a2` (11 paths), expected unconfigured readiness HOLD exit1, 98 distinct crosswalk IDs verified and git diff --check clean. Existing build chunk-size/CJS import.meta warnings remain; no production claim.


### R48a — Authenticated approval→retrieval durable checkpoint (TQ-VSC-052/085 PARTIAL)
- Exact fetched parent `a2ab0d64eb4c7baa7acd3a39c72326b115650446` tree `04e8300a7dd38dda97103e35c829fa2711d02fc8`. Original052 requires controlled workflow stages/inputs/approval/storage, flexible entry; original085 every agent contract and prohibited tool/transition. Existing durable individual search planning/retrieval and explicit approval, previously disconnected UI actions. Add owner explicit combined approval+run-now consent; atomic approval and immutable request-specific dispatch intent under server-only existing approval doc, no client supplied agent or provider payload. Same exact approved proposal/actor/email/intent digest required for recovery; prior manual no implicit upgrade, rejection/revocation/changed source denied. Existing deterministic single-attempt retrieval operation/lease, current approved plan and source rechecked before dispatch, replay/claimed/terminal no repeat. Status checkpoint only, no automatic source disposition/import/scientific approval. Distinct actual approval versus retrieval transition audits; no migration to prior receipts. Manual workflow unchanged. Current claimed/failed/cancelled inspection accurately reports unknown or terminal, not success.
- Focused85/3 PASS (new test exact repeat/conflicting intent/revoked, concurrent exact duplicate while provider held and no repeat, prior manual approval no implicit upgrade, failed provider terminal and replay); actual full browser first run exit0 942 PASS and 253 independent immutable operation audits. Real signed-in owner in previously blank-created empirical project reviewed exact Public proposal, clicked combined action, actual fixture retrieval completed, response deliberately lost, browser reopened project and operation ID to read exact terminal result, duplicate exact compound request recovered same result, missing consent/outsider/changed intent denied, no automatic disposition or import; independently verified intent and approval hashes and distinct retrieval stage audit. Existing separate researcher source disposition/import and full downstream six-section manuscript with reviewer, authorship and Hold still passed. Genuine local Qwen14/2796 measured tokens and BGE/E5 12 calls; exact fixture provider counts model6/retrieval5/registry5/suggestion2/genericHTTP10 unchanged, no duplicate provider. No real research/private data or external provider, no deployment.
- Both original052/085 remain PARTIAL: actual bounded cross-stage execution now proven; full flexible autonomous inter-agent workflow/multiple supported entry paths and all registered production-capable agent contracts still not established, no scheduler or automatic approval. Count87/98 VERIFIED (88.8%),11 PARTIAL; no partial credit.
- Final gates: focused85/3, full sequential unit1234/160 files PASS (28 emulator-only skipped), actual Firestore/Storage rules28/28, actual browser/Admin first run PASS, npm lint/build/compiled smoke PASS (release manifest `ab05d6ad99a2c8979463dd7285e852f9d210b4ba585e79bb7810a39facf6fb0a`,11 paths), expected no-credentials production readiness HOLD exit1, crosswalk98 unique entries unchanged, git diff --check clean. Existing build warnings remain; no production claim.


### R49a — Exact imported cohort → deterministic screening proposal checkpoint (TQ-VSC-052/085 PARTIAL)
- Exact fetched parent `ad55b60b82b22473302bdbe1ef44f6dec4ed1070` tree `61d16c13b9d002c390ee6edfb75bc52115d05e16`. Existing generic screening was a browser-local rule suggestion, not authoritative server agent. New protected owner-only preview/prepare routes validate exact current approved import receipt, retrieval/disposition/transition/seal/source identity for each bounded 1–20 unique imported sources (immutable provider title; no arbitrary current title/abstract trust), 1–20 exact saved current owner criteria/terms. Client criteria fields alone are not authority: owner explicitly confirms exact server-derived scope digest and rationale before dispatch. Current Public non-systematic workflow only; independent systematic title/full-text flow unchanged. Registered screening stage now explicitly scoped deterministic, allowed source and owner-confirmed criterion artifacts, existing DurableWorkflowExecutor, exact deterministic operation ID and one attempt, current scope revalidated before claim/readback. Scope/versioned algorithm/criteria/title/source/receipt hashes, explicit attributable confirmation and exact run request/completion digest persisted. Proposals have contract source ID/decision/criterion IDs/rationale and assessment/limitations, no scientific confidence, no model, external data transfer or researcher decision, source mutation and approval false. Missing/altered/stale/unauthorized states fail closed, same current exact scope/candidate recovery without repeat. No canonical scientific record or privileged metadata mutated, no migration. Existing manual screening and all other current paths preserved.
- Corrective tests: initial independent Admin harness duplicate variable identifiers failed compile, corrected names and exact canonical request digest binding (rather than nonexistent raw payloadDigest), historical exact approved scope persisted/bound on read, output bound 450000 bytes. Final focused121/3 PASS, typecheck PASS. Actual first full local browser/Admin UAT exit0, 950 PASS checks and 255 independent immutable operation audit events. Same authenticated blank-created empirical project: earlier combined approved search and retrieval followed by separately reviewed metadata import, actual saved criterion, explicit exact title/criterion confirmation, actual registered screening run Suggested Include with no researcher decision, deliberate response loss and reload recovered exact current durable receipt, identical replay without second attempt or provider, changed input/rationale/outsider/no consent rejected, no automatic project screening record. Separate actual human screening and all later evidence/analysis/six-section/export/reviewer gates retained. Independent Admin exact single-attempt request/input/snapshot/output/owner confirmation approved-scope digest and absence of model/project mutation verified. Genuine local Qwen14/2796 and BGE/E5 12, fixture counts6/5/5/2/10 unchanged. Zero additional provider requests, no real data/payment/deployment.
- Original052/085 remain PARTIAL: real mounted additional deterministic governed stage improves controlled workflow, but not complete all-agent/autonomous execution or hosted scheduler. Screening proposals title-only, no independent full-text/semantic review; original agent registry all-contract acceptance remains incomplete. Original87/98 VERIFIED88.8%,11 PARTIAL.
- Final gates: focused121/3, full sequential unit1235/160 files PASS (28 emulator-only skipped), actual Firestore/Storage rules28/28, actual browser/Admin first run PASS, npm lint/build/compiled smoke PASS (release manifest `e2a5b28a074578af6663e66b418e3fbb40328c814fcf0b4984e017ef652b4467`,11 paths), expected unconfigured readiness HOLD exit1, crosswalk98 unique entries and git diff --check clean. Existing build warnings remain; no production claim.


### R50a — Exact current verified indexed source → registered literal evidence extraction (TQ-VSC-052/085 PARTIAL)
- Exact fetched parent `e1b333d135bdc43cb52a684c9c08f5480c8faed1` tree `3e82e1f8e32cbfabd31702eabe2be02f536abc5b`. Existing lexical/semantic retrieval read hits but no actual registered durable extraction stage. New protected owner-only preview/prepare accepts selected 1–8 exact indexed document/chunk hash pairs (no client text), bounded explicit extraction question and 1–8 exact Any/All literal terms, current Public approved search/question, source import/disposition/receipt/current registry match/approval, exact lawful validated document bytes/chunk trace/locator/parser, current independently included systematic report where applicable. Recheck current exact scope before claim and after completion. Distinct registered evidence-extraction deterministic workflow stage with exact verifiedSource/fullTextChunks/extractionQuestion artifacts, immutable approvedScope and per-source/hash/registry/receipt bindings, owner confirmation/rationale/input digest, operation identity and one attempt. Whole literal case-normalized term matched chunks only, preserve all qualifications and exact source location; structured fields/sourceChunkIds/exactPassages with truthful No literal matches, no generated or inferred statement/evidence acceptance. Current read recomputes exact candidates and checks approval/input/request/completion digests, no model or provider calls, no automatic source/relevance/evidence/claim mutation. Explicit separate human relevance/exact evidence approval remains. Existing reviewed evidence and all manual routes unchanged. No migration.
- Focused122/3 PASS incl exact matched/no-match, wrong role, forged hash, missing consent, changed rationale/input, stale newer registry check and revoked search; direct project unchanged, replay one result. Actual first full browser/Admin UAT exit0,960 browser PASS,257 independent immutable operation audit events. Same authenticated blank-created empirical project with prior approved retrieval/import/registered screening: extraction preview denied before source verification, actual lawful indexed exact synthetic passage and separately approved registry; explicit owner question + literal terms, deliberate lost response and browser reopen/reload to exact current scope/terminal receipt with literal whole passage, exact repeat no new run, altered input/rationale/outsider/no consent denied. No automatic evidence record, subsequent actual separate relevance and evidence approval, claim, six-section reviewed manuscript and review-only export/Hold preserved. Independent Admin exact one attempt, actor, approved scope and request/output hash, exact source/chunk provenance and candidate literal text, no model/evidence approval. Genuine Qwen14/2796, BGE/E5 12, fixture6/5/5/2/10 unchanged, zero external provider. No real research data or publication/deployment.
- Original052/085 remain PARTIAL; actual additional registered deterministic workflow stage now executable, but not complete general autonomous multi-agent execution/all research-family entry/host settlement or full all-registered agent acceptance. Count87/98 VERIFIED88.8%,11 PARTIAL.
- Final gates: focused122/3, full sequential unit1236/160 files PASS (28 emulator-only skipped), actual security28/28, actual browser/Admin first run PASS, npm lint/build/compiled smoke PASS (release manifest `3cf07c9561d8ff48ccd8a32ae4db19163c7a052c195e0e249e00e7362a390eed`,11 paths), expected unconfigured production readiness HOLD exit1, crosswalk98 unique entries and git diff --check clean. Existing build warnings remain; no production claim.

### R51a — Registered current evidence-relationship synthesis and separate review (TQ-VSC-052/085 PARTIAL)
- Exact fetched parent `3745c423f7c1ba64d5dff9ed1523c0ef2c19c940`, tree `54f0978c4e08948968fa5457721b832d32736f0b`. Owner-only Public non-demo draft; 1–8 distinct exact approved claim IDs, authoritative current claim disposition, original approved source and exact passage/hash, current registry and systematic inclusion where applicable, v2 integrity and conflict index. No acceptance of unsupported/contradicted/unapproved/stale claim. Exact structured table reproduces Supports/Partially Supports/Contextual/Contradicts labels, researcher rationale and literal passage and source location/digests under immutable approved scope, approved owner request and completion digest. A known contradiction holds the approved claim; no inference of scientific truth, no absence-of-conflict claim, no new claim/evidence/output approval, no provider or external request. Exact one durable attempt and current scope revalidation before claim/readback; loss/reload recovery and replay without regeneration. Separate immutable owner Reviewed/Hold/Reject and rationale bound to exact output, scope and operation, no replacement or scientific approval. No migration.
- Corrective loops: initial TypeScript key prop and ProjectState index type errors corrected via keyed wrapper and explicit record boundary; duplicate proof harness variable renamed. Focused128/4 PASS, exact typecheck PASS. Actual first full authenticated isolated browser/Admin UAT exit0 with 967 PASS checks and 260 verified immutable operation audit events. Same newly created empirical project, actual prior search/import/verified passage and approved claim, mounted selected synthesis table, explicit scope/confirmation, deliberate successful response loss and reload recovered same Completed run; exact repeat replay, outsider/no confirmation rejected; separate human table review recorded; independent Admin exact one run, owner, request/completion/scope digest, exact passage, immutable review and no approval. Unit tests reject invalid claim IDs, changed rationale/review replacements, contradictory new exact-wording proposal; current upstream source/revocation validation inherited and rechecked. Genuine Qwen14/2796 measured tokens, BGE/E5 12, fixture counts model6/retrieval5/registry5/suggestion2/genericHTTP10 unchanged. Subsequent complete six-section empirical review-only package, qualitative/systematic and previous review/export regression pass. No actual research, journal submission, production/paid provider or deployment.
- Original052/085 remain PARTIAL; 87/98 VERIFIED, 11 PARTIAL (88.8% verified original prompts, not product readiness). Remaining work prioritization and meaningful pause below; no partial credit or declaration complete.

#### R51a remaining original-objective feasibility (no new acceptance claimed)
| Priority | Original IDs | Safe next proof / remaining gate |
|---|---|---|
| 1 private pilot security and deployment | 015,086,093 | Local deny-by-default rules, protected routes, synthetic known-token relocation/deletion and deterministic rollback tested; actual target container/runtime/Firebase credentials and exact project, named-user IAM/Auth/rules, existing live bearer inventory and approved migration/backup/restore, network/security review, comprehensive scientific-integrity audit remain real commissioning. Do not touch real files or deploy until scoped authorization and actual target access. |
| 2 official journal facts and final package | 037,077,075 | Local owner-reported immutable excerpts and review-only formatted/downloaded real package/manifest verified. Need exact authoritative journal/conference identity/indexing/metrics/guidelines/policy/version and confirmed outlet; final current scientific evidence, author, ethics, reviewer and outlet gates and a lawful approved real manuscript before final package release. Local synthetic tests cannot establish official facts or journal acceptance. |
| 3 bounded local software follow-up | 005 | Full empirical numeric provenance across all supported writer and table/caption/supplement shapes, exact source/measure/unit semantics with explicit reported/unknown, all numeric parsers and absence of whitelist; existing field- and section-specific ledger verified; real meaning/measurement only from actual source or researcher. Can consolidate exact synthetic adversarial local matrix rather than add additional isolated copies. |
| 4 workflow coverage and writer | 052,085,054 | Existing durable real registered stages and bounded genuine Qwen writer proposals plus current human gates; consolidate all real five entry-family workflows and every registered permitted tool/output/failure/current transition tests, distinct Literature Review and Methods facts with actual source/protocol/ethics, no fabricated model capabilities. Local architecture and synthetic contract testing feasible; actual semantic usefulness and scientific appropriateness require real approved research and qualified human reviewers. |
| 5 model choice | 079 | Two genuine pinned English local CPU index swaps proven; actual scientific SPECTER2-compatible and multilingual BGE-M3-compatible model validation needs suitable verified local resources and approved assets; optional cloud explicitly unconfigured; model quality needs representative lawful independent benchmark. No new downloads or cost assumed. |

Recommendation: meaningful checkpoint at R51a. Hold further incremental partial-feature copying, retain exact tested branch and backup. Prioritize a single scoped private deployment readiness decision and complete real gate acceptance as actual authorized data/official provider/host inputs become available. For offline-only work, concentrate on consolidated TQ005 and 052/085/054 objective-wide matrix; do not pretend an additional bounded table/agent constitutes full completion. Live OpenRouter integration quality, real provider configuration and actual journal publication are separately unverified; no automatic submission is authorized.

- Final full gates: focused128/4, sequential unit1237/160 files PASS (28 emulator-only skipped), actual rules28/28 PASS, actual full browser/Admin first run exit0 967/260, lint/build/compiled smoke PASS (release manifest `9d3d3b890e8013eef7322a9075c032164f632527bdbb060500a4cfac17f9ad09`,11 paths), no-credential production readiness HOLD exit1 as intended, crosswalk98 unique rows 87 VERIFIED /11 PARTIAL, git diff --check clean.

### R52a — Consolidated original TQ-VSC-005 numeric provenance audit; PARTIAL, last bounded local checkpoint
- Exact fetched parent `d3c10b9da05b1b5b7ba11a65c84ca06c4e11180e`, tree `4548eea2816c467d6b917c157e6d1637bc8e7841`. Original005 demands exact typed evidence record schema, delete trusted-number allowlists, validate all empirical numbers across all manuscript sections/tables/captions/supplements and distinguish bibliographic numbering. No active mounted real numerical whitelist or client numeric trust was identified: real legacy numerical prose held, typed old draft records explicitly Unverified, governed exact source/approved result/immutable ancestry independent from equal-number matching. Historical generic SectionWriter candidate validator still checks numeric membership of an exact copied unit, but real legacy numeric input is held and that path is not authoritative. Do not claim exhaustive scientific acceptance from disabled paths.
- Concrete cross-cutting flaw: shared legacy ledger grammar may omit embedded/Unicode numeric glyphs (e.g. CO2, R7, H₂O) or tokenize fractional/leading-decimal wording without recognizing ambiguous context; exact source attribution is not physical measure/unit truth, multiple direct sources may be ambiguous. Add a bounded independent `auditNumericCoverage` on all current V7 selected section ledgers and current optional Literature Review; Results supplement inherits section ledger. Full Unicode glyph coverage by ledger or explicit exact-offset flag; potential additional quantitative wording, decimal/fraction/adjacent-unit and source measure/multi-source/reported protocol/unresolved context flags preserve literal token and linked record ID, no guessed normalized result or new empirical claim. Explicit package numeric-context Needs review on any flags, final release remains Hold. Current numeric ledger record schemas and named fields unchanged, old V2–V6 package reconstruction version retained, no receipt or data mutation. Current optional LR artifact identity changes because audit bytes are included, no silent reuse of old subset.
- Tests focused139/5, lint PASS, actual first complete authenticated browser/Admin UAT exit0 967 PASS and 260 independent immutable audits. Independent parser checks all six canonical section XMLs (quantitative twice, qualitative and systematic), exact UTF16 token flag offsets and associated record IDs, every Unicode numeric glyph covered by a record or flagged, current partial comparison packages, both optional Results/LR provenance supplements, exact named field/units/transitive linkage, comparison table and figure hashes, revoked/stale/outsider and final Hold. Unit adversarial CO2/R7/H₂O, decimal/fraction, adjacent unit, Unicode, threefold/dozen, multi-source and protocol unknown, unchanged old ledger. Qwen14 measured 2796 tokens, BGE/E5 12 actual calls; unchanged fixture model6/retrieval5/registry5/suggestion2/genericHTTP10, no externally sent material or new scientific research. Current compiled smoke and no-credential production Hold as intended.
- **Original acceptance matrix** for every currently enabled numeric artifact path; local structural provenance is not independent scientific interpretation:
| Surface (original005) | Authoritative path and observed status | Residual limitation/hold |
|---|---|---|
| Introduction / Background / exact distinct Literature Review | `governedScientificText.ts`, `literatureRetrievalRoutes.ts` current exact claim and original direct passage; `literatureNumericSpans` exact reviewed source/claim digest; V7 ledger coverage + selected LR JSON. Browser direct same-number different variable/unit denied. | Multi-source/physical unit/measure/variable independently unresolved; exact wording is not truth. Unparsed glyphs only candidate flags, not complete typed numeric evidence. |
| Methods: empirical, qualitative, systematic | `governedMethodsRoutes.ts`, `governedQualitativeDraftRoutes.ts`, `governedSystematicDraftRoutes.ts`, `reportedNumericSpan` exact immutable reported protocol, method/analysis linkage. Explicit supplied/planned/unknown, no false performed field. | Actual time, quantities, participants/protocol/physical units require supplied factual provenance; arbitrary measured context cannot be inferred, reported numerical wording is Unverified. |
| Results: currently ten governed numerical methods | `governedAnalysisRoutes.ts`, `governedStatistics.ts`, `resultNumericSpans` named deterministic result fields and exact paragraph grammar, actual immutable dataset, plan, result, method, origin, seed/count/measure and separate approval. Current explicit column reported units, per-position proof, p underflow caveat. All current field paths tested locally. | No independent physical metrology/collection/generalizability. Unsupported analysis/field/caption remains unavailable; not all arbitrary results possible. |
| Results: qualitative / systematic | Exact current human themes/excerpts (no invented statistical prevalence), included-report and reviewed claim provenance; `systematicNumericSpans` bounded report counts only, not unique studies. Actual separately reviewed local output. | No quantitative corpus or inferred study-effects; counts not independent sampling conclusions, multiple-source semantic support still needs researcher. |
| Discussion / Conclusion / Abstract | `governedSynthesisRoutes.ts` exact current independently reviewed upstream excerpt; `transitiveNumericSpans` four-hop literal offset/digest and inherited named field/source receipt. V7 coverage independently rechecks current downstream text; actual browser rechecked chain and units. | Unmatched/reported or nonliteral interpretation held, no independently derived causal/general conclusion. No semantic inference from equivalent number. |
| Tables and visual captions | `governedResultVisuals.ts` exact currently reviewed Welch, paired t, bootstrap named summary fields, data/analysis/plan/result/units, method-defined interval labels, SVG exact rounded visual formatting and values bound to current review receipt. Actual browser verifies table field values and SVG/ZIP byte hash, stale/no review denied. | Only supported comparison visual; arbitrary charts/captions/tables disabled and graphic layout dimensions are administrative rather than empirical values. No generic caption semantic engine. |
| Supplements | `governedReviewFormats.ts` current Results JSON selects exact ledger/digest and review; optional Literature Review independently current owner reviewed, numeric coverage; cover letter/checklist/declaration/export manifest only factual reported design/administrative metadata, not new findings. Actual both selected numeric supplements parsed, arbitrary or unavailable artifact omitted and stale/withdrawn blocked. | No arbitrary numeric supplement ingestion/interpretation, no independent official cover/journal facts. Old archive data not retrospectively claimed covered. |
| Bibliography / citations / identifiers | Registry-bound source metadata; exact section-scoped S/A labels marked administrative; bibliographic year/DOI emitted in separately recorded source reference, not empirical data. Historical `aiValidationService.ts` structural/citation exclusions and held free numeric prose. V7 scanner flags potentially numeric identifier glyphs, does not infer. | Full language-independent semantic disambiguation (e.g. decimals, scientific quantities in arbitrary source text) unverified; unresolved literal flags do not count as validated empirical record. |
- **Disposition:** original005 PARTIAL. 87/98 VERIFIED (88.8%), 11 PARTIAL. Structural coverage and exact current numeric provenance for supported deterministic paths improved; remaining independent source/unit/measure semantics, actual performed protocol, true all-format/supplement coverage and every empirical numeric statement require authorized real evidence, representative research domain assessment and later real private pilot. No production/deployment/live provider or journal submission. Stop repetitive local increments here; use R51a residual commissioning matrix and actual gate proof, not a synthetic percent increase.

- Final gates: focused139/5 PASS, full unit1239/160 PASS (28 emulator-only skipped), actual rules28/28 PASS, actual full browser/Admin first run exit0 967/260, lint/build/compiled smoke PASS release manifest `41a1ad957ff9d7fb8e582e53eeef22f45f481819c149ed8fe6377f622b21309f` (11 paths), no-credential readiness Hold exit1 as intended, 98 original crosswalk rows 87 VERIFIED /11 PARTIAL, git diff --check clean.

### R53a — Distinct LiteratureReviewWriter, exact optional archive AI proof (TQ-VSC-054/075/085 PARTIAL)
- Parent remote `8782634c0253373ecb2b3848c2fdcc6a92e74397`, exact base tree `8ffdcf1f857d748b359e8ddb2535d50a71142769`. New section-specific `local-literature-review-arrangement-v1` / `local-literature-review-permutation-v1` explicitly logged as LiteratureReviewWriter and Literature Review. Current selected exact approved Public claims revalidated against target section and authenticated project owner at dispatch; only complete permutation of supplied keys permitted, no raw passage, new claim, reference, inferred conclusion or automatic scientific approval. Same trusted literal assembly, exact source/claim/citation/number bindings, separate acceptance, one-time exact draft use, independent review, and historical v1 receipt reconstruction. UI labels distinct writer and prevents disposition under mismatched selected section. Manual workflow unchanged; no migrations.
- Actual browser detected an existing optional archive serializer dropped the AI use record even though the optional artifact binding contained its exact hash. Corrected `serializeOptionalLiteratureSupplement` includes proof verbatim, verifies its digest and rejects missing/tampered proof; manual historical JSON shape remains unchanged. Actual independent parser verifies selected review JSON carries exact draft proof, binding digest, citations, claim IDs, Unicode numeric coverage, file SHA, ZIP CRC and six-section canonical package unchanged. Withdrawn review is denied and AI disposition becomes historical; all eight option masks checked without placeholders.
- Files: `src/server/literatureRetrievalRoutes.ts`, `src/server/agentRuntimeRegistry.ts`, `src/server/governedReviewFormats.ts`, `src/components/views/GovernedWritingView.tsx`, `src/tests/localWriterArrangement.test.ts`, `src/tests/agentRuntimeRegistry.test.ts`, `src/tests/governedWritingView.test.tsx`, `src/tests/literatureRetrievalRoutes.test.ts`, `scripts/uat-browser.py`, `scripts/uat-local.ts`, tracker/crosswalk/operations. No source-data or security-rule changes.
- Corrective loops: one harness variable collision and outdated exact AI disclosure count corrected; initial system Chromium wrapper unavailable, used previously cached Chromium; first full actual run exposed missing archive proof and was correctly failed. Final exact authenticated browser/Admin UAT exit0: **974 PASS checks, 263 independently verified immutable operation audits**, Qwen **15 genuine local calls / 2960 measured tokens** (new review arrangement 152 input + 12 output = 164), BGE/E5 12 local calls; fixture model6/retrieval5/registry5/suggestion2/genericHTTP10; no external provider requests. Actual owner acceptance/use/review and exact model/prompt/usage/source proofs independently checked; optional review ZIP verified and withdrawal blocked. No live research, hosting or journal release.
- Focused tests 61/4 PASS, lint/typecheck PASS. Pre-serializer-change sequential full unit1242/160 PASS; corrected final full run 1242 PASS, 1 legacy R11a specialist-review timeout at explicit 15s, 28 emulator-only skipped. Kept all assertions and gave that one long fixture a bounded 60s test timeout, then isolated sequential retest PASS (11.60s); **1243 distinct unit cases passed across final runs**, no claim that the second monolithic run was green. Actual isolated Firestore/Storage rules28/28 PASS. Final npm build / compiled HTTP operational smoke PASS (release manifest `fa9496bf21e1d91dc2189e19556ac43d47cc230a7b28dc51da08cfb60d2321e9`,11 paths), no-credential readiness Hold exit1 as designed. Existing build warnings unchanged.
- Disposition 87/98 VERIFIED (88.8%), 11 PARTIAL unchanged. R53a genuinely narrows a named writer and optional archive gap but does not establish the full approved synthesis prerequisite, independent semantics/actual methodology/ethics for SectionContracts, final ZIP/journal authorization, complete autonomous AgentRegistry or hosted security. Proceed to separately authorized private synthetic hosting, not public production; no fees, accounts or external data transfer.
