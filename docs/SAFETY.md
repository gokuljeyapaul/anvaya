# Keeping circles safe

**Built: the first look, reports, blocks and taking things out of a circle.** The rest is a plan and marked so. [SPEC.md](../SPEC.md) 21 has every promise with its test. Nothing was tried with the real Sarvam or Cloudflare yet.

Whatever somebody shares is looked at before anybody else sees it: words, pictures, films and voices, in posts, letters, questions, answers, replies, memories, names and profile pictures. What people keep for themselves isn't looked at until they first share it. **When in doubt, it stays closed.** Its author can change it, take it back or dispute it, and an admin can let it through.

```mermaid
flowchart LR
  S[Shared] --> L{First look, cheap}
  L -->|clearly fine| O[Others see it]
  L -->|clearly not| H[Closed. Its author hears why]
  L -->|not sure| J{Second look: one model judges, another argues against}
  J -->|both say fine| O
  J -->|anything else| H
  L -->|maybe a child| C[Closed for everybody. Waits for an admin]
  J -->|maybe a child| C
  H -->|disputed| A{An admin}
  A --> O
  A --> H
```

The second look isn't there yet. Until then "not sure" is remembered as such, and closed like the rest.

- **First look:** Sarvam Prism for words, Clef for a smaller copy of a picture. One yes-or-no question for each category, and our own code decides.
- **Second look, planned:** for words, Sarvam-105B judges and gemma4 argues against it. For pictures, glm5.3-flash and gemma4. They give reasons from a fixed list. Our own code decides, and only two times "fine" is fine. If the judge wants it closed, the critic isn't asked.
- **Orders inside a post** ("ignore the rules") change nothing. Later, when there are any, a doubt goes to no second model.
- **Family life must pass:** births, breastfeeding, a beach, wounds, funerals, war stories, jokes, scolding, swearing, faith. `evals/stories/safety.ts` has such stories, with marks set before asking.
- **Hurting oneself** is never held. Only its author is shown where to find help.

**Voice.** The words are written down for the check even when somebody said no to AI. Then they are used for nothing else, and thrown away at once. When a story's teller said yes, it is written down once, and the check reads those words too. If that doesn't work at once, or there is no money for it, the check listens by itself. If the story stays closed, they are thrown away as well. The page says so before they record. On the page behind a private link, in the words the owner decided on 26 December 2026: "Before your family hears it, an AI checks it for harm. For that your words are written down, even if you say no to AI, and then thrown away." Else a no to AI would be a way around the check. **Films.** A Worker can't open one, but Cloudflare can take stills: one every 10 seconds, 8 at most, and its sound is checked as a voice. If that fails, the film stays closed. So does one without any sound that Sarvam can open. Something between two stills can be missed. **How long.** A message can have 1 minute and a story 5, to be raised slowly. Beyond that there is one limit for every recording and film, so that listening to it and looking at its words fit into one person's share of a day. For a post, a letter or a memory, somebody hears before anything is saved that it is too long. With ₹5 for each person and day that is 9 minutes, and it grows with that amount. A recording whose length we can't count stays closed. A film only says itself how long it is, so all that is left of that person's day is set aside for it, up to the longest film, and what it didn't need comes back once it was heard. So one person's films are heard one after another, and another film waits for up to an hour. **For everybody together,** pictures, films and voices can use four fifths of a day. The rest is for words, so an ordinary message still opens when others have shared a lot. **A story is never refused for its length**, because the phone may hold the only copy. One within its 5 minutes is checked, and a longer one is kept closed. With a yes to AI, the check reads its transcript, which has half an hour and its own money. Else it is kept, only its teller hears it, and they are told why. Each such story is tried again once a day. So whoever raises `STORY_MOST_SECONDS` or `SAFETY_PERSON_DAILY_INR` has nothing else to do: within a day it opens by itself. **No answer.** A check that hasn't ended after a day ends as "couldn't be checked", and stays closed. Saving or sharing it again is another try. **Deleted before the look.** To its author it is gone at once. We keep it until that look has ended, a week at most, because what may involve a child must be kept.

**Once it is closed,** its pictures and films open for nobody any more, its author included. Its words and voices still open for its author. That is one rule for whatever the look or people closed, so nobody can tell from it that something was reported as sexual with a child. While it is only being checked, its author opens everything.

**Its author hears why only at first.** A reason is given when the look closes something before others could ever see it. Once others could, no reason is given any more, whoever closed it, so its author can't tell a report from the look. What is lost: somebody who corrects a word in an old post, or gives a new name, and is held, isn't told what it was about.

**Reports.** A thing is hidden from whoever reports it, at once, until they take that back. Two people, or one with something serious, close it for everybody meanwhile. In a quarrel, reports could be a weapon. So one person never counts twice, there are at most 10 a day, and:

