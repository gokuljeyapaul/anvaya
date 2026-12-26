# The grey design

A second design on the same backend, for the owners to look at. It isn't part of the live app, and nothing deploys it.

```sh
npm run dev:api            # one terminal
npm run dev -w web-grey    # another: http://localhost:5173
```

- What it does comes from `web/src/flows`. Here are only looks and words.
- `src/look/theme.css` has every colour, the font and the corners. A theme is one block of those names. The other files beside it have the shapes, and name no colour.
- `src/copy/en.ts` has every visible word.
- `data-step` and `data-needs-backend` are explained in [docs/FRONTEND.md](../docs/FRONTEND.md#the-steps).

`npm run test:browser` plays it in two real browsers: Arjun asks and Appa answers, a family begins, and Appa holds a small phone with large letters. `DESIGN=web` plays the other design, and `PHOTOS=folder` keeps a picture of each step.
