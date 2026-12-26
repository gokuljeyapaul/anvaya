# The grey design

A second design on the same backend, for the owners to look at. It isn't part of the live app, and nothing deploys it.

```sh
npm run dev:api            # one terminal
npm run dev -w web-grey    # another: http://localhost:5173
```

- What it does comes from `web/src/flows`. Here are only looks and words.
- `src/look/theme.css` has every colour, the font and the corners. A theme is one block of those names. The other files beside it have the shapes, and name no colour.
- `src/copy/` has every visible word, and `en.ts` puts them together. A component gets them from `useWords()`, never from `en`. [Words in every language](../docs/FRONTEND.md#words-in-every-language) says how to write them.
- `src/copy/to-check/` has drafts for a fluent reader. The app never shows them. A new sentence in `byPeople` needs a line there too.
- The globe is in `src/parts/globe.tsx`, on every page. It is there once a design has a second language.
- `data-step` and `data-needs-backend` are explained in [docs/FRONTEND.md](../docs/FRONTEND.md#the-steps).

`npm run test:browser` plays it in two real browsers: Arjun asks and Appa answers, a family begins, and Appa holds a small phone with large letters. `DESIGN=web` plays the other design, and `PHOTOS=folder` keeps a picture of each step. `APP_LANGUAGE=en-XA` makes every word 40% longer, to see what doesn't fit. Then the tests that look for English words fail, which is no fault.
