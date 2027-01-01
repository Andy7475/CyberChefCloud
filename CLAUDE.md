# CLAUDE.md

CyberChefCloud is a fork of GCHQ's CyberChef that adds Google Cloud APIs (Translate, Vision, Speech, GCS, Maps, Vertex AI/Gemini, DLP, etc.) as recipe operations. Domain terms (operation, argument, recipe, cloud operation, etc.) are defined in `CONTEXT.md`; note that in CyberChef an "ingredient" is an argument, not an operation. Everything runs client-side in the browser, in a Web Worker, except that operations send their Google API requests through a small Cloud Run relay in the user's GCP project (`googleFetch`, below) with the user's own token. There is no other backend, apart from small single-purpose Cloud Run functions (see `infrastructure/README.md`).

## Environment

- **Node 18** (`.nvmrc`, CI). `npm test` fails on Node 24: the test scripts pass `--no-experimental-fetch`, which Node 24 rejects. The flag is needed because argon2-browser's WASM loader breaks when Node's built-in `fetch` is present.
- Development normally happens in **WSL** (Ubuntu). Headless Chromium for Nightwatch needs extra system libraries there; see `docs/LocalTesting.md`. `node_modules` contains platform-specific binaries (e.g. chromedriver), so run `npm install` on whichever OS you test on.

## Commands

| Task | Command |
| :--- | :--- |
| Install | `npm install` (runs postinstall patch tasks) |
| Dev server | `npm run start` → http://localhost:8080 |
| Production build | `npm run build` |
| Production build for testing (no lint, no gzip/brotli copies) | `npx grunt prodtest` |
| All browser tests on the production build, two files at a time | `npm run testui` |
| Lint | `npm run lint` (ESLint via Grunt) |
| Unit/operation tests | `npm test` (regenerates op config first, then runs `tests/node` + `tests/operations`) |
| Browser E2E, one file | `npx nightwatch tests/browser/GCloudGeocode.js` (dev server must be running) |
| Browser E2E, dev target | `npm run testuidev` |
| Scaffold a new op | `npm run newop` (interactive) |

After adding or renaming an operation, the generated config must be rebuilt (`npm test`, `npm run start`, or `npx grunt configTests` all do this). If an op doesn't appear in the UI, this is usually why.

## Layout

- `src/core/operations/*.mjs`: one class per operation. Cloud ops are named `GCloud*.mjs` (plus `GoogleTranslate`, `GoogleHTTPRequest`, `AuthenticateGoogleCloud`, `AIAgent`, `PromptLLM`, `CloudConvert`) and set `this.module = "Cloud"`.
- `src/core/lib/GoogleCloud.mjs`: shared cloud helpers. Use these; don't reimplement them.
  - `gcpFetch(url, {method, params, body, headers})`: auth + query params + JSON + error handling. **Default choice for new ops.**
  - `googleFetch(url, init)`: fetch-like call through the Google API relay (Cloud Run, `infrastructure/google-api-proxy/`). **Every Google API request from an op must use it (or `gcpFetch`, which does), never `fetch` directly**: browsers calling some Google APIs directly were refused as "automated queries". It needs OAuth or an access token; API-key-only sign-in is refused because the relay can't check whose key it is. Binary bodies are fine (sent as Base64); Cloud Run caps each direction at 32 MB.
  - `applyGCPAuth(url, headers)`: low-level auth injection (API key → `?key=`, OAuth/access token → `Authorization: Bearer` + `x-goog-user-project`). Maps/Places APIs get special handling.
  - `getGcpCredentials()`: `{authType, authString, quotaProject, defaultRegion, apiKey}` set by the `Authenticate Google Cloud` op.
  - `generateGCSDestinationUri`, `writeGCSText`, `writeGCSBytes`: GCS output helpers.
- `src/core/lib/LocalLLM.mjs` + `src/core/lib/localllm/`: providers for browser-local models (no GCP auth; module `LocalAI`, category `Local AI`). Window-only browser APIs are reached from the worker via `MainThreadBridge.mjs` → `src/web/MainThreadHost.mjs`.
- `src/core/lib/localai/TransformersRuntime.mjs`: runs ONNX models in the browser for any task (`loadModel`), used by `SpeechToText` and `RemoveImageBackground`. Never import `@huggingface/transformers` directly. See `docs/LocalModels.md`.
- `src/core/lib/Model3D*.mjs`, `Model3MF.mjs` + `src/web/Model3DViewer.mjs`: 3D model ops (module `Model3D`, category `3D Models`). The viewer is a separate webpack entry, loaded by the presented HTML. See `docs/Model3DOperations.md`.
- `src/web/MapMeasure.mjs` + `src/core/lib/GeoMeasure.mjs`: distance, angle and area tools on the maps of `ShowOnMap` and `GCloudShowOnMap`. Also a separate webpack entry. See `docs/MapMeasuring.md`.
- `src/web/mobile/`: the phone layout (`PhoneLayout.mjs`, `PhoneSheets.mjs`), styled by `src/web/stylesheets/layout/_phone.css` under `body.mobile`. See `docs/MobileUI.md`. When changing desktop UI elements, also run `tests/browser/03_phone_layout.js`.
- `src/core/config/Categories.json`: ops must be listed here (in the `"Cloud"` category) to appear in the UI.
- `src/web/html/index.html`: holds the **CSP `connect-src`** allow-list. A new Google endpoint that isn't covered there is blocked by the browser.
- `tests/browser/GCloud*.js`: Nightwatch E2E tests against live APIs, one file per op. Helpers are in `tests/browser/browserUtils.js`.
- `tests/operations/tests/`: offline operation tests, registered in `tests/operations/index.mjs`.
- `infrastructure/`: Cloud Run functions: `google-api-proxy/` (the relay every Google API call goes through, see below), `google-http-proxy/` (used by `GoogleHTTPRequest`) and `cloud-convert-proxy/` (used by `CloudConvert`). Secrets are kept in Secret Manager, never in the repo. See `infrastructure/README.md`.
- `docs/`: design notes, setup guides and lessons learned (see below).

