# TehqIQ maintainer operations

Source inspection: 2026-09-25, TQ-VSC-097. Read the [architecture guide](TEHQIQ_ARCHITECTURE.md) for the mounted paths and the libraries that are not connected to them. Commands below run from the repository root. This guide documents configuration; it does not claim that Firebase or external providers have been provisioned or tested against a live deployment.

## 1. Install and run locally

[package.json](../package.json) defines the supported repository commands; [package-lock.json](../package-lock.json) is the lockfile used by the npm workflow. A Bun lockfile also exists, but this verification uses npm. There is no `engines` declaration or dedicated Node-version file. The TQ-VSC-097 check environment reports Node `v25.9.0` and npm `11.12.1`; those observations are not a supported-version guarantee.

For a fresh checkout, install dependencies:

```sh
npm ci
```

Use [.env.example](../.env.example) as a template for an ignored `.env` file, preserving any existing configuration. Empty Firebase client values intentionally leave cloud sign-in/persistence Not Configured. Replace provider placeholders with deployment values only when enabling the corresponding capability; never commit credentials. No model download or parser/transcription server is installed by `npm ci`.

```sh
npm run dev
```

Open `http://localhost:3000`. [server.ts](../server.ts) fixes the listener at `0.0.0.0:3000`; there is no `PORT` environment override. If it reports `EADDRINUSE`, inspect the listener with `lsof -nP -iTCP:3000 -sTCP:LISTEN` before starting another process. Do not terminate an unrelated listener.

Read-only process smoke checks:

```sh
curl -fsS http://localhost:3000/api/health
curl -I http://localhost:3000/
```

`/api/health` returns static status/app/version JSON. A successful response proves the Express route is reachable, not that Firebase, model access, rules, parsing, or research approval works. The demo UI can render while those services remain unconfigured. Creating an unsigned-in real project provides in-memory state, not guaranteed durable storage.

## 2. Build and run the production bundle

```sh
npm run lint
npm test
npm run build
NODE_ENV=production npm start
```

`lint` is `tsc --noEmit`; there is no separate ESLint or `typecheck` script. Build runs Vite for `dist` and esbuild for `dist/server.cjs` plus its source map. `npm start` alone does not set `NODE_ENV`; set it to `production` so the server uses built static files. `npm run preview` starts Vite's static preview and does not run the Express APIs.

The server bundle leaves npm packages external and retains the top-level Vite import even in production. Vite appears in both dependency sections of `package.json`; its lockfile entry is not marked development-only. Keep it available at runtime unless the import/bundling strategy changes. An installation with development dependencies omitted was not tested in this task. Run from the repository root because static paths and `.env` resolution use the current working directory. No container, reverse-proxy, or automated deployment pipeline is supplied by this task.

## 3. Environment loading and inventory

Server configuration is loaded through `dotenv.config()` in [server.ts](../server.ts), which reads `.env` using its default behavior. Vite independently loads its client environment and embeds `VITE_*` values at dev startup/build time. Restart development after changing client configuration; rebuild the browser assets for production changes. A value placed only in `.env.local` is not automatically loaded by the server's plain `dotenv.config()` call. Privileged credentials and service endpoints must stay out of `VITE_*` variables.

The inventory includes variables read by code but absent from `.env.example`. “Adapter only” means setting it does not create a UI or API path.

| Variable | Reader / actual effect |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Public Web client key, validated by [firebaseConfig.ts](../src/lib/firebaseConfig.ts). Required with the other five client identifiers. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase client auth hostname. |
| `VITE_FIREBASE_PROJECT_ID` | Firebase client project ID. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase client bucket hostname. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Numeric sender ID. |
| `VITE_FIREBASE_APP_ID` | Firebase application ID. |
| `FIREBASE_ADMIN_PROJECT_ID` | Server Admin project ID, required for protected routes unless the next fallback is set. |
| `GCLOUD_PROJECT` | Server fallback project ID. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Standard Application Default Credentials file setting used by the Admin SDK, not parsed directly by application code. Alternatively use credentials supplied by the hosting environment. Never a client variable. |
| `GEMINI_API_KEY` | Enables construction of the Gemini provider. A nonempty placeholder is not verified access. |
| `TEHQIQ_MODEL_FAST` | FAST model ID in [modelRouter.ts](../src/server/modelRouter.ts). |
| `TEHQIQ_MODEL_MAIN` | MAIN model ID. |
| `TEHQIQ_MODEL_REVIEW` | REVIEW model ID. All three currently fall back to the source literal `gemini-3.6-flash`; confirm configured model availability independently. |
| `TEHQIQ_AI_PRICING_CONFIG_JSON` | Required versioned prices for every selected provider/model; parsed by [aiBudgetGuard.ts](../src/server/aiBudgetGuard.ts). |
| `TEHQIQ_AI_BUDGET_POLICY_JSON` | Required server policy unless stored project `aiBudgetPolicy` supplies it. |
| `TEHQIQ_AI_MAX_OUTPUT_TOKENS` | Gateway requested output cap; server fallback 4096. The current local LLM adapter does not forward this cap. |
| `TEHQIQ_AI_PRIVACY_MODE` | Default when project `aiPrivacyMode` is absent: `Standard Cloud`, `Private/Hybrid`, or `Local-Only`. Source fallback is Standard Cloud. |
| `TEHQIQ_LOCAL_LLM_ENDPOINT` | General LLM base URL; the only local-model capability currently connected to server gateway execution. |
| `TEHQIQ_LOCAL_LLM_MODEL` | General endpoint model ID; fallback `Local-general-compatible`. |
| `TEHQIQ_LOCAL_LLM_API_KEY` | Optional server-side bearer key for health and generation requests. |
| `TEHQIQ_LOCAL_LLM_LOCATION` | Required operator assertion `Local` or `Private` before this provider is eligible. Local-Only permits only Local. |
| `TEHQIQ_SCIENTIFIC_EMBEDDING_ENDPOINT` | Scientific embedding base URL; adapter only. |
| `TEHQIQ_SCIENTIFIC_EMBEDDING_MODEL` | Scientific model ID; fallback `SPECTER2-compatible`. |
| `TEHQIQ_SCIENTIFIC_EMBEDDING_API_KEY` | Optional embedding bearer key. |
| `TEHQIQ_GENERAL_EMBEDDING_ENDPOINT` | General embedding base URL; adapter only. |
| `TEHQIQ_GENERAL_EMBEDDING_MODEL` | General model ID; fallback `BGE-M3-compatible`. |
| `TEHQIQ_GENERAL_EMBEDDING_API_KEY` | Optional embedding bearer key. |
| `TEHQIQ_WHISPER_ENDPOINT` | Generic transcription base URL; falls back to `TRANSCRIPTION_SERVICE_URL` in the endpoint registry. Adapter only. |
| `TEHQIQ_WHISPER_MODEL` | Generic transcription model ID; fallback `Whisper-compatible`. |
| `TEHQIQ_WHISPER_API_KEY` | Optional bearer key for the generic endpoint adapter. |
| `TEHQIQ_VISION_DOCUMENT_ENDPOINT` | Vision/document base URL; adapter only. |
| `TEHQIQ_VISION_DOCUMENT_MODEL` | Vision model ID; fallback `Qwen-VL-compatible`. |
| `TEHQIQ_VISION_DOCUMENT_API_KEY` | Optional vision bearer key. |
| `DOCUMENT_PARSER_SERVICE_URL` | Rich-document `/parse` base URL in [richDocumentParser.ts](../src/lib/richDocumentParser.ts); adapter only. |
| `TRANSCRIPTION_SERVICE_URL` | Provenance-preserving media `/transcribe` base URL in [mediaTranscriptionProvider.ts](../src/lib/mediaTranscriptionProvider.ts); also a generic endpoint fallback. Requires an injected privacy decision in the media adapter. |
| `ANALYSIS_SERVICE_URL` | Optional external `/execute` base URL used by the mounted analysis route. Invalid/failed responses fall through to native registered analysis. |
| `JATS_VALIDATOR_SERVICE_URL` | Full URL, with no appended path, used by `validateJatsWithConfiguredService()` in [exportUtils.ts](../src/lib/exportUtils.ts); adapter only. |
| `NCBI_API_KEY`, `NCBI_EMAIL` | Optional DOI/PubMed lookup configuration passed by `/api/sources/doi`; not automatically passed into search-execution adapters. |
| `NODE_ENV` | Exact `production` selects built static serving; other values start Vite middleware. |
| `DISABLE_HMR` | Exact `true` disables HMR/file watching in [vite.config.ts](../vite.config.ts). |
| `FIRESTORE_EMULATOR_HOST` | Used by Firestore rules tests and emulator tooling; not automatic browser app emulator wiring. |
| `FIREBASE_STORAGE_EMULATOR_HOST` | Enables Storage emulator test coverage; set by emulator tooling. |
| `APP_URL` | Present in `.env.example` but no current application source reads it. It does not configure the listener or OAuth behavior here. |

