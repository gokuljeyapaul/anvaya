# The API

REST with JSON. `shared/src/contract.ts`, with its parts in `shared/src/contract/`, is the only place a request is described. The server's routes, the web client, every check and [openapi.json](openapi.json) are built from it.

## The whole list

[openapi.json](openapi.json) has every request, with what goes in, what comes out and how it can be refused. To read it, open [editor.swagger.io](https://editor.swagger.io), choose "File", then "Import file", and pick `docs/openapi.json`. Phone apps can have their client written from it.

Don't edit it by hand. After a change to the contract, run `npm run openapi` and commit what it writes. A test fails when the two differ.

## The version

Every address in the contract is below `/v1`, so the website asks for `/api/v1/me`. The addresses on this page, in the contract and in the web client leave it out, because `API_VERSION` in `shared/` adds it in one place. What isn't in the contract has no version: `/health`, the address where Sarvam calls us back, and files.

Within `v1` we may add:

- a request
- a field to an answer
- something to send that may be left out
- a new `kind` of thing in a list, and a new code for a refusal

Everything else needs a `v2` beside it, because a phone app that somebody installed months ago still asks the old way. That includes taking something away or renaming it, needing more than before, and changing what something means. It also includes a new value anywhere else where an answer has a fixed list of them, such as a `status`. An app only knows the values from its own day, and gives up on an answer with any other.

So every app, whoever writes it, follows two rules from its first day:

1. **It skips anything in a list whose `kind` it doesn't know, and shows the rest.** Whoever adds a kind makes sure that the rest still makes sense without it.
2. **For a `code` it doesn't know, it goes by the status.** `401` means signing in again, `409` means looking again, and any other `4xx` that it doesn't know means that asking the same again won't help.

`web/src/api/newer-answers.ts` does both for the web client.

## Rules

1. **Addresses are things, not actions.** [DOMAIN.md](DOMAIN.md) has the things, who they belong to, how each gets its address, and the whole list.
2. **`GET` changes nothing that anybody asked to change. `PUT` and `DELETE` can be repeated safely.** Opening a circle or a thread does note that it was opened. Repeating `PUT /me/password` changes nothing more, but needs a new proof, because a proof with a passkey works once. Neither `GET` nor `DELETE` has a body. That is why closing an account, which needs a proof, is `POST /me/closure`.
3. **Every endpoint says who may call it.** `can()` runs before its code does.
4. **"Not yours" and "doesn't exist" look the same:** `404 not_found`.
5. **Errors are codes**, such as `circle_full`. The interface chooses the words. [More](#when-it-doesnt-work).
6. **Files never pass through the API.** It gives a short-lived address, and the phone sends the file straight to private storage.
7. **Slow work never holds up an answer.** The thing is saved and returned at once with a `status`. `waiting` means that it is being made, so the screen asks again. `daily_limit` means that the day's money is used up, and that it goes on by itself on another day. `ready` and `failed` are the end.
8. **Every list is `{ items, next }`.** One that can grow comes in pages, with `?before=<next>&limit=20`, and `next` is null at the end. A short one, such as a child's shelf, comes whole, and so does `ourWords`. Paging can be added to those later without breaking anybody. The turns of a thread come whole too, inside `seeThread`.
9. **Times are UTC, in ISO 8601.** A person's time zone is used only for showing a time or choosing one.
10. **What is sent is JSON**, with `Content-Type: application/json`, and at most 64 KB. Anything but a `GET` needs our own address as `Origin`.
11. **Somebody is always `{ personId, name }`**, such as `askedBy`, `teller`, `author` or `from`. It is there after they have left the circle too, and `name` is null once they have closed their account. In the news, it is the name this person calls them by. A child, a link and the voice helper only get names.

## When it works

| Status | When                                                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`  | Here it is. Also for a `PUT` that makes something, and for anything that was [sent](#sending-again-when-no-answer-came) or kept before                  |
| `201`  | Something new was made. When it has an address of its own, `Location` has it                                                                            |
| `202`  | It is being made: a letter draft, a translation or a reading. Ask again with `GET` while its `status` is `waiting`. With `daily_limit`, ask another day |
| `204`  | Done, with no body. The web client gives screens `{ done: true }`                                                                                       |

`Location` is relative to the address that was asked for, such as `../../letters/<id>`.

## When it doesn't work

Every error looks like this, as `application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)):

