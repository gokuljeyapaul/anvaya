# The API

REST with JSON. `shared/src/contract.ts`, with its parts in `shared/src/contract/`, is the only place a request is described. The server's routes, the web client and every check are built from it.

## Rules

1. **Addresses are things, not actions.** `POST /circles/:circleId/letters`, not `/sendLetter`.
2. **`GET` changes nothing. `PUT` and `DELETE` can be repeated safely.**
3. **Every endpoint says who may call it.** `can()` runs before its code does.
4. **"Not yours" and "doesn't exist" look the same:** `404 not_found`.
5. **Errors are codes**, such as `circle_full`. The interface chooses the words.
6. **Files never pass through the API.** It gives a short-lived address, and the phone sends the file straight to private storage.
7. **Slow work never holds up an answer.** The thing is saved and returned at once with a `status`, such as `waiting` or `ready`. The screen asks again.
8. **Lists come in pages:** `?before=<cursor>&limit=20` gives `{ items, next }`. `next` is null at the end.
9. **Times are UTC, in ISO 8601.** A person's time zone is used only for showing a time or choosing one.

## Running it while building

`npm run dev:api` starts the whole backend on this machine, with no accounts. It keeps everything in `.data`, which git ignores. Delete that folder to start again. It is for made-up families only.

- Emails, such as invitations and password resets, are printed in the terminal.
- Settings go in `api/.dev.vars`. [.dev.vars.example](../api/.dev.vars.example) lists them all.
- `npm run dev:web` starts the website, which reaches the API at `/api` and files at `/files`.

## Passkeys

A passkey takes two requests. The first gives `{ options }`, in the JSON that browsers and phone apps already read (`PublicKeyCredential.parseCreationOptionsFromJSON`). The phone's answer goes back as `passkey` in the second, in the JSON it already writes (`toJSON()`).

- What is in `options` works once, for 5 minutes, and only for that request's own `/finish`.
- A change to a way in carries `proof`: `{ password }` or `{ passkey }`. For a passkey, first `POST /me/proofs` with `{ "for": "add_passkey" }`, or `remove_passkey`, `add_password`, `new_recovery_code` or `close_account`. `DELETE /me` takes the same `passkey` in place of a password.
- A new account, joining and recovering answer `{ person, recoveryCode }`. The code is never shown again.
- Every refused passkey or code is `wrong_credentials`, and never says why. Removing the last way in is `last_way_in`.
- `POST /circles/:circleId/invitations` without an `email` answers with `linkUrl`, once.
- When someone who was here already joins, each member says whether it is them: `PUT /circles/:circleId/members/:personId/confirmation` with `{ "isThem": true }`. It answers with the circle, where every member has `invitedBy` and `confirmed`: `invited`, `waiting`, `yes`, `no`, or null when there is nothing to say. `invited` is for whoever invited them and hasn't said it yet: private things are open between the two, but a copied voice stays closed until their own yes. After a no, anything private to them is `said_not_them`.
- A phone app sends our own address as `Origin`, and its signing name goes in `PASSKEY_ORIGINS`.

## Answering from a link, then joining

Someone may record an answer from a private link, join, and only then press send. The link is no use by then, so the page sends the recording from their account.

1. Before they join, keep `threadId` from `GET /answer`, the `audioId`, and the recording itself.
2. `POST /invitations/see` says `needsEmail`: true when joining with a password asks for an email. It never says which email an invitation was sent to.
3. After joining, ask about AI and save it with `PUT /consents/ai_processing`. From now on only that counts.
4. Send `POST /threads/:threadId/turns` with `{ "said": { "kind": "audio", "audioId": "…" } }`.
   - `not_found` can mean that whoever asked hasn't said "Yes, that's them" yet. Keep the recording and try again later.
   - `invalid_request` can mean that the file never arrived, or waited unsent for over a day and was cleared. Upload the kept recording again with `POST /uploads`, and send the new `audioId`.
   - Sending the same recording to the same thread again answers with the same turn, so it is safe when no answer came back.

## Letters that are spoken or handwritten

1. Upload one recording, or a picture of each page, as media. `POST /letter-drafts` with their `mediaIds` in order starts the work, and sends nothing to anyone in the family.
2. `GET /letter-drafts/:draftId` until its `status` is `ready`. Then `text` is for the writer to check, and `doubtful` has the words to ask them about.
3. Send the letter with the `draftId` and the text they agreed to. A draft that isn't sent is cleared after a day.

`POST /letters/:letterId/translations` with a `language` asks for a translation, and asking again says how it is going. Show it beside the letter, as made by AI.

Both are `ai_not_allowed` when the writer hasn't said yes to AI. For a translation that means whoever wrote the letter, not whoever reads it.

## Memories

- A memory gathers posts, stories, letters and files under one title. Putting something in it never shows it to anybody new: each person sees only what they could open by itself. `someForOthers` says that something is hidden, though not what.
- What waits for "Yes, that's them" is not even hinted at to the person it waits for.
- `PUT /memories/:memoryId` takes everything at once. What is left out is taken out of the memory, and a file that is left out is deleted.

## The voice helper

One large button. `web/src/helper/listening.ts` opens the microphone when it is pressed, and closes it when it is pressed again, after 3 seconds of silence, or after 28 seconds. The page gives it `record` and a way to measure how loud it is.

1. `GET /helper`. Show the button only when `isThere`. It is false for someone who hasn't said yes to AI.
2. `POST /helper/conversations` when they open it. Keep the `conversationId`. It works until `endsAt`, on this phone only.
3. Every answer looks the same. Show `says`, and play `speech`, an MP3 in base64. When `speech` is null, the words on the screen have to do. Never listen while something plays.
4. `wants` says what comes next. Each goes to `POST /helper/conversations/:conversationId/turns` as `turn`:

