# Rules for building Anvaya

For every person and agent who changes this repository. Read [SPEC.md](SPEC.md) for what to build, [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) for the order, and [docs/WORKFLOW.md](docs/WORKFLOW.md) for branches and pull requests. [docs/README.md](docs/README.md) lists everything else.

**Building screens?** Read [web/AGENTS.md](web/AGENTS.md) and [docs/FRONTEND.md](docs/FRONTEND.md) as well.

## Two teams, one repository

The backend and the screens are built at the same time, by different people and their agents. Each stays on its own side, so nobody undoes the other's work.

| Side    | Its folders                                    | Asks the other side by                      |
| ------- | ---------------------------------------------- | ------------------------------------------- |
| Backend | `api/`, `db/`, `shared/`, `evals/`, `scripts/` | An issue whose title starts with "Screens:" |
| Screens | `web/`, `docs/design/`                         | An issue whose title starts with "API:"     |

- `tests/` belongs to whoever is changing what the test checks. SPEC.md and `docs/` are shared: change only the lines your work makes untrue.
- Before starting, fetch `main` and look at the open pull requests and issues.
- The contract may gain things at any time. Taking something away, or changing what it means, is agreed with the other side first. [docs/API.md](docs/API.md#the-version) says what counts as that.

## Before you push

Run `npm run verify`. It must pass. `npm run spec:status` shows which spec checks have a real test.

## Style

- TypeScript in strict mode, formatted by Prettier. Don't argue with either: run `npm run format`.
- Plain functions and small modules. No classes where a function will do, and no framework of our own.
- Names say what a thing means to a family: `takeBackLetter`, not `deletePendingMessage`. A yes-or-no value starts with `is`, `has` or `may`.
- Failure that is expected is a value. Throw only for what should never happen.
- Write for people in plain words, in the interface and in comments, commits and documents.

## Rules CI enforces

| Rule                                                                                 | Where it is checked                |
| ------------------------------------------------------------------------------------ | ---------------------------------- |
| Every check in SPEC.md has exactly one behaviour test, and the reverse               | `tests/unit/spec-coverage.test.ts` |
| No test is skipped or run alone. Unbuilt checks are `it.todo`.                       | `eslint.config.js`                 |
| Every request is used by a journey, and refused to somebody who may not              | `tests/journeys/all.test.ts`       |
| Each folder imports only what it may                                                 | `eslint.boundaries.js`             |
| Every route comes from the contract, and passes the origin, privacy and shape checks | `tests/integration/router.test.ts` |
| Tables match SPEC.md, and every table is locked against browsers                     | `tests/integration/schema.test.ts` |
| Strict types, no `any`, no unhandled promise, no `console`                           | `eslint.config.js`                 |
| Files stay under 300 lines, and functions stay simple                                | `eslint.config.js`                 |

Never weaken a rule or a test to get a change through. If a rule is wrong, change it in its own pull request and say why.

## Rules reviewers check

- **Start from the contract.** [docs/DOMAIN.md](docs/DOMAIN.md) comes first: who, what they do, and with which thing. Then a new request begins in `shared/src/contract.ts`. The router, the web client and `docs/openapi.json` follow from it. Run `npm run openapi` afterwards, and commit what it writes.
- **One privacy decision.** Who may do what is decided only in `api/src/access/can.ts`. A handler never makes its own exception.
- **Ask again inside the change.** Somebody may have been taken out since `can()` ran. A change that adds something holds the circle and their place first (`isStillIn`, `isStillCore`, `stillMay`), and only then what is in the circle. In that order two changes never wait for each other.
- **One meaning of "may hear".** Every query that lists turns, or anything made from them, uses `mayHear` from `api/src/access/hearing.ts`.
- **Refuse with `AppError`.** Anything else is reported and shown as `internal`.
- **Say `not_found`, not "forbidden".** Never reveal that someone else's story exists.
- **Never log** names, emails, words, recordings, tokens or links.
- **Store tokens as hashes only.**
- **Values go in SQL parameters,** never in the SQL text.
- **Migrations only move forward.** Never edit one that has been merged.
- **Test behaviour, not wiring.** Use the real router and a real database. Fake only the ports.
- **Names over comments.** Comment only on why.
- **No code for later.** Add it in the pull request that uses it.
- **Never commit** a key or a real family recording.

## Where things go

| You are adding                    | Put it in                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| A request, response or error      | `shared/src/`                                                                                          |
| A rule about who may do something | `api/src/access/`                                                                                      |
| What Anvaya does                  | `api/src/core/<module>/`, exported from its `index.ts`                                                 |
| A call to an outside service      | `api/src/integrations/<service>/`, behind an interface in `ports.ts`                                   |
| A table or column                 | The next numbered file in `db/migrations/`. A new table or sequence lets `anvaya_app` in, as 0033 does |
| A visible word                    | `web/src/copy/`                                                                                        |
| A screen                          | `web/src/screens/<name>/`                                                                              |
