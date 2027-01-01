# Operations that run on Local or GCloud

Some jobs can be done either by the user's browser or by a Google Cloud API. Those jobs have one general operation with a **Run On** argument, instead of one operation for each place. The code is in `src/core/lib/RunLocation.mjs`.

| Value | Meaning |
| :--- | :--- |
| `Local` (the default) | Runs in the browser. The input is not sent to a server and no sign-in is needed. |
| `GCloud` | Calls a Google Cloud API. Needs `Authenticate Google Cloud` earlier in the recipe. |

## Using it in an operation

```js
import { runOnArg, checkRunOn, RUN_GCLOUD } from "../lib/RunLocation.mjs";

this.args = [
    // Argument 2 is only used by Local, argument 3 only by GCloud
    runOnArg({ local: [2], gcloud: [3] }),
    { "name": "Language", ... },
    { "name": "Local Model", ... },
    { "name": "GCloud Model", ... }
];

async run(input, args) {
    const [runOn, language, localModel, gcloudModel] = args;
    checkRunOn(runOn);
    return runOn === RUN_GCLOUD ? ... : ...;
}
```

- `Run On` is always the first argument.
- Arguments that only one choice uses are hidden while the other is selected. Arguments used by both are always shown, so list only the ones that belong to one choice.
- `checkRunOn` stops the recipe with a message if `GCloud` is chosen and no credentials are set. Call it before any slow work. It checks that credentials exist, not that Google accepts them: an expired token or an API key is still refused when the request is made.
- List the operation in both the `Cloud` and `Local AI` categories, and set `manualBake = true`.
- Keep the older GCloud-only operation and its arguments unchanged, so that saved recipes still work. Share the API call between the two through a file in `src/core/lib/`.
- `AI Agent` can set `Run On` like any other argument.
