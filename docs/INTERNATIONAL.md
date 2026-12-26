# Other countries and languages

Country, language and time zone are three different things, and none of them says anything about the others. Somebody in Singapore can read Tamil, and then gets Tamil words with Singapore's numbers.

| What          | Where it lives                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Country**   | Whom to call is in `shared/src/contacts.json`. Nobody can choose a country for it yet, so everybody sees India's, with "Not in India?" and a directory |
| **Language**  | Each profile has one. The words are in each design's `src/copy/`, one file for each language                                                           |
| **Time zone** | Each profile has one, from the city its owner typed. It decides when a day begins and when a letter lands                                              |

**To add a country,** add it to `contacts.json`, with its emergency number, and for each number where it is from. `checked` stays `null` until a person has opened those pages, and then has the day. A new helpline also needs its words in every copy file that has `help`. No screen changes. Never guess where somebody is.

**To add a language,** a fluent speaker writes or checks its words. Until then it shows the English ones about help, and never a machine's. What the page behind a private link says aloud is apart, in `web/src/copy/answer-page/words.json`: with its own `checked`, and nothing is offered before.

## Contact details

`contacts.json` is the only place for them. `npm test` fails when one is written into a screen.

- **Missing:** whom to write to about abuse, and about privacy. Both are `null`, and no screen shows a line or a button for them. The owners decided to add one when Anvaya goes beyond the hackathon, as [GOING_LIVE.md](GOING_LIVE.md) says.
- **Kept elsewhere, because no screen shows them:** our own address, in `api/wrangler.jsonc` and `api/r2-cors.json`. Reporting to the police at cybercrime.gov.in, a question for a lawyer in [SAFETY.md](SAFETY.md). The links in the teaser, README.md, PRIVACY.md and NOTICE.md.

## What else stands in the way

Nothing here is built yet.

- **Dates and numbers:** the order, the names of the months, and other digits.
- **Plurals:** some languages have more than two forms.
- **Right to left:** Urdu, Sindhi and Kashmiri, so the whole page turns around.
- **Names:** which comes first, and what a family calls somebody, such as Appa or Paati.
- **Legal texts:** agreeing, privacy, the age of a child, and whom to tell about abuse differ from country to country.
- **Languages the AI knows:** Sarvam knows Indian languages and English, and `Language` in the contract has only those.
