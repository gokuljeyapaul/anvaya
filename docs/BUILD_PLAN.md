# Build plan

Each pull request builds on the one before it. From PR 3, each delivers one complete use case: database, rules, API and tests. The interface comes last.

| PR                      | Delivers                                                                                                                                         | Spec checks                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| 1                       | Quality gate: lint, types, tests, CI                                                                                                             | None                            |
| 2                       | Foundation: every interface agreement, and rules that enforce the structure                                                                      | None                            |
| 3                       | Start a circle                                                                                                                                   | 1.1 to 1.2                      |
| 4                       | Ask a question                                                                                                                                   | 2.1 to 2.2                      |
| 5                       | Appa answers                                                                                                                                     | 3.1 to 3.3                      |
| 6                       | Understand the story                                                                                                                             | 4.1 to 4.2                      |
| 7                       | Listen and keep                                                                                                                                  | 5.1 to 5.2                      |
| 8                       | Reply, join and come back                                                                                                                        | 7.1 to 8.5                      |
| 9                       | Invite and delete                                                                                                                                | 9.1 to 10.2                     |
| 10                      | Theatre scenes, data only                                                                                                                        | 6.1 to 6.5                      |
| 11                      | README: where Anvaya stands, and what the hackathon asks for                                                                                     | None                            |
| 12                      | Every change goes through a pull request                                                                                                         | None                            |
| 13                      | Real Sarvam, with a setting that chooses who does each AI job                                                                                    | Rerun against the real service  |
| 14                      | A quiet README. The real one comes with the screens and the demo                                                                                 | None                            |
| 15                      | Evals for every AI job                                                                                                                           | None                            |
| 16                      | Keep a scene when the model only tidied his spelling                                                                                             | 6.1                             |
| 17                      | A Christmas line in the README                                                                                                                   | None                            |
| 18                      | A festive README                                                                                                                                 | None                            |
| 19                      | A tree of firsts, an Arctic kitchen, privacy and notices                                                                                         | None                            |
| 20                      | A private way to report a problem                                                                                                                | None                            |
| 21                      | The README as a film poster                                                                                                                      | None                            |
| 22                      | New names for the README pictures                                                                                                                | None                            |
| 23                      | Links to the new home, nishthara/anvaya                                                                                                          | None                            |
| 24                      | The spec for circles, timelines, letters, voices and children                                                                                    | None                            |
| 25                      | The backend runs on the build machine                                                                                                            | None                            |
| 26                      | Sarvam Prism judges whether a story is gentle                                                                                                    | Improves 6.3                    |
| 27                      | Circles and profiles                                                                                                                             | 11.1 to 11.6                    |
| 28                      | Events and media                                                                                                                                 | 12.1 to 12.4                    |
| 29                      | Timelines                                                                                                                                        | 13.1 to 13.6                    |
| 30                      | Every Sarvam product connected: Dictate, Document AI, Sarvam Translate and voice cloning. Each has a rehearsal, evals and a real recorded answer | None                            |
| 31                      | Messages and letters, sent and travelling                                                                                                        | 14.1 to 14.5                    |
| 32                      | Letters that are spoken, handwritten or translated                                                                                               | 14.6 to 14.8                    |
| 33                      | Memories                                                                                                                                         | 15.1 to 15.3                    |
| 34                      | A story in someone's voice                                                                                                                       | 16.1 to 16.6                    |
| 35                      | The voice helper, with Voice Agents                                                                                                              | 18.1 to 18.7                    |
| 36                      | Children and the kids' puppet show                                                                                                               | 17.1 to 17.5                    |
| When the accounts exist | Supabase and R2                                                                                                                                  | Rerun against the real services |
| Last                    | Interface                                                                                                                                        | Finishes 3.3, 6.5, 8.1 and 8.2  |

## Carried forward

Known gaps, each owned by a later pull request.

| Gap                                                                                                                                                                   | Closed in                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Sarvam calling back has only been tested with a stand-in, because Sarvam refuses an address that isn't live yet                                                       | The first deployment                                             |
| Cloudflare stops work 30 seconds after an answer is sent. A long story takes longer, so the regular catch-up must do that work                                        | The first deployment                                             |
| Bulbul speaks 11 languages. Someone who reads another one can't have a question read aloud, and is not told why                                                       | Interface                                                        |
| If starting a transcription times out although Sarvam did start it, it can be paid for twice                                                                          | The first deployment, once we see how often                      |
| If the day's money runs out between translating a question and reading it aloud, that one line is translated again                                                    | Interface                                                        |
| Recording has only been tried in desktop Chromium. Phones need the page on a secure address: run `npm run dev:web`, then open `/try-recording/`                       | The first deployment                                             |
| A recording that was uploaded but never sent stays in storage                                                                                                         | Real Supabase, with a storage rule that removes old unsent files |
| Emails are only in English, whatever language the reader chose                                                                                                        | Interface, with the interface's words                            |
| Replies are made ready to read aloud, but the thread doesn't offer that sound yet                                                                                     | Interface                                                        |
| The website's client must ask for `/api`, and needs pages at `/reset-password` and `/sign-in/google`. Printed links already point there                               | Interface                                                        |
| The sign-in cookie hasn't been tried in Safari on `localhost`                                                                                                         | Interface                                                        |
| Prism is less sure about real danger told lightly, where nobody was hurt. The highest of these reached 0.847, and a show needs 0.9. Arjun's preview is the safety net | The wording, with new held-back stories                          |
| The last core member can't leave, because a circle can't be closed yet                                                                                                | Before going live                                                |
| The locks that keep circle limits were tried by hand on a real Postgres server, with changes at the same moment. No committed test does that yet                      | Real Supabase                                                    |
| Cleaning a 50 MB video took 31 to 73 ms of computing here, and a big picture 22 to 56 ms. Cloudflare's free plan may allow only about 10 ms at a time                 | The first deployment, by measuring it there                      |
| Hidden tags are cut from pictures, videos and M4A voices, but not from WebM, Ogg, MP3 or WAV voices, which are kept exactly as recorded                               | Before real families                                             |
| An older-style recording doesn't say its size before it is sent, so one that is too big arrives before it is refused                                                  | Real Supabase and R2                                             |
| Two workers taking the same event has only been tried on PGlite                                                                                                       | PR 29, on a real Postgres                                        |

## How a pull request is built

1. **Red.** Commit failing tests that describe the behaviour. They must fail on an assertion, not on a missing import.
2. **Green.** Add the smallest code that passes.
3. **Tidy.** Improve the code while the tests stay green.
4. **Merge.** With a merge commit, and only when `verify` is green. The red and green commits stay in the history.

[WORKFLOW.md](WORKFLOW.md) says who does what, so building and merging never collide.

## Which tests run when

| When                    | What runs                                                          |
| ----------------------- | ------------------------------------------------------------------ |
| Every pull request      | Format, lint, types, tests affected by the change, all smoke tests |
| Every night, or by hand | Everything, plus the production build                              |
| By hand only            | Tests that call paid services                                      |

A change to a migration, `SPEC.md`, the lockfile or the TypeScript settings reruns every test. Each merged use case adds one smoke test.