Unpaywall's library accepts a contact-email option; there is no `UNPAYWALL_*` environment binding in the current application. The browser Firebase initialization does not call `connectAuthEmulator`, `connectFirestoreEmulator`, or `connectStorageEmulator`, so running the rules-test emulators does not redirect the app to them.

## 4. Firebase and protected operations

Use the public client identifiers for the intended Firebase Web app, configure its desired authentication providers/authorized hostnames, and supply server Application Default Credentials for the matching project. Client `Configured` means the values pass validation and SDK initialization; it is not a successful cloud connectivity test. Google sign-in uses `signInWithPopup()` in [AuthContext.tsx](../src/context/AuthContext.tsx).

Server actions additionally require a stored project with valid `ownerUid`/`members`. Signing into an account does not make the local demo project a persisted project or grant API access to arbitrary IDs. Validate access using a real development project owned by the test user.

[firebase.json](../firebase.json) declares Firestore port 8080 and Storage port 9199 and points to [firestore.rules](../firestore.rules) and [storage.rules](../storage.rules). Rules changes are not deployed by `npm run build`. Rule tests use the isolated `demo-tehqiq` project; deployment to a real project is a separate operator action and was not performed for TQ-VSC-097.

Inspect `projects/{id}/versions`, `auditEvents`, and `stateTransitions` when diagnosing saves/approvals. Server model records use `aiGatewayEvents` and `aiOutputArtifacts`; current rules do not provide browser read access to those collections. Do not treat the UI's legacy `aiLedger` as a complete projection of them. Do not manually flip approval flags or recalculate trusted digests to bypass a rejected transition.

Storage writes require one of the allowed MIME types, nonempty files up to 25 MB, and identity/checksum metadata. Audio/video/images/PPTX accepted by some parser classifiers are not automatically accepted by the current Storage MIME allow-list. Data Lab parsing does not call the durable `uploadProjectFile()` helper. Preserve original research files separately until a persistent upload path has actually returned success.

## 5. AI configuration and failure diagnosis

An operational AI request needs Firebase membership/auth, an eligible provider, model routing, privacy declaration, pricing, budget policy, and successful event persistence. A provider key alone does not satisfy those requirements.

Pricing JSON has `version`, parseable `effectiveAt`, and a nonempty `entries` array. Each entry has `provider`, `model`, `inputUsdPerMillionTokens`, and `outputUsdPerMillionTokens`. Supply real operator-verified values; this repository does not provide commercial prices. The provider IDs used by mounted routes are `gemini` and `local-general-llm`.

Budget policy requires nonnegative `softLimitUsd`/`hardLimitUsd` with soft ≤ hard, `maxProviderCallsPerRequest` from 1–4, `maxAgentLoopIterations` from 1–20, and optional nonnegative `minimumRemainingUsdByTier` values. The `.env.example` policy is an example, not an enforced deployment budget. A stored project policy takes precedence. Cost accounting is per project/actor and process-local; it resets on restart. Reported tokens can be absent, and the current settlement helper uses zero in that case, so billing reconciliation and durable distributed limits are not implemented.

| Symptom | What to inspect |
| --- | --- |
| Firebase Not Configured | `firebaseConfiguration.missingKeys`/`invalidKeys`, client env loading, restart/rebuild. Do not log credentials. |
| API 401 | Missing/expired Firebase ID token; client auth session. |
| API 403 or 404 | Stored project ID, membership and required role; generic agent frontend permission. |
| API 503 | Admin project/credentials, Firestore access, or authorization-service availability. |
| `Cannot Run Under Current Privacy Mode` / 409 | Project mode, permitted providers, healthy local endpoint, Local/Private classification. |
| AI 402 | Hard budget or tier threshold; inspect stored policy and usage rather than retrying blindly. |
| AI 500 with configuration error in server log | Missing/invalid pricing or policy may fail during gateway construction. The public message can be generic. |
| AI 502 | Empty or schema-invalid provider response; inspect `failureCode` and trace ID. |
| `LEDGER_WRITE_FAILED` | Server access to event collections; no success should be inferred from generated text alone. |
| Autosave Conflict | Another client saved a different version. Preserve unsaved work and reload/reconcile before saving; do not overwrite the version token. |
| Autosave Offline/Failed | Network/client Firebase configuration and permissions. Pending edits live in memory; reload can lose them. |
| Analysis not available | Resolve method ID/alias and availability in the registry; provide approved dataset/plan and explicit variables. Client fallback output is not trusted server approval. |

Server access logs use `[TehqIQ API Audit]` with actor UID, project, role, route, result, and timestamp. Gateway events retain trace IDs, model/provider attribution, schema/prompt versions, available token counts, estimated cost, and failure code. Pre-provider refusals are not guaranteed to create gateway events. Route exception logs may contain diagnostics; handle server logs as operational data.

## 6. Local and external service contracts

[localModelProviders.ts](../src/server/localModelProviders.ts) implements HTTP clients, not embedded browser models or launched services. A configured generic endpoint must return JSON `{ "status": "ok" }` or `{ "status": "healthy" }` from `GET /health` before routing. Default timeout is 15 seconds. Optional API keys are sent as bearer headers. The running server health-checks only the General LLM capability on gateway construction.

| Client | Request contract | Expected response / boundary |
| --- | --- | --- |
| Generic embedding adapter | `POST /embeddings`, JSON `model`, `input` text array | `vectors` array with one finite, nonempty numeric vector per input; optional `model`. No vector index/database is provisioned. |
| Generic Whisper adapter | `POST /transcribe`, JSON `model`, `contentBase64`, `mimeType` | `text`, `segments`, optional `model`/`language`. This is not the richer transcript contract below. |
| Generic vision adapter | `POST /analyze`, JSON `model`, `contentBase64`, `mimeType`, `instruction` | `blocks`, string-array `warnings`, optional `model`. |
| General LLM adapter | `POST /v1/chat/completions`, JSON `model`, system/user `messages`, optional `response_format` and `tools` | `choices[0].message.content`, optional `model` and usage counts. JSON output is validated again by the gateway. Full provider-side JSON-schema enforcement and forwarding of output-token limits are not implemented in this adapter. |
| Rich-document adapter | `POST /parse`, JSON `projectId`, `artifactId`, `filename`, `mimeType`, `format`, `contentBase64` | `parser.id/version`, `blocks`, `warnings`, `requiresReview`. Block types are text/table/image, with IDs and optional page/section/table/image locations. Default timeout 60 seconds, response limit 10 MB. |
| Provenance-preserving media adapter | `POST /transcribe`, JSON project/file metadata, `mediaType`, `privacyRoute`, `contentBase64` | `provider.id/version`, `transcriptVersion`, timestamped text `segments`, `warnings`, optional language/confidence. Default timeout 300 seconds, response limit 25 MB. Returns Needs Review, transcript hash, timestamps, and provider provenance. |
| Optional analysis service | `POST /execute`, JSON `dataset`, `plan`, `options` | Response must pass `validateExternalAnalysisResponse()` in [apiSchemas.ts](../src/server/apiSchemas.ts). Failure/invalid shape uses native registry fallback. No request timeout or bearer header is configured in this call site. |
| Optional JATS validator | `POST` to the configured full URL, raw `application/xml` | HTTP success is treated as `Schema Validated`; non-success/network failure is failure. No returned validation report is parsed and no timeout is configured. Not mounted in Export Centre. |

