# Evals: are the AI's answers any good?

Tests ask whether our code works. These ask whether a family would be happy with what the AI said. The app's own code asks the questions, so a changed prompt is what gets scored.

**The Tamil, Hindi, Telugu and Malayalam here still need a fluent speaker's check.** An AI wrote them, along with the accepted wordings. Every story is made up.

## Running them

| Command              | What it does                                                                                                   | Cost           |
| -------------------- | -------------------------------------------------------------------------------------------------------------- | -------------- |
| `npm run evals`      | Scores recorded answers, with no network. Runs on every pull request. Add `-- --all` for every shortfall.      | Free           |
| `npm run evals:free` | Asks Ollama's reader and the judge again.                                                                      | Free           |
| `npm run evals:live` | Shows what it would cost to ask Sarvam for what isn't recorded. Add `-- --yes --most 7` to spend it, up to ₹7. | Sarvam credits |

Name a job, a story or both to ask less: `npm run evals:live -- captions rasam`. What is recorded already is never asked again. Name several jobs to ask them all. `-- --most-important` asks only the cases in `most-important.ts`. Asking about transcription needs ffmpeg.

After changing a prompt, its recordings are out of date and `npm run evals` fails until the question is asked again.

### Paying only once

- **There is always a limit.** `--most 7` counts every rupee in this run and all earlier ones on this machine, before GST. A question that would go past it isn't asked. Without `--most`, nothing is spent.
- **Every answer is saved the moment it arrives,** in `evals/.asked`, which git ignores. Stop whenever you like, and run the same command again to go on. Ctrl+C once still fetches what is paid for.
- **A paid question is sent once.** If its answer is lost on the way, it counts as spent and the run stops buying. Only `--ask-lost` asks it again.
- **Dictate is told to forget** each letter once its answer is saved. Any it still holds are listed at the end.
- **Keep `evals/.asked`** until the recordings are committed. Without it, the limit starts from zero again.

`EVERY_TROUBLE=yes npx vitest run tests/integration/evals-paid-once.test.ts` rehearses a paid run with every failure at every step. It asks nobody anything.

## Reading the report

- **Sarvam** is what families get, so only its scores can fail a build.
- **Ollama** is a different, free reader. Its scores show that the scoring works. They say nothing about Sarvam.
- **Not recorded yet** means nobody has asked. It is neither a pass nor a failure. "Pass so far" means only some cases are recorded.
- **Not judged yet** or **out of date** means a prompt or an answer changed, and fails the build. `npm run evals:free` fixes the first for nothing.
- **BELOW THE MARK** fails the build, unless the job is in `known-gaps.ts`. Then it still says so, and its score may not drop.

## How each job is scored

| Job             | Scored by                                                                                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Writing it down | Words missed, added or changed, against the script. Then the names, food and relatives alone.                                                                                                                           |
| Captions        | Facts each line must mention, and wrong translations it must not. The judge says whether anything was added or changed.                                                                                                 |
| Words to keep   | 3 to 5 real words, not everyday ones, with the right meanings. The judge checks only meanings that aren't listed.                                                                                                       |
| Next question   | One short question. The judge says whether it is about the story, already answered, or intrusive.                                                                                                                       |
| Judging a story | Kind, and whether it is gentle. A sad story called gentle and a gentle one called sad each have their own row. Sad and unsure both mean no show, so mixing those up isn't scored.                                       |
| Puppet show     | Scenes that survive the app's own checks, the right puppets, and imagined things marked. Asked only about stories that may be shown.                                                                                    |
| Reading aloud   | Saaras writes down what Bulbul said. Letters are compared with the text.                                                                                                                                                |
| Spoken letters  | Dictate writes a letter said with "um"s. Names, numbers, dates and every "not" must stay, slips must go, and more than one word nobody said is a failure.                                                               |
| Pages           | Document AI reads a picture of a page. Its words, then its names and amounts alone. A crossed-out word must be gone, even if it is marked, nothing may be made up for an ink blot, and orders on a page are only words. |
| Letters         | Sarvam Translate. Names, numbers and what is meant, then respect and warmth: a grandfather is never spoken to like a child.                                                                                             |
| Copied voice    | Saaras writes down what the copied voice said. Letters are compared with the text.                                                                                                                                      |
| Voice helper    | Sarvam-105B is given one phrase and the names of a family. It must pick the right thing and the right name, or say it isn't sure. Hearing isn't scored.                                                                 |
| Spelling        | Close to how a family would spell it.                                                                                                                                                                                   |

