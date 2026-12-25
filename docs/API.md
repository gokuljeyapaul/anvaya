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
- When someone who was here already joins, each member says whether it is them: `PUT /circles/:circleId/members/:personId/confirmation` with `{ "isThem": true }`. It answers with the circle, where every member has `invitedBy` and `confirmed`: `waiting`, `yes`, `no`, or null when there is nothing to say. After a no, anything private to them is `said_not_them`.
- A phone app sends our own address as `Origin`, and its signing name goes in `PASSKEY_ORIGINS`.

## A child's view

- `GET /children/:childId/preview?turnId=…&title=…` answers `{ story, mark }`. `PUT /children/:childId/shelf/:turnId` takes the same `title` and that `mark`. If anything has changed since, it is `look_again`. A story that isn't judged gentle is `not_for_children`.
- `POST /children/:childId/view` turns this session into the child's. Until it is left, every request except the four under `/child-view` is `403 child_view_open`, also signing in and private links. Someone with neither a password nor a passkey gets `way_in_needed`.
- `DELETE /child-view` takes `proof`: `{ password }` or `{ passkey }`. For a passkey, first `POST /child-view/proof`.
- If the profile goes while the view is open, the phone gets `sign_in_required`. It never becomes the adult's again without signing in.
- Signing in on a phone that is signed in already ends its old session. If that one has become a child's view meanwhile, the answer is `child_view_open` and the new session ends instead. If it has been replaced meanwhile, it is `sign_in_required`.
- `scenes` holds only an approved puppet show, and is empty without one. This is an alpha feature, and a screen has to say so.

## What stages 11 to 20 add

Each is agreed in detail in its own pull request.

| For                | Requests                                                                                                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Profile            | `GET` `PUT` `/me`                                                                                                                                                                                                                                |
| Circle             | `PUT /circles/:circleId/members/:personId/role`, `PUT /circles/:circleId/members/:personId/confirmation`, `DELETE /circles/:circleId/membership`                                                                                                 |
| Passkeys           | `POST /accounts/passkey`, `POST /sessions/passkey`, `POST /invitations/join/passkey`, each followed by the same address with `/finish`                                                                                                           |
| Recovery           | `POST /recoveries`, `POST /recoveries/finish`                                                                                                                                                                                                    |
| Ways in            | `GET /me/ways-in`, `POST /me/proofs`, `POST /me/passkeys`, `POST /me/passkeys/finish`, `DELETE /me/passkeys/:passkeyId`, `PUT /me/password`, `POST /me/recovery-codes`                                                                           |
| Media              | `POST /media`, `POST /media/:mediaId/finish`, `GET` `DELETE` `/media/:mediaId`                                                                                                                                                                   |
| Timelines          | `GET /timeline`, `GET /circles/:circleId/timeline`                                                                                                                                                                                               |
| Posts              | `POST /posts`, `GET` `DELETE` `/posts/:postId`, `PUT` `DELETE` `/posts/:postId/circles/:circleId`                                                                                                                                                |
| Letters            | `POST /circles/:circleId/letters`, `GET /letters`, `GET` `DELETE` `/letters/:letterId`, `DELETE /letters/:letterId/copy`. By post, `city_needed` says whose city is missing                                                                      |
| Memories           | `POST /memories`, `GET` `PUT` `DELETE` `/memories/:memoryId`, `PUT` `DELETE` `/memories/:memoryId/circles/:circleId`                                                                                                                             |
| Voices             | `GET` `PUT` `DELETE` `/me/voice`                                                                                                                                                                                                                 |
| Stories read aloud | `GET /tales`, `POST /circles/:circleId/readings`, `GET` `DELETE` `/readings/:readingId`                                                                                                                                                          |
| Children           | `GET /me/children`, `POST /circles/:circleId/children`, `PUT` `DELETE` `/children/:childId`, `GET /children/:childId/preview`, `GET /children/:childId/shelf`, `PUT` `DELETE` `/children/:childId/shelf/:turnId`, `POST /children/:childId/view` |
| Child's view       | `GET` `DELETE` `/child-view`, `GET /child-view/stories/:turnId`, `POST /child-view/proof`                                                                                                                                                        |
| Voice helper       | `POST` `DELETE` `/helper/sessions`                                                                                                                                                                                                               |
| Closing            | `DELETE /circles/:circleId`, `DELETE /me`                                                                                                                                                                                                        |
