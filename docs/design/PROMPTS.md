# Prompts for building the screens

For Claude Code, opened in the `anvaya` repository. Each one is a single pull request, in this order. They follow `AGENTS.md` and `docs/WORKFLOW.md`.

## Adding this folder

Copy `docs/design` into the repository and add the line `docs/design/prototype/` to `.prettierignore`, so the formatter leaves the prototype alone. Open that as its own pull request.

## Before you start

Install [Node](https://nodejs.org) 22 or newer, then:

```sh
git clone https://github.com/nishthara/anvaya.git
cd anvaya
npm install
```

Use two terminal windows: `npm run dev:api` in one and `npm run dev:web` in the other. Then open http://localhost:5173. It needs no keys and costs nothing, because the AI answers are made up.

## For every prompt

1. Start from the latest `main`. Type `/clear` in Claude Code, and switch on plan mode.
2. Paste the prompt. Read the plan and correct it before saying yes.
3. Do the check yourself, on a phone where it says so.
4. Ask Claude Code to run `npm run verify`, then open the pull request.

The engineering lead reviews and merges. If Claude Code wants to change `api/`, `db/` or `shared/`, stop and ask them first.

---

## Screens

### S1. The frame

> Read AGENTS.md, SPEC.md, docs/API.md, docs/WORKFLOW.md and docs/design/SCREENS.md. Open docs/design/prototype/index.html and click through it. Then build the frame for the web app, in web/ only: colours and type from SCREENS.md as CSS variables, the page layout, buttons, form fields, and one component for each shared state (loading, empty, offline, not found, try again). Add addresses for every page in SCREENS.md, extending web/src/navigation/open-page.ts. Use the client in web/src/api/client.ts with /api as its base address. Use only React and what is already installed. All words go in web/src/copy/en.ts. Leave ta.ts empty: it takes only words a fluent speaker has checked. Commit failing tests first, as AGENTS.md says.

**Check:** The frame looks like the prototype on a phone and a laptop.

### S2. Sign in, home and family

> Build sign up, sign in, sign out, forgotten password, Google sign-in, home, starting a circle, the family list, inviting, and joining from an invitation, as in docs/design/SCREENS.md. Use passwords and Google, not the email code shown in the prototype. Someone who opens a link while signed out must land on that page after signing in (spec 8.2). Turn every error code these requests can give into plain words. Never show the code itself.

**Check:** Sign up, start a circle, and invite someone. Open the invitation link, which is printed in the API window, in a private browser window, and join.

### S3. Ask a question

> Build asking, as in docs/design/SCREENS.md: choose a person, record or type, listen back, send, then share the link. Use web/src/recording/microphone.ts. Use the phone's share sheet when there is one, and a Copy button when there isn't. Let a core member choose whether the person can answer without joining, and explain that choice in one short sentence. Handle a refused or missing microphone, and an upload that fails.

**Check:** Ask a question by voice and copy the link.

### S4. Appa answers

> Build the answer page exactly as described under "Answer, in detail" in docs/design/SCREENS.md. It opens from a private link without signing in. Use web/src/recording/outbox.ts and phone-drafts.ts so a recording is never lost, and finish spec check 3.3. Neither answer to the consent question may be chosen for him. Every instruction must be readable at arm's length and clear without help. Support an expired link, a used link, a refused microphone and a lost connection.

**Check, on a real iPhone and a real Android phone:** record and send. Then try once with the connection switched off halfway. Nothing is lost.

### S5. Listen and reply

> Build the conversation page from docs/design/SCREENS.md: play the original, confirm who is speaking, read it in your own language, see the original words, tap a word to hear it, keep a word, and reply. Before confirming, say clearly who will be able to hear it afterwards. Ask again every few seconds while the words are being made, and stop when they are ready or have failed. The original must play in every case (spec 4.1).

**Check:** The whole journey, from asking to replying, on two phones.

### S6. The family timeline

> Build the family timeline from docs/design/SCREENS.md: grouped by day, a page at a time, with a clear end. Show questions, stories, replies and posts. Opening one goes to its page. Show letters as a simple card for now.

**Check:** Add 25 items. None is missing or shown twice.

### S7. My Cocoon

> Build My Cocoon from docs/design/SCREENS.md using only what the backend can do today: write about your day, add pictures or a voice recording, keep it private, see your entries by day, share one with a circle, stop sharing it, and delete it. Make it obvious on every entry whether it is private or shared, and with whom. Don't build anything listed as needing backend work.

**Check:** Write an entry, then sign in as someone else in the family. It appears nowhere. Share it, and it does.

### S8. The shadow show (only if the whole journey works)

> Build watching, previewing and removing scenes for the shadow show, from SPEC.md stage 6 and docs/design/SCREENS.md. Draw the puppets in shared/src/puppets.ts as simple SVG shadows. Move them in time with the original recording. If anything fails, the recording still plays (spec 6.5). Respect reduced motion.

**Check:** The swallowed tooth story plays from start to end.

---

## Suggestions for the backend

For the engineering lead to change, reorder or refuse. The design needs them, and `SPEC.md` should change first.

### B1. Go live first

Pull request 33 in the build plan. Phones only allow the microphone on a secure address, so nothing can be tried on a real phone until this is done.

### B2. A child asks, and a parent decides

> Read SPEC.md stage 17, docs/design/SCREENS.md and the prototype as Meera and as Diya. Propose changes to SPEC.md, with numbered checks, for the smallest version of this: a core member adds a child with no sign-in; opens the child's view; in it, the child can ask a question by voice; the answer waits until a parent or guardian ticks it; a crossed answer stays hidden from the child and visible to the parent. Say how this fits with can() and mayHear, how the server knows that a request comes from a child's view, and what an adult's sign-in on the same phone means for safety. Don't write code until I approve the wording.

### B3. Save a story

> Propose the smallest version of stage 15 that lets a person save a story they can already hear to their own private collection, with one tap, and remove it again. Nobody is asked or told. It disappears if they can no longer hear the story, or if it is deleted. Propose the SPEC.md checks and the contract first.

### B4. Small additions for the screens

- Each member's relationship, in `seeCircle` and `invite`.
- Private entries only, as an option on `seeTimeline`.
- Turning a spoken Cocoon entry into words. Dictate is already connected.
