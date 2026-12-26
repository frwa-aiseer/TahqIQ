# R54 dependency security review candidate — 2026-12-27

**Release status: HOLD, not production-approved.** Original prompt coverage remains 87/98 (88.8%). This is an isolated candidate based on exact recovery head `338ed10aeca2b5c3588988a69a0286bc81b69fcd`. No real project, credential, private data, hosted deployment, provider call or journal submission occurred.

## Dependency advisory review
- `npm audit --omit=dev --json` on the exact unmodified npm lockfile identified 35 advisory-affected package entries: 4 critical, 16 high, 15 moderate. These are package-level advisories, not confirmed reachable vulnerabilities in this application.
- Applied a non-forced npm lockfile remediation (`npm audit fix --package-lock-only --ignore-scripts`), then explicitly pinned SheetJS 0.20.3 from its authoritative vendor distribution (https://docs.sheetjs.com/docs/getting-started/installation/nodejs/). The ordinary registry's 0.18.5 has two known high advisories and no registry fix; version 0.20.3 is outside the advisory ranges <0.19.3 and <0.20.2. Lockfile pins tarball URL and integrity. No advisory exceptions or suppression, no forced direct major upgrades.
- New production-only audit: 13 entries, 0 critical, 4 high and 9 moderate. The four high entries are linked to Firebase Firestore and its `@grpc/grpc-js` 1.9.16 pin. Remaining high/moderate entries require scoped migration of Firebase or further upstream fixes. Do not override an incompatible pinned dependency or treat a reduced advisory count as a green security gate.
- Only npm lockfile is accepted by this checkpoint; Bun lockfile was not regenerated or verified. Build runtime uses npm.

## Verified acceptance on exact old and new locks
- Baseline exact lock: clean npm ci, TypeScript, production build, 163 ordinary suites / 1,258 passed (28 emulator-only skipped), then two actual local demo Firebase rules suites / 28 passed; compiled runtime smoke passed (root/health/assets 200, protected 401, private artefacts/traversal 404).
- Candidate: fresh locked install, TypeScript, production build, 163 ordinary suites / 1,258 passed (28 emulator-only skipped), then two actual local demo Firebase rules suites / 28 passed; compiled runtime smoke passed with same status boundaries. 11-path compiled manifest `07946f6bf5611e2cac6d9709afcf9773aba6bce7c45b6950e030291dbf288004`. Test run uses local demo project only.
- Existing browser crypto externalization, chunk-size, CJS import.meta warnings remain. No browser or real-host acceptance was claimed in this checkpoint.

## Next gate
Major Firebase upgrade must be a separate reviewed branch with clean install, actual Auth/Firestore/Storage browser and role tests, compiled/runtime regression, and same-source advisory recheck. Actual private host plus exact isolated target IAM/backup/restore/token lifecycle still required. Scientific review and journal requirements remain external gates; not publication-ready.
