# Releasing

Two buttons bring something new to families. You can press both from a phone, in GitHub under **Actions**. Only an owner can, and only on `main`.

| Button      | What it does                                                    | What it never does              |
| ----------- | --------------------------------------------------------------- | ------------------------------- |
| **Release** | Tests what is on `main`, gives it a number, and writes the note | Touch what is live, or its keys |
| **Deploy**  | Puts one release online, and puts the old one back if needed    | Deploy a branch, or test again  |

## Release

1. **Actions**, **Release**, **Run workflow**.
2. **check only** shows the note and the score, and makes nothing. **release** makes the release when all is well.
3. Tick the two boxes only when it is true: you tried this on real phones, with an iPhone, and somebody who speaks Tamil read it. The note says that you said so.
4. Leave the number empty. It takes the next one: the middle number goes up when the requests or the database changed, the last one otherwise. A number is never used twice.

It works on what `main` was when you pressed. These must go well, or there is no release:

- **Every test**, also in Postgres and in a browser.
- **What people have now goes on working.** No page that is open breaks, by the rules in [API.md](API.md#the-version). Nothing that families made is lost by new migrations. And the release that is live still works with the changed database.
- **The live test**, when the keys of the testing place are saved. Without them it is left out, and the note says so. When nobody could look whether they are saved, there is no release. With the repository variable `LIVE_TEST` set to `required`, there is no release without it. Set that before families come. **Deploy** refuses such a release then anyway.
- **The design that goes online** is there and complete. See [which design goes online](#which-design-goes-online).
- **Help for somebody who isn't well**, as soon as the app has screens. See [the film](#the-film).

A migration that removes something on purpose says so in a line of its own: `-- gone on purpose: table.column`. For a change that breaks open pages there is no way around it. It needs a new version of the API beside the old one.

Then both owners get one message, as an issue called `Release v0.2.0`. How the deployment went is told there too.

## Which design goes online

[online.json](../online.json) says it, and nothing else does. A pull request changes it.

```json
{ "design": "app", "front": "teaser" }
```

- `design` is `app`, the design in `web/`, or `lamp`, the one in `web-lamp/`. The grey one never goes online.
- `front` is what people see at the address itself. With `teaser` the design is behind it, at every other address. With `design` it is right there, and the teaser moves to `/teaser`. Addresses of its films, such as `/#demo-day-1`, still lead to them, because we gave them to others. **To show the lamp to everybody, change both.**

Everything follows from it: what is built (`npm run build:online`), what is filmed and scored, whose helplines are checked, which changes the note calls new on the screen, and what `npm run untranslated` begins with. The rules for the browser are the same for every design. What the page behind a private link says aloud is the same too, because each has it from `web/src/copy/answer-page/`.

**Release** and **Deploy** stop with a plain sentence, before anything is touched, when that design isn't there or can't be built. They stop as well when it would be in front and isn't complete: it needs a title, an icon, and every step of [FRONTEND.md](FRONTEND.md) that a film needs. In front, **Release** also wants every flow played to its end. A pull request that changes `online.json` is red for the same reasons, and it opens the design in a real browser, from the real Worker at its real address.

Going back brings the older design back as well, because each release has its own `online.json`.

## How sure we are

The note ends with a number from 0 to 100. Fixed rules count it, never an AI, and every line says what would raise it. What wasn't tested counts nothing, and is named. The first release has nothing to compare with, so it misses those points too. The owners decide the weights, in [score.js](../scripts/release/score.js).

It is no gate. Read which lines are low, and decide.

## Deploy

1. **Actions**, **Deploy**, **Run workflow**.
2. Leave the tag empty for the newest release, or type one, such as `v0.1.0`.

It deploys only what a run of **Release** made, and touches nothing when:

- the tag was moved since
- something else went live since the release was made, because nobody tried the two together. Make a new release
- Sarvam refuses the key
- it wasn’t made by a run of **Release** on `main` that found it can be released, whoever says so
- the design in it isn't there or isn't complete
- only the failed part of an old run is started again. Choose **Re-run all jobs**

Afterwards it asks three times whether the new version answers, and lets a made-up family try it once. That costs less than half a rupee. When a daily limit stops the family halfway, or Sarvam doesn't answer, the owners are told that it is live but wasn't tried to the end.

| What happened                         | What is live then                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| It stopped before anything changed    | The same as before                                                                                                         |
| The new one isn't well, or you cancel | The one before is put back by itself. Changes to the database stay, and **Release** tried that the old one works with them |
| It was the very first                 | It stays, well or not, because there is nothing to put back                                                                |
| It says nobody knows how far it came  | Its machine died. The message says what answers now. Look at once                                                          |
| It says it could NOT put it back      | Look at once. At Cloudflare, open the Worker `anvaya`, then **Deployments**, choose the one before, and press **Rollback** |

**Going back later:** run **Deploy** with the older tag. It first tries whether that release works with the database as it is now, and refuses if not. Then the way is forward: repair it, and release again. The note of the newer release says when going back undoes a repair that keeps people safe.

How each deployment went is kept in small files beside the release, called `state-….json`. Leave those, and `release.json` too. If somebody deleted `release.json` of the release that is live, **Release** stops. Then delete that whole release on GitHub, but not its tag, and run **Release** again. It compares with the release before that one, or with nothing, and not with what is live. So look closer than usual, and stay there after deploying. The title only shows it, so you may change that. Leave GitHub's setting for immutable releases off: with it, nothing could be written down there.

After saving a new key, run **Deploy** again with the same release. A changed setting in `api/wrangler.jsonc` needs a new release.

## Once, on a computer

Under **Settings**, **Rules**, make a ruleset for tags that match `v*`, and forbid changing and deleting them. **Deploy** notices a moved tag anyway. This stops it from being moved. If one was moved before, the message says to which commit to put it back.

## The film

**Release** plays the design that goes online with a made-up family, on exactly the commit that it tests, and films it as [integrate-it](INTEGRATE_IT.md) does. The film, the moving pictures and the screenshots are files of that release, and the note shows them. They stay as long as the release does. They come a few minutes after the owners were told.

Whether somebody who isn't well is shown help is a line of its own in the note, and the first thing it says when not. It counts no points, because it is a must: once the app has screens that can be played, there is no release unless every helpline is seen there and can be tapped. While there are none, it is only named.

A film that can't be made stops no release while the teaser is in front. The note then says why there is none, and its points are missing. Until the first screens have the step names of [FRONTEND.md](FRONTEND.md), there is none.

The release called `films` is no version of Anvaya. integrate-it keeps the films of open pull requests there, and neither button ever takes it.
