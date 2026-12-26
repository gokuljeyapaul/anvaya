# Rules for the website

These add to the [rules for the whole repository](../AGENTS.md). Read [docs/FRONTEND.md](../docs/FRONTEND.md) first: it explains each journey, and which requests it takes.

- **Stay in `web/`.** If a screen needs something the API doesn't give, don't change `api/`, `db/` or `shared/`. Open an issue whose title starts with "API:" and say what the screen needs, not how to build it.
- **Reach the backend only through `src/api/client.ts`,** with `/api` as its base address. It is typed from the contract and never throws. Never write an address or a response type by hand.
- **Every visible word lives in `src/copy/`.** Write what is filled in with `say()`, and take words from `useWords()`, so that they can be in [other languages](../docs/INTERNATIONAL.md#the-languages-of-the-app). What is about help, consent, harm, privacy, reporting or children stands inside `byPeople()`, and no machine translates it. A design in a folder of its own, such as `web-grey/`, has its own `src/copy/`. Say the thing plainly: "Send", not "Submit". Never show an error code.
- **Every screen has every state:** loading, empty, offline, signed out, not found, waiting for AI, and failed. The original recording plays in all of them.
- **Phones first.** Big targets, readable at arm's length, nothing hidden behind a gesture. Then check it on a laptop.
- **Everyone can use it:** real buttons and labels, a visible focus, and enough contrast. It works with a keyboard and a screen reader, and motion stops when the phone asks for that. Set `lang` on text in another language.
- **AI is always marked.** Anything written, translated or spoken by AI says so, next to the original.
- **Only React, and what is installed already.** `eslint.boundaries.js` lists the packages allowed here. A new one needs a good reason, in its own pull request.
- **Keep secrets out of the page.** A link's token stays after the `#`, and never goes into a log, an address we ask for, or `localStorage`. Session cookies can't be read from the page, and don't need to be.
- **Nothing is decided here for safety.** Hiding a button is for comfort. The server decides who may do what.
- **Logic apart from looks.** Put what can go wrong in a plain `.ts` file, as `recording/outbox.ts` does, and test that. Keep components small. Lint allows 300 lines in a file, a depth of 3, and a complexity of 10 in a function: each `if`, `?:`, `&&`, `||`, `??`, `?.` and `case` adds one. So give each state and each part its own component. A `switch` names every case, also those where nothing shows, and never uses `default` for them. A handler that gives nothing back has braces: `() => { flow.stop() }`. Never switch a check off.