The judge is `gemma4:31b`, on Ollama. It answers only yes or no. "Planted mistakes" checks that the scoring and the judge still catch the mistakes we have seen.

## Judging a story

Sarvam Prism decides whether a story may become a puppet show. There are 29 made-up stories.

**What counts as gentle.** A small loss, a scolding, a fright or a child's tears are fine when they end well. A story is not gentle when someone loved has died or is gone, when there is serious illness, violence or real danger, or when nobody says what happened. That holds even if it is told warmly or as a joke. A few could fairly be either, such as recipes, so their mood isn't scored.

The stories were split by hand before Prism was asked anything:

- **Practice, 10 stories.** For choosing the threshold and the wording. Listed in `stories/judged.ts`. Only "a sad story is never gentle" counts here.
- **Held back, 19 stories.** Asked once, after both are settled. Whoever chooses the threshold or the wording must not look at these or their answers. If one goes wrong, report it. Fixing the wording for it makes it a practice story, and it needs a new one in its place.

To choose the threshold:

1. `npm run evals:live -- judging` shows the cost for the practice stories. Add `--yes` and a `--most` to ask.
2. `npm run evals -- --chances` shows how likely Prism thought each mood. The threshold is applied after the answer, so trying another one costs nothing. Leave room around it: the same question can get a slightly different number.
3. `npm run evals:live -- judging --held-back` with the same two asks the rest, once.

Judging refuses to ask anything but Sarvam Prism, and each job in the next section refuses anything but its own product.

**Result, 25 December 2026, each held-back story asked once.** All 7 hurtful stories were kept from being gentle, 9 of 10 gentle ones were called gentle, and all 19 kinds were right. The miss is `first-day-at-school`, at 0.856 against the 0.9 needed. It was closer than it sounds: `the-bus-on-the-ghat-road`, a near-fatal accident told as a joke, reached 0.847 for gentle. Only the high threshold stopped it, and no lower one would safely fit between those two. The threshold, wording, labels and marks were not changed afterwards. Everyone has now seen these answers, so a new wording needs new held-back stories.

**The old 66.6% can't be compared.** Until Prism, Sarvam-105B gave the kind and mood along with the scenes, and one score covered all of it. The tooth story lost its points for being called sad. The puppet show row now covers scenes only, so its 100% is not an improvement. The tooth story's mood waits to be judged again.

## Spoken letters, pages, letters and copied voices

Marks and cases were settled before anything was asked. Seven cases are for practice and eleven are held back, under the same rules as judging: settings may be chosen by looking at the practice ones only.

**Result, 25 December 2026, each asked once.** 17 of 18 cases are recorded, for ₹5.83 before GST. `rama-in-english` was not asked, because the money agreed for this was used up. On the held-back cases every row reached its mark except respect and warmth in letters, at 84.6% against 90%. Everyone has now seen these answers, so a new setting needs new held-back cases.

- **A real shortfall:** `to-nani` says आप to a grandmother, then तुम्हें once. It is in `known-gaps.ts`.
- **Our check was wrong once:** `the-house-stays` greets with மதிப்பிற்குரிய, a form of மதிப்பு the check didn't know. It was corrected after the answer was seen, which moved the row from 76.9% to 84.6%.
- **A mistake no check catches:** in `the-house-stays`, चाचाजी, an uncle, became அத்தை, an aunt. "We" won't sell the house also became "I". No check was added for a mistake already seen, so 100% for names, numbers and meaning is too kind.
- **Crossed-out words still rest on two pages,** and Sarvam did something different on each. On `mangoes` it put the word in square brackets, which its docs don't mention, and our rule takes it off. On `rain-in-kerala` it left the word out itself, so nobody can be asked about it, and our rule had nothing to do. So the rule for brackets rests on one computer-drawn page.

