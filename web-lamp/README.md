# The lamp design

A third design on the same backend. It isn't live, and nothing deploys it. [DESIGN.md](DESIGN.md) is its language: read that first.

```sh
npm run dev:api            # one terminal
npm run dev -w web-lamp    # another: http://localhost:5173
```

- What it does comes from `web/src/flows`, as in the grey design. Here are only looks.
- The words are those of `web-grey/src/copy`. `src/copy/first.ts` has the few sentences of the first page that grey doesn't have.
- `src/look/tokens.css` has every colour, size and typeface. `kit.css` has what every page uses, `sky.css` the night and the ground, `home.css` the hills, `people.css` everybody in a row and the big light, `told.css` the stories and the thread, `parts.css` and `choosing.css` what only some pages have, `letter.css` a letter, `wide.css` everything larger than a phone, and `theatre.css` the child's shelf and its show.
- `src/puppets/` has everybody who can appear, the places and the objects, all drawn here. `who.ts` decides who looks like whom.
- `data-step` names are those of the grey design, so that one browser test can play both.

It has every page of the grey design. On a phone the night is above and the day below, and from 720 px they stand side by side. From 1200 px, `parts/beside.ts` keeps a timeline beside what was opened from it.
