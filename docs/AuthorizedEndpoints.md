# Authorized Google Cloud Endpoints

This file lists the exact API endpoints and domains authorized by the Content Security Policy (CSP) in `src/web/html/index.html`. 

When a new cloud operation is added that connects to a new API service, its endpoint **MUST** be added to the `connect-src` directive of the CSP, and recorded here.

## Google API relay (all Google API calls)
- `https://cyber-chef-cloud-google-api-593556123914.europe-west2.run.app` (`infrastructure/google-api-proxy/`). Every Google API call an operation makes goes through this Cloud Run relay (`googleFetch` in `src/core/lib/GoogleCloud.mjs`). The `*.googleapis.com` entries below are still listed for sign-in (OAuth) and older code paths.

## Core Authentication & GCS
- `https://storage.googleapis.com` (Google Cloud Storage)
- `https://accounts.google.com` (OAuth & Identity Services)
- `https://oauth2.googleapis.com` (OAuth Tokens)

## Specific Services
- `https://speech.googleapis.com` (Speech-to-Text)
- `https://{location}-speech.googleapis.com`, e.g. `us-speech`, `eu-speech` (Speech-to-Text V2 / Chirp 3, regional; reached through the Google API relay)
- `https://texttospeech.googleapis.com` (Text-to-Speech)
- `https://translation.googleapis.com` (Translate)
- `https://vision.googleapis.com` (Cloud Vision API)
- `https://videointelligence.googleapis.com` (Video Intelligence API)
- `https://language.googleapis.com` (Cloud Natural Language API)
- `https://maps.googleapis.com` (Google Maps API + Geocoding API)
- `https://places.googleapis.com` (Google Places API New)
- `https://kgsearch.googleapis.com` (Knowledge Graph Search API)
- `https://*.aiplatform.googleapis.com` (Vertex AI API, Gemini LLMs)
- `https://aiplatform.googleapis.com` (Vertex AI `global` location, needed for most Gemini 3.x models)
- `https://dlp.googleapis.com` (Cloud DLP / Sensitive Data Protection)
- `https://cyber-chef-cloud-convert-593556123914.europe-west2.run.app` (CloudConvert Proxy)
- `https://google-http-proxy-593556123914.europe-west2.run.app` (Google HTTP Proxy)

## Local model downloads (Local AI)
- `https://huggingface.co`, `https://*.huggingface.co`, `https://*.hf.co` (`Local LLM Models` → Download from URL, and the models that `Speech to Text` and other local model operations download. Hugging Face `resolve/` URLs redirect to its LFS/Xet CDN hosts, which must also be allowed.)
- `https://storage.googleapis.com` (already allowed for GCS. `Translate` with `Run On` set to `Local` also downloads its Small models from Mozilla's public bucket there.)

## Installable app and phone capture (no new hosts)
- The web app manifest (`manifest.webmanifest`) and service worker (`sw.js`) are served from the app's own origin. `manifest-src` falls back to `default-src 'self'`, and `worker-src 'self' blob:` already allows the service worker, so the CSP needs no change.
- The microphone's AudioWorklet module is loaded from a `blob:` URL, which `script-src` already allows.
- The service worker never caches cross-origin requests, so responses from the endpoints above are never stored.
