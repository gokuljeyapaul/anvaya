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

Everything else needs a `v2` beside it, because a phone app that somebody installed months ago still asks the old way. That includes taking something away or renaming it, needing more than before, and changing what something means. It also includes a new value where an answer has a fixed list of them, such as a `status` or a `kind`. An app only knows the values from its own day, and gives up on an answer with any other.

## Rules

1. **Addresses are things, not actions.** `POST /circles/:circleId/letters`, not `/sendLetter`. They are in lower case, with hyphens. What needs more than `GET`, `PUT` and `DELETE` is a thing of its own, such as a `completion` or a `closure`.
2. **`GET` changes nothing that anybody asked to change. `PUT` and `DELETE` can be repeated safely.** Opening a circle or a thread does note that it was opened. Repeating `PUT /me/password` changes nothing more, but needs a new proof, because a proof with a passkey works once. Neither `GET` nor `DELETE` has a body. That is why closing an account, which needs a proof, is `POST /me/closure`.
3. **Every endpoint says who may call it.** `can()` runs before its code does.
4. **"Not yours" and "doesn't exist" look the same:** `404 not_found`.
5. **Errors are codes**, such as `circle_full`. The interface chooses the words. [More](#when-it-doesnt-work).
6. **Files never pass through the API.** It gives a short-lived address, and the phone sends the file straight to private storage.
7. **Slow work never holds up an answer.** The thing is saved and returned at once with a `status`, such as `waiting` or `ready`. The screen asks again.
8. **Lists come in pages:** `?before=<cursor>&limit=20` gives `{ items, next }`. `next` is null at the end. A list with a small limit, such as the members of a circle or a child's shelf, comes whole. So do three that can grow, in `v1`: the kept words of a circle (`ourWords`), the turns of a thread (`seeThread`) and the news on the first page (`home`). Paging can be added to them later, for whoever asks for it, without breaking anybody.
9. **Times are UTC, in ISO 8601.** A person's time zone is used only for showing a time or choosing one.
10. **What is sent is JSON**, with `Content-Type: application/json`, and at most 64 KB. Anything but a `GET` needs our own address as `Origin`.

## When it works

| Status | When                                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| `200`  | Here it is. Also for a `PUT` that makes something, and for a story or a word that was sent or kept before        |
| `201`  | Something new was made. When it has an address of its own, `Location` has it                                     |
| `202`  | It is being made: a letter draft, a translation or a reading. Ask again until it is `200`, which can be `failed` |
| `204`  | Done, with no body. The web client gives screens `{ done: true }`                                                |

`Location` is relative to the address that was asked for, such as `../../letters/<id>`.

## When it doesn't work

Every error looks like this, as `application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)):

```json
{ "type": "about:blank", "title": "Conflict", "status": 409, "code": "circle_full" }
```

Go by `code`. `title` is only the usual words for the status. `city_needed` also has `people`, whose city is missing. `still_working` means that a recording is still being cleaned, so ask again in a moment. `not_ready` means that something isn't set up here, and asking again won't help. Nothing else is ever said about what went wrong. The codes, each with its status, are in `shared/src/errors.ts`.

The checks run in this order, and the first that fails is the answer:

1. Is it too big? `413 body_too_big`
2. Is there such an address? `404 not_found`. With another method? `405 method_not_allowed`, and `Allow` lists the ones there are
3. Does it come from our own website or app? `403 wrong_origin`
4. Is it JSON? `415 json_needed`
5. Who is asking? `401 sign_in_required`, with `WWW-Authenticate: Session`
6. May they? `404 not_found`, exactly as if it didn't exist
7. Is everything there, and in the right shape? `400 invalid_request`

## Running it while building

`npm run dev:api` starts the whole backend on this machine, with no accounts. It keeps everything in `.data`, which git ignores. Delete that folder to start again. It is for made-up families only.

- Emails, such as invitations and password resets, are printed in the terminal.
- Settings go in `api/.dev.vars`. [.dev.vars.example](../api/.dev.vars.example) lists them all.
- `npm run dev:web` starts the website, which reaches the API at `/api` and files at `/files`.

## Passkeys

A passkey takes two requests. The first gives `{ options }`, in the JSON that browsers and phone apps already read (`PublicKeyCredential.parseCreationOptionsFromJSON`). The phone's answer goes back as `passkey` in the second, in the JSON it already writes (`toJSON()`).

- What is in `options` works once, for 5 minutes, and only for the same address without `/options`.
- A change to a way in carries `proof`: `{ password }` or `{ passkey }`. For a passkey, first `POST /me/proofs` with `{ "for": "add_passkey" }`, or `remove_passkey`, `add_password`, `new_recovery_code` or `close_account`. `POST /me/closure` takes the same `passkey` in place of a password.
- A new account, joining and recovering answer `{ person, recoveryCode }`. The code is never shown again.
- Every refused passkey or code is `wrong_credentials`, and never says why. Removing the last way in is `last_way_in`.
- `POST /circles/:circleId/invitations` without an `email` answers with `linkUrl`, once.
- When someone who was here already joins, each member says whether it is them: `PUT /circles/:circleId/members/:personId/confirmation` with `{ "isThem": true }`. It answers with the circle, where every member has `invitedBy` and `confirmed`: `invited`, `waiting`, `yes`, `no`, or null when there is nothing to say. `invited` is for whoever invited them and hasn't said it yet: private things are open between the two, but a copied voice stays closed until their own yes. After a no, anything private to them is `said_not_them`.
- A phone app sends our own address as `Origin`, and its signing name goes in `PASSKEY_ORIGINS`.

## Answering from a link, then joining

Someone may record an answer from a private link, join, and only then press send. The link is no use by then, so the page sends the recording from their account.

1. Before they join, keep `threadId` from `GET /question`, the `audioId`, and the recording itself.
2. `POST /invitations/lookup` says `needsEmail`: true when joining with a password asks for an email. It never says which email an invitation was sent to.
3. After joining, ask about AI and save it with `PUT /me/consents/ai_processing`. From now on only that counts.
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

## Lending a voice

1. Record at least three seconds and turn them into a WAV file with plain PCM sound. Phones record other kinds, so the page has to convert it. Upload it as media of the kind `voice_sample`.
2. Show every promise in `VOICE_PROMISES`. `PUT /me/voice` takes the `mediaId`, the `circleIds`, and the promises they agreed to in `understood`, all of them and in the same order.
3. `POST /circles/:circleId/readings` asks for a tale or a story. `voiceOf` is whose voice, or null for the standard one. Look at the `voice` that comes back: it is the standard one when they haven't lent theirs here. Ask again until `status` is `ready`.
4. Always show that a reading was made by AI, and whose voice it copies.

## A child's view

- `GET /children/:childId/preview?turnId=…&title=…` answers `{ story, mark }`. `PUT /children/:childId/stories/:turnId` takes the same `title` and that `mark`. If anything has changed since, it is `look_again`. A story that isn't judged gentle is `not_for_children`.
- `POST /children/:childId/view` turns this session into the child's. Until it is left, every request except the four under `/child-view` is `403 child_view_open`, also signing in and private links. Only what is refused before anybody looks at who is asking stays the same for everyone, such as `405` and `415`. Someone with neither a password nor a passkey gets `way_in_needed`.
- `POST /child-view/exit` takes `proof`: `{ password }` or `{ passkey }`. For a passkey, first `POST /child-view/exit/options`.
- If the profile goes while the view is open, the phone gets `sign_in_required`. It never becomes the adult's again without signing in.
- Signing in on a phone that is signed in already ends its old session. If that one has become a child's view meanwhile, the answer is `child_view_open` and the new session ends instead. If it has been replaced meanwhile, it is `sign_in_required`.
- `scenes` holds only an approved puppet show, and is empty without one. This is an alpha feature, and a screen has to say so.

## Where things are

The voice helper isn't built yet, so it isn't in the contract either.

| For                | Requests                                                                                                                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts           | `POST /accounts`, `POST /sessions`, `DELETE /sessions/current`, `POST /password-resets`, `POST /password-resets/completion`                                                                                                                                                     |
| Google             | `POST /sessions/google/options`, `POST /sessions/google`                                                                                                                                                                                                                        |
| Profile            | `GET` `PUT` `/me`, `PUT /me/consents/:kind`                                                                                                                                                                                                                                     |
| Home               | `GET /home`                                                                                                                                                                                                                                                                     |
| Circle             | `POST /circles`, `GET /circles/:circleId`, `DELETE /circles/:circleId/membership`. For a member, `DELETE /circles/:circleId/members/:personId`, and `PUT` to its `/role`, `/city` and `/confirmation`                                                                           |
| Stories            | `POST /circles/:circleId/threads`, `GET /threads/:threadId`, `PUT /threads/:threadId/heard`, `DELETE /threads/:threadId/link`, `POST /uploads`, `POST /threads/:threadId/turns`, `GET /turns/:turnId/audio`, `PUT /turns/:turnId/speaker-confirmation`, `DELETE /turns/:turnId` |
| Words and shows    | `POST /turns/:turnId/words`, `GET /circles/:circleId/words`, `GET` `PUT` `/turns/:turnId/show`                                                                                                                                                                                  |
| Passkeys           | `POST /accounts/passkey`, `POST /sessions/passkey`, `POST /invitations/accounts/passkey`, each after the same address with `/options`                                                                                                                                           |
| Recovery           | `POST /recoveries/options`, `POST /recoveries`                                                                                                                                                                                                                                  |
| Ways in            | `GET /me/ways-in`, `POST /me/proofs`, `POST /me/passkeys/options`, `POST /me/passkeys`, `POST /me/passkeys/:passkeyId/removal`, `PUT /me/password`, `POST /me/recovery-codes`                                                                                                   |
| Invitations        | `POST /circles/:circleId/invitations`, `POST /invitations/lookup`, `POST /invitations/accounts`, `POST /invitations/acceptance`, `POST /invitations/refusal`                                                                                                                    |
| Private link       | `GET /question`, `POST /question/uploads`, `POST /question/answer`                                                                                                                                                                                                              |
| Media              | `POST /media`, `POST /media/:mediaId/completion`, `GET` `DELETE` `/media/:mediaId`                                                                                                                                                                                              |
| Timelines          | `GET /me/timeline`, `GET /circles/:circleId/timeline`                                                                                                                                                                                                                           |
| Posts              | `POST /posts`, `GET` `DELETE` `/posts/:postId`, `PUT` `DELETE` `/posts/:postId/circles/:circleId`                                                                                                                                                                               |
| Letters            | `POST /circles/:circleId/letters`, `GET /letters`, `GET` `DELETE` `/letters/:letterId`, `DELETE /letters/:letterId/copy`. By post, `city_needed` says whose city is missing                                                                                                     |
| Letter drafts      | `POST /letter-drafts`, `GET /letter-drafts/:draftId`                                                                                                                                                                                                                            |
| Letters translated | `POST /letters/:letterId/translations`                                                                                                                                                                                                                                          |
| Memories           | `GET` `POST` `/memories`, `GET /circles/:circleId/memories`, `GET` `PUT` `DELETE` `/memories/:memoryId`, `PUT` `DELETE` `/memories/:memoryId/circles/:circleId`                                                                                                                 |
| Voices             | `GET` `PUT` `DELETE` `/me/voice`, `GET /circles/:circleId/voices`. `PUT` is the only way to say yes                                                                                                                                                                             |
| Stories read aloud | `GET /tales`, `GET` `POST` `/circles/:circleId/readings`, `GET` `DELETE` `/readings/:readingId`. Asking twice gives the same one                                                                                                                                                |
| Children           | `GET /me/children`, `POST /circles/:circleId/children`, `GET` `PUT` `DELETE` `/children/:childId`, `GET /children/:childId/preview`, `GET /children/:childId/stories`, `PUT` `DELETE` `/children/:childId/stories/:turnId`, `POST /children/:childId/view`                      |
| Child's view       | `GET /child-view`, `GET /child-view/stories/:turnId`, `POST /child-view/exit/options`, `POST /child-view/exit`                                                                                                                                                                  |
| Voice helper       | `POST` `DELETE` `/helper/sessions`                                                                                                                                                                                                                                              |
| Closing            | `POST /circles/:circleId/closure`, `POST /me/closure`                                                                                                                                                                                                                           |
