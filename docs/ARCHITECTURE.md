# How the parts fit together

```mermaid
flowchart LR
  web["web: the screens"] -->|"/api"| http["api/http: routes and checks"]
  shared["shared: the contract"] -.-> web
  shared -.-> http
  http --> access["access: who may do what"]
  http --> core["core: what Anvaya does"]
  core --> access
  core --> jobs["jobs: slow and paid work"]
  core --> ports["ports: what we need from outside"]
  jobs --> ports
  ports --> real["Supabase, R2, Sarvam, Resend"]
  ports --> stand["stand-ins on your computer"]
```

| Folder                  | What is in it                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `shared/`               | The contract: every request, answer and error, written once with Zod. The server and the website both follow it |
| `web/`                  | The website, in React and Vite                                                                                  |
| `api/src/http/`         | The only place that knows about requests, answers and cookies                                                   |
| `api/src/access/`       | The only place that decides who may see or do something                                                         |
| `api/src/core/`         | What Anvaya does. One folder for each part, used only through its `index.ts`                                    |
| `api/src/jobs/`         | Work for later: writing down, translating, reading aloud. The daily limit on spending is here                   |
| `api/src/integrations/` | The outside services, each behind an interface in `ports.ts`                                                    |
| `api/src/worker/`       | How it runs on Cloudflare                                                                                       |
| `db/migrations/`        | The database, as numbered SQL files that only move forward                                                      |
| `tests/`                | `unit`, `integration`, `behaviour` (SPEC.md), `journeys` (use cases), `smoke`, `postgres` and `browser`         |
| `teaser/`               | One page for the address until the app is there. A Worker of its own, without code                              |
| `evals/`                | Whether the AI's answers are any good                                                                           |

## What happens to a request

1. The router finds it in the contract, and checks where it came from and who is asking.
2. `can()` decides whether this person may do this. If not, they get `not_found`.
3. The part in `core/` does it, in one database transaction.
4. The answer is checked against the contract. A field that nobody declared never leaves.
5. Slow work is only noted down. It runs afterwards, and the screen asks again.

Whatever ends what somebody can see wraps the change in `whileWatched`, or calls `startAnew` when it is too big to list. Both are in `api/src/access/sight.ts`.
That tells open screens and ends links to files. A new kind of thing says in `sight-kinds.ts` who sees it, and `tests/unit/ending-sight.test.ts` fails for code that forgets either.

## Which services it uses

Each is a setting, so another can take its place. On your computer they are all stand-ins, which cost nothing.

| For                          | Live                                         | On your computer               |
| ---------------------------- | -------------------------------------------- | ------------------------------ |
| Database                     | Supabase's Postgres                          | PGlite, a Postgres in a folder |
| Signing in                   | Our own passkeys, and Supabase for passwords | A made-up one                  |
| Recordings, pictures, videos | Cloudflare R2                                | A folder                       |
| Speech, translation, voices  | Sarvam AI                                    | Made-up answers                |
| Looking at what is shared    | Sarvam AI, and Cloudflare for small copies   | Finds only what a test marked  |
| Emails                       | Resend, or none                              | Printed in the terminal        |
| Running it                   | Cloudflare Workers                           | Node                           |
