# R57 — local reproducible backup and restore checkpoint (2026-12-27)

**Release HOLD, not production-approved.** Original objectives remain 87/98 (88.8%), 11 PARTIAL. Parent R56 remote commit `6b168aad72465a0afb28013b4c478e2511092b70`, exact tree `ac64d0243d5a30f616798daa7d99f61e8c2eb40b`. No live cloud credentials, data, paid provider, database migration, deployment, or publication.

## Actual disposable backup/restore

Run `JAVA_TOOL_OPTIONS=-Xmx640m bash scripts/uat-emulator-restore.sh` from the repository with existing exact npm dependencies, Java 21, and cached Firebase CLI 15.40.0 emulator binaries. The official [Firebase Emulator Suite export/import](https://firebase.google.com/docs/emulator-suite/install_and_configure) creates two entirely separate local `demo-tehqiq` instances (no real accounts or application data). The test script checks loopback ports and refuses unknown active services; a bounded retry accounts for TIME_WAIT. Both emulator sessions stop, and temporary synthetic backup and expectation files are deleted on exit.

- Two complete independently seeded and freshly restored runs exited 0 (final run `EMULATOR_RESTORE_SEED_PASS 6`, `EMULATOR_RESTORE_RESTORE_PASS 7`, independent 9-file SHA inventory and tampered-copy check PASS). Final run inventory digest: `cea229b28387dd181f5cf5c25c3a2d96e623432c746de3824ba88a27b0676e11`. This hash binds one disposable export; generated identities/timestamps mean each fresh run has a different hash. No backup bytes retained or published.
- Five synthetic Auth users, two projects, actual pre-export removal of a Viewer while logged in, actual disabled user, and a custom claim. Fresh import preserved every Firestore project/nested receipt/audit document digest and exact Auth identity/role/disabled/claim state. Four real Firebase emulator password sign-ins worked; disabled user denied; removed prior Viewer remained denied, reciprocal cross-project direct SDK reads denied, Viewer write denied.
- Actual owner-only private upload/read produced exact file SHA, immutable persisted generation-bound receipt and token-free metadata. Fresh Storage import restored exact bytes, safe metadata **and original generation** (`RESTORE_GENERATION_PRESERVED true`); owner read succeeded via the exact original receipt. Viewer, removed user, outsider and raw client metadata access remained denied. Generation mismatch is a failing restore gate, never an automatic receipt rebind.
- Manifest checks compare exact file inventory, sizes and SHA-256 values independently and reject a modified disposable copy before import. A local digest manifest detects accidental corruption; it is not a signed, offsite or tamper-proof backup service. This proves local emulator behavior only, not production/target bucket generation, IAM, lifecycle, key storage, retention, disaster RTO/RPO or full application recovery.

## Release and development dependencies

- R57 TypeScript lint and shell syntax validation passed. No production code or dependency lock changed; R56's 1,258 ordinary tests, 28 actual rules tests, seven SDK/API checks and 954 browser/API UAT checks remain exact runtime evidence. No-credential readiness CLI deliberately returns exit1, ready=false. A fresh offline exact-lock private-preview artifact rehearsal was attempted; initial npm ci was killed under shared-cloud memory pressure. Not claimed passed in this checkpoint; retry pending.
- Fresh R56 production-only npm audit had 0 entries. Separate full development audit 14 (13 moderate, 1 high node-tar). On a disposable copy, targeted non-forced `npm update google-gax rimraf --package-lock-only --ignore-scripts --no-audit --offline` changed no versions; non-forced official `npm audit fix --package-lock-only --ignore-scripts` reported the same 14 entries. No probe lock substituted. Firebase CLI 15.40.0 depends on tar ^7.5.21; fixes require a compatible upgraded toolchain (audit recommends Firebase CLI 16.0.1, a major; official current emulator docs require Java25 while this host has Java21). Do not force transitive major overrides or process untrusted archives using the development toolchain.

## Original 11 partial objectives, disposition unchanged

| Objective | Verified local progress and remaining gate |
|---|---|
| 005 numeric provenance | Exact ledger, named fields and ambiguity flags; independent measured source/units, performed protocol and arbitrary supplements unverified. |
| 015, 086, 093 storage/RBAC/integrity/release | R57 local full export/restore now independently verified; production bucket IAM, actual hosted roles and token lifecycle, target backup/restore/rollback, deployment and full scientific integrity still hold. |
| 037, 075, 077 outlet/final ZIP | Review-only exact exports and researcher-reported/outlet requirements; official current journal identity/rules, actual lawful evidence and authorization required. |
| 052, 054, 085 orchestration/writers/registry | Bounded governed stages and separate human approvals; every actual supported entry/contract, independent science, actual methodology and research semantics remain partial. |
| 079 embeddings | Existing local pinned swaps and linkage verified; additional representative scientific/multilingual benchmarks and authorized model assets/target environment unverified. |

The next real commissioning stage is separately authorized private hosted pilot/security/IAM, target backup/restore and actual domain evidence, not a public release or automated journal submission.
