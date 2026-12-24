# Build plan

Each pull request builds on the one before it. From PR 3, each delivers one complete use case: database, rules, API and tests. The interface comes last.

| PR  | Delivers                                                                    | Spec checks                    |
| --- | --------------------------------------------------------------------------- | ------------------------------ |
| 1   | Quality gate: lint, types, tests, CI                                        | None                           |
| 2   | Foundation: every interface agreement, and rules that enforce the structure | None                           |
| 3   | Start a circle                                                              | 1.1 to 1.2                     |
| 4   | Ask a question                                                              | 2.1 to 2.2                     |
| 5   | Appa answers                                                                | 3.1 to 3.3                     |
| 6   | Understand the story                                                        | 4.1 to 4.2                     |
| 7   | Listen and keep                                                             | 5.1 to 5.2                     |
| 8   | Reply, join and come back                                                   | 7.1 to 8.5                     |
| 9   | Invite and delete                                                           | 9.1 to 10.2                    |
| 10  | Theatre scenes, data only                                                   | 6.1 to 6.5                     |
| 11  | README: where Anvaya stands, and what the hackathon asks for                | None                           |
| 12  | Every change goes through a pull request                                    | None                           |
| 13  | Real Supabase                                                               | Rerun against the real service |
| 14  | Real Sarvam, moved earlier once there is a key                              | Rerun against the real service |
| 15+ | Interface                                                                   | Finishes 3.3, 6.5, 8.1 and 8.2 |

## Carried forward

Known gaps, each owned by a later pull request.

| Gap                                                                                                                                             | Closed in                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Captions are translated one line per request. A long story could pass Cloudflare's free limit of 50 requests                                    | PR 14, once measured                                     |
| Recording has only been tried in desktop Chromium. Phones need the page on a secure address: run `npm run dev:web`, then open `/try-recording/` | The first deployment                                     |
| A recording that was uploaded but never sent stays in storage                                                                                   | PR 13, with a storage rule that removes old unsent files |
| Emails are only in English, whatever language the reader chose                                                                                  | PR 15+, with the interface's words                       |
| Replies are made ready to read aloud, but the thread doesn't offer that sound yet                                                               | PR 15+                                                   |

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