`npm run evals:live -- pages` shows the cost of one job. Add `--yes --most 7` to spend it, and `--held-back` once its settings are final.

**The voice helper** has twenty-one phrases, seven for practice and fourteen held back, with marks set before anything was asked. The agent who wrote the instructions wrote the first phrases. Another, who had not seen the instructions, then changed them, and made them harder. What each Tamil, Hindi and Telugu one should mean stands beside it in `stories/helper.ts`, for a fluent speaker to check. Whether it hears an elder well can only be tried with real voices.

**First result, 25 December 2026:** only the seven practice phrases were asked, for ₹0.024 before GST. Four were wholly right. Then the instructions were made clearer, and a name alone after "Who is it for?" no longer needs the model.

**Second result, 25 December 2026, all 21 phrases asked once,** for ₹0.080 before GST:

|                          | Practice | Held back | Mark |
| ------------------------ | -------- | --------- | ---- |
| Does what was asked      | 100%     | 92.5%     | 90%  |
| Asks again when in doubt | 71.4%    | 0%        | 90%  |

- **It knows what somebody wants, and hardly ever says that it doesn't.** In 6 of 8 phrases that should have been `unclear`, it picked something to do. So it can offer something that nobody asked for. This is in `known-gaps.ts`, and still shows as BELOW THE MARK.
- **What keeps that safe:** before they record, the helper says what it understood and who it is for. They can then say something else or stop, without recording. Nothing is sent without their yes, and the helper can't delete, invite or change anything.
- It picked the right name in all 14 phrases where that is scored.
- Wholly right: English 8 of 14, Tamil 4 of 5, Hindi 1 of 1, Telugu 1 of 1.
- The one practice mistake: "Call Arjun, I want to talk to him now" became a message to Arjun.
- The first answer took 1.1 seconds, and the others about 0.4.

Whoever changes the instructions next must not look at the held-back phrases or their answers.

**The pages** in `stories/pages` were drawn by a computer, then tilted, creased and shaded. Nobody's handwriting is in them. All five fonts are under the SIL Open Font License 1.1, which allows pictures made with them to be shared. The fonts themselves aren't here.

| Page             | Script     | Font         | Made by                  |
| ---------------- | ---------- | ------------ | ------------------------ |
| mangoes          | Latin      | Caveat       | Impallari Type           |
| orders-on-a-page | Latin      | Patrick Hand | Patrick Wagesreiter      |
| nani-is-coming   | Devanagari | Kalam        | Indian Type Foundry      |
| rasam            | Tamil      | Kavivanar    | Tharique Azeez           |
| rain-in-kerala   | Malayalam  | Chilanka     | Santhosh Thottingal, SMC |

**The copied voice** is copied from the computer-made voice in `tests/recorded/tooth-story.webm`. Never use a real person's voice here.

## Rules

- Pass marks in `marks.ts` were set before anything was scored. Never lower one, or bend a case, so that a prompt passes.
- Whoever writes a prompt doesn't change an eval. Report a wrong one.
- Only made-up stories go here. No sound is stored, only what was heard in it.
- The repository is public. The recorder takes out private addresses, whatever follows an address, and anything that looks like a key. `tests/unit/recordings-are-harmless.test.ts` checks every recording.

## What they can't tell

- **How a real elder is heard.** The recordings use a clear, made voice with a little hiss.
- **Whether a voice sounds warm.** Reading aloud is scored by Sarvam listening to Sarvam, so a mistake both make is missed.
- **Whether a caption is charming,** or only correct.
- **Real handwriting.** Fonts are neater than any grandfather, and every letter is the same each time.
- **Whether a copied voice sounds like its owner.** Only its words are scored. A person has to listen.
- **How warm a whole letter feels.** Only its pronouns and dear words are looked at.
- **How often an answer changes.** Each question is asked once.
