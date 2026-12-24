# Decisions

Short reasons for choices that would otherwise look odd.

| Decision                                                                    | Why                                                                                                                         |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| One contract builds both the router and the web client                      | They can't drift apart, and no route can forget a check                                                                     |
| The session is an HttpOnly cookie                                           | Scripts on the page can't read it                                                                                           |
| Changes need a matching `Origin` header                                     | Another website can't act with a visitor's cookie                                                                           |
| A private link's token follows `#` in its address, then travels in a header | The token stays out of server logs and referrers                                                                            |
| "Not yours" and "doesn't exist" both answer `not_found`                     | The difference would reveal that a story exists                                                                             |
| Responses are parsed before they are sent                                   | A field nobody declared can't leak                                                                                          |
| Tests use a real Postgres in memory                                         | Constraints are tested, with no account or Docker                                                                           |
| The database refuses edits to an original                                   | The promise holds even if the code has a bug                                                                                |
| TypeScript stays on 6.0                                                     | typescript-eslint doesn't support 7 yet                                                                                     |
| Sarvam-105B translates, not Mayura                                          | Tried on the tooth story, line by line Mayura made "tooth" a "toothpick". Sarvam-105B read the whole story and got it right |
| Each AI job has its own provider setting, and rehearsal is the default      | Providers can be swapped or mocked without changing code, and nothing costs money by accident                               |
| Real answers are recorded once and played back in tests                     | Adapters are tested against what Sarvam really says, with no network, key or cost                                           |
| Ollama is only for trying things out                                        | Families agree to Sarvam handling their stories, and to nobody else                                                         |
| A recording's type is read from its first bytes                             | Told the wrong type, Sarvam heard a whole story as one word and still said it had finished                                  |
| A failed AI call says whether it was charged and whether to try again       | A story is never paid for twice when we can tell, and waits instead of failing when credits run out                         |
| Between two Indian scripts, a word is spelled in English letters            | Sarvam only spells to and from English. Going through it turned "grandmother" into "beard"                                  |
