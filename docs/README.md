# Where to find what

Every coding agent can start from [AGENTS.md](../AGENTS.md). Most read it by themselves. Claude Code gets there through `CLAUDE.md`. If yours doesn't, point it there.

| You want to know                             | Read                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| The rules for changing anything              | [AGENTS.md](../AGENTS.md), and [web/AGENTS.md](../web/AGENTS.md) for screens |
| What Anvaya does, and every promise it keeps | [SPEC.md](../SPEC.md)                                                        |
| What works today, and what doesn't           | [FEATURES.md](FEATURES.md)                                                   |
| How to build a screen                        | [FRONTEND.md](FRONTEND.md)                                                   |
| How a design is filmed with the real backend | [INTEGRATE_IT.md](INTEGRATE_IT.md)                                           |
| How a model connects a design to the backend | [INTEGRATE_WITH_AI.md](INTEGRATE_WITH_AI.md)                                 |
| Who does what, with which things, and where  | [DOMAIN.md](DOMAIN.md)                                                       |
| What another country or language needs       | [INTERNATIONAL.md](INTERNATIONAL.md)                                         |
| How the API behaves                          | [API.md](API.md)                                                             |
| Every request, for Swagger and other tools   | [openapi.json](openapi.json), made from the contract                         |
| How the parts fit together                   | [ARCHITECTURE.md](ARCHITECTURE.md)                                           |
| Why something looks odd                      | [DECISIONS.md](DECISIONS.md)                                                 |
| How unsafe things are kept out               | [SAFETY.md](SAFETY.md)                                                       |
| Branches, pull requests, and who owns what   | [WORKFLOW.md](WORKFLOW.md)                                                   |
| The order of work, and known gaps            | [BUILD_PLAN.md](BUILD_PLAN.md)                                               |
| How to put it online                         | [GOING_LIVE.md](GOING_LIVE.md)                                               |
| How a new version gets to families           | [RELEASING.md](RELEASING.md)                                                 |
| What we keep about people                    | [PRIVACY.md](../PRIVACY.md)                                                  |

When two of them disagree, the code's contract in `shared/src/contract.ts` is right first, then SPEC.md, then the rest. Fix the one that is wrong in the same pull request.
