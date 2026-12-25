# Prompts for building the screens

For Claude Code, opened in this repository. Each one is one pull request, in this order.

## Before you start

You need [Node](https://nodejs.org), the version in `.nvmrc`. Then run `npm install`.

Use two terminal windows: `npm run dev:api` in one, and `npm run dev:web` in the other. Open http://localhost:5173. It needs no keys and costs nothing, because the AI answers are made up.

## For every prompt

1. Start from the latest `main`, on a new branch such as `web-s1-frame`. Type `/clear`, and switch on plan mode.
2. Paste the prompt. Read the plan, and correct it before saying yes.
3. Do the check yourself.
4. Ask for `npm run verify`, then a pull request that uses the template.

If Claude Code wants to change `api/`, `db/` or `shared/`, stop. Ask it to open an issue that starts with "API:" instead.

Every prompt begins with this line:

> Read AGENTS.md, web/AGENTS.md, docs/FRONTEND.md and docs/design/SCREENS.md. Look at docs/design/prototype/index.html in a browser. Work only in web/ and tests/. Commit failing tests first. Then:

---

## The story a judge must see

### S1. The frame

> Build the frame of the website. Put the colours, type and spacing from SCREENS.md into CSS variables. Make the header, the three tabs, buttons, form fields, cards, a dialog, and one component for each shared state: loading, empty, offline, not found, waiting for AI, and failed. Give every address in FRONTEND.md and every screen in SCREENS.md a page, extending web/src/navigation/open-page.ts. All words go in web/src/copy/en.ts, with plain words for every error code. Leave ta.ts alone.

**Check:** the frame looks like the prototype at the width of a phone and of a laptop, and works with only the keyboard.

### S2. Ways in, circles and home

> Build opening an account, signing in and signing out, with a passkey first and an email and password for those who can't use one. Show the recovery code once. Then build the top of the home page: the greeting, the circles, opening a circle to see its people, and "New circle". Build Manage circle: rename, invite, see and take back invitations, choose another admin, and remove somebody. Build joining from an invitation, for someone new and for someone with an account. Someone can be an admin in one circle and a user in another, so take the role from the circle and never from the person. Show people as faces with names, without lines, because the backend has no relationships yet.

**Check:** start two circles, invite somebody to one, and join as them in a private window. Make them an admin there. In the other circle nothing has changed.

### S3. Ask

> Build asking, as in SCREENS.md: choose a person under a circle, choose a suggested question or record or type one, listen back, send, and share the link. Use the phone's share sheet, with Copy when there is none. Only an admin may let somebody answer without joining, so explain that choice in one short sentence. Build "Who is asking?" for someone with a child's profile. For a child, never open the microphone: the adult types or chooses the question, and the nickname goes in its words.

**Check:** ask once as yourself by voice, and once for a child. Both links open.

### S4. Appa answers

> Build the answer page exactly as described under "Appa answers" in SCREENS.md. It opens from a private link, without signing in. Use web/src/recording/microphone.ts, outbox.ts and phone-drafts.ts, so that a recording is never lost. Neither answer about AI may be chosen for him. Support a link that has ended or was used, a refused or missing microphone, a lost connection, and sending again. Then offer to join, as API.md describes.

**Check:** answer from a link in a private window. Turn off the connection before sending: nothing is lost, and it goes once the connection is back. Repeat on real phones as soon as the site is live.

### S5. Listen, name it, save it

> Build the conversation page from SCREENS.md: play the original, say "Yes, that's them" after reading who will hear it, read the translation, see the original words, tap a word to hear it, and reply. Ask again every few seconds while the AI is working, and stop when it is ready or has failed. Build the title with its pencil, and "Save to Shared Memories", as described under "How the title works". Give the memory the full date of the story. Show the pencil only to those who can use it.

**Check:** the whole journey, from asking to replying. Change the title to "Paati's pallanguzhi story", save it, and find it under that name as somebody else in the circle.

---

## After that works

### S6. Calendar, timeline and Shared Memories

> Build the rest of the home page from SCREENS.md: Waiting for you, the calendar with coloured dots, the timeline beside it, and the + button. Then build the Shared Memories page. Put the calendar's logic in a plain file and test it: which entries belong to which day, months that begin on different weekdays, a leap year, an entry with only a year, several pages of entries, and time zones. Never decide by colour alone: each entry also says My Cocoon or the circle's name.

**Check:** make memories on three different days. Each is on the right day, and tapping a day shows only that day.

### S7. My Cocoon

> Build My Cocoon from SCREENS.md: speak or type about the day, check the words, add pictures, keep it, share it with a circle, stop sharing, correct and delete. Make it obvious on every entry whether it is private, and who else can see it.

**Check:** write an entry, then sign in as somebody else in the circle. It appears nowhere. Share it, and it does.

### S8. A child's stories

> Build the children part of SCREENS.md and FRONTEND.md: a profile with a nickname and an age group, "Show this to Diya?" on a story with its preview, the shelf, handing the phone over, the child's view, and leaving it with a password or passkey. child_view_open can come on any page and always means: show the child's view.

**Check:** put a story on the shelf and hand over the phone. Reload, and type other addresses. You stay in the child's view until you give your password or passkey.

---

## Issues to open for the backend

Copy each into its own issue. None of them holds up S1 to S5.

**API: How people in a circle are related.** The home page shows a circle as a family tree. It needs to know, for each member, how they fit in: for example "mother of Meera" or "daughter of Meera and Arjun". An admin would say it when inviting somebody, and could correct it later. Until then the page shows faces without lines.

**API: Everything on a calendar for one month.** The home page shows a month with a dot for each memory and private post. It needs what one person can see between two dates, without loading every page before it, and what kind each one is.

**API: Everyone hears a question from a child.** An adult can ask for a child now by putting the nickname in the question. It would be clearer to say who it is for, as `createPost` does with `forChildId`, so the page can show "Diya asks".