The rich parser and provenance-preserving transcription clients use their own configuration and do not use the generic registry's health/bearer handling. Media transcription additionally requires an injected privacy router authorizing Self Hosted or Approved External before sending bytes. Setting `TRANSCRIPTION_SERVICE_URL` alone cannot supply that decision. Rich-document parsing has no corresponding gateway privacy hook in its current adapter. Keep these integrations server-side when wiring them.

[documentIngestionRouter.ts](../src/lib/documentIngestionRouter.ts) handles numeric/text formats directly and accepts injected rich/media/image adapters. Without an adapter, rich/media jobs remain queued with Not Configured warnings; missing configured services can return Requires Review with no extracted content. The governed literature UI uses server-only `/agents/literature-retrieval/documents` for bounded researcher-supplied UTF-8 TXT/Markdown (48 KiB) or text-layer PDF (256 KiB, 20 pages, 96 KiB extracted text), requiring exact SHA-256, source/version, rights and source-match confirmation. `/document-inspect` recovers a prior version; `/evidence-query` searches up to eight selected documents; `/passage-review` records relevance only. Every route requires a valid immutable import receipt and current owner approval. These routes do not compose the rich/media adapters or send external provider requests. Original bytes, parser outputs and chunks are private server-only records; OCR, larger documents and semantic/vector retrieval remain separate work.

**R03e local PDF runtime:** Linux x86-64 only, fixed `/usr/bin/bwrap`, `/usr/bin/prlimit`, `/usr/bin/pdfinfo`, `/usr/bin/pdftotext` (Poppler) and readable system runtime/font paths. No shell or URL, no inherited credentials, read-only uploaded file/runtime mount namespace, no unconfined fallback, seccomp socket/io_uring denial, bounded timeout and output, max two concurrent PDF parsers, 512 MiB address-space/8 CPU-second process limits. Temp files are mode 0600 and removed on success or failure. Unsupported platforms (including macOS directly), missing sandbox/runtime, encrypted/malformed/scan-only PDFs fail closed; mixed pages retain explicit no-text warnings and real page numbers. Deployment must separately prove these local dependencies and sandbox availability; no production PDF acceptance is claimed.

[embeddingProvider.ts](../src/lib/embeddingProvider.ts) records provider/model/config, document/chunk hashes, timestamps, and index versions. [evidenceRetrievalService.ts](../src/lib/evidenceRetrievalService.ts) still ranks lexical overlap from supplied chunks; configuring an embedding endpoint does not turn it into semantic/vector retrieval.

**R03f authoritative verification:** `/source-check` transmits only the exact public DOI to Crossref after owner confirmation (10-second timeout, 256 KiB bounded response, no redirects). Result stores exact matched bibliographic fields, retrieved time, response SHA-256, and registry integrity status. Missing, adverse, unavailable, mismatched or incomplete relations hold approval; registry absence of an adverse relation is not universal clearance. `/source-approve` requires explicit identity review, latest completed check within 24h, current source receipt/approval/actor and revision; `/evidence-approve` requires current source approval, immutable relevant passage review, canonical document/chunk hashes, exact location and explicit researcher approval. Only approved EvidenceRecord is added with no claim linkage. Legacy v1 with unaudited verification flags cannot silently migrate. v2 source and evidence collections are read-only for direct clients; use the governed server actions. R04a now supplies separately reviewed claim linkage; R05 server-resolved writing and final publication approval are pending, so real literature-backed drafting/insertion and submission-ready export remain explicitly blocked; Draft Review remains available. No live provider or production identity acceptance yet.

**R04a governed Claim Matrix:** `/claim-propose` accepts researcher wording, explicit evidence IDs/relationship rationales and current version; the server resolves exact current verified passage and source receipts, not client verification fields. `/claim-inspect` recovers proposals/dispositions and current source status; `/claim-decide` requires independent explicit claim/evidence assessment and rationale, and approves, holds or rejects. Only a supporting selection without contradiction can proceed to human approval; partial/contextual or missing support blocks; prior researcher-reported contradiction for exactly normalized wording is retained even if later omitted. Approved claim, evidence graph edges/backlinks, immutable disposition, audit and v2 seal/version commit atomically. Client writes to v2 claims/links/sentence links are denied. Historical approved claims remain visible but must be revalidated before any R05 writer use; no model decides scientific support or publication readiness.

## 7. Tests and release gates

Required local verification:

```sh
npm run lint
npm test
npm run build
git diff --check
```

Tests run through [vitest.config.ts](../vitest.config.ts) with jsdom and [setup.ts](../src/tests/setup.ts). Relevant suites can be run with `npx vitest run` followed by their paths:

| Concern | Evidence entry points |
| --- | --- |
| Mounted UI, accessibility, six-stage mapping | [appViewRouting.test.ts](../src/tests/appViewRouting.test.ts), [accessibility.test.tsx](../src/tests/accessibility.test.tsx), [noviceResearcherUx.test.tsx](../src/tests/noviceResearcherUx.test.tsx), [researchStages.test.ts](../src/tests/researchStages.test.ts) |
| Workflow and section contracts | [workflowOrchestrator.test.ts](../src/tests/workflowOrchestrator.test.ts), [agentRegistryAdversarial.test.ts](../src/tests/agentRegistryAdversarial.test.ts), [manuscriptSectionContracts.test.ts](../src/tests/manuscriptSectionContracts.test.ts) |
| AI routing/privacy/cost | [aiGateway.test.ts](../src/tests/aiGateway.test.ts), [modelRouter.test.ts](../src/tests/modelRouter.test.ts), [privacyTaskRouter.test.ts](../src/tests/privacyTaskRouter.test.ts), [aiBudgetGuard.test.ts](../src/tests/aiBudgetGuard.test.ts) |
| Auth, stored state, rules | [authRbacSecuritySuite.test.ts](../src/tests/authRbacSecuritySuite.test.ts), [trustedTransitions.test.ts](../src/tests/trustedTransitions.test.ts), [projectConcurrency.integration.test.ts](../src/tests/projectConcurrency.integration.test.ts), [storagePersistence.test.ts](../src/tests/storagePersistence.test.ts) |
| Analysis correctness and integrity | [goldenDatasetValidation.test.ts](../src/tests/goldenDatasetValidation.test.ts), [commonComparisonMethods.test.ts](../src/tests/commonComparisonMethods.test.ts), [statisticalSensitivity.test.ts](../src/tests/statisticalSensitivity.test.ts), [scientificIntegrityRegression.test.ts](../src/tests/scientificIntegrityRegression.test.ts) |
| Evidence, outlets, parsing | [claimEvidenceGraph.test.ts](../src/tests/claimEvidenceGraph.test.ts), [ragBenchmark.test.ts](../src/tests/ragBenchmark.test.ts), [outletIntelligenceService.test.ts](../src/tests/outletIntelligenceService.test.ts), [richDocumentParser.test.ts](../src/tests/richDocumentParser.test.ts), [mediaTranscriptionProvider.test.ts](../src/tests/mediaTranscriptionProvider.test.ts) |
| Exports and failure behavior | [exportSecurityValidation.test.ts](../src/tests/exportSecurityValidation.test.ts), [latexExport.test.ts](../src/tests/latexExport.test.ts), [submissionPackage.test.ts](../src/tests/submissionPackage.test.ts), [performanceFailureSafety.test.ts](../src/tests/performanceFailureSafety.test.ts) |
| Governed workflow fixtures | [genericEmpiricalWorkflow.e2e.test.ts](../src/tests/genericEmpiricalWorkflow.e2e.test.ts), [qualitativeWorkflow.e2e.test.ts](../src/tests/qualitativeWorkflow.e2e.test.ts), [literatureReviewWorkflow.e2e.test.ts](../src/tests/literatureReviewWorkflow.e2e.test.ts) |

The E2E-named tests compose domain functions and fixtures, with mocked provider boundaries. They do not launch a browser or authenticate a real Firebase user. The RAG benchmark is a deterministic lexical fixture benchmark, not a production corpus evaluation. Export tests validate structures; no bundled LaTeX compiler or live external JATS validation is implied.

