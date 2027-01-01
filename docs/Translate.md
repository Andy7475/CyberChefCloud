# Translate

`Translate` translates text from one language to another. Its `Run On` argument chooses where (see `LocalOrGCloudOperations.md`). With `Local`, the `Local Translator` argument chooses what does the work:

| | Chrome built-in | Small | Large | GCloud |
| :--- | :--- | :--- | :--- | :--- |
| Translator | Chrome's [Translator API](https://developer.chrome.com/docs/ai/translator-api) | Mozilla's [Firefox Translations models](https://github.com/mozilla/translations) | Tencent's [Hy-MT3 1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF) | Cloud Translation API v2 |
| Works in | Chrome 138 or later on a computer, 161 or later on Android | Any browser with WebAssembly SIMD and a private file store, phones too | As Small, but it may not run on a phone | Any browser |
| Download | A language pack, by Chrome | 15 to 40 MB for each direction | 1.3 GB, once | None |
| Languages | Chrome's | About 55 | About 100 | The most |
| Licence | Part of Chrome | MPL 2.0 | Apache 2.0 | |
| Text sent to a server | No | No | No | Yes, to Google |

`Auto`, the default, uses Chrome's translator if the browser has it and it knows both languages, and otherwise Small. It never picks Large, because of the size of the download. Recipes saved before this argument existed behave as `Auto`.

`Google Translate` is the older operation that only uses the Cloud API. It is kept unchanged so that saved recipes work. Both call `translateWithGCloud` in `src/core/lib/Translate.mjs`.

## Languages

- **Small**, both directions: Afrikaans, Albanian, Arabic, Basque, Belarusian, Bengali, Bosnian, Bulgarian, Catalan, Chinese (simplified and traditional), Croatian, Czech, Danish, Dutch, English, Estonian, Filipino, Finnish, French, Galician, German, Greek, Gujarati, Hebrew, Hindi, Hungarian, Icelandic, Indonesian, Italian, Japanese, Kannada, Korean, Latvian, Lithuanian, Malay, Malayalam, Marathi, Norwegian, Persian, Polish, Portuguese, Romanian, Russian, Serbian, Slovak, Slovenian, Spanish, Swedish, Tamil, Telugu, Thai, Turkish, Ukrainian, Urdu, Uyghur and Vietnamese. Azerbaijani can only be translated into. Mozilla's list decides this (checked January 2027), so new languages appear without a change here.
- **Large** adds, among others, Punjabi, Somali, Pashto, Kurdish, Welsh, Irish and Swahili. It was not made for Bosnian.
- Languages in the list that the chosen translator does not know give an error that says what to use instead.

## How Chrome built-in works

- `Translator` and `LanguageDetector` exist on the page but not in Web Workers, so the operation sends `chromeTranslator.*` requests over the worker bridge (see `LocalLLM.md`). The services are in `src/web/ChromeTranslator.mjs`.
- With `Source Language` set to `auto`, `LanguageDetector` reads the first 2,000 characters. Small uses it too. Large does not need to know the source language. Below 50% confidence the operation stops and asks for a language, because a wrong guess gives a wrong translation.
- `LanguageDetector` came to Chrome on Android before `Translator` did (157). Browsers without it need a `Source Language`, except with Large.
- Chrome only starts a download just after a click, so the user may be asked to click Bake a second time.
- Chrome limits how much text one call can take (`inputQuota`). Longer text is cut at the line, sentence or word break nearest its middle until each part fits (`src/core/lib/SplitText.mjs`, which all the local translators use).
- Some Chromium builds have the API but never answer `availability()`. After 10 seconds it counts as unavailable.

## How Small works

- Code: `src/core/lib/localai/FirefoxTranslation.mjs`. The engine is Mozilla's build of Bergamot, in `src/core/vendor/bergamot/` (its `README.md` gives the source). It runs on the CPU with one thread.
- Every model translates to or from English. Other pairs use two models and go through English, which loses some meaning (for example, whether "you" is formal).
- The models come from Mozilla's public Google Cloud Storage bucket, through the JSON API because that one allows requests from web pages. `db/models.json` there lists them. The server that Firefox itself uses refuses other browsers.
- Each file is checked against Mozilla's hash and kept in the model store under `mozilla/`, so it works offline later. `Local LLM Models` lists and deletes them.

## How Large works

- Code: `src/core/lib/localai/LargeTranslation.mjs`. It is a language model in GGUF format, run by the same provider as `Prompt Local LLM`.
- It is slow on a CPU. In headless Chrome on a 4-core cloud machine without a graphics chip, one sentence took about 30 seconds, including loading the model, and the page used 2.8 GB of memory. Small took 0.3 seconds once its model was stored.
- It is for languages that Small lacks. In the same test its Albanian had a wrong verb, where Small's was right.
- Like any language model it can invent things, so check important translations.

## Models that were tried or ruled out

There is no Medium. Two models of about 600 MB were run on sentences in 7 languages: SMaLL-100 and M2M100 418M (both MIT). They were acceptable for Romanian, Albanian and Polish, which Small already covers in about 15 MB each, and wrong or repeating for Punjabi, Somali, Welsh and Pashto, which are the reason to want a bigger model. They also needed 1.5 to 2.6 GB of memory.

Index-Translate 2B (Apache 2.0, 1.3 GB) was wrong for Somali, Welsh and Pashto. NLLB-200 is licensed for non-commercial use only.

## Testing

- `tests/node/tests/Translate.mjs`: the Chrome services with stubbed browser APIs, model choice, text splitting, and the Cloud request with a stubbed relay.
- `tests/operations/tests/Translate.mjs`: argument checks and the sign-in message.
- `tests/browser/Translate.js`: the whole path in a browser, with a stub in place of `Translator`. With `CYBERCHEF_TEST_LOCAL_MODELS=1` it also downloads two Small models (30 MB) and translates with them. The GCloud test needs an access token and is skipped without one.
- Large and Chrome's real language packs can only be checked by hand. See `LocalTesting.md`.
