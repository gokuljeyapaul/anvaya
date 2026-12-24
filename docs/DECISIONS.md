# Decisions

Short reasons for choices that would otherwise look odd.

| Decision                                                                    | Why                                                     |
| --------------------------------------------------------------------------- | ------------------------------------------------------- |
| One contract builds both the router and the web client                      | They can't drift apart, and no route can forget a check |
| The session is an HttpOnly cookie                                           | Scripts on the page can't read it                       |
| Changes need a matching `Origin` header                                     | Another website can't act with a visitor's cookie       |
| A private link's token follows `#` in its address, then travels in a header | The token stays out of server logs and referrers        |
| "Not yours" and "doesn't exist" both answer `not_found`                     | The difference would reveal that a story exists         |
| Responses are parsed before they are sent                                   | A field nobody declared can't leak                      |
| Tests use a real Postgres in memory                                         | Constraints are tested, with no account or Docker       |
| The database refuses edits to an original                                   | The promise holds even if the code has a bug            |
| TypeScript stays on 6.0                                                     | typescript-eslint doesn't support 7 yet                 |
