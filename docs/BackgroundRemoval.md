# Remove Image Background

`Remove Image Background` (category **Local AI**) cuts the subject out of an image with a model that runs in the browser. The image is never uploaded, and no `Authenticate Google Cloud` step is needed. The only network traffic is the one-off model download from Hugging Face. Later uses read the model from the browser's model store.

## Arguments

| Argument | Values |
| :--- | :--- |
| Model | See [Models](#models). |
| Output | **Transparent image**: a PNG the size of the input. **Mask**: a greyscale PNG in which white is kept and black is removed. |
| Device | **CPU** (default), **GPU (WebGPU)**, or **Auto**, which uses the GPU if there is one. |

- **Input**: any image the browser can open (PNG, JPEG, WebP, GIF, BMP, and AVIF in most browsers). Photos with an EXIF orientation are turned the right way up. Only the first frame of an animation is used.
- **Output**: always a PNG, without the input's metadata. Images that were already partly transparent stay so.
- Pixels that are fully removed have their colour cleared as well. Without that, the background would still be in the file and could be recovered by resetting the alpha channel. Partly transparent pixels at the edge of the subject keep their colour.
- The model can leave parts of the background in. Check the result before relying on it to hide something.

## Models

| Model | Repository | Licence | Download | Suited to |
| :--- | :--- | :--- | :--- | :--- |
| ORMBG (default) | [`onnx-community/ormbg-ONNX`](https://huggingface.co/onnx-community/ormbg-ONNX), from [`schirrmacher/ormbg`](https://huggingface.co/schirrmacher/ormbg) | Apache-2.0 | 44 MB (CPU), 176 MB (GPU) | People; also many animals, vehicles and objects |
| MODNet | [`Xenova/modnet`](https://huggingface.co/Xenova/modnet), from [`ZHKKKe/MODNet`](https://github.com/ZHKKKe/MODNet) | Apache-2.0 | 26 MB | Portraits; unreliable on anything else |

The licences are the ones stated on the model pages. Each model is pinned to one commit in `MATTE_MODELS`.

Models that were considered and left out:

- **RMBG-1.4** (`briaai/RMBG-1.4`): its licence is not a standard open one ("other" on its page).
- **ISNet** (`onnx-community/ISNet-ONNX`): AGPL-3.0, and ORMBG has the same design.
- **BiRefNet lite** (`onnx-community/BiRefNet_lite-ONNX`, MIT, 115 MB): a cleaner result on the photo tried, but it used almost 9 GB of memory in Node. WebAssembly can use at most 4 GB.
- **MODNet quantised** (7 MB): lost parts of the subject in photos that the full-size file handled.

ORMBG uses its 8-bit file on the CPU and its 32-bit file on the GPU. The 16-bit file is half that size, but needs the optional `shader-f16` GPU feature.

## Code layout

| File | Purpose |
| :--- | :--- |
| `src/core/operations/RemoveImageBackground.mjs` | The operation (module `LocalAI`). |
| `src/core/lib/localai/BackgroundRemoval.mjs` | The list of models; decodes the image, runs the model, encodes the PNG. |
| `src/core/lib/ImageMatte.mjs` | Applies the model's output to the pixels. No browser code, so it is tested in Node. |
| `src/core/lib/localai/TransformersRuntime.mjs` | Shared by all local ONNX models. See `LocalModels.md`. |

To add a model, add an entry to `MATTE_MODELS` with its repository, a commit, the file precision for each device, and the names of its input and output. The output must be one opacity value from 0 to 1 per pixel (shape `1 x 1 x height x width`). Check that the licence allows any use.

## Testing

- `tests/node/tests/ImageMatte.mjs`: the pixel work.
- `tests/operations/tests/RemoveImageBackground.mjs`: argument checks. No model runs in Node.
- `tests/browser/RemoveImageBackground.js`: the operation in a browser. The part with a real model downloads 26 MB, so it is skipped unless asked for. With the dev server running: `CYBERCHEF_TEST_LOCAL_MODELS=1 npx nightwatch tests/browser/RemoveImageBackground.js`
