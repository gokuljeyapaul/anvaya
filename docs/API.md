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

## What stages 11 to 19 add

Each is agreed in detail in its own pull request.

| For                | Requests                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile            | `GET` `PUT` `/me`                                                                                                                                                           |
| Circle             | `PUT /circles/:circleId/members/:personId/role`, `DELETE /circles/:circleId/membership`                                                                                     |
| Media              | `POST /media`, `POST /media/:mediaId/finish`, `GET` `DELETE` `/media/:mediaId`                                                                                              |
| Timelines          | `GET /timeline`, `GET /circles/:circleId/timeline`                                                                                                                          |
| Posts              | `POST /posts`, `GET` `DELETE` `/posts/:postId`, `PUT` `DELETE` `/posts/:postId/circles/:circleId`                                                                           |
| Letters            | `POST /circles/:circleId/letters`, `GET /letters`, `GET` `DELETE` `/letters/:letterId`, `DELETE /letters/:letterId/copy`. By post, `city_needed` says whose city is missing |
| Memories           | `POST /memories`, `GET` `PUT` `DELETE` `/memories/:memoryId`, `PUT` `DELETE` `/memories/:memoryId/circles/:circleId`                                                        |
| Voices             | `GET` `PUT` `DELETE` `/me/voice`, `GET /circles/:circleId/voices`. `PUT` is the only way to say yes                                                                         |
| Stories read aloud | `GET /tales`, `GET` `POST` `/circles/:circleId/readings`, `GET` `DELETE` `/readings/:readingId`. Asking twice gives the same one                                            |
| Children           | `POST /circles/:circleId/children`, `GET` `PUT` `DELETE` `/children/:childId`, `GET /children/:childId/shelf`                                                               |
| Voice helper       | `POST` `DELETE` `/helper/sessions`                                                                                                                                          |
| Closing            | `DELETE /circles/:circleId`, `DELETE /me`                                                                                                                                   |
