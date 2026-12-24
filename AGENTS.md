# Rules for building Anvaya

For every person and agent who changes this repository. Read [SPEC.md](SPEC.md) for what to build, [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) for the order, and [docs/WORKFLOW.md](docs/WORKFLOW.md) for branches and pull requests.

## Before you push

Run `npm run verify`. It must pass. `npm run spec:status` shows which spec checks have a real test.

## Rules CI enforces

| Rule                                                                                 | Where it is checked                |
| ------------------------------------------------------------------------------------ | ---------------------------------- |
| Every check in SPEC.md has exactly one behaviour test, and the reverse               | `tests/unit/spec-coverage.test.ts` |
| No test is skipped or run alone. Unbuilt checks are `it.todo`.                       | `eslint.config.js`                 |
| Each folder imports only what it may                                                 | `eslint.boundaries.js`             |
| Every route comes from the contract, and passes the origin, privacy and shape checks | `tests/integration/router.test.ts` |
| Tables match SPEC.md, and every table is locked against browsers                     | `tests/integration/schema.test.ts` |
| Strict types, no `any`, no unhandled promise, no `console`                           | `eslint.config.js`                 |
| Files stay under 300 lines, and functions stay simple                                | `eslint.config.js`                 |

Never weaken a rule or a test to get a change through. If a rule is wrong, change it in its own pull request and say why.

## Rules reviewers check

- **Start from the contract.** A new request begins in `shared/src/contract.ts`. The router and web client follow from it.
- **One privacy decision.** Who may do what is decided only in `api/src/access/can.ts`. A handler never makes its own exception.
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

| You are adding                    | Put it in                                                            |
| --------------------------------- | -------------------------------------------------------------------- |
| A request, response or error      | `shared/src/`                                                        |
| A rule about who may do something | `api/src/access/`                                                    |
| What Anvaya does                  | `api/src/core/<module>/`, exported from its `index.ts`               |
| A call to an outside service      | `api/src/integrations/<service>/`, behind an interface in `ports.ts` |
| A table or column                 | The next numbered file in `db/migrations/`                           |
| A visible word                    | `web/src/copy/`                                                      |