| `wants`     | What the page does                                                                                                                                                                        | `turn`                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `words`     | They press the button and talk. Upload the sound with `POST /uploads`                                                                                                                     | `{ "kind": "said", "audioId": "…", "pendingId": null }` |
| `choice`    | Show `choices`, with each circle's name. They tap one                                                                                                                                     | `{ "kind": "choice", "personId": "…" }`                 |
| `recording` | They record their message. Upload it with `POST /media` as `voice`, then `POST /media/:mediaId/finish`, and ask `GET /media/:mediaId` until it is `ready`. The `mediaId` is the `audioId` | `{ "kind": "recording", "audioId": "…" }`               |
| `yes`       | Play `speech`, then **their own recording**. Show who it is `to`, with a yes and a no button                                                                                              | `{ "kind": "tap", "pendingId": "…", "yes": true }`      |
| `nothing`   | It is over. Close it                                                                                                                                                                      |                                                         |

5. At `yes`, they can also press the button and say it. That is a `said` whose `pendingId` is `pending.id`.
6. `open` is something to play or show now, exactly as if they had tapped it. `news` is everything new. For a question, story or reply, `id` is the turn's, and `GET /home` has the same one with its thread. For a letter it is the letter's.
7. `DELETE /helper/conversations/:conversationId` when they close it. If the page can't, it ends by itself.

- At `words`, `choice` or `recording`, they may also just say something else they want.
- The sound of what they say is deleted before anybody listens to it. To try again, upload it again.
- `not_found` means that the conversation is over, or that what waited has been sent or forgotten. Start again.
- `not_ready` means that a recording is still being looked at. Send the same `turn` a moment later.
- `helper_unavailable` means that it can't listen now, or the day's money is used up. Show the ordinary buttons. A message that waits can still be sent with a tap.
- Each person can say `HELPER_DAILY_MAX` things a day, which begins at midnight in India. After that, `says` mentions tomorrow and `wants` is `nothing`: show it and close. If a message waits, `wants` stays `yes`, and only the yes and no buttons still work. `speech` comes with it only the first time.
- After as many openings in a day, the hello has no `speech` either. Show `says`.
- While building, `HELPER=rehearsal` hears the same few phrases in turn: news, play, message, yes.

## Lending a voice

1. Record at least three seconds and turn them into a WAV file with plain PCM sound. Phones record other kinds, so the page has to convert it. Upload it as media of the kind `voice_sample`.
2. Show every promise in `VOICE_PROMISES`. `PUT /me/voice` takes the `mediaId`, the `circleIds`, and the promises they agreed to in `understood`, all of them and in the same order.
3. `POST /circles/:circleId/readings` asks for a tale or a story. `voiceOf` is whose voice, or null for the standard one. Look at the `voice` that comes back: it is the standard one when they haven't lent theirs here. Ask again until `status` is `ready`.
4. Always show that a reading was made by AI, and whose voice it copies.

## What stages 11 to 20 add

Each is agreed in detail in its own pull request.

| For                | Requests                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile            | `GET` `PUT` `/me`                                                                                                                                                           |
| Circle             | `PUT /circles/:circleId/members/:personId/role`, `PUT /circles/:circleId/members/:personId/confirmation`, `DELETE /circles/:circleId/membership`                            |
| Passkeys           | `POST /accounts/passkey`, `POST /sessions/passkey`, `POST /invitations/join/passkey`, each followed by the same address with `/finish`                                      |
| Recovery           | `POST /recoveries`, `POST /recoveries/finish`                                                                                                                               |
| Ways in            | `GET /me/ways-in`, `POST /me/proofs`, `POST /me/passkeys`, `POST /me/passkeys/finish`, `DELETE /me/passkeys/:passkeyId`, `PUT /me/password`, `POST /me/recovery-codes`      |
| Media              | `POST /media`, `POST /media/:mediaId/finish`, `GET` `DELETE` `/media/:mediaId`                                                                                              |
| Timelines          | `GET /timeline`, `GET /circles/:circleId/timeline`                                                                                                                          |
| Posts              | `POST /posts`, `GET` `DELETE` `/posts/:postId`, `PUT` `DELETE` `/posts/:postId/circles/:circleId`                                                                           |
| Letters            | `POST /circles/:circleId/letters`, `GET /letters`, `GET` `DELETE` `/letters/:letterId`, `DELETE /letters/:letterId/copy`. By post, `city_needed` says whose city is missing |
| Letter drafts      | `POST /letter-drafts`, `GET /letter-drafts/:draftId`                                                                                                                        |
| Letters translated | `POST /letters/:letterId/translations`                                                                                                                                      |
| Memories           | `GET` `POST` `/memories`, `GET /circles/:circleId/memories`, `GET` `PUT` `DELETE` `/memories/:memoryId`, `PUT` `DELETE` `/memories/:memoryId/circles/:circleId`             |
| Voices             | `GET` `PUT` `DELETE` `/me/voice`, `GET /circles/:circleId/voices`. `PUT` is the only way to say yes                                                                         |
| Stories read aloud | `GET /tales`, `GET` `POST` `/circles/:circleId/readings`, `GET` `DELETE` `/readings/:readingId`. Asking twice gives the same one                                            |
| Children           | `POST /circles/:circleId/children`, `GET` `PUT` `DELETE` `/children/:childId`, `GET /children/:childId/shelf`                                                               |
| Voice helper       | `GET /helper`, `POST /helper/conversations`, `POST /helper/conversations/:conversationId/turns`, `DELETE /helper/conversations/:conversationId`                             |
| Closing            | `DELETE /circles/:circleId`, `DELETE /me`                                                                                                                                   |