## Conventions for cloud operations

- **Auth is never an op argument.** Users put `Authenticate Google Cloud` at the top of the recipe; ops read the cached credentials via `gcpFetch`/`applyGCPAuth`. The description should say it requires a prior `Authenticate Google Cloud` operation.
- Throw `OperationError` with a readable message for user-facing failures.
- `toggleString` args arrive as `{option, string}` objects, not strings, so unpack `.string`.
- Long-running operations (Speech, Video Intelligence) submit and then poll `/v1/operations/{id}`. See `pollLongRunningOperation` in `GCloudSpeechToText.mjs`.
- Ops that write outputs to GCS default to the input's directory with a `_ccc_<suffix>` filename suffix (`generateGCSDestinationUri`).
- The `AIAgent` op discovers other operations from the registry automatically, so a new op can be used as an agent tool without being registered anywhere else.
- File header: `@author CyberChefCloud`, `@copyright Crown Copyright 2026`, `@license Apache-2.0`. Every class and method gets a JSDoc comment (ESLint enforces this).

To add a new cloud operation end to end (op, CSP, category, tests), use the **`add-cloud-operation`** skill in `.claude/skills/`. If the op needs its own backend (a third-party API key, an API that blocks browser requests), use **`add-cloud-run-function`**.

## Testing notes

- OAuth PKCE (Google Identity Services popup) **cannot be automated** because of reCAPTCHA. E2E tests authenticate with an access token (`getTestPAT()`); API-key sign-in no longer works for cloud operations, because every Google call goes through the relay, which needs a token. The PKCE flow is checked by hand.
- Credentials come from `.env` (gitignored; copy from `.env.template`). `browserUtils.getTestAPIKey()` reads `CYBERCHEF_GCP_TEST_API_KEY`, falling back to the old name `CYBERCHEF_GCP_TEST_KEY`. `getTestPAT()` reads `CYBERCHEF_GCP_TEST_TOKEN` and falls back to `gcloud auth print-access-token`.
- Live tests must **skip gracefully** (`return;`) when credentials are missing, so that CI passes.
- Read output via `window.app.manager.output.outputEditorView.state.doc.toString()` in `browser.execute`. Don't use `browserUtils.expectOutput`, which has given false timeouts on async cloud ops.
- To see the UI state when a test fails, use `browser.saveScreenshot("tests/browser/output/debug.png")` and read the image.
- Check a raw API call with `curl` + `gcloud auth print-access-token` before writing op code.

## Docs index (`docs/`)

- `AddingCloudOperations.md`: original guide for new cloud ops (the skill supersedes it; some paths in it are out of date).
- `AuthorizedEndpoints.md`: list of CSP-allowed endpoints. Keep it in sync with `index.html`.
- `LocalTesting.md`, `how to test with an LLM.md`: dev server, Nightwatch, and agent-specific testing lessons.
- `GoogleCloudSetup.md`, `GCloudGCSSetup.md`: user-facing GCP project, OAuth, bucket, and IAM setup.
- `GCloudAuthenticationArchitecture.md`: why auth works the way it does (quota project header, toggleString).
- `LocalOrGCloudOperations.md`: the "Run On" argument for operations that work either in the browser or with a Google Cloud API (`src/core/lib/RunLocation.mjs`), including the sign-in check.
- `GCloudServiceAccountLessonsLearned.md`: service agents, cross-project GCS access, LRO polling URL format.
- `Troubleshooting.md`: 401/403 IAM problems.
- `LocalLLM.md`: browser-local LLMs (`Prompt Local LLM`, `Local LLM Models`): Chrome built-in Gemini Nano, GGUF via wllama, OPFS model store, model format compatibility, adding a provider.
- `LocalModels.md`: the pattern for operations that run a model in the browser with Transformers.js (speech to text, images...): adding one, model storage, GPU or CPU, testing.
- `BackgroundRemoval.md`: `Remove Image Background` (local model): model choice and licences, output details, adding a model.
- `Homoglyphs.md`: Detect/Remove Homoglyphs ops and the "colour-code characters" editor setting (shared logic in `src/core/lib/Homoglyph.mjs`, data generated from Unicode confusables).
- `MapMeasuring.md`: the measuring tools on maps (use, accuracy, adding them to another map).
- `MobileUI.md`: phone layout design (run screen, argument sheet, operation picker, My recipes), PWA, shared and captured input, and the manual device checklist. Decisions in `docs/adr/0001`, `0002`.
- `Model3DOperations.md`: 3D model ops (formats, units, what is kept, why the viewer is separate, what was left out and why).
- `OntologyOperations.md`: ontology/RDF ops (Oxigraph WASM store, supported formats, SPARQL, To Table chaining, vis-network graph, SKOS vocabularies).
- `TextSimilarity.md`: the `Text Similarity` op (ranks lines by meaning with a browser-local embedding model): how scores behave, the model comparison, limits, adding another source of vectors.
- `Translate.md`: the Translate operation (Chrome's built-in translator, downloaded Small or Large models, or the Cloud Translation API), languages, limits, and models that were ruled out.
- `*_ResearchReport.md`, `GCS_SpeechToText_*`: background research and past plans.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on Andy7475/CyberChefCloud via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` + `docs/adr/` at the repo root (created lazily by /domain-modeling). See `docs/agents/domain.md`.