Rules emulator commands are separately available:

```sh
npm run test:firestore-rules
npm run test:storage-rules
```

These commands need a working Java runtime and Firebase emulator binaries; the CLI may need to download binaries on first use. They use the demo project and configured emulator ports. The normal `npm test` skips emulator suites when the host variables are absent; a skipped suite is not a passed rule test. No production Firebase rules are deployed by these commands.

Release evaluation must include type/build/full-suite results, scientific and citation integrity, registered statistics, methodology and provenance, outlet facts, auth/rules/storage, privacy/ledger/cost, exports, retrieval, workflow fixtures, and real-browser UX. Use [FINAL_RELEASE_GATE.md](FINAL_RELEASE_GATE.md) as the dated TQ-VSC-095 evidence record and [TEHQIQ_IMPLEMENTATION_TRACKER.md](TEHQIQ_IMPLEMENTATION_TRACKER.md) for later checks. Do not infer release approval from a task marked PASS or remove the prototype warning automatically.

TQ-VSC-096 recorded two pre-existing full-suite failures: `integration.test.ts` (`window.localStorage.setItem` unavailable in this test environment) and `phase3.test.ts` (Crossref error-text expectation). Build warnings included browser `crypto` externalization and a large main chunk. The TQ-VSC-097 tracker entry records whether these recur in the current run. Browser/provider acceptance and Firebase emulator evidence must be recorded separately from unit tests. No code change or deployment in this documentation task resolves those release gaps.

## 8. Documentation consistency check

Run this read-only check from the repository root after updating either guide. It checks local link targets and coverage of literal API routes and environment names, not the semantic accuracy of the prose or service availability. Review the corresponding source call sites as well.

```sh
node --input-type=module <<'NODE'
import fs from 'node:fs';
import path from 'node:path';
const documents = ['docs/TEHQIQ_ARCHITECTURE.md', 'docs/TEHQIQ_OPERATIONS.md'];
const failures = [];
let links = 0;
for (const document of documents) {
  const content = fs.readFileSync(document, 'utf8');
  for (const match of content.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^[a-z]+:\/\//i.test(target)) continue;
    links++;
    if (!fs.existsSync(path.resolve(path.dirname(document), target))) failures.push(`${document}: broken link ${target}`);
  }
}
const architecture = fs.readFileSync(documents[0], 'utf8');
const operations = fs.readFileSync(documents[1], 'utf8');
const routes = [...fs.readFileSync('server.ts', 'utf8').matchAll(/app\.(get|post)\("(\/api[^\"]*)"/g)].map((match) => `${match[1].toUpperCase()} ${match[2]}`);
for (const route of routes) if (!architecture.includes(route)) failures.push(`Undocumented route: ${route}`);
const files = fs.readdirSync('src', {recursive: true}).filter((file) => /\.(ts|tsx)$/.test(file) && !file.startsWith('tests/')).map((file) => path.join('src', file));
const source = [...files, 'server.ts', 'vite.config.ts'].map((file) => fs.readFileSync(file, 'utf8')).join('\n');
const environment = new Set([
  ...[...source.matchAll(/(?:process\.env|env|environment)\.([A-Z][A-Z0-9_]+)/g)].map((match) => match[1]),
  ...[...fs.readFileSync('.env.example', 'utf8').matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map((match) => match[1]),
]);
for (const variable of environment) if (!operations.includes('`' + variable + '`')) failures.push(`Undocumented environment variable: ${variable}`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log(`PASS: ${links} local documentation links resolve; all ${routes.length} API routes and ${environment.size} source/template environment variables documented.`);
NODE
```

### Local governed Welch workflow
Use a saved project while signed in as its current owner. On Data Lab, create a researcher-draft plan or select a saved Welch independent two-group t-test plan with alpha 0.05, one outcome, one group, and complete-case strategy. CSV must be UTF-8, 64 KiB maximum, 4–1000 rows, exactly the mapped columns, no identifiers, missing values, or non-finite entries; each group must have at least two observations. Supply lawful deidentification and origin/measurement-units rationale. Review exact dataset/plan hashes and assumptions, approve, and execute locally. The receipt ID can be recovered in the UI; result JSON downloads the numerical output, limitations, SHA-256, plan/engine metadata and decisions. Group ordering is lexical; confidence bounds are normal-approximate, not exact small-sample Welch intervals. Independence/normality remain human judgments; neither execution nor review authorizes scientific claims or manuscript insertion. Revocation or changed plan/classification blocks subsequent execution. No remote analysis service is called; no other methods, stochastic simulation, or live-data release are enabled in this checkpoint. No raw CSV included in the downloaded result; retain your original independently to reproduce the hash.

### R04c update: bootstrap and Student-t interval
The Data Lab draft plan editor now offers a choice of local Welch test or seeded independent-group bootstrap. Choose bootstrap to specify an integer seed 0–4294967295 and 100–5000 replicates (maximum 2,000,000 total draws). Save the draft then separately upload, review and approve its exact hashes, including seed/replicates. Outputs provide observed sample difference, simulated replicate differences, bootstrap standard error and 95% percentile interval. Original observations remain unchanged. Percentile uncertainty is model/assumption dependent and not an exact coverage guarantee. Using a different seed requires a different saved plan and explicit approval. Same-seed reruns yield identical output, not independently collected evidence. New Welch results use numerical Student-t critical values and fractional degrees of freedom rather than the retired normal approximation; older v1 results are historical, available for inspection/download, not reexecution or promotion. No automatic scientific acceptance or manuscript linking, and no external data service.

### R05a draft writing and export
For a saved Public project, as the current owner open Writing, choose an existing section, check the approved literature claims in intended order, confirm exact assembly, and save the draft. Claims must be separately approved through Claims & evidence review; the server does not trust browser verification badges. Missing/unsupported/retracted/revoked/stale evidence, contradiction marker, mismatched section, embedded numbered citation/URL or an unmatched numeric token blocks the draft. Direct support displays verified DOI citations and sentence-level source/passage hashes and exact locators, rather than treating context as proof. Record a separate independent review/hold/reject and rationale. Use the saved draft ID to recover it. For a revised selection, create a separate child draft after the parent's recorded review/hold/rejection. Only a current Reviewed draft can download JSON with provenance; export checks current evidence on server and does not reuse a cached client payload. This is NOT a journal-style publication package, auto-approved manuscript, external peer review or submission. Empirical results/analysis linking and bounded critique remain pending. Real Compliance/Export screen offers only the governed reviewed-draft export; legacy full package remains illustrative demo-only.

