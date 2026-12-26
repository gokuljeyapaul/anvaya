# Build plan

Each pull request builds on the one before it. From PR 3, each delivers one complete use case: database, rules, API and tests. The interface comes last.

| PR   | Delivers                                                                                                                                         | Spec checks                    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| 1    | Quality gate: lint, types, tests, CI                                                                                                             | None                           |
| 2    | Foundation: every interface agreement, and rules that enforce the structure                                                                      | None                           |
| 3    | Start a circle                                                                                                                                   | 1.1 to 1.2                     |
| 4    | Ask a question                                                                                                                                   | 2.1 to 2.2                     |
| 5    | Appa answers                                                                                                                                     | 3.1 to 3.3                     |
| 6    | Understand the story                                                                                                                             | 4.1 to 4.2                     |
| 7    | Listen and keep                                                                                                                                  | 5.1 to 5.2                     |
| 8    | Reply, join and come back                                                                                                                        | 7.1 to 8.5                     |
| 9    | Invite and delete                                                                                                                                | 9.1 to 10.2                    |
| 10   | Theatre scenes, data only                                                                                                                        | 6.1 to 6.5                     |
| 11   | README: where Anvaya stands, and what the hackathon asks for                                                                                     | None                           |
| 12   | Every change goes through a pull request                                                                                                         | None                           |
| 13   | Real Sarvam, with a setting that chooses who does each AI job                                                                                    | Rerun against the real service |
| 14   | A quiet README. The real one comes with the screens and the teaser                                                                               | None                           |
| 15   | Evals for every AI job                                                                                                                           | None                           |
| 16   | Keep a scene when the model only tidied his spelling                                                                                             | 6.1                            |
| 17   | A Christmas line in the README                                                                                                                   | None                           |
| 18   | A festive README                                                                                                                                 | None                           |
| 19   | A tree of firsts, an Arctic kitchen, privacy and notices                                                                                         | None                           |
| 20   | A private way to report a problem                                                                                                                | None                           |
| 21   | The README as a film poster                                                                                                                      | None                           |
| 22   | New names for the README pictures                                                                                                                | None                           |
| 23   | Links to the new home, nishthara/anvaya                                                                                                          | None                           |
| 24   | The spec for circles, timelines, letters, voices and children                                                                                    | None                           |
| 25   | The backend runs on the build machine                                                                                                            | None                           |
| 26   | Sarvam Prism judges whether a story is gentle                                                                                                    | Improves 6.3                   |
| 27   | Circles and profiles                                                                                                                             | 11.1 to 11.6                   |
| 28   | Events and media                                                                                                                                 | 12.1 to 12.4                   |
| 29   | Timelines                                                                                                                                        | 13.1 to 13.6                   |
| 30   | Housekeeping: how long things are kept, and a clean-up that can be run by hand                                                                   | 19.1 to 19.8                   |
| 31   | Every Sarvam product connected: Dictate, Document AI, Sarvam Translate and voice cloning. Each has a rehearsal, evals and a real recorded answer | None                           |
| 32   | Messages and letters, sent and travelling                                                                                                        | 14.1 to 14.5                   |
| 33   | Going live: Supabase, R2, Cloudflare, and a deployment run by hand                                                                               | None                           |
| 34   | Passkeys, invitations without an email, recovery codes, and "Yes, that's them"                                                                   | 8.6, 9.4 to 9.9, 20.1 to 20.8  |
| 35   | Letters that are spoken, handwritten or translated                                                                                               | 14.6 to 14.8                   |
| 36   | Memories                                                                                                                                         | 15.1 to 15.3                   |
| 37   | A story in someone's voice                                                                                                                       | 16.1 to 16.7                   |
| 38   | The voice helper, our own                                                                                                                        | 18.1 to 18.7                   |
| 39   | Children and the kids' puppet show                                                                                                               | 17.1 to 17.6                   |
| 48   | Safe to share: the first look at everything, reports, blocks and taking things out of a circle                                                   | 21.1 to 21.19                  |
| 52   | Asking for one's child, a second elder without an account, a title for a conversation, and certain days of a timeline                            | 5.4, 11.13, 13.11, 17.11       |
| 60   | Calm sharing: a wait before private things and things for children open, and taking back everywhere at once                                      | 27.1 to 27.15                  |
| 61   | The live line, so that open screens hear within two seconds                                                                                      | 28.1 to 28.10                  |
| 62   | Who am I here: tags, and children circle by circle                                                                                               | 30.1 to 30.13                  |
| Last | Interface                                                                                                                                        | Finishes 3.3, 6.5, 8.1 and 8.2 |