```json
{ "type": "about:blank", "title": "Conflict", "status": 409, "code": "circle_full" }
```

Go by `code`. `title` is only the usual words for the status. `city_needed` also has `people`, whose city is missing. `still_working` means that a recording is still being cleaned, so ask again in a moment. `children_full` means that this adult already keeps 12 children's profiles, in all their circles together, so one has to be removed first. `too_many_circles` means that this person is already in as many circles as one can be, so they have to leave one before they start or join another. `left_circle` means that a post or a memory can't change while it is shared with a circle its owner is no longer in. `already_sent` means that something else was sent under the same [`sendId`](#sending-again-when-no-answer-came). `too_long_to_share` means that checking a recording or film in a post, a letter or a memory would take more than one person's part of a day, so nothing was saved. `check_needed` means that they haven't agreed yet that what they share is checked first, so nothing was shared. `still_an_admin` means that the settings of Anvaya still name this account, so it has to be taken out of there before it can close. `you_blocked_them` and `taken_out` say why something can't go to a person or a circle. `too_many_files` means that this person, or everybody who answers through the links of the same person, has sent as much as one may in a day, and `storage_full` that they keep as much as one may in all, so something has to be deleted first. `not_ready` means that something isn't set up here, and asking again won't help. Nothing else is ever said about what went wrong. The codes, each with its status, are in `shared/src/errors.ts`.

Around a question there are four more. `no_story_yet` means that the circle can't hear a story there so far, so there is nothing to add a side to. `sides_full` means that this person has added 5 sides to one gathering, and deleting one makes room. `not_waiting` means that a question can't be handed over, because its story was told or somebody else, who can still answer, was asked instead. `kept_back` means that it was asked for a child who was kept out of that circle since: nobody but whoever asked can open it any more, so it can only be asked anew. Its question says `isKeptBack: true` to them alone.

The checks run in this order, and the first that fails is the answer:

1. Is it too big? `413 body_too_big`
2. Is there such an address? `404 not_found`. With another method? `405 method_not_allowed`, and `Allow` lists the ones there are
3. Does it come from our own website or app? `403 wrong_origin`
4. Is it JSON? `415 json_needed`
5. Who is asking? `401 sign_in_required`, with `WWW-Authenticate: Session`. Also when the secret of a link or an invitation is missing. When a private link's secret is no good, `410 link_unusable`
6. May they? `404 not_found`, exactly as if it didn't exist
7. Is everything there, and in the right shape? `400 invalid_request`. An invitation's secret is only looked at after this, so its `410 link_unusable` comes last

## Running it while building

`npm run dev:api` starts the whole backend on this machine, with no accounts. It keeps everything in `.data`, which git ignores. Delete that folder to start again. It is for made-up families only.

- Emails, such as invitations and password resets, are printed in the terminal.
- Settings go in `api/.dev.vars`. [.dev.vars.example](../api/.dev.vars.example) lists them all.
- `npm run dev:web` starts the website, which reaches the API at `/api` and files at `/files`.

## Passkeys

A passkey takes two requests. The first gives `{ options }`, in the JSON that browsers and phone apps already read (`PublicKeyCredential.parseCreationOptionsFromJSON`). The phone's answer goes back as `passkey` in the second, in the JSON it already writes (`toJSON()`).

- What is in `options` works once, for 5 minutes, and only for the same address without `/options`.
- A change to a way in carries `proof`: `{ password }` or `{ passkey }`. So do `POST /me/closure` and `POST /circles/:circleId/closure`. For a passkey, first `POST /me/proofs` with `{ "for": "add_passkey" }`, or `remove_passkey`, `add_password`, `new_recovery_code`, `close_account` or `close_circle`.
- `PUT /me/password` adds the first password, and then needs an `email`, or replaces the one there is. A different email than theirs is `invalid_request`. Only here `proof` can also be `{ recoveryCode }`, which uses the code up. Replacing it signs out every other phone, as `DELETE /sessions` does by itself, ends the recovery code, and ends every link for a new password that was sent before. The answer is `{ recoveryCode }`: a new one if there was one before, or null. It is never shown again.
- A password can have at most 72 bytes in UTF-8. A longer one is `400 password_too_long` wherever it is chosen. Where it is only typed to come in, it is simply wrong.
- `POST /password-resets/completion` ends every session, every passkey and the recovery code.
- A new account, joining and recovering answer `{ person, recoveryCode }`. The code is never shown again.
- Every refused passkey or code is `wrong_credentials`, and never says why. Removing the last way in is `last_way_in`. Removing any other passkey also ends the recovery code. `GET /me/ways-in` has `recoveryCodeMadeAt`.
- `POST /circles/:circleId/invitations` without an `email` answers with `linkUrl`, once.
- When someone who was here already joins, each member says whether it is them: `PATCH /circles/:circleId/members/:personId/relationship` with `{ "isThem": true }`. It answers with that member. Every member has `invitedBy` and `confirmed`: `invited`, `waiting`, `yes`, `no`, or null when there is nothing to say. `invited` is for whoever invited them and hasn't said it yet: private things are open between the two, but a copied voice stays closed until their own yes. After a no, anything private to them is `said_not_them`. When the same account later takes another place that was kept for somebody, every yes is asked for again, and a no stays.
- A phone app sends our own address as `Origin`, and its signing name goes in `PASSKEY_ORIGINS`.

## How many new accounts

Up to 10 new accounts a day can be opened from one internet connection, and up to 200 in all of Anvaya. Both are settings. After that, opening an account answers `429 too_many_tries` until the next day. A passkey account is refused at its start already, so the phone never keeps a passkey that opens nothing.

Joining with an invitation counts too, but only the limit for one connection can stop it, and the invitation stays good. Nobody who has an account is ever stopped from signing in, nor by these limits from accepting an invitation.

## Wrong tries

Too many wrong tries in a day are `429 too_many_tries`, without saying until when. They are counted for the account, and for the internet connection. A connection has its own count for each of these: passwords, private links and invitations, recovery codes, emails that already have an account, and requests for a new password. The right recovery code always works. A new password can be asked for 3 times a day for the same email from one connection, and 20 times in all, whether or not that email has an account.

After somebody came in with a password, the phone gets a second cookie, `__Host-phone`. It proves nothing and opens nothing. It only means that wrong tries made elsewhere don't stop this phone from signing in to that account. Joining with an email that already has a login counts exactly like signing in, and answers `wrong_credentials`.

## Links and invitations

What follows `#` in a private link or an invitation is its secret. It is sent as a header, `x-anvaya-link` for a question and `x-anvaya-invitation` for an invitation, so that it never ends up in an address or a log. `createClient` takes them as `linkToken` and `invitationToken`.

One person can invite 30 times a day, and make 10 private links with `POST /circles/:circleId/threads`. After that it is `too_many_tries`. Once everything that came through their links is as much as one person may keep, a new link is `storage_full`. A question with `withoutJoining: false` is never refused for either. New names of people and circles can't hold `://`, `www.` or a line break.

One person can be in up to 30 circles, which is a setting. After that, `POST /circles` and `POST /invitation/membership` answer `409 too_many_circles`. The invitation isn't used up, and works once they have left a circle.

`PUT /me/pinned-circles` takes `circleIds`, up to 3 of their own circles in the order they want, and replaces what was pinned before. An empty list unpins them all. With a circle they aren't in it is `not_found`, and nothing changes. `GET /circles` has `pinned`, `lastArrivedAt` and `hasNew` for each, only for whoever asks.

`PUT /me/seen` takes `what`, as `{ kind, id }` of a post, a letter or a memory that this person has opened. Saying it twice changes nothing, one's own needs none, and for what they can't see it is `not_found`. No answer ever tells anybody else. `isNew` on a timeline and `hasNew` in `GET /circles` go by it, and by `PUT /me/news/:threadId` for what was said. `GET /me/news` has only what was said.

An invitation that was used, replaced or never existed is `link_unusable`. `POST /invitation/membership` is for somebody who already has an account, so it needs their session as well.

A core member sees who is still invited with `GET /circles/:circleId/invitations`, which never shows a link or a secret. `email` is there only for whoever sent that invitation. After `DELETE /circles/:circleId/invitations/:invitationId` the link is `link_unusable`, and an email that hasn't gone yet never goes.

## Sending again when no answer came

A phone can lose the answer although everything was saved. So `POST /posts`, `/letters`, `/memories`, `/circles` and `/circles/:circleId/threads` take a `sendId`: a UUID that the phone makes up once for each thing somebody sends. It may be left out, and then sending twice makes two, as before.

- **The same `sendId` with the same content gives back the first one,** with `200` instead of `201`. Nothing is made, counted, paid for or told to anybody again, and it doesn't matter that its files or its draft are used by now. It comes back as it is today: one for a child that still waits opens when it would have, one that was unshared stays unshared, and a private link that was cancelled stays dead. A question has the same `linkUrl` and `expiresAt` as the first time.
- **`404 not_found`** when the first one was deleted or taken back since, or its circle can't be opened any more. It is never made again.
- **`409 already_sent`** when the same `sendId` comes with other content, or for another kind of thing. Nothing is made or changed. Also for the same content after `LINK_SECRET` was changed, because the fingerprint uses it.
- What was refused isn't remembered, so it can be corrected and sent again with the same `sendId`. Two tries at the same moment for the last private link of the day are one question, but one of them can answer `too_many_tries`. Sent again, it gives back the question.
- Each person has their own. We keep the `sendId`, the id of what was made, and a fingerprint made with our own secret, but nothing of the content. That goes after 30 days (`KEEP_ENDED_LINKS`), and with the account. After that, the same `sendId` would make a new thing.

`reply` and `addSide` need none for a recording: the same `audioId` gives the same turn.

## Changing some of a thing

`PATCH` takes only what should change, and at least one field. What is left out stays as it was, and null takes something away. If one field is refused, nothing changes.

- `PATCH /circles/:circleId/members/:personId` takes `role`. For somebody who hasn't joined, it also takes `name`, `language`, `city` and `timeZone`, and for anybody else those are `invalid_request`. A new `city` without its `timeZone` clears the old time zone, and a `timeZone` can't come alone.
- `PATCH /circles/:circleId/members/:personId/relationship` takes `isThem`, `callName`, or both. Only the person who sent it ever sees either.
- `PATCH /posts/:postId` takes `text` and `happened`. Afterwards the post is `changed` for everybody who sees it. Nobody is told when, and it keeps its place on every timeline. While it is shared with a circle its writer has left or was taken out of, it is `left_circle`. `DELETE /posts/:postId/circles/:circleId` takes it out of there, and then it can change. Deleting it always works. Memories are the same.

## Lists that can be narrowed

`GET /posts` and `GET /memories` have one's own. With `?private=true` they have only what is shared with nobody. `GET /circles/:circleId/threads?waiting=true` has only the questions without a story, as far as the person asking may know. A question is listed for somebody only once they may hear something in it.

A kept word is in `GET /circles/:circleId/words` once, however many people keep it, and `mine` says whether the person asking does. `DELETE /words/:wordId` lets go of it for them alone.

## A question and what gathers around it

`GET /threads/:threadId/gathering` has a question, its story, and what others added, as far as the person asking may hear it. `waitingFor` has whoever was asked and hasn't told a story yet. A side is a thread, and its `sideOf` says which one it belongs to. When they may hear nothing there, `sideOf` is left out.

`POST /circles/:circleId/threads` takes one of two more fields, never both. `gatheringId` asks further in a gathering that this person began. `startedFrom` is the thread that made them ask, and the new one remembers it. For either, what they can't use is `not_found`. In one gathering, asking further and handing over are possible 5 times a day together, and then `too_many_tries`.

On a timeline a gathering is one entry, with the same `id` wherever it stands. `kind`, `from` and `turn` are of the first thing in it that the reader may hear, and `gathering` has the rest. `arrivedAt` is when `latest` reached this reader. While somebody reads on with `next`, the order stays as it was on the first page. An entry that came up meanwhile isn't repeated. Only when something in an entry is deleted or closed meanwhile can it go down and be there again, with the same `id`, so keep entries by `id`. For what is new, begin again without `before`. With `to`, a gathering stands where the last thing up to that day brought it, and `latest` is that.

## Answering from a link, then joining

A private link is `link_unusable` while whoever made it isn't a core member of that circle, also for sending what was already recorded. Sending again what had arrived before still works. While a question that was open is looked at again, because the asker changed what they call the teller, the link answers `409 still_working`. The page keeps what was recorded and sends it a moment later.

Someone may record an answer from a private link, join, and only then press send. The link is no use by then, so the page sends the recording from their account.

1. Before they join, keep `threadId` from `GET /question`, the `audioId`, and the recording itself.
2. `GET /invitation` says `needsEmail`: true when joining with a password asks for an email. It never says which email an invitation was sent to.
3. After joining, ask about AI and save it with `PUT /me/consents/ai_processing`. From now on only that counts.
4. Send `POST /threads/:threadId/turns` with `{ "said": { "kind": "audio", "audioId": "…" } }`.
   - `not_found` can mean that whoever asked hasn't said "Yes, that's them" yet. Keep the recording and try again later.
   - `invalid_request` can mean that the file never arrived, or waited unsent for over a day and was cleared. Upload the kept recording again with `POST /recordings`, and send the new `audioId`.
   - Sending the same recording to the same thread again answers with the same turn, so it is safe when no answer came back.

## In the listener's language

A turn has `readAloud`: `{ text, url, expiresAt }`, the words in the language of whoever it was said to, and the sound of them. It is there for a question, and for a reply or a story that was typed. Always show that AI made it. What was spoken as a story or a reply has `understanding.translation` instead.

- Only that one person gets it. It is null for whoever said it, for the rest of the circle, and until it is made.
- Nor does `understanding` tell anybody else about it: for something typed it is null, and for a spoken question it is only about writing it down.
- A question in `GET /circles/:circleId/threads` has the same `readAloud`. `GET /question` gives the words and the sound to whoever holds its private link.

A private link is only for somebody's first story. When they are asked again, `linkUrl` needs signing in and `expiresAt` is null, whatever `withoutJoining` said. That isn't an error, so the screen has to say that they need to join.

## Sending files

`POST /recordings`, `POST /question/recordings` and `POST /media` each take `contentType` and `bytes`, and answer with an address to `PUT` the file to within an hour.

- Send exactly as many bytes as you said, or the storage refuses them.
- The address to play or see a file works for 5 minutes, and ends before that when somebody who has it may no longer open the file. Ask again for each play, and once more when it stops loading. Never keep it.
- What comes back isn't the same file: hidden details are taken out, and the sound or picture stays as it was.

## What AI makes of a story

`understanding.status` is `waiting`, `ready`, `failed`, `daily_limit`, `too_long` or `unknown_length`. A recording of more than 30 minutes is kept and plays, and is `too_long` for the AI. With `unknown_length` nobody could tell how long it is, so it gets no AI either. Both go for a letter's draft too.

`PUT /me/consents/ai_processing` with a no deletes what AI made of what that person said, `readAloud` too. With a yes it is made again, except for a story that was told with a no.

## Letters and posts that are spoken or handwritten

1. Upload one recording, or a picture of each page, as media. `POST /letter-drafts` with their `mediaIds` in order starts the work, and sends nothing to anyone in the family.
2. `GET /letter-drafts/:draftId` until its `status` is `ready`. Then `text` is for the writer to check, and `doubtful` has the words to ask them about.
   All pages together may have 25 MB. More is `file_too_big`.
3. Send the letter, or make the post with `POST /posts`, with the `draftId` and the text they agreed to. The pages always go along, and a recording only when it is in `mediaIds`. `textFrom` then says where the words came from. A draft that isn't used is cleared after a day.

`PUT /letters/:letterId/translations/:language` asks for a translation, and `GET` there says how it is going. The `GET` never starts one: it is `not_found` until somebody has asked. Show it beside the letter, as made by AI.

Both are `ai_not_allowed` when the writer hasn't said yes to AI. For a translation that means whoever wrote the letter, not whoever reads it.

## Memories

- A memory gathers posts, stories, letters and files under one title. Putting something in it never shows it to anybody new: each person sees only what they could open by itself. `someForOthers` says that something is hidden, though not what.
- What waits for "Yes, that's them" is not even hinted at to the person it waits for.
- `PUT /memories/:memoryId` takes everything at once. What is left out is taken out of the memory, and a file that is left out is deleted. So it needs the `changedAt` that `seeMemory` gave. When it has changed since, on another phone, the answer is `409 look_again` and nothing changes: get it again, show it, and let them decide.

## The voice helper

One large button. `web/src/helper/listening.ts` opens the microphone when it is pressed, and closes it when it is pressed again, after 3 seconds of silence, or after 28 seconds. The page gives it `record` and a way to measure how loud it is.

1. `GET /helper`. Show the button only when `isThere`. It is false for someone who hasn't said yes to AI.
2. `POST /helper/conversations` when they open it. Keep the `conversationId`. It works until `endsAt`, on this phone only.
3. Every answer looks the same. Show `says`, and play `speech`, an MP3 in base64. When `speech` is null, the words on the screen have to do. Never listen while something plays.
4. `wants` says what comes next. Each goes to `POST /helper/conversations/:conversationId/turns` as `turn`:

| `wants`     | What the page does                                                                                                                                                                                              | `turn`                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `words`     | They press the button and talk. Upload the sound with `POST /recordings`                                                                                                                                        | `{ "kind": "said", "audioId": "…", "pendingId": null }` |
| `choice`    | Show `choices`, with each circle's name. They tap one                                                                                                                                                           | `{ "kind": "choice", "personId": "…" }`                 |
| `recording` | They record their message. Upload it with `POST /media` as `voice`, then `PATCH /media/:mediaId` with `{ "status": "sent" }`, and ask `GET /media/:mediaId` until it is `ready`. The `mediaId` is the `audioId` | `{ "kind": "recording", "audioId": "…" }`               |
| `yes`       | Play `speech`, then **their own recording**. Show who it is `to`, with a yes and a no button                                                                                                                    | `{ "kind": "tap", "pendingId": "…", "yes": true }`      |
| `nothing`   | It is over. Close it                                                                                                                                                                                            |                                                         |

5. At `yes`, they can also press the button and say it. That is a `said` whose `pendingId` is `pending.id`.
6. `open` is something to play or show now, exactly as if they had tapped it. `news` is everything new. For a question, story or reply, `id` is the turn's, and `GET /me/news` has the same one with its thread. For a letter it is the letter's.
7. `DELETE /helper/conversations/:conversationId` when they close it. If the page can't, it ends by itself. `not_found` then only means that it was over already.

- At `words`, `choice` or `recording`, they may also just say something else they want, or "stop". Send it as a `said` whose `pendingId` is null. What they were told to record is then forgotten.
- The sound of what they say is deleted before anybody listens to it. To try again, upload it again. It isn't listened to when it is longer than half a minute.
- `not_found` means that the conversation is over, or that what waited has been sent or forgotten. Start again.
- `still_working` means that a recording is still being cleaned. Send the same `turn` a moment later. From `reply` it can also mean that their own story or question in this conversation was never open to the other. Then they write again once it is, or after deleting it.
- `helper_unavailable` means that it can't listen now, or the day's money is used up. Show the ordinary buttons. A message that waits can still be sent with a tap.
- Each person can say `HELPER_DAILY_MAX` things a day, which begins at midnight in India. After that, `says` mentions tomorrow and `wants` is `nothing`: show it and close. If a message waits, `wants` stays `yes`, and only the yes and no buttons still work. `speech` comes with it only the first time.
- After as many openings in a day, the hello has no `speech` either. Show `says`.
- In a child's view, all four requests are `child_view_open`. If the account closes meanwhile, it is `sign_in_required`.
- While building, `HELPER=rehearsal` hears the same few phrases in turn: news, play, message, yes.

## Lending a voice

1. Record at least three seconds and turn them into a WAV file with plain PCM sound. Phones record other kinds, so the page has to convert it. Upload it as media of the kind `voice_sample`.
2. Show every promise in `VOICE_PROMISES`. `PUT /me/voice` takes the `mediaId`, the `circleIds`, and the promises they agreed to in `understood`, all of them and in the same order.
3. `POST /circles/:circleId/readings` asks for a tale or a story. `voiceOf` is whose voice, or null for the standard one. Look at the `voice` that comes back: it is the standard one when they haven't lent theirs here. Ask again until `status` is `ready`.
4. Always show that a reading was made by AI, and whose voice it copies.

## For a child

An adult can post, or send a letter, for a child whose profile they keep: `POST /posts` and `POST /letters` take `forChildId`. The adult is still its writer, so everything about who may see, change or delete it stays the same. It can go to any circle the adult may post in.

- Whoever may see the post, the letter or its envelope gets `forChild: { name }`. Only that adult also gets `childId`. Without a child, there is no `forChild`.
- `PATCH /posts/:postId` with `forChildId` changes which child it is for, and null takes the child off. Neither counts as `changed`.
- `GET /children/:childId/posts` lists the adult's own posts for that child, the private ones too. Letters aren't in it.
- A child that isn't theirs is `not_found`, exactly like one that never was, and nothing is made.
- When the profile goes, posts and letters stay the adult's own, without `forChild`. That includes a letter on its way.
- Turning a child's recording or page into text sends it to Sarvam, as any draft does, and only when the adult asks with `POST /letter-drafts`. Posting the recording itself sends it nowhere.

## What is checked first

- Anything of one's own that others may see can have a `check`: `{ status, about, help }`. Nobody else is ever sent one, and for them it is `404 not_found` until it is fine. [FRONTEND.md](FRONTEND.md#what-is-shared-is-checked-first) says what to show.
- Sharing waits up to 3 seconds for the check. Afterwards it goes on by itself, so ask for the thing again.
- `POST /reports` takes a `what`, `{ kind, id }`, and a `category`. Only what reached you can be reported.
- `PUT /blocks/:personId` says nothing to them. What they send you is `201` for them as always, and never arrives.

## A child's view

- `POST /children/:childId/previews` takes a `turnId` and a `title`, and answers `{ story, mark }`. It keeps nothing, so it has no address. `PUT /children/:childId/stories/:turnId` takes the same `title` and that `mark`. If anything has changed since, it is `look_again`. A story that isn't judged gentle is `not_for_children`.
- `POST /child-sessions` takes a `childId`, and turns this session into the child's. Until it is left, every request except the five under `/child-sessions/current` is `403 child_view_open`, also signing in, private links and invitations. Only what is refused before anybody looks at who is asking stays the same for everyone, such as `405` and `415`. Someone with neither a password nor a passkey gets `way_in_needed`.
- `timeLimit` in `POST /child-sessions` may be left out. It is `10_minutes`, `20_minutes`, `30_minutes` or `no_limit`. Without one there is no limit, and nothing is remembered. A second request on the same phone never makes it longer.
- `GET /child-sessions/current` says `secondsLeft`, rounded up, and leaves it out when there is no end. It never gives a time of day, because a phone's clock can be wrong. At 0 it is over: the shelf is `{ items: [], next: null }`, every story is `404 not_found`, and everything else stays `child_view_open`. More time means leaving, and opening it anew.
- A link to a recording works for 5 minutes, also when the time ends meanwhile. No new one is made after the end.
- `GET /children/:childId/sessions` is for a parent on another phone: `openOn` has each of their own phones that is in this child's view, with `until`, which is null without a limit, and `lastTimeLimit` is what they chose last. `DELETE` ends it on all of them. Those phones then get `secondsLeft: 0` and `endedByParent: true`, and stay locked. Nothing is ever said of the other parent's phones. Signing out all other phones ends the view there too.
- `POST /child-sessions/current/closure` takes `proof`: `{ password }` or `{ passkey }`. For a passkey, first `POST /child-sessions/current/closure/options`.
- If the profile goes while the view is open, the phone gets `sign_in_required`. It never becomes the adult's again without signing in.
- Signing in on a phone that is signed in already ends its old session. If that one has become a child's view meanwhile, the answer is `child_view_open` and the new session ends instead. If it has been replaced meanwhile, it is `sign_in_required`.
- `scenes` holds only an approved puppet show, and is empty without one. `startMs` in each says when its first word is said in the recording, and is left out where that isn't known. Nothing else is told about the words' times. This is an alpha feature, and a screen has to say so.
