# How changes reach main

**Every change reaches `main` through a pull request, however small.** Nobody pushes to `main`. Only the first commit, which created the repository, came before this rule.

Two teams work here at the same time: one on the backend and one on the screens. [AGENTS.md](../AGENTS.md#two-teams-one-repository) says who owns which folder. Every pull request, from either side:

1. starts from the latest `main`, on a branch named after its side: `api-…` or `web-…`,
2. does one thing, with its tests committed first, and fills in the template,
3. merges only when `verify` is green, with a merge commit. Nobody rebases, squashes or force-pushes a branch that is already open.

If `main` has moved on, merge `main` into your branch and let `verify` run again.

The rest of this page is how the backend team works. The screens team may do it more simply, but the rules above and in AGENTS.md hold for both.

## Who does what on the backend

Each role is a different agent, so nobody marks their own homework. A coordinator briefs them, checks their work, and writes the documents.

| Role        | Owns                             | Never                                                    |
| ----------- | -------------------------------- | -------------------------------------------------------- |
| Test writer | `tests/`                         | Writes a feature, or changes one so a test passes        |
| Builder     | `api/`, `web/`, `shared/`, `db/` | Edits a test or an eval. Reports a wrong one instead     |
| Eval writer | `evals/`                         | Writes prompts, or lowers a pass mark so a prompt passes |
| Publisher   | Pushes, pull requests and merges | Edits files, checks out a branch, commits or moves a tag |

This began with PR 14. In PR 13 the first tests and the feature came from one agent, and a separate test writer then checked them.

## Tests and evals

**Tests** ask whether our code works. They have one right answer. **Evals** ask whether the AI's answers are any good. They score many made-up stories against a pass mark.

Every AI job gets its evals before its feature is built. On a pull request they score recorded answers, which is free. Asking the real service again costs money, so that is only ever done by hand.

## Building

1. Branch `pr-NN-name` from the last finished branch, not from `main`.
2. The test writer commits red. The builder commits green.
3. The coordinator runs `npm run verify` on the committed result.
4. Tag that commit `ready/pr-NN`. It is now finished: nothing more is added to it.
5. Start the next branch from the tag.

## Publishing

The backend has one pull request open at a time, in the order of the plan. The plan's numbers and GitHub's are no longer the same.

1. Push the tagged commit by its SHA: `git push origin <sha>:refs/heads/pr-NN-name`. No checkout is needed.
2. Open a pull request into `main`, using the template and the real red and green output.
3. When `verify` is green on that exact SHA, merge it with a **merge commit**, passing the SHA so nothing newer can slip in.
4. Move on to the next tag.

## If CI fails

The publisher stops and hands the failure to the coordinator, who has the right role fix it:

1. add a fix commit to that branch and tag it `ready/pr-NN.2`,
2. merge it forward into each later branch, and tag those again.

Nobody rebases, squashes or force-pushes. Later branches already contain the earlier commits, so a merge commit keeps each pull request down to its own changes.