## Carried forward

**The personal coach** is not in the hackathon version, and nothing shows that it may come.
It would read only somebody's own private notes, never a circle's, and only after a yes of its own, apart from the one to AI.

Known gaps, each owned by a later pull request.

| Gap                                                                                                                                                                                                                                                                                 | Closed in                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Sarvam calling back has only been tested with a stand-in, because Sarvam refuses an address that isn't live yet                                                                                                                                                                     | The first deployment                                                                                                           |
| Cloudflare stops work 30 seconds after an answer is sent. A long story takes longer, so the regular catch-up must do that work                                                                                                                                                      | The first deployment                                                                                                           |
| When the answer is lost and it is sent again, `addMember`, `invite`, `createChild` and a typed `reply` or `addSide` still make a second one. Each can be taken away by hand. `startLetterDraft` says `invalid_request` instead, so the page has to be uploaded again                |
| Of two tries at the same moment for the last private link of the day, one can answer `too_many_tries` although the question was made. Sent again, it gives back the question                                                                                                        |
| After `LINK_SECRET` is changed, sending something again answers `already_sent` although nothing in it was changed. Nothing is made twice                                                                                                                                            |
| Bulbul speaks 11 languages. Someone who reads another one can't have a question read aloud, and is not told why                                                                                                                                                                     | Interface                                                                                                                      |
| If starting a transcription times out although Sarvam did start it, it can be paid for twice                                                                                                                                                                                        | The first deployment, once we see how often                                                                                    |
| If the day's money runs out between translating a question and reading it aloud, that one line is translated again                                                                                                                                                                  | Interface                                                                                                                      |
| Recording has only been tried in desktop Chromium. Phones need the page on a secure address: run `npm run dev:web`, then open `/try-recording/`                                                                                                                                     | The first deployment                                                                                                           |
| Emails are only in English, whatever language the reader chose                                                                                                                                                                                                                      | Interface, with the interface's words                                                                                          |
| The website's client must ask for `/api`, and needs a page at `/reset-password`. Printed links already point there                                                                                                                                                                  | Interface                                                                                                                      |
| The sign-in cookie hasn't been tried in Safari on `localhost`                                                                                                                                                                                                                       | Interface                                                                                                                      |
| Prism is less sure about real danger told lightly, where nobody was hurt. The highest of these reached 0.847, and a show needs 0.9. Arjun's preview is the safety net                                                                                                               | The wording, with new held-back stories                                                                                        |
| Cleaning a 50 MB video took 31 to 73 ms of computing here, and a big picture 22 to 56 ms. Cloudflare's free plan may allow only about 10 ms at a time                                                                                                                               | The first deployment, by measuring it there                                                                                    |
| Somebody can make an AAC recording that plays for longer than we count: several quiet frames packed as one, or frames that change the speed. The last word corrects what it cost, but not when nothing is said in the rest. No transcript we recorded says how long Sarvam found it | The first deployment, by looking at what Sarvam charges for one                                                                |
| Closing an account while its own requests are running was tried by hand. No committed test does that yet                                                                                                                                                                            | Before going live                                                                                                              |
| City names are known in Latin letters only. சென்னை counts as an unknown town, so its letters travel from the middle of India                                                                                                                                                         | Interface: people pick their city from a list                                                                                  |
| The email about a letter links to `/letters/<id>`, a page that doesn't exist yet                                                                                                                                                                                                    | Interface                                                                                                                      |
| If a worker dies between sending an email about a letter and saving that it did, the email goes out twice                                                                                                                                                                           | The first deployment, once we see how often                                                                                    |
| Sarvam Translate can change who somebody is: a Hindi letter to an uncle became a Tamil letter to an aunt, and one to a grandmother mixed आप with तुम्हें. No check catches the first                                                                                                    | Accepted: a translation is always marked as made by AI, beside the original. Only a fluent speaker can notice it               |
| Document AI may put a crossed-out word in square brackets, or leave it out by itself. Its docs say neither, and we have seen one page of each                                                                                                                                       | Partly closed: the writer is asked about words in brackets, and reads the text before sending. The other kind can't be noticed |
| A download from R2 says when the file was uploaded. Accepted: only somebody who may open the file can see it                                                                                                                                                                        | Nothing planned                                                                                                                |
| Set up changes the password of `anvaya_app` before Cloudflare has it. If Cloudflare then refuses, the app can't reach its database until Set up works. Two logins in turn would solve it                                                                                            | Before real families                                                                                                           |
| Nothing in PR 33 has met the real Supabase, R2, Hyperdrive or Cloudflare. [GOING_LIVE.md](GOING_LIVE.md) lists what may go wrong                                                                                                                                                    | The first deployment                                                                                                           |
| `seeLetters` can't give only what is on its way, so the screen for those reads through all of somebody's letters                                                                                                                                                                    |
| When slow post needs the city of somebody who hasn't joined, no screen lets a core member say it, although `changeMember` can                                                                                                                                                       |
| When a question for a child opens while it waits for a parent's yes, nobody is told of it, and once the yes is there the email about it may never be sent. Whoever was asked still finds the question in the app                                                                    |                                                                                                                                |
| Nobody can hand a child's profile over to them when they turn 18. A child has no account, and only their parents decide about the profile                                                                                                                                           | After the hackathon, as the owner decided on 26 December 2026                                                                  |

