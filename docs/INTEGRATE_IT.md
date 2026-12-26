# integrate-it: see a design run on the real backend

For owners, meaning whoever has `admin` on this repository. Put the label `integrate-it` on a pull request that changes a design: `web-grey/`, `web-lamp/`, or the screens, components or styles in `web/src/`. About ten minutes later it has a comment with a film, or fifteen when the design has every story.

**Nothing happens within a minute?** Then the branch is older than this job, or it has conflicts with the branch it is meant for, and GitHub starts nothing by itself, also not after the next push. Start `integrate-it` by hand: Actions, `integrate-it`, "Run workflow" on `main`, with the number of the pull request. It needs the label, and the same people may do it. That works for any branch, however old, whatever it is meant for, and with conflicts. A pull request that is meant for another branch than `main` starts by itself when that branch has this job.

1. GitHub is asked whether the author and whoever put the label on, pushed last or runs it again are owners. Each job that writes something asks that anew. If not, or if the branch is in a fork, nothing happens. Only somebody with write access is told why.
2. The pull request becomes a draft. While the label is on it stays one: to make it ready, take the label off first.
3. The pull request is put together with today's `main`, also when it is meant for another branch. Where both changed a file that only the design has, or a harmless one such as `.prettierignore` or a page of these docs, the pull request's version of that whole file counts, and the comment names it. Conflicts anywhere else (`api/`, `db/`, `shared/`, `scripts/`, `tests/`, packages, and the parts of `web/src/` that every design uses) stop it, and somebody has to merge `main`. The backend starts in rehearsal with a made-up family. Each flow in `scripts/integrate/flows.js` is played on a phone of 390x844, by its [step names](FRONTEND.md).
4. The comment says which flows were played to the end, and at which step the others stopped. It has pictures, short GIFs and a link to the film, and is written anew each time.

5. After that comes [a tour](#a-tour-for-a-design-that-isnt-done) of what the flows didn't get to, and what is new since the last run.

**Somebody isn't well** is a short play of its own, not in the whole film. A question is asked for which `check.help` is true, and the design has to show whom to call, to be read and tapped: the numbers `helpFor` puts first at once, and the others and the link for abroad after one tap on `help.more` at most. If it doesn't, the comment says that before everything else. It is a gap of the design, so no issue is opened.

**Four more stories** are filmed after these, if a design has them: a memory that is nearly shared, a voice that is lent, a question with two answers, and a story for Kuttima. The steps are in [FRONTEND.md](FRONTEND.md#four-more-stories). A design without them, or with only a part, isn't worse for it: one line says "Not there yet", and nothing of them is in the film. When time is short, they are left out first.

## A tour, for a design that isn't done

A design may have only two pages, or no step names at all. Then it is shown page by page, on the same phone, with the name of each page below it:

- The pages are found in the design itself: the addresses in its code are opened in the running app, and whatever isn't its "nothing here" page is a page. So a new page needs no list of ours.
- Everybody sees what is theirs: nobody signed in, somebody new, Ravi with an invitation, Arjun with his family, and Appa with a private link.
- What everybody does at first is tried by what is written on the buttons and beside the fields: sign up, start a circle, invite, join, sign in. Nothing is tapped that takes something away.
- What is missing or broken is said in the film and in the comment: a page that shows nothing, has only a title, shows `[object Object]`, or breaks, and a button after which nothing happens.

The names it looks for are in `scripts/integrate/tour/tries.js`, in English. The flows with step names come first and stay the better film, because they tell a story. When all of them are played to the end, the tour has films of its own and isn't in the whole film.

**What a push added** is said on top: new pages, flows that got further, what is better, and what broke. It is compared with the run before, which the comment remembers in a line that nobody sees.

Write "step 4: ..." below it to say something about a step. A new push films it again, and ends a film still being made.

## Screens and backend together

A pull request that also changes `api/`, `db/` or `shared/` is played twice more, quickly and without a film: with the backend of `main`, and with its own. Only what it changes itself counts, not what an old branch lacks. The comment says whether the screens need the change, work without it or are broken by it. The film shows them with `main` when they work there. Otherwise its title says that the change isn't approved yet. The backend part goes into the branch `backend-of/<number>`, on top of `main`, for a pull request of its own that you open. Each push puts what is new on top, never by force, and not when somebody has worked there. GitHub starts no checks for what a workflow writes, so for `verify` push once there, after which the branch is yours, or close and open its pull request. The comment has a link to it and to `verify`, names what is plain to see, such as a migration's number that is taken, and lists workflows, scripts, packages, evals, how the backend goes live and orders for coding models to look at yourself. The branch goes when the pull request is closed, unless somebody has worked there or it has a pull request of its own that is open.

## What becomes an issue

Only what is proven, and with two backends only what neither can do: a request that fails with 5xx, one that the backend doesn't know, or something marked `data-needs-backend="what the screen needs"`. Each gap has one issue with the label `needs-backend`, and there are at most 5 new ones for each run, and 10 a day. Close one, and it stays closed. A step that isn't built yet is only a line in the comment, and so is a design without step names.

## What the film shows, and what it doesn't

- The screens, the backend and its database are real. **The AI is rehearsed:** it always writes down the same story, whatever was said. The film shows its translations as a real one would write them. The voice is a made one.
- It has no sound. The numbered subtitles are also a file, for a voice later. It says nothing about how good Sarvam's answers are, how fast the live app is, or how it looks on an iPhone. Long waits are cut out.
- It never stops a merge: `verify` doesn't know about it.

## Where things are kept

Anybody can see the pictures and films, as they can see this repository. They are files of one prerelease called `films`, never in the history of the code. A new run replaces them, and closing the pull request removes them. After a merge, the whole film stays for 30 days, and the comment says until when. It goes with the next pull request that is closed after that. Everything is also kept with the run for 7 days, with `errors.txt` for whoever builds the screens.

## For whoever changes it

- `play.yml` only starts code and films it. Another workflow can use it with `commit`, `designs`, and `patch` for an artifact that holds `changes.patch`. With `exactly`, it isn't put together with `main` first: [Release](RELEASING.md) films that way. It has no secret and may write nothing.
- It isn't started by `pull_request_target`, which would also begin with conflicts and on old branches. GitHub would then give every job, also for a fork, the rights of `main`, with only our own check in between, and the code of a pull request would run beside the caches of `main`. The start by hand gives the same film without that.
- What it leaves behind is untrusted. `scripts/integrate/untrusted.js` decides what is used of it. The jobs that may write run only the scripts of `main`, so a change to those works after its merge.
- Try it here, with ffmpeg and Chrome: `DESIGNS=app node scripts/integrate/film.js film`. `CHROME` says where Chrome is.
- `cache-mode: none` keeps this code away from every cache, because the deploy with the live keys could read one.
- Whoever may push to this repository could change the workflow in their own branch. The check for owners keeps strangers and accidents out, not somebody with write access.
