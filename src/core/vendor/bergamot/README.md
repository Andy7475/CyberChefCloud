# Bergamot translator

The translation engine of Firefox, compiled to WebAssembly by Mozilla. Used by `src/core/lib/localai/FirefoxTranslation.mjs` and copied to `assets/bergamot/` by webpack. Both files are unchanged.

| File | From |
| :--- | :--- |
| `bergamot-translator.js` | `toolkit/components/translations/bergamot-translator/` in [mozilla-firefox/firefox](https://github.com/mozilla-firefox/firefox), v0.6.0+eea6e5a8 |
| `bergamot-translator.wasm` | The `translations-wasm` collection of Mozilla's Remote Settings, version 3.0 (v0.6.0), SHA-256 `a3a89d9ad0a4ed8f27bf3e403701b23f5709816f6376438503f2fa5b0182c2dc` |

Source code: https://github.com/mozilla/translations (`inference/`). Licence: Mozilla Public License 2.0, see `LICENSE`.

The npm package `@browsermt/bergamot-translator` (0.4.9) is an older version that only starts in some browsers, and it has not been updated since 2023. Update the two files together, and translate to or from Japanese and Chinese to test them, because those models use two vocabulary files.