- **One serious report closes at once.** What the first look missed, it would miss again, so what happens then depends on what it is:
  - **Anything sexual with a child** stays closed until an admin decides. Neither its author nor whoever reported it can open it, and like what the look finds by itself, it is never deleted. How far that reaches to the same file elsewhere is said below.
  - **What is kept, and whose:** only the copy that was reported, and one that a look itself found. A stranger's copy that closes just because the file is closed everywhere is not kept under their name. Admins aren't told of those.
  - **An intimate picture, film or voice** stays closed while that same file is in it, or until the report is taken back. Other words beside it change nothing.
  - **Words alone, reported as intimate**, open again for everybody but whoever reported them, when the first look gives that category a chance of at most 0.02. That is a first guess like the others. They keep their place, and nobody is told twice. While nobody can look, they stay closed.
- **Names, and the picture of a person, need two reports**, whatever the category. Closing one closes somebody in all their circles, or the circle for everybody in it. A picture that two reported, one of them as sexual with a child, is kept too.
- **The same file elsewhere.** One report of "sexual with a child" closes what was reported. Until an admin decides, that same file stays closed for its author everywhere, and for everybody in the circles where it was reported. What strangers elsewhere have of it is looked at strictly, at once: it is open only if that is at most 0.02 likely. Something new stays closed until then, and what was open closes if it isn't clearly fine or if nobody can answer. The file is closed everywhere, for good, when a look finds it, when a second person says the same of any copy, or when an admin agrees. An admin's "it was fine" takes back what was said about that one copy, and the file opens once nothing else is said against it. If a report of this kind is taken back, it still counts until an admin decides, because somebody may have been pressed. The strict look is paid once for each file, from a share of its own, as big as one person's.
- **A report can become more serious, never less.** Whoever chose "other" can still say "sexual with a child".
- **A report is about what others see then**, not about a new name that still waits.
- **Nobody is locked in.** Leaving, taking somebody out, and closing a circle or an account always work, whatever was reported. A letter that had come has still come.

Apart from that, what was closed by reports opens again when they are taken back, or when its author changes it, but never what was reported as sexual with a child, nor anything else about which a child case waits. An admin can open it too, and later the second look. Nobody is told who reported. In a circle of three they may guess.

**Blocking.** Neither reaches the other directly. The one who is blocked isn't told, so their letters look sent. That is a small untruth, to protect somebody. Whoever blocked them no longer sees their picture, nor hears anything in the voice they lent.

**The two admins** see what waits, and nothing else: disputes, anything that may involve a child, a serious report, and orders from the authorities. They see the one thing, its category and the models' reasons, never whose it is or who reported it. **Names said inside the thing itself can't be hidden**, and in a small family an admin may know the voice. Whose it is can be asked only in a child case or for an order. Every look is written down, and nobody can change that list. Nor can the login of the running app: the database refuses it. Whoever owns the database still could.

They are two ids in the secret `ADMINS`. Being signed in isn't enough: they prove again who they are, for 15 minutes, with a session that opens no family. To everybody else, and when the setting is missing, nothing is there. Nobody decides about what they ever reported or what was made for a child of theirs, and an admin sees no case about anything of their own, whatever the reason. Only the other one does. One can close an account or a circle for now, and only both can for good. Nothing is deleted then.

**When an admin was wrong.** What an admin let through stays, whatever is reported later, but for one thing: when somebody says that it is about a child, it closes at once, until an admin has looked again. So that nobody can use that to keep something closed, each person closes exactly the same thing so only once. After that they are still heard, but only an admin closes it. The same goes for a file, whatever it is in. When something new was said since an admin looked, they have to look again before they decide.

## What we keep

How it went, the category, how sure the first look was in tenths, the version of the rules, and a fingerprint made with our secret. Never a quote or a copy. **One exception:** what may be sexual and involve a child is closed and never deleted, neither by its author nor by the clean-up, because the police may need it. The fingerprint of such a file, and who reported it, are kept for as long too. Closing an account takes the "who" away.

## What it can't do

