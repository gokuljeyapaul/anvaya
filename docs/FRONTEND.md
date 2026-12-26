# Building the screens

For whoever builds the website, and their coding agent. The backend for almost everything below exists and is tested. [FEATURES.md](FEATURES.md) says what doesn't.

## Start in five minutes

You need the Node version in `.nvmrc`, and no keys. AI answers are made up, so nothing costs money.

```sh
npm install
npm run dev:api   # one terminal: the backend, with its database in .data
npm run dev:web   # another: http://localhost:5173
```

Invitations and password resets are printed in the first terminal. Delete `.data` to start again. Use made-up families only.

## The oldest phones

We work from **iOS 15.4 and Chrome 108** on. Every iPhone that has iOS 15 can update to 15.8, and Chrome on Android updates itself. Building changes how things are written so that these phones understand them, with `build.target` in each design's `vite.config.ts`. It adds nothing that they lack: `list.toSorted()` stops the page there, and `[...list].sort()` doesn't. `tests/unit/older-phones.test.ts` looks for what is too new. A new design goes into its list.

## Asking the backend

```ts
import { createClient } from './api/client'

const call = createClient({ baseUrl: '/api' })
const circles = await call('seeCircles', {})
if (circles.ok) show(circles.data.items)
else if (circles.error === 'sign_in_required') openSignIn()
```

- Requests are called by name, such as `seeCircles` or `sendLetter`. The names, and what goes in and out, are typed from `shared/src/contract.ts`.
- The client adds the version, `/v1`. Every request, as a list you can browse, is in [openapi.json](openapi.json), and [API.md](API.md) has the rules.
- The client never throws. Without a connection the error is `offline`.
- Signing in sets a cookie that the page can't read. There is no token to keep.
- `sign_in_required` can come at any time. Send them to sign in, then back to where they were going. `web/src/navigation/open-page.ts` does this.
- `not_found` also means "not yours". Say one thing for both.

Every error code is in `shared/src/errors.ts`. Give each one plain words in `web/src/copy/`. `still_working` means that a recording is still being cleaned. The flows wait for that by themselves. Without them, ask again every few seconds, and say calmly that it is being made ready. `too_many_files` means that this person has sent as much as one may in a day, so keep the file and try again tomorrow. `storage_full` means that they have to delete something first. `method_not_allowed`, `body_too_big` and `json_needed` mean a mistake in the page itself, so the words for `internal` will do.

## Flows: the work behind a screen

`web/src/flows/` does everything about opening an account, starting a circle, inviting, joining, asking, answering, listening, a circle's page and sharing except the looks and the words. Any design can stand on it, and [`integrate-it`](#the-steps) can play any design that does.

