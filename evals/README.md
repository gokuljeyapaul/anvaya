# Evals: are the AI's answers any good?

Tests ask whether our code works. These ask whether a family would be happy with what the AI said. The app's own code asks the questions, so a changed prompt is what gets scored.

**The Tamil, Hindi and Telugu here still need a fluent speaker's check.** An AI wrote them, along with the accepted wordings. Every story is made up.

## Running them

| Command              | What it does                                                                                              | Cost           |
| -------------------- | --------------------------------------------------------------------------------------------------------- | -------------- |
| `npm run evals`      | Scores recorded answers, with no network. Runs on every pull request. Add `-- --all` for every shortfall. | Free           |
| `npm run evals:free` | Asks Ollama's reader and the judge again.                                                                 | Free           |
| `npm run evals:live` | Shows what it would cost to ask Sarvam for what isn't recorded. Add `-- --yes` to spend it.               | Sarvam credits |

Name a job, a story or both to ask less: `npm run evals:live -- captions rasam`. A named case is asked again even if it is recorded. `-- --most-important` asks only the cases in `most-important.ts`. Asking about transcription needs ffmpeg.

After changing a prompt, its recordings are out of date and `npm run evals` fails until the question is asked again.

## Reading the report

- **Sarvam** is what families get, so only its scores can fail a build.
- **Ollama** is a different, free reader. Its scores show that the scoring works. They say nothing about Sarvam.
- **Not recorded yet** means nobody has asked. It is neither a pass nor a failure. "Pass so far" means only some cases are recorded.
- **Not judged yet** or **out of date** means a prompt or an answer changed, and fails the build. `npm run evals:free` fixes the first for nothing.
- **BELOW THE MARK** fails the build, unless the job is in `known-gaps.ts`. Then it still says so, and its score may not drop.

## How each job is scored

| Job             | Scored by                                                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Writing it down | Words missed, added or changed, against the script. Then the names, food and relatives alone.                                                      |
| Captions        | Facts each line must mention, and wrong translations it must not. The judge says whether anything was added or changed.                            |
| Words to keep   | 3 to 5 real words, not everyday ones, with the right meanings. The judge checks only meanings that aren't listed.                                  |
| Next question   | One short question. The judge says whether it is about the story, already answered, or intrusive.                                                  |
| Puppet show     | Kind, mood, scenes that survive the app's own checks, and imagined things marked. "A sad story is never gentle" has its own row, and must be 100%. |
| Reading aloud   | Saaras writes down what Bulbul said. Letters are compared with the text.                                                                           |
| Spelling        | Close to how a family would spell it.                                                                                                              |

The judge is `gemma4:31b`, on Ollama. It answers only yes or no. "Planted mistakes" checks that the scoring and the judge still catch the mistakes we have seen.

## Rules

- Pass marks in `marks.ts` were set before anything was scored. Never lower one, or bend a case, so that a prompt passes.
- Whoever writes a prompt doesn't change an eval. Report a wrong one.
- Only made-up stories go here. No sound is stored, only what was heard in it.

## What they can't tell

- **How a real elder is heard.** The recordings use a clear, made voice with a little hiss.
- **Whether a voice sounds warm.** Reading aloud is scored by Sarvam listening to Sarvam, so a mistake both make is missed.
- **Whether a caption is charming,** or only correct.
- **How often an answer changes.** Each question is asked once.
