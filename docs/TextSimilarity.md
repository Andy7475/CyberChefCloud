# Text Similarity

`Text Similarity` (category **Local AI**) splits the input into pieces and ranks them by how close their meaning is to the text in `Compare With`. The model runs in the browser, and the text is not sent to a server.

Example, with `Compare With` = `pets` and the English model:

```
0.296	The cat slept all afternoon on the warm windowsill
0.278	Our kitten enjoys chasing string
0.060	Die Rechnung ist noch nicht bezahlt
0.035	Invoice 4471 is overdue, please pay within 7 days
```

## Arguments

| Argument | Meaning |
| :--- | :--- |
| Compare With | The text that every piece is compared with. |
| Delimiter | What separates the pieces: line feed (default), CRLF, blank line, comma, semi-colon, tab, or anything typed in. Empty pieces are left out. The output uses the same delimiter. |
| Model | One of the two below, or a Hugging Face repository (`org/name` or `org/name@revision`) with an ONNX sentence embedding model. |
| Show Scores | Puts the score and a tab before each piece, so `To Table` can read the result. |
| Maximum Results | 0 shows everything. |
| Minimum Score | Leaves out pieces that score lower. -1 keeps everything. |

## Scores

The model turns each text into a vector. The score is the cosine of the angle between two vectors: 1 for the same meaning, about 0 for unrelated. Good matches between a short query and a full sentence often score only 0.3 to 0.6, so use scores to compare pieces within one result. Scores from different models cannot be compared.

## Models

| Model | Download | Licence | Languages |
| :--- | :--- | :--- | :--- |
| `Xenova/all-MiniLM-L6-v2` (default) | 23 MB | Apache-2.0 | English |
| `Xenova/paraphrase-multilingual-MiniLM-L12-v2` | 118 MB | Apache-2.0 | over 50, and matches between them |

They were chosen by running four models in Chromium on 10 queries over 20 short lines (English with a few French, German and Spanish lines). Mean average precision is 1 when every relevant line is ranked above every other line.

| Model | Mean average precision |
| :--- | :--- |
| all-MiniLM-L6-v2 | 0.93 |
| paraphrase-multilingual-MiniLM-L12-v2 | 0.91 |
| bge-small-en-v1.5 | 0.86 |
| multilingual-e5-small | 0.73 |

This is a small set written for the purpose, so it only supports the choice of a default. It is not a general benchmark.

`Nomic Embed` as GGUF through wllama was also considered. wllama returned a vector for only the first text of a list, and a GGUF model has to be downloaded in a separate step, so the ONNX route was used.

## How it works

- `src/core/operations/TextSimilarity.mjs`: the arguments, splitting and output.
- `src/core/lib/localai/TextEmbedding.mjs`: the model list, `embedTexts` (text to vectors) and `rankBySimilarity`. It loads models with the shared runtime, `src/core/lib/localai/TransformersRuntime.mjs`.

Models run on the CPU, one text at a time. They are small enough that this took about 9 seconds for 1,000 log lines on a 4-core cloud machine. Batches gave no useful gain, and in a batch the quantised model's vector for a text changes slightly with the other texts in it.

Vectors are kept until the page is closed (up to 20,000 texts, for one model), so a second query over the same lines only has to process the query.

To add a Google Cloud model, write a function with the same shape as `embedTexts` (texts in, one vector per text out) and pass it to `rankBySimilarity`. Add any new argument at the end of the list, so that saved recipes keep working.

## Limits

- The models read at most 512 tokens, about 350 English words. The rest of a longer piece is ignored.
- A repository typed into `Model` is used with mean pooling and no query prefix. Models that need something else (E5, BGE, Nomic) still run but rank less well.

## Testing

- `tests/node/tests/TextEmbedding.mjs`: scoring and ranking, with made-up vectors.
- `tests/operations/tests/TextSimilarity.mjs`: argument checks.
- `tests/browser/TextSimilarity.js`: both real models in the app. It downloads about 140 MB, so it only runs with `CYBERCHEF_TEST_LOCAL_MODELS=1`.