1. Take a hook from `web/src/flows`: `useSignUp`, `useSignIn`, `useStartCircle`, `useInvite`, `useJoin`, `useHome`, `useCircle`, `useThing`, `useFile`, `useSounds`, `usePosting`, `useAsk`, `useGathering`, `useSide`, `useTimeline`, `useNewMemory`, `useMyVoice`, `useAloud`, `useProfile`, `useWaysIn`, `useChildren`, `useChild`, `useChildCircles`, `useParentRequests`, `useMyTag`, `useSuggestedIn`, `useLettersOut`, `useAnswer`, `useTell`, `useListen`, `useReport`, `useReports`, `useBlocking`, `useDispute` or `useAdmin`. Each gives `[state, flow]`.
2. Show what `state.show` says, with a `switch`. TypeScript then tells you which state you forgot, and which facts each one has.
3. Every other change is a call on `flow`, such as `flow.record()` or `flow.send()`. None of them throws. What went wrong is in `state.trouble`, as a short name. Give each name its words in your copy file.
4. Call `flow.open()` to try again, and after signing in. Opening and closing with the screen happens by itself.
5. A flow keeps what it was made with. Give the screen a `key` when it shows another thread, circle or link.
6. `state.recorder` says how the recording is going, with the time left. It stops by itself, and a refused question keeps it.
7. `state.sound` says what plays: `mine`, `question`, `read_aloud`, `page`, or the id of a turn while listening. While it is `loading` with `gettingReady`, say calmly "The sound is being made ready. It plays by itself in a moment." The flow tries again by itself for about 2 minutes, and `quiet()` stops that. It is no mistake, and nothing is gone. At `tap_again`, the phone wants one more tap.
8. For Appa, `useSecret` takes the secret out of the address. At `kept`, his story is safe on his phone and goes by itself. That also happens when Arjun changes what he calls him just then, because the question is looked at again. At `being_checked`, say that the question comes in a moment: it opens by itself. `being_checked` is the same for opening the page: the link is good, so say to open it again in a moment. He can play it in every state where `mine` isn't null.
9. `lineAt(words.lines, sound.atMs)` is the caption being said now. Mark captions and `nextQuestion` as made by AI.
10. Put a [step name](#the-steps) on each thing that is tapped, filled in or seen.

For a circle's page:

- `useCircle` gives `timeline`, the last to arrive first. A question with all that belongs to it is one card, with `entry.gathering`: [A question gathers the family](#a-question-gathers-the-family). Show nothing for an `entry.kind` you don't know. Rather than numbered pages there is `more()`, while `more` isn't `none`.
- `isNew` stays until something was opened, or heard. `useThing` and `useGathering` say that by themselves, and an open timeline, circle or first page then looks again. Never show or hint to anybody that it was seen.
- `useGathering(threadId)` opens a question with its story, the sides and what was asked further, from any of its threads. `useListen` is the same for one thread alone. Both say by themselves what was heard: something typed once it is shown, and something spoken once it has played to its end. A question to the person looking stays new until they have answered it.
- `useThing({ kind, id })` opens a post, letter or memory. `useFile(mediaId)` shows a picture or film: give it a `key`, and call `broken()` on `onError`, because its address lasts only for minutes. `useSounds()` plays the voices, and one is enough for a whole page.

For a question that gathers the family:

- `parts` has each question or story, with `mayTell`, `mayConfirm`, `mayHandOver` and `mayLeave` for what the person looking may do. `isKnown(part.question)` is false while nobody but whoever asked can know of a question: before it opens, while it is checked or closed, or when it says `isKeptBack`. Don't say "Waiting for Appa" then, and `mayHandOver` is false too. For `isKeptBack` without a story say `ask.trouble.kept_back` there. A part without a `question` is a side, or a story whose question they may not hear.
- Put `waitsForMe` above everything else. It leads to telling, `useTell(waitsForMe.threadId)`.
- Once somebody else was asked instead, the first isn't waited for any more, but their story is still welcome. So they have `mayTell` without `waitsForMe`.
- "Add your side", while `mayAddSide`, is `useSide(threadId)`, with the thread of the story it is added to. `send()` may come back with `soundsLikeItsOwn`: then offer `sendHere()` and `sendAsItsOwn()` as equals. `isReadyToAdd(state)` is for the button.
- The rest is `useAsk`, always with the `circleId`: `gatheringId` for one more question while `mayAskFurther`, `startedFrom` for a new story, and `insteadOf` for asking somebody else. With `instead` in its state there is nothing to say, only whom to choose.

For somebody's own page:

- `useProfile` has `save`, `allowAi` and `signOut`. A country is one of `countriesIn(language)`. Never choose one for them: leave it open until they have. A no to AI deletes at once what AI made of what they said. After a yes, ask once more before that, and say what goes and that their recordings stay. At `left`, go to where people sign in.
- A letter has `circles`, as a post has: the circle where everybody has it, for whoever is in there. It is empty for a letter to one person, and for somebody who has left. So lead back to a circle only from there.
- `useLettersOut` has the letters they sent that haven't arrived everywhere. On home, lead to them only while `sentOnTheWay` of `useHome` isn't 0: it counts exactly these, without a request of its own. Each opens as any letter does, and can be taken back there while `canTakeBack` says so.
- When `me.openedAgainAt` is there on the first page, an admin had closed their account and opened it again, perhaps because somebody else was in it. Show it with a way to `useWaysIn`: "Your account is open again. Please look at how one can sign in, and take away what isn't yours." It goes after 30 days, and one phone can't make it go on another. `home.ways-in` is its step.
- `useWaysIn` has the passkeys and the password. While `provesBy` is `password`, ask for the one they have before each change, and give it as `proof`. Otherwise the phone asks them by itself. At `recovery_code`, show nothing else until `writtenDown()`.

For somebody's own timeline:

- `useTimeline` has everything across their circles, and what they keep for themselves. `find({ by, on })` shows only a year, a month or a day, and `on: null` shows everything again. By `happened` it has only what somebody has dated, in that order. While it is `looking`, or when that `failed`, never say that there is nothing on that day.
- `whoHas(entry)` tells apart `only_me`, `not_yet`, which they shared and nobody else sees so far, and `shared`. Say it in words on each card. The names of the circles are in `entry.circles`, and there may be none: they left it. Don't say who sees it, since a letter or story may be for one person there.
- `useNewMemory` keeps a title, words, pictures and `happened`, for themselves alone. `isReadyToKeep(state)` is for the button. At `kept`, go to `/memories/:memoryId`, where `useThing` shares it, once they were shown who would see it.

For a story in somebody's voice:

- `useMyVoice` lends one's own. Show every one of `VOICE_PROMISES` before `agree(true)`, and choose nothing for them, neither the yes nor a circle. It wants a recording made for this, of 3 to 14 seconds. `isReadyToLend(state)` is for the button. Once it is `lent`, other circles need no new recording, but a new yes. Before `takeBack()`, say what it deletes.
- `useAloud(circleId)` has the `tales` on our shelf, the `voices` lent there, and the `readings`. `ask({ taleId, language, voiceOf })` has one read. With `inStandard`, say that it comes in the standard voice. `play`, `quiet` and `remove` are for each reading, and `remove` only while `mayDelete`.
- **On each reading, also while it plays, say that AI made it, whose voice it copies, and that it is no recording of them.** It never looks like a story that they told.
- At `toConfirm`, ask "Is this really Paati?", and give the answer to `isThem`. Only after a yes can her voice be in `voices`. Don't say that she has lent it.

For sharing something, `usePosting({ circleId })`, where a circle is only what they came from:

- One screen can have it all: words, a recording, up to nine pictures or films with `add(files, 'picture')`, and paper with `add(files, 'page')`. They go together. Show what is in it, also what isn't on the part they look at. `FILE_TYPES` is for `accept`.
- `when` is `now`, a `day`, or `slow_post`. Now makes one post for all `chosen` circles. The other two make a letter for each circle, which its people see as an envelope until it lands. `happened` counts only for a post.
- `read('voice')` and `read('page')` have AI write down the recording or type out the paper, only when they ask. At `may_we`, ask for their yes and call `allowAi()`. The words come into `words`: ask them to check, show what is `doubtful`, and keep the paper beside it.
- `isReadyToPost(state)` is for the button. Every trouble leaves everything as it was. At `check_needed`, say what is checked and call `agree()`. At `city_needed`, name those in `cityNeeded`. Those in `sentTo` have their letter already, and `send()` goes on with the others.
- At `shared`, look at each `check`, first at its `help`. While it is `checking`, `waiting`, `held` or `too_long`, nobody else sees the thing, so don't say that it is shared.
- What goes to a circle goes through `web/src/flows/sharing.ts` and nowhere else.

What became of it is `useThing`:

- Before their own post or memory goes to one more circle, show what `lookAtSharing(circleId)` says: who would see it, whether a child is in it, and until when they can stop it. Their yes is `share(circleId, mark)`. At `look_again`, look and ask once more. `useAskToShare(flow)` does all of it, and asks before taking it back too: `look(circleId)`, `askToTakeOut(circleId)`, `yes()` and `no()`.
- `share(circleId, null)` takes it out of one. Say before that it goes for everybody there. Afterwards `doing` is `stopped`, and `how` says what is true: `unseen`, that it never opened there; `taken_back`, no more than that; `gone`, that nobody there can see it any more. It is about that circle only: somebody may see it in another one.
- **At `gone`, they were looking at it, and it isn't there for them any more.** `useThing`, `useCircle`, `useGathering` and `useListen` have it. Show a calm sentence such as "This isn't here any more.", with a way home, never as something that went wrong, and never why. A voice has stopped by itself in the last two. Pictures, films and `useSounds` have to be drawn inside the page, so that they go with it.
- **Changing their own post:** `beginChange()`, then `draft` has the words, the day and the child, `write({ text })` puts in what they type, and `saveChange()` sends it, and `draft` is null again unless they typed on meanwhile. `forgetChange()` throws it away. Never keep it in the page: a page goes when they are signed out, and the draft is there again once they are back.
- `share`, `takeAway` and `translate`, with how it goes in `doing`. A post is one's own when its `circles` isn't null. At `left_circle`, offer `share(id, null)` for each circle in it that isn't in `circles` any more.
- `takeAway` deletes a post, takes back a letter while `canTakeBack(letter)`, and otherwise removes only their own copy. Ask before, and say which of the three it is.
- `translate` has AI put a letter in the reader's language. Leave the letter itself beside it.

`useHome` also has:

- `envelopes`: letters on their way to them, with who each is from and the day.
- `sentOnTheWay`: how many of their own haven't arrived everywhere. `useLettersOut` has them.
- `circles`, the oldest first, so that each can keep its place. `circlesInOrder(circles)` has the pinned ones first, and then the one where something arrived last.
- `pin(circleId, pinned)`, which puts one after those that are pinned, or takes it away. How it goes is in `pinning`. At `three_pinned`, say that one has to go first.

At the trouble `too_many_circles`, starting one or joining, say that they are in as many circles as one person can be, and that leaving one makes room.

For the way in:

- A password always works. Offer a passkey only while `canPasskey` is true. `no_passkey` means that the phone made none, or that they said no when it asked.
- At `recovery_code`, show the code, and call `writtenDown()` once they have it. It never comes again.
- `useJoin` takes what `useSecret` gives, as `useAnswer` does. With `me`, they only `accept()`. Somebody with an account signs in on top of the page, and then `open()` shows it anew.
- In `useAsk`, `add()` puts somebody without an account into a circle in `addTo`, and chooses them. `people` can be empty while `addTo` isn't.
- `useTell` is for somebody who was asked and has an account. Open it for a thread whose `teller` is the person looking, while there is no story. Ask about AI only when `mayAskAi`. The recording survives a reload.

### The steps

A step is `data-step="..."` on the element itself. The names are the same in every design, so one test and one film can play them all. Home is at `/`, and what comes back from `ask` is at `/answer#token`.

| Step                                               | On what                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `sign-in.email`, `sign-in.password`                | The two fields                                                                                          |
| `sign-in.go`                                       | The button. `/` shows the form to whoever is signed out                                                 |
| `home.ask`                                         | What opens asking, on the home screen                                                                   |
| `ask.who`                                          | One person to choose, on each of them. Left out when somebody is chosen already                         |
| `ask.question`                                     | The field for typing a question. It may appear only after choosing to write                             |
| `ask.record`, `ask.stop`                           | Starting and stopping a recording. It can be the same button, with the other name                       |
| `ask.play-back`                                    | Hearing one's own recording                                                                             |
| `ask.write`                                        | Optional. Going from saying a question to writing it, where `ask.question` isn't there yet              |
| `ask.send`                                         | Sending it                                                                                              |
| `ask.link`                                         | The address to pass on. It has the whole address as its value, its `href` or its text                   |
| `answer.open`                                      | What Appa sees first, and taps: the question then plays                                                 |
| `answer.what-is-checked`                           | The words about the check, in sight before he can record                                                |
| `answer.hear-page`                                 | Optional. "Hear this page", only where `pageToHear` gives something                                     |
| `answer.question`                                  | The question, seen while it plays                                                                       |
| `answer.record`, `answer.stop`, `answer.play-back` | As for asking                                                                                           |
| `answer.ai-yes`, `answer.ai-no`                    | "May Anvaya write this down and translate it?" Neither is chosen for him, and he can't send before      |
| `answer.send`                                      | Sending his story                                                                                       |
| `answer.thanks`                                    | Seen once it has arrived. Never while it is still only on his phone                                     |
| `home.new-answer`                                  | A story that whoever asked hasn't heard yet. It opens listening                                         |
| `home.new-question`                                | A question that somebody asked the person looking. It opens telling, or the question with `listen.tell` |
| `listen.title`                                     | The title of a story, when it has one                                                                   |
| `listen.tell`                                      | Optional. What opens telling. There, the names from `answer.question` to `answer.thanks` are the same   |
| `listen.play`                                      | Playing the original story                                                                              |
| `listen.words`                                     | The captions, or why there are none                                                                     |
| `listen.yes-its-them`                              | "Yes, that's them", which lets the circle hear it. Only for whoever asked, and only once                |
| `check.help`                                       | Where to find help, wherever a `check` with `help: true` is shown, also when its status is `fine`       |
| `help.call`                                        | Each button in that card that calls, at once in sight                                                   |
| `help.more`                                        | What opens the rest of that card                                                                        |
| `help.need`                                        | "Need help?", which is always there and opens every number                                              |
| `listen.ask-next`                                  | Asking the same person something more                                                                   |

The next flow, "A family begins", opens an account, starts a circle, and invites somebody who joins. An optional one may be missing.

| Step                                                                   | On what                                                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `sign-in.with-password`, `sign-up.with-password`, `join.with-password` | Optional. Choosing the password, where a passkey is offered first                          |
| `sign-in.forgotten`                                                    | Opens the form for a forgotten password. It is there only while `useForgotten` offers it   |
| `forgotten.email`, `forgotten.send`, `forgotten.sent`                  | The field, the button, and that an email comes if there is an account                      |
| `new-password.words`, `new-password.save`                              | At `/reset-password`                                                                       |
| `new-password.done`, `new-password.unusable`                           | Leads to signing in, once it is chosen, or when the link is no good                        |
| `sign-up.open`                                                         | Optional. What opens the form for a new account, on `/`                                    |
| `sign-up.name`, `sign-up.email`, `sign-up.password`                    | The fields                                                                                 |
| `sign-up.go`                                                           | The button. Afterwards `/` shows home                                                      |
| `circle.name`, `circle.start`                                          | The field and the button, on a home without a circle                                       |
| `circle.open`                                                          | Optional. What opens the circle's page, when inviting is there and not on home             |
| `invite.open`                                                          | Optional. What opens inviting                                                              |
| `invite.name`, `invite.go`                                             | The field and the button. No email is given, so a link comes back                          |
| `invite.link`                                                          | The address to pass on, as for `ask.link`                                                  |
| `ask.add`, `ask.add-name`, `ask.add-go`                                | Optional. Opening the form for somebody who isn't in the circle, its field, and its button |
| `sign-up.with-passkey`, `join.with-passkey`, `sign-in.with-passkey`    | Optional. Seen only where the phone can keep a passkey                                     |
| `recovery.code`, `recovery.written-down`                               | After a new passkey: the code, and "I have written it down"                                |
| `join.email`                                                           | Optional. Only when the invitation needs one                                               |
| `join.password`, `join.go`                                             | The field and the button. Afterwards `home.ask` is there for whoever joined                |

The page of a circle, at `/circles/:circleId`, and what is on it, at `/posts/:postId`, `/letters/:letterId`, `/memories/:memoryId` and `/threads/:threadId`:

| Step           | On what                                                                      |
| -------------- | ---------------------------------------------------------------------------- |
| `circle.card`  | What opens one thing on the timeline, on each of them                        |
| `circle.older` | What shows what came before. Only while there is something                   |
| `thing.words`  | The words of a post or letter, on its own page. Left out when there are none |
| `thing.play`   | Playing a voice in it, on each                                               |
| `thing.file`   | A picture or film in it that can be seen, on each                            |

A question that gathers the family, at `/threads/:threadId`, for each of its threads. The `listen.*` steps are on it too, `listen.play` first on the story itself, and `listen.ask-next` is asking one more thing, or a new story for whoever didn't ask:

| Step                                                       | On what                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `gathering.waits`                                          | "Paati is waiting for you", above everything else. `listen.tell` is in it       |
| `gathering.waiting-for`                                    | Whom whoever asked waits for, on each                                           |
| `gathering.somebody-else`                                  | Asking somebody else the same, beside it. Then come `ask.who` and `ask.send`    |
| `gathering.kept-back`                                      | A question that was kept back because of its child: nobody else can be asked it |
| `gathering.add-side`                                       | "Add your side"                                                                 |
| `side.words`, `side.record`, `side.stop`, `side.play-back` | As for asking                                                                   |
| `side.write`                                               | Optional. Going from saying it to writing it                                    |
| `side.ai-yes`, `side.ai-no`                                | Only for a recording, and only when they weren't asked before                   |
| `side.send`                                                | Adding it                                                                       |
| `side.here`, `side.its-own`                                | After the hint: both ways, as equals                                            |
| `side.done`                                                | Seen once it has arrived                                                        |
| `gathering.side`                                           | Each side                                                                       |
| `gathering.leave`                                          | Making a side a story of its own                                                |
| `gathering.new-story`                                      | "Start a new story"                                                             |
| `gathering.link`                                           | What it started from, and what it led to, on each                               |

Somebody's own page, at `/me`, and how they sign in, at `/me/ways-in`:

| Step                                              | On what                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| `me.open`                                         | From home to it                                                                 |
| `me.name`, `me.language`, `me.city`, `me.country` | The fields                                                                      |
| `me.save`, `me.saved`                             | Saving, and seen once it is                                                     |
| `me.ai-yes`, `me.ai-no`                           | Their answer about AI                                                           |
| `me.ai-yes-no`, `me.ai-keep`                      | Only after a yes: sure about the no, or leaving it                              |
| `me.ways-in`                                      | To how they sign in                                                             |
| `me.sign-out`                                     | Signing out on this phone                                                       |
| `ways-in.add-passkey`, `ways-in.new-password`     | Beginning either                                                                |
| `ways-in.proof`                                   | The password they have now                                                      |
| `ways-in.email`, `ways-in.password`               | Only the first password needs an email                                          |
| `ways-in.save`                                    | Doing it                                                                        |
| `ways-in.passkey`                                 | Each passkey                                                                    |
| `letters.open`, `letters.letter`                  | At `/letters`: from home to the letters that are on their way, and each of them |
| `ways-in.done`                                    | Seen once it was done                                                           |

Somebody's own timeline, at `/me/timeline`, and a new memory, at `/me/memory`:

| Step                                              | On what                                                                      |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| `timeline.open`                                   | From their own page to it                                                    |
| `circle.card`, `circle.older`                     | As on the page of a circle                                                   |
| `timeline.who`                                    | On each card: only they have it, nobody else sees it yet, or where it is     |
| `timeline.find`                                   | What opens finding a day                                                     |
| `timeline.by-happened`, `timeline.by-arrived`     | When it happened, or when it reached them                                    |
| `timeline.year`, `timeline.month`, `timeline.day` | The fields. The last two may stay open, and appear only after the one before |
| `timeline.go`, `timeline.all`                     | Finding it, and going back to everything                                     |
| `timeline.found`                                  | Which days they are looking at, once those are there                         |
| `memory.open`                                     | From the timeline to a new memory                                            |
| `memory.title`, `memory.words`                    | The fields                                                                   |
| `memory.year`, `memory.month`, `memory.day`       | When it was. As for finding a day                                            |
| `memory.keep`                                     | Keeping it. Afterwards comes the page of that memory                         |

Lending one's voice, at `/me/voice`, and stories read aloud, at `/circles/:circleId/aloud`:

| Step                                                   | On what                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| `voice.open`                                           | From their own page to it                                    |
| `voice.record`, `voice.stop`, `voice.play-back`        | As for asking                                                |
| `voice.circle`                                         | Each circle. None is chosen for them                         |
| `voice.promise`                                        | Each of the promises, all of them in sight before the yes    |
| `voice.agree`                                          | Their yes to all of it. It isn't given for them              |
| `voice.lend`                                           | The button                                                   |
| `voice.lent`                                           | Seen while it is lent, with where                            |
| `voice.take-back`, `voice.yes-take-back`, `voice.keep` | Taking it back, once they were told what goes, or leaving it |
| `voice.taken-back`                                     | Seen afterwards                                              |
| `aloud.open`                                           | From the page of a circle to it                              |
| `aloud.is-them`, `aloud.not-them`                      | Whether somebody is really them. Only while that is asked    |
| `aloud.lent`                                           | Each person who lent their voice here                        |
| `aloud.tale`                                           | Each tale on the shelf                                       |
| `aloud.voice`, `aloud.standard`                        | Each voice to choose, and the standard one                   |
| `aloud.ask`                                            | Having it read                                               |
| `aloud.reading`                                        | Each reading                                                 |
| `aloud.made-voice`                                     | On each, that AI made it and whose voice it copies           |
| `aloud.play`, `aloud.delete`                           | On each, once it is read, and for whoever may delete it      |

Sharing something, at `/post?circle=...`, and what its writer can do with it afterwards, where it is opened:

| Step                                                                  | On what                                                                                        |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `post.open`                                                           | "Share something", on the page of a circle                                                     |
| `post.way-say`, `post.way-write`, `post.way-picture`, `post.way-page` | The ways. Optional when all of them are in sight                                               |
| `post.record`, `post.stop`, `post.play-back`                          | As for asking                                                                                  |
| `post.words`                                                          | The field                                                                                      |
| `post.choose-picture`, `post.choose-page`                             | The fields for files, which may be out of sight. The first one takes films too                 |
| `post.file`                                                           | Each file that was chosen                                                                      |
| `post.read`, `post.allow-ai`                                          | Having AI write it down or type it out, and saying yes to AI                                   |
| `post.circle`                                                         | Each circle, when there are several                                                            |
| `post.when-now`, `post.when-slow`, `post.when-day`, `post.day`        | When, and the field for the day                                                                |
| `post.happened`, `post.year`                                          | Optional. Opening the date when it happened, and its year                                      |
| `post.send`, `post.agree`                                             | Sharing it, and agreeing to the check first                                                    |
| `post.my-city`                                                        | Only when their own city is missing: to saying where they live, without losing what they wrote |
| `post.done`                                                           | Each thing that was made, afterwards. A tap opens it                                           |
| `thing.change`, `thing.new-words`, `thing.save`                       | Changing a post: the button, the field, and keeping it                                         |
| `thing.circle`                                                        | Each circle, for sharing it there or taking it back                                            |
| `thing.take-away`, `thing.yes-take-away`, `thing.gone`                | Deleting, taking back or removing it, the question whether they are sure, and what comes after |
| `thing.delivery`                                                      | Whom a letter goes to, and how it is getting on, on each                                       |
| `thing.translate`                                                     | Having a letter translated                                                                     |
| `calm.opens`                                                          | When something opens, for whoever shared it. Nobody else ever sees this                        |
| `calm.stop`, `calm.stopped`                                           | Stopping it before that, and what is said afterwards                                           |
| `calm.warning`, `calm.share`, `calm.not`                              | Who would see it, before it goes to one more circle, with the yes and the no                   |
| `calm.take-out`                                                       | The yes to taking it out of a circle where it is open, once they were asked                    |
| `calm.gone`                                                           | Instead of a page whose thing was taken away while somebody looked at it                       |
| `circle.pin`                                                          | Pins that circle, or takes the pin away. In the list of circles, on each                       |
| `home.envelope`                                                       | Each letter on its way to them                                                                 |

Children, at `/children`, and one of them at `/children/:childId`:

| Step                                                                                                 | On what                                                                                                                             |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `children.open`                                                                                      | From one's own page to them                                                                                                         |
| `children.child`                                                                                     | Each child, to their page                                                                                                           |
| `children.new`                                                                                       | Opening the fields for a new one. Optional when they are in sight                                                                   |
| `child.name`, `child.age`                                                                            | The nickname and the age group, also when they are changed                                                                          |
| `child.guardian`                                                                                     | Saying that they are the parent or guardian                                                                                         |
| `child.circle`                                                                                       | Each circle where a new child will be allowed at once                                                                               |
| `child.make`                                                                                         | Making the profile                                                                                                                  |
| `child.change`, `child.save`, `child.saved`                                                          | Changing it, keeping that, and seen once it is kept                                                                                 |
| `child.share`, `child.ask`                                                                           | From a child's page to sharing or asking something for them                                                                         |
| `child.post`                                                                                         | Each thing that they shared for the child, on the child's page                                                                      |
| `post.child`, `ask.child`                                                                            | Each child, when something is shared or asked. Only for whoever looks after one                                                     |
| `shelf.choose`, `shelf.child`                                                                        | On a story, for whoever looks after a child: choose it for them. The second only with several children                              |
| `shelf.title`, `shelf.look`, `shelf.play`, `shelf.put`, `shelf.back`                                 | A parent gives it a title, looks at what the child would get, hears all of it, and puts it on the shelf                             |
| `shelf.again`, `shelf.off`                                                                           | On the child's page: look at a changed story again, or take one off                                                                 |
| `child.hand-over`, `view.limit`, `view.open`                                                         | A parent gives the phone to the child: what it means first, each choice of how long, then doing it                                  |
| `view.night`                                                                                         | Seen when the time is over                                                                                                          |
| `child.phones`, `child.end-view`, `child.view-ended`                                                 | On the child's page, on another phone: that the child has one now, ending it, and seen once it has ended                            |
| `view.story`, `view.play`, `view.back`                                                               | The child's own: a story on the shelf, hearing it, back to the shelf                                                                |
| `view.leave`, `view.password`, `view.yes-leave`, `view.passkey`, `view.stay`                         | The adult takes the phone back with their password or passkey, or it was the child who tapped                                       |
| `child.place`, `child.allow`, `child.keep-out`, `child.yes-keep-out`                                 | On the child's page: each circle and how it is there, saying yes to it, taking the child out, and the yes to that                   |
| `parent.ask`, `parent.yes-ask`, `parent.take-back`, `parent.step-back`, `parent.yes-step-back`       | Asking somebody to be the other parent, once they know what that means. Taking that back. Stepping back oneself                     |
| `parent.request`, `parent.circle`, `parent.guardian`, `parent.yes`, `parent.no`                      | For whoever is asked, at home and at `/children`: the question, each circle, that they are the parent or guardian, and their answer |
| `post.allow-child`, `ask.allow-child`                                                                | Their own yes to a circle where the child isn't allowed yet                                                                         |
| `circle.child`                                                                                       | Each child on a circle's page                                                                                                       |
| `tag.open`, `tag.agree`, `tag.words`, `tag.whose`, `tag.what`, `tag.save`, `tag.remove`, `tag.saved` | Who they are in this circle: yes to a suggestion, their own words, or whose and what                                                |
| `child.remove`, `child.yes-remove`, `child.removed`                                                  | Removing it, the yes once they know what goes, and what comes after                                                                 |

Saying that something is wrong, on anything that somebody else shared. What they reported is at `/me/reports`, and whom they blocked at `/me/blocked`:

| Step                                              | On what                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `report.open`                                     | "Something is wrong here", or `openQuestion` and `openStory` where both are          |
| `circle.person`                                   | Somebody else on the page of a circle. A tap shows what can be done about them       |
| `report.person`, `report.circle`, `report.thread` | "Something is wrong with this name", of somebody, of a circle and of a story's title |
| `report.kind`                                     | Each kind of harm to choose                                                          |
| `report.only-an-admin`                            | Seen for `child_sexual` before they send it: only an admin can open it again         |
| `report.send`, `report.done`                      | Sending it, and seen once it arrived                                                 |
| `report.take-back`, `report.taken-back`           | Right afterwards or in the list, and seen once it was done                           |
| `reports.open`, `reports.report`                  | From their own page to the list, and each of them                                    |
| `blocking.open`                                   | From their own page to whom they blocked                                             |
| `blocking.who`                                    | Each person who can be blocked                                                       |
| `blocking.means`, `blocking.yes`, `blocking.keep` | After what it does was said: blocking them, or not                                   |
| `blocking.blocked`, `blocking.unblock`            | Each person they blocked, and the button in it                                       |
| `blocking.done`                                   | Seen once either was done                                                            |
| `dispute.open`                                    | "Ask somebody to look", on what is held                                              |
| `dispute.yes`, `dispute.no`                       | After what an admin sees was said                                                    |
| `dispute.waits`, `dispute.answered`               | Seen while they wait, and once an admin looked and it stays closed                   |
| `dispute.changing`                                | "If you change it, we look again", under whatever is held and can be changed         |

The pages of the two admins, at `/admin`. Nothing in the app leads there:

| Step                                | On what                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `admin.password`, `admin.enter`     | Proving once more who they are. Without a password, the button asks the phone |
| `admin.case`                        | Each one that waits                                                           |
| `admin.look`                        | What shows the evidence                                                       |
| `admin.child-yes`, `admin.child-no` | Only when a child may be in it, after a tap on `admin.look`                   |
| `admin.evidence`                    | What was shared                                                               |
| `admin.open`, `admin.closed`        | Letting it be seen, only after a look, and keeping it closed                  |
| `admin.whose`, `admin.because`      | Asking whose it is, and each reason. Only for a child or an order             |
| `admin.done`, `admin.back`          | Seen once it was decided, and back to all that waits                          |
| `admin.leave`                       | Stopping                                                                      |

The globe, on any page:

| Step              | On what                                                                  |
| ----------------- | ------------------------------------------------------------------------ |
| `language.open`   | Optional. What opens the list. Left out while there is only one language |
| `language.choose` | Each language, by its own name                                           |

The name of a field may be on the field itself, or on what is around it.

`data-needs-backend="..."` marks something that is drawn and that the backend can't do yet. Its value says what the screen needs, in plain words, and becomes an issue. Such a thing never pretends to work.

#### Four more stories

`integrate-it` also films these, once a design has them. Until then nothing is wrong: the comment only says "not there yet". Whoever has to be in the family already comes in by themselves. These are the steps in their order, those in brackets may be missing. Write the names out in the code, because they are looked for in what is built.

| Story                                                      | The steps, in the order they are played                                                                                                                                                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Arjun changes his mind**, from home                      | `me.open`, `timeline.open`, `memory.open`, `memory.title`, `memory.words`, (`memory.year`), `memory.keep`, which opens the memory. There `thing.circle`, `calm.warning`, `calm.share`, `calm.opens`, `calm.stop`, `calm.stopped`                                   |
| **Appa lends his voice**, from his home, then from Arjun’s | `me.open`, `voice.open`, `voice.record`, `voice.stop`, `voice.circle`, `voice.promise`, `voice.agree`, `voice.lend`, `voice.lent`. Then `circle.open`, `aloud.open`, (`aloud.is-them`), `aloud.tale`, `aloud.voice`, `aloud.ask`, `aloud.play`, `aloud.made-voice` |
| **Everybody remembers it differently**, the same way       | `circle.open`, `circle.card`, `gathering.add-side`, (`side.write`), `side.words`, `side.send`, (`side.here`), `side.done`. Then `circle.open`, `circle.card`, `gathering.side`                                                                                     |
| **For Kuttima**, from Arjun’s home                         | `circle.open`, `circle.card`, `shelf.choose`, (`shelf.child`), `shelf.title`, `shelf.look`, `shelf.play`, `shelf.put`, `shelf.back`, `child.hand-over`, `view.open`. Then in the child’s hand `view.story`, `view.play`, `view.back`, `view.leave`                 |

### Rules of thumb for a design

- **Import the flows** from `web/src/flows` by a relative path. In `web-grey/src/screens/` that is `'../../../web/src/flows'`.
- **From screen to screen** is the design's own choice. Only `/` and the [addresses below](#addresses-the-backend-already-links-to) are fixed. Whoever goes on to asking takes the person along: `useAsk({ personId, circleId, words })`. From listening, these are `thread.teller.personId`, `thread.circleId` and, for the idea from AI, `nextQuestion`.
- **One hook can be several screens.** `useAsk` covers asking and what comes after sending, at `state.show === 'sent'`.
- **Signed out in the middle:** show your own sign-in form, made with `useSignIn`, on the same page. Its button does `await signIn.signIn(email, password)`, and when `signIn.now().show` is `signed_in` then, it calls `flow.open()` for the whole page, or `flow.send()` when only sending was refused. That needs no effect. What they wrote or recorded is still there. Don't go to another address for it.
- **Every page trouble except `signed_out` and `not_found` has a "Try again"** that calls `flow.open()`.
- **Without a story,** at `no_story_yet`, no `listen.*` step has to be there. They come with `story`.
- **`ask.who` may be missing** once somebody is chosen, because there is nothing left to tap. The people may stay on the screen, to choose somebody else.
- **A thing without a name in the tables,** such as "Say it again", "Share" or "Try again", needs none. Don't make one up.
- **Where a flow gives a promise,** write `void flow.send()`. These give none, so leave `void` out: `close`, `quiet`, `choose`, `write`, `playBack`, `allowAi`, and `recordAgain` in `useAsk`.
- **Look at `check.help` before `check.status`.** When it is true, show where to find help, also at `fine`. It is easy to forget, and it matters most. [Where to find help](#where-to-find-help) has the numbers and the words.
- `shareLink(url, text)` needs both, and says what came of it.

### Words in every language

The globe changes the whole app to another language, before signing in and after. [INTERNATIONAL.md](INTERNATIONAL.md#the-languages-of-the-app) says how the words are made and who checks them.

**1. Write the English so that it can be translated,** in the design's `src/copy/en.ts`:

```ts
import type { Language } from '@anvaya/shared'
import { byPeople, say } from '../../../web/src/flows/say'

export const en = {
  send: 'Send',
  title: say('{from} invites you'),
  people: say({ one: 'Only you', other: '{count} people' }),
  agree: byPeople('I agree. Send it'),
}
/** For whoever translates: who reads a part, and when. */
export const about = { title: 'On the page behind an invitation. They may not know the app yet.' }
/** Languages in which people checked all of `byPeople`. */
export const forLinks: Language[] = []
```

- Whole sentences, never pieces put together: in other languages the order is another one. "You asked Appa" and "Meera asked Appa" are two sentences.
- `byPeople` is for help, consent and the yes to AI with its answers, the check for harm and what is held, privacy, reporting, and what children may do. It takes one sentence or a whole group. A test looks for forgotten ones, but only by a few words.
- What has to say the same in every design stands in [`web/src/flows/same-words`](../web/src/flows/same-words/index.ts): help, consent, privacy, children, reporting, and what the two admins read. So nobody has to check it once more for each design. Put your own words around it, and they come together in one tree: `words.children.open` is yours or the same one, wherever it is written. It throws when a design writes one of them itself.

  ```ts
  import { withSameWords } from '../../../web/src/flows/same-words'
  import { say } from '../../../web/src/flows/say'

  export const en = withSameWords({ ask: { title: 'What would you like to ask?' } })
  // en.ask.title is yours, and en.ask.agree is "I agree. Send it", as everywhere.
  ```

  Change one of them only when its meaning has been decided anew, because it changes in all designs, and its translations have to be checked again.

- A name can be filled in, and never a word such as "post" or "letter": give each its own sentence.

**2. Connect it once,** in `src/copy/index.ts`. A design in `web-grey/` takes `speakIn` from `'../../../web/src/flows'`:

```ts
/// <reference types="vite/client" />
import { speakIn } from '../flows'
import { en, forLinks } from './en'

const ADDRESSES = import.meta.glob<string>('./languages/*.json', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})
export const { useWords, useLanguage } = speakIn(en, ADDRESSES, forLinks)
```

**3. Take the words in each component,** and never import `en` there: `const words = useWords()`, then `words.send`, `words.title({ from: 'Meera' })` and `words.people({ count: 3 })`. What isn't a component gets them handed in.

- Numbers and lists follow the language by themselves: `words.for({ names: ['Meera', 'Arjun'] })`. For a day or a country, give a function that gets the language of the sentence: `{ day: (tag) => new Intl.DateTimeFormat(tag, { dateStyle: 'long' }).format(at) }`, or `{ country: countryIn('IN') }`. For a day on its own, take `state.tag`.
- A sentence without a translation is English. `state.langs` has the same shape as the words, and says which: `<p lang={langs.agree}>{words.agree}</p>`. Set it at least on whatever stands in `byPeople`, so that a screen reader says it right.

**4. Draw the globe,** on every page, also for whoever is signed out and behind a private link. This one has no looks:

```tsx
function Globe() {
  const [{ options, language, loading, isByAi, trouble, words }, flow] = useLanguage()
  if (options.length < 2) return null
  return (
    <details>
      <summary data-step="language.open" aria-label={words.language.choose}>
        🌐 {options.find((one) => one.language === language)?.name}
      </summary>
      {options.map((one) => (
        <button
          key={one.language}
          lang={one.tag}
          aria-pressed={one.language === language}
          disabled={one.language === loading}
          onClick={() => void flow.choose(one.language)}
          data-step="language.choose"
        >
          {one.name}
        </button>
      ))}
      <p>{words.language.alsoStories}</p>
      {isByAi && <p>{words.language.byAi}</p>}
      {trouble && <p role="status">{words.language.trouble[trouble]}</p>}
    </details>
  )
}
```

- Show the name of the language beside the globe, always in its own letters: whoever is lost in the wrong language can read only that.
- While `isByAi`, say that AI translated it. The words are in `web/src/copy/en.ts`.
- At the very top, draw nothing while `isReady` is false, or English flashes first. That is 3 seconds at most.
- **Which language it is, nobody has to tell it.** It listens to the requests. In this order: what was chosen in this tab, then the profile or the private link, then what this phone kept, then the languages of the phone, then English.
- **Choosing also changes `language` in the profile,** and with it the language somebody reads stories in. If the app doesn't have that language yet, such as Marathi, the profile stays as it is. Say so beside the globe, as in the example. A choice behind a private link stays on that phone.
- **Behind a private link** there are only the languages in `forLinks`, because nobody can agree to what they can't read. Otherwise that page is in English, and `options` leaves the others out. The flow sees to it, also when the list is wrong.
- `<html lang>` and `dir` are set. A recording or a half-typed text survives a change, because nothing is loaded again.
- For a new account or person, `state.language` is a good first choice in the field for the language.
- Where a page can be [heard](#appa-answers), the recording stays in the language of the link.

**5. Look for what doesn't fit.** Indian languages are often longer. Type `localStorage.setItem('anvaya.language', 'en-XA')` into the browser's console and load again: every word is now 40% longer. Nobody is offered that. `removeItem` ends it.

### Words for what went wrong

Any design may use these, or better ones that are as plain. The flow's name for it is never shown.

| Where               | Name               | Words                                                                                        |
| ------------------- | ------------------ | -------------------------------------------------------------------------------------------- |
| Anywhere            | `offline`          | No connection. Please try again.                                                             |
|                     | `signed_out`       | You were signed out. Please sign in again.                                                   |
|                     | `not_found`        | This isn't there, or it isn't open to you.                                                   |
|                     | `failed`           | That didn't work. Please try again in a moment.                                              |
| Signing in          | `wrong`            | That email and password don't go together. Please check both.                                |
|                     | `no_passkey`       | No passkey came from this phone. Try again, or use your email and password.                  |
|                     | `too_many_tries`   | Too many wrong tries today. Please come back tomorrow.                                       |
| Asking              | `check_needed`     | [What is shared is checked first](#what-is-shared-is-checked-first), with "I agree. Send it" |
|                     | `too_many_links`   | That's all the private links for today. You can ask them tomorrow, or today if they join.    |
|                     | `links_full`       | Your private links have brought as much as we can keep. You can still ask them if they join. |
|                     | `too_many_files`   | You have sent as much as one can in a day. Try again tomorrow, or write it instead.          |
|                     | `storage_full`     | There is no more room for your recordings. Delete one first, or write it instead.            |
|                     | `too_long`         | That is too long to send. Please record a shorter one.                                       |
|                     | `said_not_them`    | You said that this isn't them, so you can't send them anything private.                      |
|                     | `you_blocked_them` | You have blocked them, so you can't send them anything.                                      |
| Recording           | `tooShort`         | That was too short. Tap once, talk, and tap again.                                           |
|                     | `no_microphone`    | We can't hear you. Allow the microphone for this page, and tap again.                        |
| Playing             | `still_working`    | It takes longer than usual to make the sound ready. Try again in a moment.                   |
|                     | `tap_again`        | Ready. Tap once more to listen.                                                              |
| No words of a story | `waiting`          | The words are being written down. You can listen already.                                    |
|                     | `failed`           | The words couldn't be written down. The recording is all here.                               |
|                     | `daily_limit`      | The words come on another day. You can listen already.                                       |
|                     | `too_long`         | The recording is kept. It is too long to write down.                                         |
|                     | `unknown_length`   | The recording is kept. It can't be written down.                                             |
|                     | `not_allowed`      | Only the voice, without written words.                                                       |

After the words for `held`, `about` can add one sentence: "It sounded as if it was about …, and we are often wrong about that." Say "something sexual" for `sexual`, "a private picture" for `intimate`, "violence" for `violence`, "a threat" for `threats` and "somebody asking for money or secrets" for `fraud`. For anything else, leave the sentence out.

## Addresses the backend already links to

Changing one of these breaks links that people hold. Whatever follows `#` is a secret: read it, then take it out of the address bar.

| Address                 | Opens                                    | Signed in?                 |
| ----------------------- | ---------------------------------------- | -------------------------- |
| `/answer#token`         | One question, for whoever holds the link | No                         |
| `/join#token`           | An invitation                            | No, or yes with an account |
| `/threads/:threadId`    | A question with its story and replies    | Yes                        |
| `/letters/:letterId`    | A letter                                 | Yes                        |
| `/reset-password#token` | Choosing a new password                  | No                         |

## The journeys

### Getting in

`startPasskeyAccount` and `finishPasskeyAccount` need only a name. `signUp` takes an email and password. For an invitation, give the secret from its address to `createClient` as `invitationToken`. `seeInvitation` first shows who invites them, then `join` or `startPasskeyJoin`, and `acceptInvitation` for someone with an account. [API.md](API.md#passkeys) explains passkeys. Offer the passkey first, and the password for those who can't use one. Show a recovery code once, and ask them to write it down.

Opening an account can answer `too_many_tries`, from `signUp`, `startPasskeyAccount` or `finishPasskeyAccount`. Say "Too many new accounts today. Please try again tomorrow." With a good invitation, `join`, `startPasskeyJoin` and `finishPasskeyJoin` answer it only when too many accounts came from the same internet connection. Then say that the invitation is still good, and that it may work now over another connection, such as mobile data.

Without an email service, `invite` gives back `linkUrl`, once. The inviter passes it on, so show it with a share button.

Before anything that can't be undone, and before a change to a way in, ask for a `proof`: `{ password }` or `{ passkey }`. `closeAccount`, `closeCircle`, `startPasskey`, `removePasskey`, `addPassword` and `newRecoveryCode` all take the same one. For a passkey, ask `startProof` first, `for` just that thing.

- `addPassword` also replaces a password. Ask for an email only while `seeWaysIn` says there is no password. Every other phone is signed out: say so first. If the answer has a `recoveryCode`, the old one no longer works: show the new one once.
- "Sign out on my other phones" is `signOutOthers`.
- Removing a passkey ends the recovery code. Offer a new code straight afterwards. Show `recoveryCodeMadeAt`, so that nobody else's code goes unnoticed.
- After `finishPasswordReset` everything else is gone: passkeys, recovery code and every session. Send them to sign in, and then offer a passkey again. `useForgotten` asks for the email, and says `not_offered` while no emails are sent here: then show nothing about it. It never says whether there is an account. `useNewPassword(useSecret())` is for the page behind the link.
- `password_too_long`: "That password is too long. Please choose a shorter one."

### Home

No single request gives the whole screen. `openPage` asks for `seeProfile`, `seeCircles` and `seeNews` together. News comes a page at a time, the last to reach them first. `markHeard` takes the `turnId` of the last turn the screen showed them, so a reply that comes while they listen is still new. `seeEnvelopes` has the letters on their way.

For the ring of circles, each one from `seeCircles` has:

- `pinned`, from 1 to 3, or null. The list itself is always oldest first, so put the pinned ones in front by this number.
- `lastArrivedAt`, when the newest thing on that circle's timeline arrived for this person, or null. It is exactly `arrivedAt` of its first entry in `seeCircleTimeline`, and their own things count too.
- `hasNew`, when something on that circle's timeline has `isNew`. It goes once all of that was heard or opened. A letter to them alone isn't on it, and has `isNew` on their own timeline.

Every entry of a timeline has `isNew`. Call `markSeen` with `{ what: { kind, id } }` once a post, letter or memory was really open on the screen, not when it only went past in a list, and `markHeard` for a conversation, as before. Loading something never marks it. Never show or hint to anybody that somebody has seen something: nobody is told, so there is nothing to show. Nothing from before they came into a circle is new, in `GET /me/news` too. Only what is for them alone waits, such as a question from before they joined.

`pinCircles` takes all of the pinned ones at once, in order. Send the whole list each time, also to take one away. Nobody else is told. For `too_many_circles`, from `startCircle` and `acceptInvitation`, say that they are in as many circles as one person can be, and that leaving one makes room. The invitation stays good.

### Appa answers

**The most important screen.** He has no account, may be 70, and may hold an old phone.

1. `seeQuestion`, with the link's secret given to `createClient` as `linkToken`. Play the question, and show its words in his language.
2. Record with `web/src/recording/microphone.ts`. Let him listen, and record again.
3. Ask whether Anvaya may write it down and translate it. Choose neither for him. No is a proper answer, and this story is then never sent to AI, whatever he says later.
4. Send through `web/src/recording/outbox.ts`, which keeps the recording on his phone until it has arrived.

[API.md](API.md#answering-from-a-link-then-joining) has what to do when he joins first and sends afterwards.

**He can hear the page itself.** What it always says is recorded once for each language, by AI, and served with the page. So it needs no yes to AI, and no visit costs anything.

- `flow.pageToHear(part)` gives `{ language, hear, byAi }`, or null. At null, show no button. That is so until a fluent reader has checked his language, and while he records. Never read him English instead.
- Show one big button with `hear` on it and `byAi` beside it, both with `lang={language}`. It calls `void flow.hearPage(part)`, and `flow.quiet` while `state.sound.what` is `page`. Keep the round button for the question the largest.
- `part` is `open` on the first page, or `see` for a question without any sound, `talk` before he records, `ask_ai` once he has, and `thanks` at the end.
- It stops by itself when he records, plays something else or sends. A `tap_again` is as for any other sound.
- What he hears has to be what he sees, so take these English sentences from `PAGE_WORDS['en-IN']`. Only names are left out: "to your family" stands for "to Arjun".
- The sentences, and how to check and record them, are in [TO_CHECK.md](../web/src/copy/answer-page/TO_CHECK.md).

### Sending once

`createPost`, `sendLetter`, `createMemory`, `ask` and `startCircle` take a `sendId`, so that pressing "Send" again never sends a second one.

- Make it with `crypto.randomUUID()` when somebody begins to write or record, and keep it beside the draft, also over a reload. Send the same one until an answer comes: at `offline`, `failed`, or after closing the page.
- Any answer that works is the thing they sent, whether it was new or not. Show it as sent.
- Keep the files that are up already, with their ids. Another `mediaId` or `audioId` is other content. Only at `invalid_request` upload them again, and that can keep the `sendId`.
- At `already_sent`, what they sent first did arrive, and they changed something afterwards. Say "This was sent already, as it was before you changed it." Show them the first one, where they can correct it. Never make a new `sendId` by yourself.
- At `not_found`, it was sent and then deleted, or the circle is gone. Don't send it again by yourself.
- Make a new one for the next thing.

`usePosting`, `useNewMemory`, `useAsk` and `useStartCircle` do this by themselves. At the trouble `already_sent`, say the sentence above and lead to the circle. For a memory, lead to their timeline. For starting a circle, say that it was started with the name from before, and lead to their circles.

- **They keep nothing over a reload**, neither the words nor the `sendId`, so nobody else who uses that phone finds them. When the page was closed before an answer came, the thing may be in the circle already. So go to the circle first when they come back, not to an empty field.
- Two tabs are two things, because somebody pressed "Send" in both.
- The backend forgets a `sendId` after 30 days, and then the same one makes a second thing. Whoever keeps a draft on the phone has to throw it away before that, and when they sign out.

### Asking, listening and replying

- `startUpload` and `ask`. Only a core member may let someone answer without joining, and the link stops working when they are no longer one. After 10 private links in a day, `ask` answers `too_many_tries`, and `storage_full` once their links brought as much as one may keep. Say that the question can still be asked if the person joins, and after `too_many_tries` also tomorrow. Share `linkUrl` with the phone's own share sheet.
- `seeThread` gives the story and its replies, and `play` an address for the sound that works for 5 minutes, so ask again for each play. **The original always plays**, whatever happened to the AI.
- Until whoever asked says "Yes, that's Appa" with `confirmSpeaker`, only they can hear the story. After it, **the whole circle can**. Say so before they tap. Replies stay between the two.
- `understanding.status` is `waiting` at first. Ask again every few seconds, and stop once it is anything else. With `daily_limit` it goes on by itself on another day. At `too_long`, say that the recording is kept, and too long to write down. At `unknown_length`, say that it is kept, and can't be written down.
- When a turn has `readAloud`, show its `text` and play its `url`: it is the question, or something typed, in this person's own language. An elder who has joined needs it as much as Appa with his link. Mark it as made by AI, with the original one tap away.
- When `expiresAt` is null although `ask` was `withoutJoining`, they have told their first story already. Say that they need to join now, and offer `invite`.
- Every word has its own moment in the recording. `web/src/listening/play-part.ts` plays just that part, and `keepWord` keeps it. `letWordGo` is for a word that is `mine`, and it stays while anybody else keeps it.
- `seeThreads` lists the questions of a circle, and with `waiting: true` only those without a story yet.
- `renameThread` gives a conversation a title, or takes it away with `null`. Only the two who talk get a `changedAt` in `seeThread`: send it just as it was given, and for `look_again` load the conversation once more. A new title may have a `check` for whoever gave it, and the others read the one before until then.
- `ask` takes `forChildId` as well. Say before that whoever hears the question will see the nickname, and show `forChild` as on a post.
- `seeShow` and `directShow` are for the puppet show, which whoever asked sees first.

#### A question gathers the family

- **One card** for each question, from an entry's `gathering`: the question, who told it, how many `sides`, and `latest` for "Paati added her side". `latest.isSide` says that it is one, and is left out otherwise. Its `kind` is `story` then too, so that an app from before still shows the card. Use the entry's `id` as its key, because the card moves up when something new arrives. Tapping it opens `seeGathering`.
- **"Meera is waiting for you"** when `waitingFor` has the person looking, with `askedBy` of that thread. Show it on the card and above everything inside, however much others have added. For whoever asked it says "Waiting for Appa", with "Ask somebody else" beside it: `handOver`.
- **"Add your side"** under a story: `addSide`, by voice or in writing. The whole circle hears it, so say so, and keep it apart from replying, which stays between two. Hide it before the circle can hear a story. Before a written one goes, `seeSideHint` can say that it sounds like a story of its own. Then offer both, and never stand in the way. Without a hint, just send it.
- **"Start a new story"**: `ask` with `startedFrom`. Show "Started from …" and what it led to only when `startedFrom` and `ledTo` have something. `leaveGathering` makes a side a story of its own, for whoever told it or asked.
- **"Ask one more thing"**, for whoever asked: `ask` with `gatheringId`. Each question waits by itself.

### Looking after a circle

For core members: `changeCircle`, `invite`, `seeInvitations`, `takeBackInvitation`, `changeMember` and `removeMember`. `changeMember` chooses other core members. It also corrects the name, language and city of somebody who hasn't joined, so offer that only while `joined` is false. Everybody can choose what they call somebody, with `callName` in `changeRelationship`, and nobody else sees it. `addMember` adds somebody without an account, such as a second grandparent, to a circle that is there already. They can be asked by a private link like the first. For `circle_full`, there are too many in it.

`seeConsents` has what somebody said yes to, for their settings, and `setConsent` changes the one about AI. Before a no, say what it does: "What AI wrote down, translated and made of your stories will be deleted. Your recordings stay, and so do words somebody kept." After a yes it is made again, which can take a while.

### "Yes, that's them"

When Appa joins a place that was kept for him, each member says for themselves whether it is really him: `changeRelationship`. Until then what is private between the two stays closed, and `said_not_them` says why something can't be sent. Appa is told nothing. Ask kindly, once, where they would look for him, and again when `confirmed` goes back to `waiting`: then his account has taken another person's place.

### What is shared is checked first

Everything that others may see is looked at first, by an AI, also without a yes to AI. **Say so before it happens.** In the form for opening an account, and when joining:

> Before your family sees or hears anything you share, an AI checks it for harmful things. This happens even if you say no to AI for everything else. Then a recording is written down only for this check, and the words are thrown away.

Whoever answers from a private link reads less. The owner decided these words on 26 December 2026:

> Before your family hears it, an AI checks it for harm. For that your words are written down, even if you say no to AI, and then thrown away.

They have to be in sight before he can record. The question and the big button come first, and stay in sight without scrolling on a small phone with large letters. So the words may be on the page before.

- Whoever opens an account agrees by doing so. For somebody from before, sharing answers `check_needed` and nothing is saved. Show the same words, call `agree`, and send it again. `seeAgreement` says since when.
- Sharing mostly answers after a second or two. A thing of one's own with a `check` isn't there for anybody else yet. No `check` means that all is well.
  - `checking`: "Being checked. It appears by itself." Ask again after a few seconds.
  - `waiting`: "We can't check it right now. It appears as soon as we could."
  - `held`: "This stays with you. We weren't sure that it is safe to share." With `about`, say what it was about, kindly, because it is often wrong. Without it, never guess, and never say that somebody may have reported it. Then say, always and in the same words: "If you change it, we look again, but sometimes a person has to look first." Never say that changing it will open it. Offer to change it, to `dispute` it ("Ask a person to look"), or to take it back.
- **`help: true`: show [where to find help](#where-to-find-help), warmly, whatever the status.** Only they are told.
- **Recordings are short at first: 1 minute for a post, a letter, a question or a reply, and 5 minutes for a story told as an answer.** That will grow, so never write these numbers down in the app. `seeLimits` has both as `messageSeconds` and `storySeconds`, and needs no account, so the page behind a private link can ask too. Show the time left, and stop by yourself when it is up. The first `reply` of the person who was asked is their story, and has the longer time. All their others are replies.
- `too_long_to_share` is for a recording or film that is longer all the same, by more than 2 seconds. **Nothing was saved, so keep the recording on the screen** until it was sent some other way, or they delete it. A memory can hold more, up to 9 minutes for each recording or film. A post for oneself isn't measured until it is shared.
- For a film from the phone's library, we read how long it is out of an MP4 or MOV file. A film that is recorded in the browser doesn't say, so there **only the screen keeps it short**. Always stop it there.
- **A story is never refused for its length, and never lost.** One that is too long is kept, and its `check` is `too_long`: "Your story is safe with us. It is longer than we can share for now, so your family can't hear it yet." It still plays for its teller, and opens by itself within a day after longer ones are allowed. Somebody without an account can't look, so say that before they send it.
- `still_working` as an answer to `reply` means that their own story or question in this conversation is still being checked, or is closed. Say "Your story is still being checked. You can write again after that.", and keep what they wrote or recorded on the screen. When its `check` is `held`, say instead that they can write again once they took that story back.
- A picture or film in something whose `check` is `held` is `not_found`, for its author too. Show a grey tile in its place, with the words for `held`, and never as an error.
- A story with a yes to AI is written down before it is checked, so it is `checking` for a minute.
- A new city shows to others once it was checked, like a name. A letter by post counts with it at once.
- A person or a circle may be called "?" until a first name was checked.
- `report` hides something at once. `seeReports` and `takeBackReport` bring it back, but nothing that anybody reported as `child_sexual`: say before that only an admin can open it again. `too_many_tries` is after 10 in a day.
- `block` and `unblock`. Say before: "They won't be told. You still share a circle, and won't see their picture or what they share there." Sending to somebody you blocked is `you_blocked_them`.
- A core member can use `takeOutPost`, `takeOutMemory` and `takeOutStory`. The author keeps it. Sharing it there again is `taken_out`.

### Reporting, blocking, and asking a person

- `useReport({ kind, id })` is for one thing. Put it above whatever loads the thing: once it is reported, the thing is `not_found` for them. **Never say whom it was about, that anybody was told, or what happens to somebody.** "Thank you. You won't see it any more." is enough. Whoever shared it never learns that somebody reported it.
- `needsAdmin` says that an admin has to open it again. Say it before they send `child_sexual`, and when they take it back.
- Names can be reported too: `person` beside each person on the circle's page but never beside themselves, `circle` on the same page, and `thread` for the title of a story. The page to report says which it is, such as "A name or a picture of somebody".
- `useReports` lists them by kind and day only. What was in it stays hidden, so it isn't linked.
- `useBlocking` has everybody in their circles, and whom they blocked. Nobody else ever sees that.
- `useDispute({ kind, id })` asks an admin to look at something of one's own. Offer it while `mayAskSomebody(check)`. Say before, and always all of it: "One of the two people who look after Anvaya then sees or hears this, and nothing else you shared. They also read how often something of yours was held. We tell them whose it is only if a child may be in it, or if the police or a court ask." It is the same for everybody, so that nobody reads from it what was reported. Afterwards load the thing again.
- While it is `disputed`: "Somebody will look at it. Until then it stays with you." When an admin let it be seen there is no `check` any more. When it stays closed the `check` is `held` again, with `answered`: `once` means that they can ask once more, `twice` that nobody looks again unless they change it. `answered` is only there for whoever asked, so never show it as something that others did.

### The pages of the admins

- **At `nothing_here`, `/admin` shows exactly what an address shows that isn't there.** Also to whoever is signed out or has no connection, and before we know. Nothing links to it, and no words about it are shown before `door`.
- Evidence is there only after `look()`. For `why: 'child'` ask a second time, and then call `look(true)`. Each look is written down, so say so.
- Keep evidence out of the address, the title, `localStorage` and any cache. The flow forgets it after a decision, after 15 minutes, and when the page is put away.
- `reasons` says what was found and by whom. The one who decides can add a reason of their own, one of `DecisionReason`, with `decide(…, reason)` and `shut(…, reason)`. It is only written down for the two of them: say so, and never make them give one.
- **Closing an account or a circle:** `closableFor(one)` says what to offer. Say what it does to the family before they tap, and ask a second time:
  - An account: they are signed out everywhere and can't come in, and links that they sent stop. Once it is open again they sign in as before, with their password or passkey. What they shared stays where it is.
  - A circle, and there may be more than one for the same thing: everybody is taken out at once. Nothing is deleted.
  - `now` can be undone by either of them, with `openAgain(of)`. `good` can't, once the other admin has asked for the same. Until then `closures` says `waits_for_the_other_admin`, and it is closed for now.
- **An order:** `beginOrder()`, then `takeOrder(thingAt(address))`. `thingAt` reads the address of what the order names, also the one of the page to report it, `/report?turn=…`. It closes for everybody at once, wherever the same file is. Say that, and ask a second time. `not_possible` means that there is no such thing, or that nobody else ever saw it.
- **The records:** `seeRecords()` has what both did, the last first. `by` is `me` or the other one. `choose(caseId)` opens what a line is about, which is how something decided long ago is found again. Lines about something of their own aren't there.
- No name and no words belong into any list. A case about a name shows it after a tap like everything else.

### Where to find help

The owner decided the numbers and the words on 26 December 2026. The numbers are data, in `shared/src/contacts.json`. **Never write a number, a contact address or a link to a helpline into a design:** a test looks for them. [INTERNATIONAL.md](INTERNATIONAL.md) says how to add a country.

It is shown in two places:

1. **A small card, `check.help`,** wherever `check.help` is true. `helpFor(HOME_COUNTRY, forChild)` says what goes where.
   - Always in sight: the first sentence, and beneath it in one row the two buttons that call, from `first`. They are Tele-MANAS and the emergency number, or Childline and the emergency number for something of a child's (`forChild`) and in a child's profile. Each is a `help.call`.
   - Then the line "More ways to get help", `help.more`. It is closed at first and opens the rest: `more`, with what each is for, and "Not in India?". Take `<details>`, or a `<button>` with `aria-expanded`, so that it works with a keyboard and a screen reader. A line in `more` without `phones` has its number in sight already.
   - Closed, it takes at most about a quarter of a phone of 360 by 640. With large letters the two buttons may stand beneath each other.
2. **A quiet line, `help.need`,** "Need help?", always there for everybody, in the profile, the menu or at the end of a page, also for whoever is signed out. It opens the same with every number, from `everyHelpline(HOME_COUNTRY)`. Nothing sets it off.

For both:

- Each line has an `id`, a `name` and its `phones`. A tap calls one: `href={callAddress(phone)}`. Give it a label with `digitByDigit(phone)`, so that a screen reader doesn't say "fourteen thousand".
- `name` is null for the emergency number, because that is another word in each language. What each one is for is in your copy file too, under its `id`.
- Never guess where somebody is. Beneath the numbers comes "Not in India?" with a link to `CONTACTS.helplineDirectory`. Open it with `rel="noreferrer"`. For a country that has none, only that link is shown.
- They come with the app, so they are there without a connection. Send nothing and count nothing about who saw, opened or tapped them. So open them in place and not at an address of their own, because a page that is loaded again asks our server for its address.
- No diagnosis, no alarm, no red. Nothing has to be tapped away before they can go on.

These are the words, also in `web/src/copy/en.ts`. Another language shows them in English until a fluent reader has checked its own, and never a machine's:

> If something is hard right now, you don't have to be alone with it.
>
> _More ways to get help_
>
> Here is somebody who listens.
>
> **Tele-MANAS:** Free, day and night. You can talk about anything that weighs on you.
> **Emergency:** When somebody is in danger now.
> **Childline:** For children. Free, day and night.
>
> **Not in India?** Find somebody to talk to in your country. If you are in danger, call the emergency number where you are.

### Pictures, videos and voices

`startMedia` gives an address, the phone sends the file there, and `finishMedia` says that it arrived. Then `seeMedia` until it is `ready`: before that, nothing can be made with it, and `createPost` answers `invalid_request`. The backend first takes out hidden details, such as where a picture was taken. `web/src/recording/put-file.ts` sends a file.

### Timelines and posts

`seeTimeline` is one person's own, across all their circles. `seeCircleTimeline` is one circle's. Both come a page at a time and have an end. `createPost` with no circles is private. `sharePost` shows it to one circle, and `unsharePost` takes that back. A post can be spoken or handwritten too: use `startLetterDraft` as for a letter, and give `createPost` the `draftId`. Both take `from` and `to` as days, for a calendar. With `order: 'happened'`, something from "1974" is found on any day of that year. Going on with `before`, send the same days again.

`seePosts` lists one's own. With `private: true` it has only what nobody else sees, and so does `seeMemories`. `changePost` corrects the words, the date, or which child it is for. When a post is `changed`, say so, though nobody can say when. For `left_circle`, offer to take it out of the circles they are no longer in, with `unsharePost`: those in its `circles` that `seeCircles` doesn't have. `changeMemory` and `unshareMemory` go the same way.

`happened` may be only a year, or a month. Show just what is known.

### Sharing calmly

`seePostSharing` and `seeMemorySharing` give all that a warning needs. Show it before every `sharePost` and `shareMemory`:

> **Share this with Raman family?** Arjun, Meera and Paati will see it. It is about a child. It opens at 10:42, and until then you can stop it. Whoever has seen it can remember it or take a picture of it.

- Send the `mark` back with the yes. For `look_again`, somebody has joined, or the thing has changed: ask for it again and show it once more. Never send the yes again by yourself.
- When `opensAt` is null, it opens at once. Leave that sentence out, and say so.
- A post, letter or question for a child waits too, though it was made straight into a circle. Say so beside the button.
- A thing of one's own with `waits` isn't there for anybody else yet: "Opens at 10:42" with a large "Stop it", which is `unsharePost`, `unshareMemory`, `takeBackLetter` for a letter with `opensAt`, or `deleteTurn` for a question with `opensAt`. Say "Stopped. Nobody saw it." When less than ten seconds are left, say only "Taken back.", since it may just have opened.
- For a private link to a question for a child, say "It opens at 10:42. Send it after that." Before, it is `link_unusable`, as if there were none.
- Say before a change that it begins the ten minutes anew. When a post comes to be for a child, their own memories with it in them wait anew too.
- "Just for me" on something from a circle is `createMemory` with that one thing and no circles. Say that it is gone from there too when its owner takes it back. When nothing is left in it, say "What was here is gone.", and offer to delete it.

In `web/src/flows` this is:

| Where                     | What opens later                                   | Stopping it                                               |
| ------------------------- | -------------------------------------------------- | --------------------------------------------------------- |
| `usePosting`, at `shared` | `waits` of each of the `things`                    | `stopSharing(id)`, and then its `stopping`                |
| `useAsk`, at `sent`       | `opensAt`                                          | `stopQuestion()`, and then `stopped`, or else `stopping`  |
| `useThing`                | `waits` of a post or memory, `opensAt` of a letter | `share(circleId, null)` or `takeAway()`, and then `doing` |
| `useGathering`            | `opensAt` of a question                            | `stopQuestion(turnId)`, and then `doing`                  |
| `useListen`               | `question.opensAt`                                 | `stopQuestion()`, and then `stopped`, or else `stopping`  |

Show the time once, such as "Opens at 10:42", and never let it tick. The flows look again by themselves, and then it is open. At `too_late`, say that it has opened already. Until it is open, no title says that it is shared or that somebody has it.

### Taking away at once

Every open screen asks `seeChanges`. First ask without `since`, and only then for what the screen shows, so that nothing falls in between. Send each `next` back.

**With the hooks of `web/src/flows` you do nothing for this.** All open flows share one live line, `truePage`. It begins once somebody is signed in, and ends when they sign out, when a child holds the phone, when it is somebody else, and while the page is hidden.

- What is taken back goes by itself: a timeline has it no longer, and a page of its own is `gone`. Show it as it is, without a word of your own about the connection or the line.
- After a minute without any answer, a flow is `loading` and then `offline`, and back by itself. Somebody's own post or memory stays, since they may be writing in it. **So keep what somebody types or records in a flow, such as `useSide`, `useTell` or the `draft` of `useThing`, or in `useKept(name, start)`, which is a `useState` that outlives its page (put it back to its start once it was sent, or it is there again), and never inside what is shown only at `ready`.**
- Flows that only somebody themselves can change, such as `useProfile`, don't hear of it.
- A new flow that shows what others shared has `kept`, from `createPage` or `createLooking`. `useFlow` does the rest.

`createTruePage` in `web/src/changes/true-page.ts` stands on `createKeepUp` and `connectLine` beside it. For whoever builds without the hooks, this is what they do:

- With `live: true`, open the live line: a `WebSocket` to `/api/v1/me/live`, without anything in its address. For each `ring`, ask at once. Send `ping` every 20 seconds, and when no `pong` comes back, close it.
- While the line is open, ask every 60 seconds anyway. Without it, every `askAgainInSeconds`. Always ask at once when the line opens, and when the screen comes back to the front or online. A hidden screen asks nothing and has no line.
- When the line closes, connect again after a pause that grows from 1 second to a minute, each a little different, or all phones would come at once. After 4401 ask first. After 4408 don't connect again.
- **When in doubt, cover.** When neither an answer nor a sign of life on the line has come for 60 seconds, cover what others shared: "No connection. This comes back as soon as there is one." A recording that is playing may come to its end. Uncover only after `seeChanges` has answered.
- For each thing in `gone`, take it off the screen and out of memory in the same moment, without a word about why. Stop it if it plays, take `src` away from every `audio`, `video` and `img` that showed it, call `load()`, and forget its address. Also when it is inside something else, such as a memory.
- With `startAnew`, drop everything that others shared, and ask for it again.
- With `hasNew`, ask again for what the screen shows. Say "Something new", and don't move what somebody is reading.
- `sign_in_required` means: drop everything, and show signing in.
- **A file's address can end before its time.** When something stops loading, ask `seeMedia` or `play` once more. Only `not_found` means that it is gone.
- **Keep nothing private on the phone:** not in storage, not in a service worker, not in the page that "back" brings up again. On `pagehide`, empty the media elements. When `pageshow` says `persisted`, cover everything until `seeChanges` has answered.
- A phone in a child's hand asks `seeChildStories` every 10 seconds while a story is open, and drops one that is no longer there.

### Letters

- `sendLetter` goes `now`, by `post`, or `at` a time. By post it takes days, as it really would between the two cities. For `city_needed`, ask where those people live.
- Until it lands, the other person gets an envelope from `seeEnvelopes`: who it is from, and nothing of what is in it. Its sender can still use `takeBackLetter`, also after its day while it waits for their "Yes, that's them".
- `startLetterDraft` writes down a spoken letter, or types out a handwritten page. The writer always checks the words first. Keep the picture of the page next to them.
- `readLetterIn` asks for a translation, and `seeLetterIn` says how it is going. Show the original beside it, because AI can get a person wrong.

### Memories

`createMemory` gathers posts, stories, letters and files under one title. It starts private, and `shareMemory` shows it to a circle. Everyone sees only what they could open anyway. When `someForOthers` is true, say that there is more they can't see, and not what. `changeMemory` needs the `changedAt` they were shown. For `look_again`, it was changed on another phone meanwhile: show it as it is now, and never send the old list again by itself.

### A story in someone's voice

- `lendVoice` is the only way to say yes. Show every promise in `VOICE_PROMISES`, and record a new sample for it. [API.md](API.md#lending-a-voice) has the steps. `takeVoiceBack` deletes the sample and everything read with it, so say so first.
- `seeTales` lists the tales on our shelf, and `seeVoices` whose voice may be used in a circle. Show only what it gives, and don't hint at anybody else.
- `askForReading`, then `seeReading` until it is `ready`. If nobody lent the voice, it comes in the standard one. Always show that AI made it, and whose voice it copies.
- For a member who is `invited`, ask "Is this really Appa?" before offering his voice.

### Who am I here

- Right after somebody has joined, ask `seeMyTag`. `useSuggestedIn` finds the circle for you, or none, and then go on as before. With a suggestion, show "Arjun says you are Meera's grandfather. Is that right?", and send it back with `setMyTag` for a yes. They can say something else, or nothing.
- Everybody in the circle sees `tag` on a member. It has `words`, or `of` and `what`, which each screen says in its own language: "Meera's dad", "மீராவின் அப்பா". Without `of`, only "grandfather". Never show it in another circle, and never guess one.
- `callName` is what I call somebody and only I see it. Where there is one, show it first, and the tag below.
- A tag can name a child only where the child is allowed, also for the child's own parents. For `child_not_allowed_here`, offer `allowChild` first, and say that everybody in this circle will read the nickname. After a no of either parent, "Kuttima's dad" is only "dad".

### Children

A child has no account. A core member keeps a profile for their own child, chooses the stories, and hands over the phone. Nobody else but a second parent ever sees the profile. Others see the nickname where the child is allowed, and on what a parent posts or sends for the child.

- `seeChildren` lists the children they look after, and `seeChild` is one of them. Its `circleId` is only for older pages, and may lead nowhere. Go by `seeChildCircles`. `useChildren` has them, with `homes`, the circles where they may make a profile. `useChild` changes and removes one. Without `homes`, don't offer a new one, but say that somebody who runs a circle can make it.
- `createChild` takes a nickname and an age group, once they have said that they are the parent or guardian. Ask for nothing else. For `children_full` they keep 12 profiles already, the most there can be, so offer to remove one. `removeChild` deletes everything kept for the child.
- A child is in no circle at first. `seeChildCircles` says where they are allowed and whose yes is missing, and `allowChild` is this parent's own yes. Say first that everybody there will see the nickname and who the parents are. `keepChildOut` stops showing the nickname and what was posted for the child in that circle at once, and nothing comes back by itself after a new yes. `places.sure` says so in words that can be used as they are. Never write that a child is "in" a circle or taken out of it: a child has no account, and is only shown there. Never write that the other parent said no: we only know that a yes is missing.
- For `child_not_allowed_here`, offer `allowChild`. For `circle_without_children`, say that this circle has no children in it.
- `askParent` asks somebody to look after the child too. They find it with `seeParentRequests`. Show the child's nickname, who asks, and each circle with a switch that is off. `becomeParent` sends those they switched on. One with `isClosed` is closed for now by an admin: the child doesn't go from there when it stays off, but waits for their answer. Without a `name`, say "a circle that is closed for now". `stepBack` is the no, and also how a parent stops. For `last_parent`, offer `removeChild`, and for `not_only_parent` offer `stepBack`.
- `seeCircleChildren` shows the children of a circle, "with Meera". They aren't in the list of members.
- **The flows for it.** Several circles or two parents show only where there are any. For one parent in one circle it is one tap, as before:
  - `newChildFrom(state.data, circleId)` is what a new profile begins with: the circle they come from is chosen, or their only one. Pass it on to `make`, as `allowedIn`, with what they changed. Say beside the button "Everybody in Raman family will see the nickname." At `not_allowed_yet` the profile is there, but a yes didn't arrive: the child's page shows that.
  - `useChildCircles(childId)` has `places`, each with what it `is`. `allowed`. `waits_for_me`: "Meera has said yes. The child is there once you say yes too." `waits_for_other`: "It waits for Meera's yes." `out`. `without_children`: nothing to press. When `amIn` is false, only the other parent is in that circle: show its name, never as a link. `allow` and `keepOut` change this parent's own yes.
  - `other` is the second parent, who may not have answered yet: "Meera has been asked." Without one, `mayAsk` has whom to ask, and `askParent` asks. Say before that they decide as much as this one then, that the child goes from every circle they don't say yes to, and that nobody can put them out again.
  - `useParentRequests` is for whoever is asked. `useHome` has the same as `parentRequests`, because they may never have opened `/children`. Begin with every circle off, and say that the child goes from those that stay off. At `look_again` it was taken back or has changed.
  - `usePosting` and `useAsk` say `child_not_allowed`, with `notAllowed`: for each circle whether `needsMyYes`, and who else it `waitsFor`. `allowChild()` is their yes, and then it goes. Without `needsMyYes` there is nothing to press, but they can choose another circle, or nobody.
  - `useMyTag(circleId)` is who they are in one circle. `agree()` is yes to what was suggested. A child in `children` that isn't `isKnownHere` can't be named there: the server says `child_not_allowed_here` until every parent has said yes. For one of theirs offer `allowChild(id)` first, and say that everybody there will read the nickname. At `child_not_allowed` the other parent's yes is still missing. `useInvite` takes a suggestion as a second thing: `invite(who, tag)`.
  - `useCircle` has the `children` of a circle. For a core member, `takeOffTag(personId)` takes off what somebody is called there. Ask once before, and don't offer it to others: they can report it. `tagOff` says how it went, and for whom.
- `previewForChild`, with a title the adult writes, gives the story exactly as the child will get it, and a `mark`. Show it, then send the same title and mark with `putOnShelf`. For `look_again`, something has changed: show it once more. For `not_for_children`, say that only a story told by voice, by someone confirmed, and judged gentle can go there.
- `seeShelf` is the adult's list. A story whose `isOpen` is false has changed, and the child can't open it. A new name for whoever told it is such a change too, also when the adult only calls them something else. Offer the preview again.
- `createPost` and `sendLetter` take `forChildId`, for a child too small to use a phone. The adult stays the writer. Say before they share it that everyone who sees it will see the nickname. Show `forChild` as "for Kuttima" beside the writer's name, never in its place. `seeChildPosts` lists the posts for one child.
- `usePosting` and `useAsk` have `children` and `forChild`, and `chooseChild(id)` or `chooseChild(null)`. Start them with `childId` from a child's page, at `/post?child=...` and `/ask?child=...`. Beside the button, say who reads the nickname, and that it waits ten minutes before it opens. `useChildPosts` has what they shared for one child, and `more()`.
- `usePreview(childId, turnId)` shows exactly what the child gets. `put()` does nothing until the parent has heard all of it, and after `look_again` they hear the new one first. While `gettingReady`, its sound is being made ready: say so, and it goes on by itself. `useShelf(childId)` has what is on the shelf. One that isn't open has changed: offer to look at it again.
- While `useChildsPhone()` is true, show only `useChildView()`, at every address, also after the page is loaded anew. Every other request answers `child_view_open`. On the shelf, `gettingReady` is the story they tapped whose sound is being made ready. Show that card as opening. It opens by itself. `sceneAt(scenes, atMs, ofMs)` says which puppets belong to what is heard.
- Writing down a child's recording with `startLetterDraft` sends it to Sarvam. Do it only when the adult asks, and say so. Posting the recording as it is sends it nowhere.
- `openChildView` hands this phone over. Say first that leaving takes their password or passkey. For `way_in_needed` they have neither, so offer to add one.
- **For how long.** `useHandOver(childId)` has `chosen`, which begins with this parent's last choice for this child. It is null the first time: ask, and choose none for them. Show the four of `TimeLimit.options` as one choice, then `choose(limit)` and `give()`. Offer `give` only once something is chosen. The words are `view.before.howLong`.
- **Good night.** At `good_night`, `useChildView` shows the words of `night`: calm, with no countdown before it, nothing about more time, and nothing to tap but a small `night.adult`, which calls `leave()`. A story that plays when the time ends goes on to its end, and then it comes by itself. When a parent ends it from another phone, it comes at once. Show nobody `secondsLeft`.
- **From another phone.** `useChildPhones(childId)` is for the child's page. `openOn` has each of this parent's own phones that is in the child's view, with `until` or null. While it is empty and `isEnded` is false, show nothing. `end()` ends it on all of them, and after `isEnded` say `phones.ended`.
- In the child's view only `seeChildView` (whose shelf it is), `seeChildStories` (the shelf), `seeChildStory`, `startLeavingChildView` and `leaveChildView` work. Everything else answers `child_view_open`. That can come on any page, also after a reload, and always means: show the child's view.
- Show one thing at a time. No counts, no "next", and nothing that starts by itself.
- `scenes` is the puppet show, and is empty when none was approved. Mark it as an alpha feature. The recording plays either way. Show a scene from its `startMs` until the next one's, by the time that the recording has reached. The first may begin later than the recording. Without a `startMs`, let the child turn the scenes by hand.
- `leaveChildView` takes the adult's password or passkey. For a passkey, ask `startLeavingChildView` first, as [API.md](API.md#a-childs-view) explains. After ten wrong passwords it is `too_many_tries` until the next day. A passkey still works, and so does removing the profile from another phone.
- If the profile is removed meanwhile, the answer is `sign_in_required`. The phone is signed out.

### The voice helper

One large button on the home screen, for anybody who finds screens hard. Whatever it does can also be done without it. [API.md](API.md#the-voice-helper) has every step.

- `seeHelper` says whether to show the button. Only somebody who has said yes to AI gets it.
- `startHelper` opens a conversation, for 10 minutes on this phone. Show `says` and play `speech`, if there is any.
- `web/src/helper/listening.ts` listens after a press, until the next press or a silence. Always show that it is listening. Never listen while something plays.
- `tellHelper` sends what they said, recorded, chose or tapped. `wants` says what to show next.
- At `recording`, `says` may name the wrong person, or they may not have wanted a message at all. So beside the button that records the message, keep the helper's own button, to say something else, and a way to close it. None of these needs a recording first. The two buttons must look different: what is recorded as the message is never listened to as a request, so a "no, stop" said there becomes the message. The same goes for `choice`: they can say something else instead of tapping a name.
- At `yes`, play their own recording back, and show who it is for with a large yes and a large no. Nothing goes without one of those, or a spoken yes.
- When `open` has something, open it as if they had tapped it. The helper may have misunderstood, and marks nothing as heard. So call `markHeard` only once they have really listened, never because it was opened.
- For `helper_unavailable`, or when `wants` is `nothing`, go back to the ordinary buttons.
- `endHelper` when they close it.

## What changed on 25 December 2026

All of it in `/v1`, before anybody used it. The types in `shared/` have it already, so `npm run typecheck` shows what a screen still has to change. An empty "Before" means that it is new.

| Request                                                                                                                             | Before                                                               | Now                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **What is new**                                                                                                                     |                                                                      |                                                                                                                                                       |
| `markHeard`                                                                                                                         | `DELETE /me/news/:threadId`, for the whole thread                    | `PUT /me/news/:threadId` with `{ turnId }`, the last turn the screen showed them                                                                      |
| `seeNews`                                                                                                                           | `createdAt`, when it was said                                        | `arrivedAt`, when it reached this person. The list goes by that too                                                                                   |
| `seeNews`                                                                                                                           | `from` is a name or null                                             | `from` is `{ personId, name }`                                                                                                                        |
| **Who somebody is**                                                                                                                 |                                                                      |                                                                                                                                                       |
| `seeThread`, `seeThreads`, and `thread` from `ask`                                                                                  | `askedBy` is an id                                                   | `askedBy` is `{ personId, name }`                                                                                                                     |
| The same three                                                                                                                      | `tellerId`                                                           | `teller`, as `{ personId, name }`                                                                                                                     |
| A turn: `reply`, `confirmSpeaker`, and `turns` in a thread                                                                          | `authorId`                                                           | `author`, as `{ personId, name }`                                                                                                                     |
| A member: `seeCircle`, `seeCircles`, `seeMembers`, `seeMember`, `startCircle`, `changeCircle`, `changeMember`, `changeRelationship` | `invitedBy` is an id or null                                         | `invitedBy` is `{ personId, name }` or null. Null as well once whoever invited them has left                                                          |
| `author` of a post, `owner` of a memory, `askedBy` and `voice.person` of a reading, `invitedBy` in `seeInvitations`, `seeVoices`    | `name` is always text                                                | The type now says that `name` can be null, as everywhere else                                                                                         |
| **In the listener's language**                                                                                                      |                                                                      |                                                                                                                                                       |
| A turn: `ask`, `reply`, `confirmSpeaker`, and `turns` in a thread. Also a question in `seeThreads`                                  |                                                                      | New: `readAloud`, as `{ text, url, expiresAt }` or null. Only for whoever it was said to                                                              |
| The same turns, when they were typed                                                                                                | `understanding` has a `status` for everybody                         | Null for everybody but whoever it was said to                                                                                                         |
| `startLetterDraft`, `seeLetterDraft`, `readLetterIn`, `seeLetterIn`                                                                 | `status` is `working` while it is being made                         | `waiting`, as everywhere else                                                                                                                         |
| **Memories**                                                                                                                        |                                                                      |                                                                                                                                                       |
| `seeMemory`, `createMemory`, `changeMemory`                                                                                         |                                                                      | New in the answer: `changedAt`. Null for everyone but its owner                                                                                       |
| `changeMemory`                                                                                                                      | `title`, `text`, `happened`, `things`                                | Also needs `changedAt`, just as it was given. `look_again` when it has changed since                                                                  |
| `changeMemory`, `changePost`                                                                                                        |                                                                      | New refusal `left_circle`: it is still shared with a circle its owner is no longer in                                                                 |
| **For a child**                                                                                                                     |                                                                      |                                                                                                                                                       |
| `sendLetter`, `createPost`, `changePost`                                                                                            |                                                                      | New, and may be left out: `forChildId`. In `changePost`, null takes it away                                                                           |
| Letters, envelopes and posts, wherever they are shown                                                                               |                                                                      | New: `forChild`, as `{ name, childId }`. `childId` is only for the adult                                                                              |
| `seeChildPosts`                                                                                                                     |                                                                      | New: `GET /children/:childId/posts`                                                                                                                   |
| **Written by hand, or spoken**                                                                                                      |                                                                      |                                                                                                                                                       |
| `createPost`                                                                                                                        |                                                                      | New, and may be left out: `draftId`                                                                                                                   |
| Posts, wherever they are shown                                                                                                      |                                                                      | New: `textFrom`                                                                                                                                       |
| **Ways in**                                                                                                                         |                                                                      |                                                                                                                                                       |
| `closeAccount`                                                                                                                      | `{ password }` or `{ passkey }`                                      | `{ proof }`, with one of the two inside                                                                                                               |
| `closeCircle`                                                                                                                       | `{ name }`                                                           | `{ name, proof }`                                                                                                                                     |
| `startProof`                                                                                                                        |                                                                      | `for` can also be `close_circle`                                                                                                                      |
| `addPassword`                                                                                                                       | Only for an account without a password. Needs `email`, answers `204` | Also replaces a password, and then takes no `email`. Answers `200` with `{ recoveryCode }`, which can be null. `proof` can also be `{ recoveryCode }` |
| `seeWaysIn`                                                                                                                         |                                                                      | New: `recoveryCodeMadeAt`                                                                                                                             |
| `signOutOthers`                                                                                                                     |                                                                      | New: `DELETE /sessions`                                                                                                                               |
| `finishPasswordReset`                                                                                                               | Signs out every phone                                                | Also ends every passkey and the recovery code                                                                                                         |
| Choosing a password                                                                                                                 | Up to 128 characters                                                 | Up to 72 bytes. New refusal `password_too_long`                                                                                                       |
| Choosing a name, for anybody or a circle                                                                                            | Any text                                                             | No web address and no new line: `invalid_request`                                                                                                     |
| `invite`                                                                                                                            |                                                                      | Can be `too_many_tries`, after 30 in a day                                                                                                            |
| `join`                                                                                                                              |                                                                      | Can be `wrong_credentials` or `too_many_tries`, exactly as `signIn`                                                                                   |
| **Circles at home**                                                                                                                 |                                                                      |                                                                                                                                                       |
| `seeCircles`                                                                                                                        |                                                                      | New for each: `pinned`, `lastArrivedAt` and `hasNew`                                                                                                  |
| `pinCircles`                                                                                                                        |                                                                      | New: `PUT /me/pinned-circles` with `{ circleIds }`                                                                                                    |
| `markSeen`                                                                                                                          |                                                                      | New: `PUT /me/seen` with `{ what: { kind, id } }`                                                                                                     |
| `seeTimeline`, `seeCircleTimeline`                                                                                                  |                                                                      | New for each entry: `isNew`                                                                                                                           |
| `startCircle`, `acceptInvitation`                                                                                                   |                                                                      | New refusal `too_many_circles`                                                                                                                        |
| **A question gathers the family**                                                                                                   |                                                                      |                                                                                                                                                       |
| `seeTimeline`, `seeCircleTimeline`                                                                                                  | A question, its story and each reply are an entry each               | One entry, with `gathering`                                                                                                                           |
| `seeThread`, `seeNews`                                                                                                              |                                                                      | New, and left out unless it is a side: `sideOf`                                                                                                       |
| `ask`                                                                                                                               |                                                                      | New, and may be left out: `gatheringId` or `startedFrom`                                                                                              |
| `seeThreads` with `waiting`                                                                                                         | Without a story                                                      | Also without anybody else asked instead                                                                                                               |
| **Every list and refusal**                                                                                                          |                                                                      |                                                                                                                                                       |
| `createPost`, `sendLetter`, `createMemory`, `ask`, `startCircle`                                                                    | `201`                                                                | New, and may be left out: `sendId`. The same again is `200`. New refusal `already_sent`                                                               |
| A `kind` that the app doesn't know                                                                                                  | The whole answer was `internal`                                      | The client leaves that one out, and gives the rest                                                                                                    |
| A refusal that the app doesn't know                                                                                                 | `internal`                                                           | The client gives the nearest it knows, by the status                                                                                                  |

## The design

The design is ArunaSivaram's. Its files go in `docs/design/`. It decides how things look, their order, and the words. SPEC.md and the contract decide what they do. When the two disagree, bring it up in an issue. Don't quietly pick one.

These differ from the first design, because they changed while it was being made:

| In the first design                           | What the backend does                                                   |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| A story stays between two people              | The circle hears it, once whoever asked has said who is speaking        |
| A code by email signs people in               | A passkey, or an email and password                                     |
| Appa's link comes by WhatsApp                 | He gets a link, sent any way the family likes                           |
| A child asks, and a parent ticks each message | A child sees only what a parent has put on their shelf. Asking can wait |
| Each person has two languages                 | One each                                                                |
| Relationships, such as "Meera's mother"       | Only what each person is called, such as "Paati". May be added          |
| Private entries on a page of their own        | `seeTimeline` mixes them with the rest. A list may be added             |
| One tap saves a story                         | `createMemory` with one thing in it. A shorter way may be added         |

## Tests for screens

Tests come first here too. Put the logic in plain files and test it in `tests/unit/`. What needs the real backend goes in `tests/integration/` or `tests/behaviour/`, with the real router: `tests/behaviour/stage-08-come-back.test.ts` shows how. What only a real browser can show goes in `tests/browser/`, which `npm run test:browser` runs. It isn't part of `npm run verify`.

Then try it on a real iPhone and a real Android phone. Phones allow the microphone and passkeys only on a secure address, so that part waits until the site is live.