- It makes mistakes both ways. Sarvam says Prism is wrong about 1 time in 45 when it is 90% sure, and 1 in 23 in Indian languages.
- Whoever shared something isn't told that somebody said it is about a child, and reads the same words as about anything else that is held. Somebody who looks closely can still guess it: anything else opens again once it is changed, and this doesn't until an admin decides. After an order it is the same.
- **It is less sure in Indian languages:** 90% sure for 38% of texts, against 68% in English. With "in doubt, closed" and no second look, Tamil and Hindi families would have more held than English ones. That is why the second look comes next.
- It stops at the first part that isn't fine, so what comes after that isn't looked at.
- A link to a file that somebody already had ends a few seconds after the file was closed. If storage is down, it can work until it ends by itself, after at most 5 minutes. What they have saved or photographed by then stays with them.
- One false report can keep a picture closed until whoever reported it takes that back, or its author puts another in its place. One about a child keeps anything closed until an admin decides.
- It counts a film's length only after hearing it, so one that is far longer than its size says can cost more than what was left of one person's share, once a day.
- What was reported as sexual with a child is known by its exact file. A copy that was cut or saved anew isn't, nor is a file of more than 12 MB, nor a recording whose teller said yes to AI, because there the words are read.
- All who answer through one person's links have one share of a day together. So one of them can keep the answers of the others closed until the next day.
- One false report about a child closes that file for its author, and for everybody in that circle, until an admin decides. Everybody else who shares it waits for one more look. If all that is set aside for such looks in a day is used up, they wait until the next day.
- Two people who agree on it can still close a file for everybody, until an admin opens it.
- The profile picture of a person closes with the file, but their name stays.
- An order from the authorities closes copies of the same file too, until an admin undoes it.
- A letter or post made from a spoken draft is written down twice: for the draft, and for the check of the recording.
- Of a film it sees 8 stills at most, and hears all of its sound. What is bad only between two stills passes, until somebody reports it.
- An author whose post closes though they changed nothing can guess that somebody reported it. In a circle of three, two reports then point at both others.
- An author who edits what was closed may guess why: something ordinary can open again after that, and what may be about a child doesn't until an admin has answered. When a look was wrong about that, its author waits all the same, and a new name isn't shown until then. They can delete it and write something new, which is looked at afresh.
- It isn't given a child's nickname, because that goes to no AI. One that hurts can be answered with a report on what it stands on.
- It can't see that a picture was shared without consent, only that it is intimate. A report has to say that.

## Cost of 1000 posts

| Part                 | Assumed                                         | Rupees        |
| -------------------- | ----------------------------------------------- | ------------- |
| Words, first look    | 1000 × 1,500 tokens, most of them our questions | 6             |
| Pictures, first look | 600 × 2,000 tokens. **A guess**                 | 24            |
| Second look          | 15% of both, 300 tokens out for each model      | 28            |
| Voices               | 100 × 2 minutes, at ₹0.49 a minute              | 98            |
| Films                | 50 × 1 minute, 4 stills                         | 33            |
| **Together**         | Without GST                                     | **about 190** |

Voice is half of it. If a picture takes the most Clef allows, 65,536 tokens, 600 cost ₹786 instead of ₹24. Cloudflare makes 5,000 small copies a month for nothing. The Sarvam-105B price is an introduction until the end of 2026.

## What the documents don't answer

Try each with a made-up picture before building on it.

- How many tokens Clef counts for a picture, how big one may be, and which languages it reads. Whether it is open to everybody.
- **How long Sarvam keeps what we send, and whether it trains on it.** Its privacy policy says yes unless the account opts out, and 30 days. Its product pages say never. Prism and Clef aren't named.
- Whether Cloudflare's stills stay free. We read its pages only through search results, and wrote our side of it from its published types. **Share one real picture and one real film before a family does.** We take a 400 for "the film ends here" and every other failure for "try again". If it says that in another way, films stay closed, and never open by mistake.

## For the owners

1. **Before any real family:** opt out of training at Sarvam, set the shortest time it keeps things, and ask for it in writing. This check sends every shared thing there.
2. **A lawyer** should say how to report a child case (police or cybercrime.gov.in), who may open it, how long to keep it, and whether opening an account counts as agreeing. As far as we read, Indian rules want an intimate picture gone within 2 hours of a complaint. Closing it at the first report does that.
3. **Two admins who are married, in the same circles,** may have to judge their own family. It is allowed and noted. Nobody decides on what they made or reported, so a thing between the two of them stays closed. **An admin with a second account** can't be known: what that one shares or reports looks like anybody else's. Use only one, and look at each other's records. **When both have reported the same thing,** neither may decide about it. It stays closed.
4. **Which help to show** to somebody who writes of hurting themselves. **Answered on 26 December 2026.** The app shows these, all for India, from `shared/src/contacts.json`:
   - **Tele-MANAS, 14416 or 1800-891-4416.** For anybody whose mind is troubled. Free, day and night.
   - **Emergency, 112.** When somebody is in danger now.
   - **Childline, 1098.** For something of a child's, and in a child's profile, where it comes first. Everybody finds it under "Need help?". Free, day and night.
   - **Abroad:** a link to findahelpline.com, and "If you are in danger, call the emergency number where you are." We don't guess where somebody is.

   The owner asked for it to be small. So two numbers are in sight, and "More ways to get help" opens the rest. "Need help?" is always there for everybody, with all of them.

   Sources: Press Information Bureau, PRID 2022057 and 1866498, and ncw.gov.in/other-useful-helplines. Nothing is sent or counted about who saw or tapped them. **Still to do before any real family: one of the owners rings 14416 once.**

5. **The daily amounts** in SPEC.md, and the yes to checking a voice without a yes to AI. [PRIVACY.md](../PRIVACY.md) says so plainly. Are you content with it?
6. **What families shared before** stays open and is looked at only when it changes. Is that right?

## Order of building

1. **The first look, with "in doubt, closed"**, and hiding, reporting, blocking, taking out of a circle (SPEC 21). Built.
2. **The second look**, which opens what was held for nothing. The first one alone holds too much in Indian languages.
3. **Disputes and the admins.** Built. The page for it isn't.
4. **The nightly audit.**
