# 3D model operations

These operations view, convert, change and check 3D model files, such as files for 3D printing. They run entirely in the browser and need no authentication or network access.

| Operation | What it does |
| :--- | :--- |
| View 3D Model | Shows the model in the output pane: turn, zoom, preset views, wireframe, and measuring between two points. Passes the data on unchanged. |
| Convert 3D Model | Converts to STL (binary or ASCII), OBJ, PLY, 3MF or GLB. |
| Transform 3D Model | Rotates, mirrors, scales (by percentage, or to a length in mm) and positions. The output has the same format as the input. |
| Analyse 3D Model | Reports size, volume, surface area, triangles, parts and printing problems (holes, wrongly facing triangles) as JSON. |

They are in the **3D Models** category. Related: `Render Image` displays SVG, and `Detect File Type` recognises all the 3D formats below.

Each operation reads a model file and writes a model file, so they chain with each other and with any other operation, for example `From Base64` → `Transform 3D Model` → `Convert 3D Model`.

## Formats

| Format | Read | Write | Units | Keeps |
| :--- | :---: | :---: | :--- | :--- |
| STL (binary, ASCII) | yes | yes | not recorded; mm assumed | shape |
| OBJ | yes | yes | not recorded; mm assumed | shape, part names, colour per vertex |
| PLY | yes | yes | not recorded; mm assumed | shape, colour per vertex (joins all parts) |
| 3MF | yes | yes | recorded | shape, part names, colours |
| glTF: `.glb`, or `.gltf` with embedded data | yes | `.glb` | always metres, Y up | shape, part names, colours |

Not kept: textures, animations, slicer settings, and paint applied in Bambu Studio or PrusaSlicer (which is not part of the 3MF standard). A GLB is shown with its textures by `View 3D Model`, because the viewer gets the original file.

Not supported:

- **STEP, IGES** store exact curved surfaces, not triangles. Reading them needs OpenCascade (`occt-import-js`: about 7 MB of WebAssembly, LGPL). It could be added as a read-only format in its own module. Writing STEP from a mesh does not give a useful file.
- **FBX, DAE, 3DS, USDZ, AMF**: three.js has loaders for these, but they are for animation and games, or are no longer used. Several need the browser's DOM, which the ChefWorker does not have.
- **G-code** is a list of printer movements, not a model.
- Point clouds, and glTF with Draco or meshopt compression, instancing, or separate data files. These give an error that says so.

## Design

**Operations or a separate app?** Converting, scaling and checking each take a file and a few settings and give a file, so they are operations: they chain, can be saved in recipes, run on several inputs, and can be used by `AI Agent`. Turning and measuring need a mouse, so they are in the viewer. The viewer never changes the model. Editing that needs selecting things on screen (joining shapes, sculpting, cutting, slicing) does not fit a recipe and is left to other programs.

**One structure.** Every reader produces the same plain structure (parts with vertices, triangles and colours, in millimetres with Z up), described in `Model3DGeometry.mjs`. Every operation and writer starts from it, so a new format needs only one reader or writer.

| File | Contents |
| :--- | :--- |
| `src/core/lib/Model3DGeometry.mjs` | The structure; joining vertices, transforms, measuring |
| `src/core/lib/Model3D.mjs` | Reading (three.js loaders), writing, and the HTML for the output pane |
| `src/core/lib/Model3MF.mjs` | 3MF reader and writer. three.js's loader needs the DOM, and it has no exporter |
| `src/core/lib/Model3DDetect.mjs` | Recognising formats by content. Does not load three.js, as `FileType.mjs` uses it everywhere |
| `src/web/Model3DViewer.mjs` | The viewer |

**The viewer** runs on the page, not in the worker. It is built as its own file, `modules/Model3DViewer.js` (see `listEntryModules` in `Gruntfile.js`), and loaded when a model is first shown, so the main bundle does not contain three.js. The service worker caches it, so it works offline after the first use. It is always given a GLB, whatever the input format was. URLs in a model file are blocked, so opening a model never makes a request.

**Limits.** Files are read into memory. A model of 1.3 million triangles (65 MB as STL) takes about a second to read as STL and three as 3MF, and up to ten to write as 3MF or ASCII STL.

## Tests

- `tests/operations/tests/Model3D.mjs`: reading, writing, transforms, checks and detection, without a browser.
- `tests/browser/Model3DOps.js`: the viewer and measuring (`npx nightwatch tests/browser/Model3DOps.js` with the dev server running).
