# How changes reach main

**Every change reaches `main` through a pull request, however small.** Nobody pushes to `main`. Only the first commit, which created the repository, came before this rule.

Two roles, so that building never waits for merging and the two never touch the same thing.

|       | Builder                          | Publisher                                                |
| ----- | -------------------------------- | -------------------------------------------------------- |
| Owns  | Files, commits and `ready/` tags | Pushes, pull requests and merges                         |
| Never | Pushes or merges                 | Edits files, checks out a branch, commits or moves a tag |

## Building

1. Branch `pr-NN-name` from the last finished branch, not from `main`.
2. Commit red, then green. Run `npm run verify` on the committed result.
3. Tag that commit `ready/pr-NN`. It is now finished: nothing more is added to it.
4. Start the next branch from the tag.

## Publishing

One pull request is open at a time, in number order.

1. Push the tagged commit by its SHA: `git push origin <sha>:refs/heads/pr-NN-name`. No checkout is needed.
2. Open a pull request into `main`, using the template and the real red and green output.
3. When `verify` is green on that exact SHA, merge it with a **merge commit**, passing the SHA so nothing newer can slip in.
4. Move on to the next tag.

## If CI fails

The publisher stops and hands the failure to the builder. The builder:

1. adds a fix commit to that branch and tags it `ready/pr-NN.2`,
2. merges it forward into each later branch, and tags those again.

Nobody rebases, squashes or force-pushes. Later branches already contain the earlier commits, so a merge commit keeps each pull request down to its own changes.
