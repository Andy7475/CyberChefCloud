# Local model operations

This is the pattern for operations that run a machine learning model inside the browser, for any task: speech to text, image background removal, and so on. Language models for chat are separate; see `LocalLLM.md`.

The models are in ONNX format, come from Hugging Face, and run with [Transformers.js](https://huggingface.co/docs/transformers.js), which uses ONNX Runtime on WebGPU or WebAssembly. The input never leaves the browser. The only network traffic is the download of the model, once.

## The parts

| File | What it does |
| :--- | :--- |
| `src/core/lib/localai/TransformersRuntime.mjs` | Everything that is the same for all tasks: loads the library, chooses GPU or CPU, downloads the model, reports progress, keeps the model loaded between bakes. |
| `src/core/lib/LocalModelStore.mjs` | Keeps model files in the browser (OPFS). |
| `src/core/lib/localai/<Task>.mjs` | One per task: the list of models offered, and the code that prepares the input and reads the result. `SpeechToText.mjs` is the example. |
| `src/core/operations/<Operation>.mjs` | Arguments, description and output format. |
| `src/web/MainThreadHost.mjs` | Services for browser features that do not exist in a Web Worker, such as `audio.decode`. Called with `requestMainThread`. |

## Adding an operation

1. **Choose a model.** It needs `onnx/*.onnx` files in its repository and an architecture that Transformers.js supports. Check its licence.

2. **Write the task file.** List the models, with a fixed commit as `revision`, so that a change to the repository cannot change the results:

   ```js
   export const MODELS = [{
       label: "Net", size: "40 MB", model: "org/net", revision: "<commit>",
       dtype: { wasm: "q8", webgpu: "fp32" }
   }];
   ```

   Then load and run it:

   ```js
   const model = resolveModel(MODELS, args.model, { dtype: DEFAULT_DTYPE });
   const { instance, transformers } = await loadModel({ ...model, device }, "my-task",
       (t, id, options) => t.pipeline("my-task", id, options));
   const result = await instance(input);
   ```

   - `build`, the last argument, can use any Transformers.js class. Pass `options` on to it, and return an object with a `dispose()` method:

     ```js
     async (t, id, options) => {
         const model = await t.AutoModel.from_pretrained(id, options);
         const processor = await t.AutoProcessor.from_pretrained(id, options);
         return { model, processor, dispose: () => model.dispose() };
     }
     ```
   - `transformers` is the library itself, for classes such as `RawImage` and `Tensor`.
   - `resolveModel` lets the user type any repository as `org/name` or `org/name@revision` too.
   - `sendStatus(message)` shows a message while the bake runs.

3. **Write the operation.** Set `module = "LocalAI"` and `manualBake = true`, use `DEVICES` for the `Device` argument, and add it to `Local AI` in `Categories.json`. If Google Cloud can do the same job, make one operation for both: see `LocalOrGCloudOperations.md`.

4. **Test it** with the real model in a browser, on both `wasm` and `webgpu`. A precision that works on one can give wrong results on the other.

Do not import `@huggingface/transformers` in `src/`. Use `getTransformers()` or the library that `loadModel` passes you (see below).

## How it works

### Loading the library

Webpack copies three files to `assets/transformers/`: the browser build of Transformers.js, and the ONNX Runtime script and WebAssembly file it was made for. `getTransformers()` imports them inside the ChefWorker the first time a model is used. So the library (about 30 MB with ONNX Runtime) is not part of the `LocalAI` module, and Node, which would load a different build, never sees it.

The import is written as `new Function("url", "return import(url)")`, because Babel turns a normal `import()` into `require()`.

`package.json` has an `overrides` entry that replaces `onnxruntime-node` with the small `onnxruntime-common` package. Transformers.js lists `onnxruntime-node` as a dependency for use in Node, where it takes about 300 MB, and this project never runs it. When you update Transformers.js, update the version there too.

### Storing models

A model is a folder of files in the store (`ccc-local-models` in OPFS), laid out as in its repository:

```
gemma-3-1b-it-Q4_K_M.gguf                     a single-file model (Prompt Local LLM)
onnx-community--whisper-base@27a07b4b/        a repository model at a commit
    config.json
    onnx/encoder_model_quantized.onnx
    ...
```

Transformers.js asks for the files it needs, and the store acts as its cache: a stored file is used, and a missing one is downloaded and stored. This means that:

- Only the files for the chosen precision are downloaded.
- After a cancelled or failed download, the next bake continues with the files that are missing.
- Once a model is stored, the operation works offline.
- `Local LLM Models` lists and deletes these models together with GGUF ones.

The browser creates a file empty and fills it when the write completes. An empty file is therefore an unfinished download, and the store treats it as missing.

### GPU or CPU

`Auto` uses WebGPU if the browser gives an adapter, and otherwise WebAssembly on the CPU. If a model fails on the GPU, the operation reports it and does not switch to the CPU by itself, because that could start another large download.

On the CPU, ONNX Runtime uses one thread unless the site is served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. GitHub Pages does not send these.

### Memory

One model is kept loaded in each ChefWorker. Loading another releases it. Several inputs baked at once use several workers, and each loads its own copy.

## Speech to Text

`Speech to Text` with `Run On` set to `Local` runs Whisper.

- The page decodes the audio (`audio.decode`), because Web Workers have no audio decoder. It is converted to 16 kHz mono. Anything the browser can play works, including the sound of a video.
- Audio longer than 30 seconds is cut into 30-second chunks with a 5-second overlap on each side, and the text is joined.
- Transformers.js does not detect the language: without one it assumes English. `detectLanguage` runs one step of the model on the first 30 seconds and takes the language token with the highest score.
- On the CPU, the models use 8-bit weights (4-bit for large v3 turbo, which is smaller). On the GPU, the decoder uses 4-bit weights, following the Transformers.js WebGPU Whisper demo.

## Testing

- `tests/node/tests/LocalModels.mjs` tests the store and the shared code with an in-memory file system.
- `tests/node/tests/SpeechToText.mjs` tests the output formats and the Google Cloud path, without a network.
- `tests/browser/SpeechToText.js` runs in a browser. With `CYBERCHEF_TEST_LOCAL_MODELS=1` it also downloads Whisper tiny (41 MB) and transcribes a recording. CI skips that part, because Hugging Face limits downloads from shared networks (HTTP 429).