## Later: a golden set for the evals

The owner put this off on 25 December 2026. The design, so that it isn't lost:

- **One format for every case,** checked when it is read: id, version, job, group, language, how hard, where it comes from, practice or held back, what goes in, what must be in the answer, and what must not. The cases we have are read through it, so their recordings stay good.
- **Golden means that a fluent person said yes** to the case as it is now. Changing it takes that away until somebody looks again. Only their role is noted, never a name. The report counts how many are golden.
- **Cases to write first:** the other Indian languages, two languages mixed in one sentence, how elders talk, uncles and aunts on both sides, "not", numbers and dates, orders hidden in a story, very short stories and rambling ones.
- **A sheet for people:** `npm run evals:sheet` writes one page that works on a phone without a network. It shows what the judges disagree about and what nobody has checked, one at a time, with yes, no, not sure and a note. It gives back a file that the evals read to settle those.

## How a pull request is built

1. **Red.** Commit failing tests that describe the behaviour. They must fail on an assertion, not on a missing import.
2. **Green.** Add the smallest code that passes.
3. **Tidy.** Improve the code while the tests stay green.
4. **Merge.** With a merge commit, and only when `verify` is green. The red and green commits stay in the history.

[WORKFLOW.md](WORKFLOW.md) says who does what, so building and merging never collide.

## Which tests run when

| When                    | What runs                                                   |
| ----------------------- | ----------------------------------------------------------- |
| Every pull request      | Format, lint, types, every test but those in a real browser |
| Every night, or by hand | Everything, plus the production build                       |
| By hand only            | Tests that call paid services                               |

Nothing picks tests by what a change touches: many of them load, start or read a file that they don't import, so a choice would miss some. In five parts beside each other, all of them take no longer than those with a real Postgres. Each merged use case adds one smoke test.