### R05b Results and structural review
Open Results & simulation evidence drafts in Writing or Compliance. Paste a current, separately Reviewed analysis receipt ID from Data Lab. The server checks the entire original result against deterministic execution. Inspect the exact wording and input origin, acknowledge the assumptions and limits, and approve wording for the draft only. Recover an existing wording approval ID if needed. Select up to four current result blocks in the desired order and an existing unlocked Results section. Assemble, inspect [A#] link details and sentence offsets, run structural critique, then record a separate Reviewed/Hold/Reject decision. A current Reviewed draft may be downloaded as JSON with provenance; previous versions remain immutable, and changed/revoked evidence blocks review/export. Synthetic fixtures are never represented as real measured observations; researcher-deidentified supplied data origin is explicitly researcher reported; bootstrap resamples never increase observation count. The critique button in literature/Results writing checks structural gaps and suggests revisions, not external peer review or scientific validity. The complete manuscript and journal package remain unavailable until final governed acceptance.

### R06 publication review package
In Compliance, open Publication planning & manuscript review package. Record actual researcher-reviewed outlet title, publisher, source HTTPS URL/date and known requirements; blanks mean unknown, never invented. The system does not retrieve the source or independently verify it. Load latest section drafts and select current reviewed ones (up to 12). A new draft automatically advances the section's latest pointer; old R05 drafts with no pointer need a new reviewed revision. Assemble the incomplete review package, inspect section coverage/blockers and exact draft preview, then independently record Reviewed/Hold/Reject and acknowledge it is not publication ready. The Reviewed package may download both manuscript-REVIEW-ONLY.md and manifest-REVIEW-ONLY.json. Each download rechecks current selected receipts and hashes; stale/replaced/revoked evidence blocks it. Reference labels [S#] and analysis labels [A#] are scoped per section, and not final outlet-specific formatting. JSON records the exact draft and evidence metadata/hash links; raw original documents, raw CSV, raw bootstrap arrays, source passages and private review rationale are not included. The package remains a local review artifact; no fee approval, journal account, email or external submission is performed.

### R07a isolated authenticated Chromium UAT
Run only against disposable demo emulators, never with production credentials, user data, provider keys, or a production project. Prerequisites: Node dependencies from lockfile, Java/Firebase CLI and matching cached emulator binaries, Python Playwright, existing Chromium executable. Browser must be able to reach loopback port 3000 plus Auth/Firestore/Storage at 9099/8080/9199. No remote providers are configured; the harness supplies deterministic synthetic model, literature and registry fixtures through test-only programmatic injection, never an HTTP fixture switch.

```bash
# From the repository root; replace only the local Chromium executable path.
env -u GOOGLE_APPLICATION_CREDENTIALS -u FIREBASE_TOKEN \
  -u GOOGLE_CLOUD_PROJECT -u GCLOUD_PROJECT -u GEMINI_API_KEY -u OPENROUTER_API_KEY \
  NODE_ENV=test FIREBASE_ADMIN_PROJECT_ID=demo-tehqiq \
  TEHQIQ_UAT_CHROMIUM=/path/to/existing/chromium \
  VITE_TEHQIQ_LOCAL_EMULATORS=1 \
  VITE_FIREBASE_API_KEY=AIzaUATFixtureNotARealApiKey0123456789 \
  VITE_FIREBASE_AUTH_DOMAIN=demo-tehqiq.firebaseapp.com \
  VITE_FIREBASE_PROJECT_ID=demo-tehqiq \
  VITE_FIREBASE_STORAGE_BUCKET=demo-tehqiq.appspot.com \
  VITE_FIREBASE_MESSAGING_SENDER_ID=123456789 \
  VITE_FIREBASE_APP_ID=1:123456789:web:uatfixture \
  npx firebase emulators:exec --only auth,firestore,storage --project demo-tehqiq \
  "node --import tsx scripts/uat-local.ts"
```

Run the browser harness separately from builds or edits (Vite reloads invalidate browser execution contexts). Ensure proxy configuration bypasses loopback; on the verified isolated runner, unset proxy environment variables and set NODE_USE_ENV_PROXY=0. No network is needed for cached binaries or provider calls. The harness creates two explicitly synthetic accounts in a fresh emulator, injects only mock provider returns and runs the actual browser app, server authorization, and emulator transactions. Output defaults to /tmp/ilmora-uat-local (override TEHQIQ_UAT_OUTPUT): screening ledger, screenshot, review Markdown and manifest. No real credentials or files. Duplicate synthetic UIDs on a reused emulator intentionally fail rather than overwrite existing accounts. Test fixtures and emulator trust are not available in production start; production server rejects emulator host configuration. Client fixture mode requires explicit special Vite mode and loopback demo project, otherwise it fails Not Configured.

Known production prerequisite: exact deployment runtime, real Firebase Auth identity and RLS, confidential Storage download-token lifecycle (existing download URL behavior is not equivalent to mandatory authenticated read), external provider keys/budgets/privacy and actual official outlet evidence remain separate from local UAT. The review package is not publication-ready and the harness does not submit anything.

### R07b production readiness and historical file URLs
Run `node --import tsx scripts/production-readiness.ts` to inspect the local host configuration without connecting to Firebase or any provider. Exit status 1 is intentional while independent production checks are unresolved. Output reports configuration categories, never secret values. Matching Firebase IDs, environment settings and executable paths do not prove deployed IAM, cloud credentials, rules, or sandbox behavior. OpenRouter is disabled by default; configuring it is not authorization to spend. Real provider, privacy, budget, official registry/outlet and two-user deployed-environment checks remain separate.

New researcher uploads persist an authenticated Storage object path, checksum, size and access mode, not a bearer URL. Use `readVerifiedProjectFile(projectId,fileId)` to reload the exact metadata and verify actual bytes/size. Existing historical metadata records are not mutated; `inspectProjectFileAccess` exposes a legacy-review boolean and never returns their URL. Firestore rules deny adding URL fields to new file metadata, deny file metadata mutation and deny cross-project access. This is not token revocation: Firebase SDK uploads can have service-generated download tokens, and historical URLs can remain valid independently of Firebase membership. Before allowing confidential production documents, an authorized administrator must inventory existing access URLs without exposing them, validate service-generated token behavior in an isolated actual target bucket, implement and test a token-free upload/download lifecycle or approved token revocation plan, verify backups/consumers, and repeat two-user live access checks. No production bucket metadata has been changed. Fail closed on confidential production acceptance until this is independently verified.

### R09a server-only private file pilot
New file uploads now use the protected server route instead of a browser Firebase Storage write. The owner must be authenticated for that exact project. The isolated pilot accepts a maximum of 1 MiB, UTF-8 plain text/CSV/TSV/Markdown/JSON or PDF identified by extension, MIME and bounded signature/encoding checks. This does not claim malware scanning or general PDF semantic validation. JSON/base64 request limits reject oversized or malformed bodies without logging private contents. Admin native GCS writes have a server-generated object name, generation-match create precondition, exact metadata and SHA-256 verification, then immutable private file record and audit event in a Firestore transaction. Downloads resolve only an exact persisted owner/project/file receipt, validate actual object generation, hash and size, recheck owner and current metadata in an auditable transaction, and send verified bytes through the authenticated endpoint with no-store. No signed URL or bearer download URL is issued. Direct browser writes to legacy object/metadata paths are denied; legacy reads remain membership scoped, no data deletion or migration. New private objects, receipts and audits deny all client SDK access.

The route is intentionally **Not Configured outside the exact programmatic local fixture harness**, not remotely enableable by an environment flag. Actual demo Firebase Auth/Firestore/Storage emulator with two users and native Admin GCS upload proved exact byte round-trip, no download-token field on the emulator object, private metadata and anonymous direct object denial; this is not certification of actual target bucket IAM, ACLs, lifecycle, Firebase auto-token semantics or real historical URL revocation. An authorized administrator must independently validate those exact conditions in the target deployment and approve lifecycle policy before any real confidential upload. Ambiguous upload/transaction failures return no confirmed receipt; inaccessible orphan objects require authorized lifecycle reconciliation rather than blind deletion. No historical object, link or token in real cloud was accessed or changed.

### R09b governed Methods draft
In a saved non-demo project, the owner opens **Methods & protocol evidence draft** in Manuscript or Review. Select exact unlocked Methods section, saved approved research question, and current reviewed local analysis receipt. The saved methodology must be separately marked Researcher Approved by this owner with design, data source and analysis plan present. Preview resolves all stored records and the full exact input digest on the trusted server; the owner explicitly reconfirms the exact saved question/protocol and planned/reported versus actual computational status. This is a new attributable immutable receipt, not reliance on a mutable client approval flag. Every protocol field is copied as reported text under the clearly stated planned/not independently verified heading. Missing fields remain Researcher input required; only the computational method/version/parameters from separately reviewed exact current nonrevoked analysis are described as performed. Synthetic input and resamples are labeled; no actual participant, measurement, ethics approval or source-material verification is inferred.

Create the draft and separately record Reviewed/Hold/Reject with rationale. A revision has explicit previous latest-head ancestry and requires previous disposition; historical Methods created by older literature-only drafting routes cannot be exported as current and require explicit replacement with a new reviewed Methods receipt. The new generic literature writer no longer accepts Methods. Changed protocol/question/analysis/ethics/section or revoked analysis and superseded draft head invalidate the current Methods export. Select latest separately reviewed Methods alongside current Introduction/Results; package is ordered by project sections, contains exact hashes/links, excludes raw source documents and datasets, and remains review-only, not publication approval. Discussion/Conclusion/Abstract trusted composition and full qualitative workflow are separate pending objectives.

### R09c downstream extractive author drafts
The saved owner can prepare Discussion, Conclusion and Abstract in the downstream panel after prior sections are separately reviewed. Discussion requires Introduction/literature, Methods and Results. Conclusion requires reviewed Discussion and Results. Abstract requires all five canonical preceding section kinds (Introduction, Methods, Results, Discussion, Conclusion), not merely a set of status flags. Each stage resolves the exact latest review receipt and recursively revalidates every source dependency, against current claim/evidence, registry integrity, reviewed local result and question/protocol/plan. Select one exact existing paragraph per required reviewed section; the UI shows verbatim source text and its current receipt. Preview identifies the full selected source-section/excerpt digests and includes all inherited limitations and origin labels. Authors explicitly choose the shown safe non-empirical boundary wording (no new causality/generalization) and separately confirm and review the immutable draft. Unrestricted new inferential author prose is not accepted as established science, and this does not claim sophisticated narrative synthesis or independent external peer review. Citations/results remain source-section scoped and manifest includes the root evidence/result/protocol bindings and exact excerpt identities. Historical revisions are preserved; replaced heads, revoked results, adverse source checks or contradictions invalidate downstream drafts and review export.
The generic literature writer cannot bypass these downstream requirements. The package can include all six reviewed section kinds ordered by the saved project, with any absent additional project sections, author/ethics/outlet requirements and synthetic-input limitations explicitly held. A downstream-only selection cannot remove the synthetic result blocker. The actual local Chromium owner created/reviewed all three stages, chose all six ordered sections, reviewed the package and downloaded verified Markdown and JSON. It remains a review-only extractive manuscript, not a journal-formatted submission or publication-ready document; fuller synthesis and independent scientific reviewer/sign-off, qualitative workflow, and real environment remain pending.

### R10a governed qualitative corpus and coding (local pilot)

Select **Original qualitative research** on the project, save an owner-approved research question, then open **Data & Results** or **Methods & Protocol**. The dedicated qualitative workspace replaces numerical analysis in this project type. The server rejects the numerical analysis route for qualitative-only projects; mixed-methods statistical approval is not implemented here.

Choose a synthetic or lawfully researcher-deidentified TXT corpus (up to 32 KiB, 100 nonempty lines, 2,000 characters per line). Do not upload names, contact details, clinical information, sensitive raw participant data or restricted material. The researcher confirms lawful use and provenance; the application does not independently establish deidentification or ethics approval. Restricted/unclassified processing is held. No external model or provider receives corpus content.

Enter a human-described coding method and researcher code labels/definitions. Save the exact corpus/codebook receipt, inspect each original line and UTF-16 code-unit offsets, explicitly approve inputs/rights/limits, assign saved codes to lines, select supporting and negative cases for the theme, document reflexivity, limitations and negative-case rationale, then save coding. The browser pilot supports one theme per receipt; the bounded server supports up to ten distinct themes. The raw exact line and SHA-256 are persisted in owner-scoped server-only workflow records, never in a public URL. The only counts are eligible/coded corpus lines, not participant counts, distribution, prevalence or saturation. Interpretations are researcher-authored, not independent findings or validated causal/generalization claims.

Record a separate Reviewed or Hold decision. A Reviewed decision is not manuscript approval, independent specialist review or publication acceptance. Retrieve current receipt by question or historical receipt by ID. A revision creates a new immutable corpus/codebook version linked to the exact prior head; revocation and changed question/classification or newer head block subsequent current coding/review while preserving history. Only owners can retrieve through authenticated routes; direct client Firestore access is denied. The qualitative manuscript integration, separately approved quotations, actual optional local model suggestions, disagreement workflow and full qualitative publication package are still pending. Do not use real confidential corpus until production hosting/privacy acceptance is complete.

### R10b governed qualitative Methods and Findings

After a current qualitative coding receipt has a separate Reviewed decision, open a manuscript step or **Review & Export**. In **Qualitative Methods & Findings**, select the existing Methods or Findings/Results section and the reviewed qualitative receipt ID. Preview the exact wording; Methods uses saved owner-reviewed question/protocol, human-described coding method, codebook and reflexive/limitation fields. Protocol and ethics are reported/planned, not independently demonstrated as performed. Findings uses the exact researcher-authored reviewed themes/interpretation and negative-case rationale, with supporting/negative case IDs, line offsets and hashes in the manifest. No numerical analysis, p-values, percentages, new inferred or causal findings, or fabricated participant observations. The manuscript route does not disclose original corpus text or authorize direct transcript quotations; conservative verbatim-overlap and obvious unsupported-claim checks reject suspect author text, but do not establish deidentification or scientific/ethical validity. The owner confirms exact input wording and absence of identifying details/unapproved quotes/new findings; the later section review is separate.

Each section has an immutable draft and review, exact latest revision pointer and same question/protocol/coding binding. Changing the question, protocol, section, classification, codebook or corpus (new receipt), or revoking the input invalidates current draft/package operations. Historical draft metadata remains inspectable; content/export cannot be recovered as current. Generic literature writer cannot draft Findings/Results, and quantitative-only writer remains unavailable for qualitative projects.

Current reviewed qualitative Methods and Findings can enter the review package; Discussion/Conclusion/Abstract use the existing exact reviewed-excerpt flow, including reviewed Introduction with verified literature claims. All downstream and package dependencies are recursively rechecked, and qualitative Methods and Findings must reference the same current reviewed coding/protocol (not independently selected incompatible receipts). Synthetic-origin flags and missing sections remain explicit blockers. Downloaded review Markdown and JSON only are hash-verified, not publication-ready. No raw transcripts, direct transcript quotes, real participant information, external models or journal submission authorized. Full six-section qualitative package is verified by the deterministic governed literature fixture; actual signed-in browser currently verifies two qualitative sections plus prior quantitative six-section workflow. Optional actual local-model suggestions and disagreement resolution still pending.

### R10c optional synthetic Public code candidates and separate coder comparison

In the qualitative coding workspace, the optional **code suggestions** control is available after exact input approval for a synthetic corpus. The server requires the persisted project and approved question both be Public, synthetic origin, explicit local-only consent, a maximum of 20 nonempty passages / 8 KiB serialized input, and an exact approved codebook. There is no production model enabled for this route: production returns **Not Configured** and human coding remains available. The only demonstrated suggestion provider is a programmatic local-gateway test fixture, not a live or real local model; the dedicated server-only AgentRegistry contract uses the existing AiGateway privacy/budget/ledger with local provider only and zero-cost fixture. It accepts only existing exact passageId/codeId pairs, no new code definitions, model-generated quotation, theme, interpretation or findings. No external provider fallback, no real corpus or nonpublic/deidentified participant material. One immutable suggestion claim/result per receipt prevents repeated calls. Failed output yields no candidates; unresolved in-flight claim requires a new separately revised receipt. A completed candidate list requires explicit per-candidate Accept/Reject, with owner rationale; even Accept never assigns a code. The owner then codes manually.

A distinct authenticated **Reviewer** explicitly included as a member of the same synthetic Public qualitative project can inspect one exact coded passage and compare current owner codes, with independently attributable selected code IDs (or no code), agreement/disagreement and rationale. The Owner cannot impersonate Reviewer. Reviewer inspection/submission is pilot-limited to exact current approved synthetic Public corpus; nonpublic and researcher-deidentified input are denied. Reviewer cannot alter owner coding or approve findings. The Owner retrieves the stored comparison and explicitly resolves **Retain coding** or **Revise separately** with rationale. Unresolved/revise comparison blocks a new Reviewed decision or downstream manuscript; a later comparison or changed disposition invalidates previously bound manuscript inputs. A revision remains a separate immutable codebook/corpus receipt. No automatic independent review or scientific adjudication. The binding uses comparison/resolution and optional-suggestion receipt digests; raw candidate/participant materials and private review rationale are not exported.

The actual isolated two-user browser now demonstrates complete synthetic Public qualitative literature/search/import/evidence, owner coding and actual different Reviewer disagreement/owner resolution, six separately reviewed Introduction/Methods/Findings/Discussion/Conclusion/Abstract sections, and verified Markdown/JSON review-only downloads, including revoked input refusing export. Search/registry/retrieval are synthetic fixture responses; optional local suggestion is a fixture response, not a live model. No final journal compliance, verified official guideline acceptance, full specialist peer review/author/ethics governance, real local model acceptance, model-suggested new themes, native confidential deployment or final-format submission acceptance is claimed.

### R11a separate authenticated specialist-style manuscript review

After the Owner prepares, separately Reviews and verifies the exact Public review-only manuscript package with all six canonical sections, open **Review & Export → Specialist review and owner response**. The package may still lack Declarations & References, verified official outlet requirements and independent ethics/authorship approval; these remain blockers, not invented completeness. Choose an existing active **Reviewer** project member (not the Owner), enter the exact package ID and explicit scope rationale, confirm Public-only disclosure and absence of confidential/raw participant data. This workflow makes no invitations or new permissions and performs no external peer review. The server resolves the current exact package/digest and owner review, checks the existing distinct role and scopes an immutable assignment to that reviewer. Confidential/Restricted/non-Public packages are not supported for specialist sharing in this pilot. The agreement is owner disclosure confirmation, not actual independent deidentification or credentials validation.

The assigned Reviewer opens the same project's **Independent manuscript reviewer** view, loads the current assignment (or exact assignment ID), inspects only the assigned reviewed Markdown/manifest, and records all six human critique categories: Originality, Evidence, Methods, Analysis (appropriate statistical/qualitative content), Limitations and Compliance; each requires a specific current section text SHA and evidence-link provenance digest, a Pass/Hold/Revise disposition and bounded explanatory comment. Pass is internal structural critique only, never scientific validity or peer-review acceptance. Originality and Compliance cannot Pass until a separate independently verified evidence workflow exists; actual ethics/authorship, originality testing, official guideline and scientific/credential verification have not been established. The human Reviewer role is actually authenticated, but the application does not certify external credentials.

The Owner inspects exact critique and must respond separately to every unresolved category. Responses do not close issues, alter the review or permit publication. The same Reviewer can be explicitly assigned a genuinely changed current separately Reviewed package only after prior critique and owner response; equal-content repackage alone is blocked. Reviewer sees previous critique/response and submits a new immutable assessment. Historical superseded or revoked assignment content is no longer accessible to reviewer; reviewer membership removal or changed non-Public classification blocks current access. Owner can retain historical review/response audit after reviewer removal. Revocation/stale evidence blocks live assigned package read and re-review. The review-only Markdown/JSON remains a draft artifact; final readiness false regardless of disposition. Complete external specialist AI review agents, severity/issue synthesis and all resolution states, independent author/ethics signoff, actual official outlet rules and final-format/host acceptance remain pending.

### R11b review-only author declarations and individual attestations

In **Review & Export → Author declarations & personal review**, the Owner reports the names and contribution descriptions of selected existing eligible members (Owner, Co-author, Corresponding Author). A project collaborator role is not proof of formal authorship; a Reviewer cannot be listed in this workflow. Choose the exact separately Reviewed Public six-section package, optionally load accessible section references, identify the owner and individual existing coauthors, and explicitly report Conflicts, Funding, Data availability, AI disclosure, Ethics and Consent as Reported, Unknown or Not applicable with specific rationale. Optional section reference is the exact selected section ID and SHA-256; it is not official ethics evidence. Do not enter confidential participant or institutional documentation, credentials or identifiers. The owner confirmation is a reported declaration, not independent approval and never a signature on another author's behalf.

The current declared author signs in individually with their own existing authenticated identity and current exact membership. They examine the exact manuscript, reported contributions and declarations, report their personal conflict statement and record Reviewed or Hold with rationale. All listed authors see the Public declarations and personal statements; no account, email, invitation or permission change is performed. A versioned immutable declaration receipt, per-actor attestation and optional subsequent own withdrawal are server-only and SHA-linked; old attestations cannot carry over to a new version. Scope changes or any stale/revoked underlying package block current access/download. Owner can inspect stale status, not falsely current approval. Download the reviewed declarations JSON separately; no raw dataset, participant text, official consent files or journal submission generated. All author attestations may be recorded but publication readiness remains false; no official ethics, consent, scientific validity or outlet approval has been established.

Legacy direct author/ethics trusted transitions and new legacy audit claims are blocked; historical project fields remain readable and explicitly researcher-reported. Final publication eligibility, actual official ethics records/waivers/registration, author affiliations/ORCID/formal corresponding designation and CRediT taxonomy still require separate verified workflows.

### R12 genuine review-only document and archive formats

From **Review & Export → Publication planning & manuscript review package**, recover or assemble a current Public package containing exactly one reviewed canonical Abstract, Introduction/literature, Methods, Results, Discussion and Conclusion. Record the separate owner package review. Four new controls generate a real DOCX, BibTeX, LaTeX or ZIP. The server re-resolves the exact immutable package and all current recursive evidence; no client manuscript, citation, declaration or review content is accepted. Current individual author declaration status and scoped human specialist review categories/Holds are included; missing or withdrawn states remain explicit. No private reviewer comment, owner response rationale, author account emails, raw CSV, bootstrap arrays, original document bytes or raw qualitative transcripts are included. No officer's approval or publication eligibility implied.

The archive contains the exact existing Markdown and provenance JSON, curated governance JSON, genuine OpenXML DOCX, escaped generic XeLaTeX article source, DOI-bound deduplicated BibTeX and archive manifest. Each format is generated from the same reviewed package snapshot; each archive payload's name, MIME, byte count and SHA-256 are listed in the manifest (the manifest does not self-hash; the response separately hashes the ZIP). The bounded ZIP uses fixed safe names and CRC32; the browser independently verifies the selected binary byte count and SHA-256 before download. A second server read rejects any package/governance changes during generation. Downloaded artifacts are always **REVIEW ONLY — NOT FOR SUBMISSION**. If governance is absent, withdrawn or unresolved the internal draft remains downloadable with explicit Hold, not final eligibility. Wrong role, revoked or stale source and corrupted package fail closed.

LaTeX source uses standard XeLaTeX + fontspec and BibTeX. The complete TeX distribution/classes were not present in this isolated target, so LaTeX structural escaping was checked but full typesetting/PDF not verified. The actual local BibTeX binary parsed both exported literature files with a bounded test-only style. No journal-specific template, RIS/CSL, figure/table/supplement package, PDF or JATS validation is newly advertised by this route. Actual separate official sources, final human approvals, target compliance, complete submission manifest/export audit, and full typesetting still pending. No submission action or external model/provider calls.

### R13a exact governed paired t and classical ANOVA

In the actual saved quantitative project, open **Data & Results → Reproducible local statistical analysis**. Four methods are currently supported by the guarded real route: existing Welch independent-samples t (Student-t interval), seeded independent-groups bootstrap (simulated resamples), paired-samples Student-t, and classical independent-group one-way ANOVA. Existing legacy/demo method registry entries do not imply a mounted real provider or governed executor. Other plans (Mann–Whitney U, Wilcoxon signed-rank, Kruskal–Wallis, repeated measures, regression and the legacy crossover plugin) are disabled in the real plan picker and rejected by the server until individually validated. No fallback method is run.

For paired t, explicitly map the first measurement to numeric outcome and the second to **Second matched measurement column**. CSV is wide two-column data: each row is one correctly matched same-unit pair, 2–1000 complete rows, no identifiers or missing values. The stored direction is first minus second, never inferred from header order. Review pairing, independence of pairs, units and approximate normality of differences before approving; row matching does not independently prove identity, actual assumptions or scientific design. Output includes pair count, each mean, difference mean/sample variance/SD/SE, t, df, numerical two-sided p, 95% Student-t difference interval and signed Cohen's dz; no effect-size CI or causal inference. Zero/invalid difference variance fails safely with no scientific result.

For classical one-way ANOVA, map numeric outcome and grouping column; 3–12 independent groups, each at least 2 observations, total 6–1000 rows, each group must have positive sample variance for this bounded method. Exactly two named columns and no missing values. Review independence, approximate normality and homogeneity of population variances; positive sample variance does not verify those assumptions. Output includes group sample counts/means/variances, total/grand mean, sums and mean squares, degrees of freedom, omnibus F and numerical upper-tail p, eta squared and unclipped omega squared (can be negative). No post-hoc pairwise identification, effect-size interval, causal conclusion or independently verified assumptions. A zero reported p denotes underflow, not exact probability zero.

All methods retain exact immutable CSV and plan hash, explicit owner approval/review, algorithm version and local software, no network. Separate reviewed results and explicit exact wording approval remain necessary; manuscript lineage distinguishes matched measurement vs grouping variable. A changed/revoked plan or classification invalidates current execution. Older Welch and seeded-bootstrap versions and outputs remain unchanged; legacy receipt remains historical only. Use `python scripts/verify-statistical-reference-r13a.py` in an environment with independently installed SciPy/NumPy for synthetic reference numbers (runtime app does not need Python or SciPy). No real patient/participant data, external service or clinical decision use.

### R13b governed nonparametric comparison methods

Three additional methods are now available in the actual owner-governed quantitative workspace. All use the immutable exact CSV/plan receipt, bounded 64 KiB / at most 1000 rows, explicit researcher input/assumption approval, separate result review, local deterministic computation and versioned result lineage. No missing rows, no identifiers, no simulated approximation or fallback method. Existing Welch/paired t/ANOVA/bootstrap outputs remain unchanged.

- **Mann–Whitney U:** two independent groups of at least two numeric/ordinal observations each. Outcomes are ranked with exact numeric equality and averaged tied ranks. First alphabetical stored group minus/relative to second is explicit, U1 counts its wins plus half ties; report U1/U2, sample counts, signed rank-biserial `2U1/(n1*n2)-1`, probability of superiority `U1/(n1*n2)`, tie counts and exact method label. Total N ≤30 uses exact conditional label-subset permutation counts (integer doubled midranks, two-sided doubled smaller inclusive tail), including ties. Larger N deterministically uses normal approximation with tie-corrected variance and continuity correction, never falsely called exact. Completely tied/invalid input blocked. Independence, exchangeability and comparable scale must be assessed by researcher; rank distribution difference is not automatically a median difference.
- **Wilcoxon signed-rank:** two explicitly named numeric measurement columns, first minus second within each complete row, independent pairs, same-unit identity and symmetric differences researcher-assessed. Exact numerical zeros omitted under Wilcox convention; at least two nonzero differences required. Tied absolute differences use midranks. Effective nonzero N ≤30 uses exact conditional sign permutations including ties; larger N uses deterministic tie-adjusted variance, continuity-corrected normal approximation. Report complete and nonzero counts, zeros, positive and negative rank sums, W smaller sum, signed matched rank-biserial, and probability method. No automatic rounding of values or near ties. All zeros/insufficient nonzero pairs fail with no approved result.
- **Kruskal–Wallis:** 3–12 independent groups of at least five observations each, ordinal/numeric outcome on comparable scale. Tie-corrected omnibus H and df, chi-square upper-tail approximation (not exact), group count/rank sums/mean ranks, tie correction and unclipped rank-adjusted effect `(H-k+1)/(N-k)`, which can be negative as a sample estimate. All tied and too-small groups rejected. No post-hoc or automatic specific group/median conclusion. This is independent groups, not within-participant repeated measures.

No effect-size CI is computed or claimed for these methods. A numerical zero p means underflow, not an exactly zero probability. The separate exact Results wording/Methods linkage clearly identifies direction, method convention and limitations. For independent reference validation run `python scripts/verify-statistical-reference-r13b.py` in an existing SciPy/NumPy environment; this is test-only, no runtime Python dependency. Repeated-measures ANOVA and regression/crossover and other unsupported methods remain disabled until separate validated checkpoints. No real clinical or participant data is used in these fixtures.

### R13b2 governed one-factor repeated-measures ANOVA — Greenhouse–Geisser

Select **Repeated-measures ANOVA — Greenhouse–Geisser correction** in the real quantitative workspace. Set the **First condition column** and 2–11 **Additional condition columns (one per line)** in the exact desired order. CSV must contain exactly those 3–12 distinct named numeric condition columns, one same-unit complete row per subject, at least k+1 rows for k conditions and at most 1000 rows/64 KiB. No names or IDs, unmatched rows, missing values, between-subject factor, mixed model, interpolation or imputation. Header order can differ from the explicit saved mapping; it is never used to infer condition order. The researcher must assess actual same-subject pairing, independent subjects, units and approximate normality of within-subject residual/contrast values.

The deterministic local balanced one-factor ANOVA computes condition, subject, residual and total sums of squares and uncorrected omnibus F. It constructs orthonormal Helmert contrasts from within-subject differences, sample contrast covariance, and requires positive full-rank covariance (relative Cholesky pivot threshold 1e−10) and positive residual variance. Rank-deficient/near-singular or degenerate designs are held, not repaired with jitter or fallback. Greenhouse–Geisser epsilon is trace(C)^2 / ((k−1) trace(C²)); corrected numerator/denominator degrees of freedom are always applied to a numerical F upper tail. Sphericity is **not independently assessed or certified**, and the corrected probability is approximate; no unsupported claim about specific pairwise contrasts. Output shows condition means/counts, exact degrees of freedom, residual and condition sums, F, epsilon, corrected p, partial eta squared = SS_condition/(SS_condition+SS_error), and ordered covariance row records preserving matrix values. No post-hoc, effect-size CI, causal finding or independent replication. A zero p indicates numerical underflow.

The result is separately reviewed; exact Methods/Results wording explicitly states ordered conditions, same-unit matching, correction, sphericity limitation and synthetic/researcher-reported origin. Reordered/changed plan, revoked approval or cross-role access fail closed. Independent synthetic reference script `python scripts/verify-statistical-reference-r13b2.py` uses locally installed SciPy/NumPy Helmert matrix, covariance eigenvalues and F survival, independent of application computation; no runtime Python dependency. All eight governed methods (seven original comparisons plus bootstrap) now have the local bounded execution/golden acceptance. Regression/crossover and other designs are still disabled pending their own checks. This does not establish independent scientific validity, actual host acceptance or publication.

### R13c1 governed simple linear regression
Select a saved **Simple linear regression (OLS with intercept)** plan. Provide exactly two named numeric columns, outcome and predictor, 4–1000 complete bounded rows (64 KiB), no identifiers, missingness, additional covariates or imputation. Record actual units, origin, independence, linear conditional mean, equal error variance and approximate normality of errors; computational validation does not certify these assumptions. Exact owner input and separate results review required. Local centered OLS reports slope/intercept, classical coefficient SE/t/two-sided p/95% Student-t intervals, residual df and SD, in-sample R² and adjusted R². Constant columns, near-numerically unresolved variation and perfect/near-perfect fit fail safely. No robust inference, automated model diagnostic, causal attribution, out-of-sample validation, multivariable fit, or automatic manuscript approval. Binary logistic, count/survival and diagnostic models are not governed in this checkpoint; no execution fallback. Version `linear-centered-ols-student-t-v1` binds exact preserved inputs and current approval.

### R13c2 governed simple binary logistic regression
Choose a saved **Binary logistic regression (0/1, one predictor)** plan. Exact outcome must be numeric 0/1, one distinct bounded numeric predictor, intercept included. Upload 8–1000 complete rows, minimum three per class, 64 KiB; no missing values or identifiers. Check independent observations, appropriate units, linear log-odds, adequacy of Wald approximation and sampling design. Stable centered/scaled unpenalized Bernoulli MLE with bounded Newton/backtracking rejects no overlap (complete/quasi separation), rank/ill-conditioning, invalid values or nonconvergence; no penalty or fallback. Reports log-odds coefficients, SE, z, two-sided Wald p/95% interval and exponentiated coefficient/interval when representable (null if overflow/underflow), log likelihood, deviance and McFadden in-sample pseudo R² (not variance explained). No clinical prediction, diagnostic accuracy, model certification, causal inference or independent replication. Current exact receipt, owner input approval and distinct result review required. Legacy preview uses same bounded routines with no independent reproduction claim; multi-predictor/count/survival and diagnostic methods are not executable.
