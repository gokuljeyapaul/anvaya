# Other countries and languages

Country, language and time zone are three different things, and none of them says anything about the others. Somebody in Singapore can read Tamil, and then gets Tamil words with Singapore's numbers.

| What          | Where it lives                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Country**   | Whom to call is in `shared/src/contacts.json`. Nobody can choose a country for it yet, so everybody sees India's, with "Not in India?" and a directory |
| **Language**  | Each profile has one, for its stories and for the app. The words are in each design's `src/copy/`: English in `en.ts`, others in `languages/`          |
| **Time zone** | Each profile has one, from the city its owner typed. It decides when a day begins and when a letter lands                                              |

**To add a country,** add it to `contacts.json`, with its emergency number, and for each number where it is from. `checked` stays `null` until a person has opened those pages, and then has the day. A new helpline also needs its words in every copy file that has `help`. No screen changes. Never guess where somebody is.

## The languages of the app

People choose with the globe. English, Tamil, Hindi, Telugu, Kannada and Malayalam can be offered, and only those that have a file are. The grey design offers one only once `byAi.checked` in its file has a day. `UNCHECKED_LANGUAGES=yes` shows the others too, for a film or a test, and never belongs in what people use. **Tamil has a file in the grey design, and nobody has checked it yet.**

**Ordinary words may be translated by AI,** and the app says so until a fluent reader has checked them. It happens once, ahead of time, and never on a visit. The answers are files in the repository, so people can correct them.

**Some words never are.** They stay English until a fluent person has written and checked them, because a wrong word there can hurt somebody:

- help and helplines
- consent, also "May Anvaya write this down?" with its yes and no
- what is checked for harm, and what is held
- privacy, reporting, and what children may do

In `en.ts` they stand inside `byPeople(...)`. The script leaves them out, and the app shows no machine's words in their place. A test also looks for words such as "harm" or "agree" outside of it. It knows only those words, so whoever writes the copy has to think too.

**The page behind a private link waits for people.** Whoever opens it is asked there whether AI may write down their story, and nobody can agree to what they can't read. So it stays English until all of `byPeople` in that language is written and checked. Then add the language to `forLinks` in `en.ts`: a test refuses it before. Inside the app, a language may be there earlier, with those sentences in English.

### Having it translated

```sh
npm run translate-app -- ta-IN            # the words in web/, by two free AIs
npm run translate-app -- ta-IN web-grey   # those of another design
npm run vet-app -- ta-IN --only-doubtful  # Sarvam reads what is in doubt. It costs money
npm run translate-app -- ta-IN --sarvam   # Sarvam translates it. It costs money
```

1. **One free AI translates** (`gemma4:31b` on Ollama's cloud), 30 sentences at once, and only what is new or has changed. The key is `OLLAMA_API_KEY` in `api/.dev.vars`, and the models are `OLLAMA_APP_MODEL` and `OLLAMA_APP_READER`. One run asks at most 40 times, because others share the service.
2. **Our own check** looks at every answer: what is filled in, the numbers, the letters and the length. What is wrong twice stays English, and it says why. That a sentence is _good_ it can't say.
3. **Another free AI reads each pair** (`deepseek-v4.1-flash`), and says what is wrong, why, and what would be better. Then the first one looks at those again.
4. **What a person should look at first** is in `src/copy/reading/ta-IN.json`: under `doubts`, where the two don't agree, and under `changed`, what the first one changed after a doubt. It says yes too easily, so that they agree proves little.
5. **Sarvam can read it last**, each pair once: all of it, or with `--only-doubtful` what is under those two. It changes nothing. What it finds right leaves the list. It says the most it can cost, pays only after a typed "yes" and at most ₹15 in one run.
6. Commit both files. `by` says which kind of AI did what, and when.

None of it runs in CI. Only the public words of the app go to the free ones, never anything that a family said. How we chose the two, and how they compare with others, is in [`evals/app-words`](../evals/app-words/README.md).

**Nothing is paid for twice.** A translation is kept beside its English, and only what is new or has changed is asked for. What another design says already is taken from its file, first from where a person has read it. A single word such as "Open" is taken only from the same place in the other design, because elsewhere it can mean something else. What a design has itself is never replaced. Each pull request says in its summary, on the page of its `checks`, how much is new, how much went, what it would cost at most, and what a reader has to read. `npm run untranslated` says the same at home. It asks nobody, and never turns a check red.

Sarvam's chat model costs less than Sarvam Translate, and that one can't be told what a word is for. "Open" may be a button, or a shop. For about 16,000 characters of English, one language is ₹31 with Sarvam Translate, and at most ₹11 with the chat model. Neither is with tax. The chat model has an introductory price, so look at docs.sarvam.ai first, and change `chat-prices.ts` when it is another one.

### Checking it

For a fluent reader. The file has the English and the translation of each sentence beside each other.

- `byAi`: correct what is wrong in `to`, and take out `"unread": true` wherever you have read a sentence. You can stop and go on whenever you like.
- **The first time,** write the day into `checked` when all of it was read. From then on the language can be offered, and the app no longer says that AI translated it. **The marks have to go with it:** whatever still has `unread` beside a day stays English. If every sentence still has it, the tests and `translate-app` say so.
- **Later,** the day stays. When a machine adds a sentence, only that one has `unread`, and people see it in English until you have read it.
- `byPeople`: write what is `null`. Leave out nothing. Nothing of it is shown before its own `checked` has a day. After that, set it back to `null` yourself if you change something that nobody has read.
- Leave `{name}` and the like as they are. `one` is for exactly 1, and `other` for the rest.

When the English changes, the old translation no longer counts, and that sentence is English until it is translated again.

What the page behind a private link says **aloud** is apart, in `web/src/copy/answer-page/words.json`. There nothing comes from a machine, and nothing is offered before it is checked.

**To add another language,** add its name to `languages.ts`, its letters to `scripts/app-words/check.ts`, and its respectful "you" to `app-words-instructions.ts`. One that is written from right to left has to wait: see below.

## Contact details

`contacts.json` is the only place for them. `npm test` fails when one is written into a screen.

- **Missing:** whom to write to about abuse, and about privacy. Both are `null`, and no screen shows a line or a button for them. The owners decided to add one when Anvaya goes beyond the hackathon, as [GOING_LIVE.md](GOING_LIVE.md) says.
- **Kept elsewhere, because no screen shows them:** our own address, in `api/wrangler.jsonc` and `api/r2-cors.json`. Reporting to the police at cybercrime.gov.in, a question for a lawyer in [SAFETY.md](SAFETY.md). The links in the teaser, README.md, PRIVACY.md and NOTICE.md.

## What else stands in the way

- **Right to left:** Urdu, Sindhi and Kashmiri, so the whole page turns around. `dir` is set already, but no design was tried with it.
- **Other digits** and other calendars. Numbers, plurals, lists and days already follow the language.
- **Names:** which comes first, and what a family calls somebody, such as Appa or Paati. Many languages join an ending to a name, and the app can't. So a sentence has to be built without one.
- **Emails** are English.
- **Legal texts:** agreeing, privacy, the age of a child, and whom to tell about abuse differ from country to country.
- **Languages the AI knows:** Sarvam knows Indian languages and English, and `Language` in the contract has only those.
