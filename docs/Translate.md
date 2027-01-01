# Translate

`Translate` translates text from one language to another. Its `Run On` argument chooses where (see `LocalOrGCloudOperations.md`).

| | Local | GCloud |
| :--- | :--- | :--- |
| Translator | Chrome's built-in [Translator API](https://developer.chrome.com/docs/ai/translator-api) | Cloud Translation API v2 |
| Works in | Chrome 138 or later on a computer, Chrome 161 or later on Android | Any browser |
| Needs | A language pack, which Chrome downloads once for each pair of languages | `Authenticate Google Cloud` with OAuth or an access token |
| Text sent to a server | No | Yes, to Google |
| Languages | The ones in the list | The ones in the list and many more; type the code |

`Google Translate` is the older operation that only uses the Cloud API. It is kept unchanged so that saved recipes work. Both call `translateWithGCloud` in `src/core/lib/Translate.mjs`.

## How Local works

- `Translator` and `LanguageDetector` exist on the page but not in Web Workers, so the operation sends a `chromeTranslator.translate` request over the worker bridge (see `LocalLLM.md`). The service is in `src/web/ChromeTranslator.mjs`.
- With `Source Language` set to `auto`, `LanguageDetector` reads the first 2,000 characters. Below 50% confidence the operation stops and asks for a language, because a wrong guess gives a wrong translation.
- Chrome only starts a download just after a click. The first use of `auto` can need two downloads (the detector, then the language pack), so the user may be asked to click Bake a second time.
- Chrome limits how much text one call can take (`inputQuota`). Longer text is cut at the line, sentence or word break nearest its middle until each part fits.
- Some Chromium builds have the API but never answer `availability()`. The operation stops waiting after 10 seconds.
- Chrome gets the language packs itself, so the content security policy needs no new host.

## Why not a downloaded model

The Transformers.js translation demo uses NLLB-200, which is licensed for non-commercial use only and is an 894 MB download. Chrome's language packs need no model store and no extra code. Firefox and Safari have no built-in translator, so `Local` does not work there.

## Testing

- `tests/node/tests/Translate.mjs`: the local service with stubbed browser APIs, and the Cloud request with a stubbed relay.
- `tests/operations/tests/Translate.mjs`: argument checks and the sign-in message.
- `tests/browser/Translate.js`: the whole path in a browser, with a stub in place of `Translator`. The GCloud test needs an access token and is skipped without one.
- Real language packs can only be checked by hand, in desktop Chrome. See `LocalTesting.md`.
