# Decisions

Short reasons for choices that would otherwise look odd.

| Decision                                                                    | Why                                                                                                                                       |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| One contract builds both the router and the web client                      | They can't drift apart, and no route can forget a check                                                                                   |
| The session is an HttpOnly cookie                                           | Scripts on the page can't read it                                                                                                         |
| Changes need a matching `Origin` header                                     | Another website can't act with a visitor's cookie                                                                                         |
| A private link's token follows `#` in its address, then travels in a header | The token stays out of server logs and referrers                                                                                          |
| "Not yours" and "doesn't exist" both answer `not_found`                     | The difference would reveal that a story exists                                                                                           |
| Responses are parsed before they are sent                                   | A field nobody declared can't leak                                                                                                        |
| Tests use a real Postgres in memory                                         | Constraints are tested, with no account or Docker                                                                                         |
| The database refuses edits to an original                                   | The promise holds even if the code has a bug                                                                                              |
| TypeScript stays on 6.0                                                     | typescript-eslint doesn't support 7 yet                                                                                                   |
| Sarvam-105B translates, not Mayura                                          | Tried on the tooth story, line by line Mayura made "tooth" a "toothpick". Sarvam-105B read the whole story and got it right               |
| Each AI job has its own provider setting, and rehearsal is the default      | Providers can be swapped or mocked without changing code, and nothing costs money by accident                                             |
| Real answers are recorded once and played back in tests                     | Adapters are tested against what Sarvam really says, with no network, key or cost                                                         |
| Ollama is only for trying things out                                        | Families agree to Sarvam handling their stories, and to nobody else                                                                       |
| A recording's type is read from its first bytes                             | Told the wrong type, Sarvam heard a whole story as one word and still said it had finished                                                |
| A failed AI call says whether it was charged and whether to try again       | A story is never paid for twice when we can tell, and waits instead of failing when credits run out                                       |
| Between two Indian scripts, a word is spelled in English letters            | Sarvam only spells to and from English. Going through it turned "grandmother" into "beard"                                                |
| The API stays REST                                                          | One contract already gives the server and the client the same types, and a phone app can use it as it is                                  |
| Postgres, not Cloudflare D1                                                 | D1 can't check something and then save based on the answer as one step, which is how an invitation is used only once                      |
| Supabase looks after passwords                                              | Hashing one safely takes more computing than Cloudflare's free plan allows a request, and it isn't something to write ourselves           |
| Media goes to R2, not Supabase                                              | It has ten times the free space, and playing a file costs nothing                                                                         |
| PGlite is only for building and tests                                       | It is real Postgres with no other dependencies, but still before version 1.0                                                              |
| Sarvam Prism judges a story's mood, not Sarvam-105B                         | 105B kept calling the funny tooth story sad. On 19 stories kept back for the test, Prism let no sad one through and missed one gentle one |
| A show needs Prism to be 90% sure                                           | A wrong show can hurt someone. A missing one only costs a treat                                                                           |
| People sign in with a passkey, or an email and password                     | Nothing to remember or type, nothing that can be given to a false website, and it works without sending an email                          |
| A ready-made package checks passkeys, not our own code                      | It is easy to forget one of the many checks. It adds about 90 KB to the compressed Worker                                                 |
| No one can let someone back into their account                              | Whoever could do that could also read what others told them in private                                                                    |
| Each person says for themselves that it is really Appa who joined           | Whoever invited him chose where the link went, so neither a link nor an email proves it to anyone else                                    |
| Appa isn't told that something waits                                        | In a small family that would tell his inviter who wrote to him                                                                            |
| Holding Meera's private link doesn't count as her yes                       | It may have been passed on, and it stops working when he joins                                                                            |
| A passkey's counter is ignored                                              | Passkeys kept on several devices always say 0, so it would only lock out honest people                                                    |
| The API has a version, `/v1`, and nothing in it is taken away or renamed    | A phone app that somebody installed months ago still asks the old way                                                                     |
| An invitation's token is sent in the body, so looking one up is a `POST`    | What is in an address ends up in logs and histories                                                                                       |
| Closing an account is a `POST`, not a `DELETE`                              | It needs a proof, and servers in between may drop the body of a `DELETE`                                                                  |
| We never say when wrong tries are allowed again                             | The time left would tell a guesser when somebody first tried that account                                                                 |
