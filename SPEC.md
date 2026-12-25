# Anvaya: specification

Anvaya helps a family ask for a story, hear it in the teller's own voice, understand it across languages, and keep its words.

**Track:** Call Family More, Sarvam Year-End Hackathon
**Build window:** 12 AM IST Dec 25 to 12 AM IST Dec 30, 2026
**Status:** stages 1 to 10 have a tested backend. Stages 11 to 19 are next. There are no screens yet. [BUILD_PLAN.md](docs/BUILD_PLAN.md) has the detail.

People in the examples: Arjun (36, Berlin) asks, Appa tells, Diya (7) listens, Paati is invited later.

## How to read this

The journey has nineteen stages. Stages 1 to 10 follow one story. Stages 11 to 18 are the family's shared life around it, and stage 19 keeps the house clean. Each check has a number: 3.2 is the second check of stage 3. Automated tests use the same numbers in their names. A stage is done when all its checks pass.

## Rules that apply everywhere

1. The original recording is stored before any AI runs, and is never changed.
2. Every request passes one access check: `can(person, action, thing)`.
3. AI results are stored separately and can be remade or deleted.
4. Only `integrations/` knows about Supabase, Sarvam or email.
5. Paid calls need consent and room in the daily limit (₹75 to start).
6. AI voices are always labelled. A person's voice is cloned only if they agree.
7. No streaks, no endless feed, no adverts. A timeline comes in pages and has an end.
8. No real family recordings, names or keys in the public repository.
9. Limits such as circle size, file size and travel times are settings, not numbers in the code.

## The journey

### 1. Start a circle

Arjun signs in, creates his family circle and adds Appa as a person.

- **1.1** Arjun can start with Google, or with an email and password.
- **1.2** Appa exists in the circle before he has any login.

### 2. Ask a question

Arjun records or types a question. It is translated and read aloud in Appa's language. Arjun shares a private link in any app he likes.

- **2.1** Appa's private link opens only this question.
- **2.2** A cancelled or expired link can't be used to record.

### 3. Appa answers

Appa opens the link, hears the question and talks. Every instruction is also spoken. Before sending, he says whether Anvaya may write his story down and translate it. If he says no, Arjun still gets the recording.

- **3.1** Appa can send his first story without signing in.
- **3.2** That link lets him answer once and see nothing else.
- **3.3** If the connection drops, his recording isn't lost.

### 4. Understand the story

Sarvam transcribes with a time for every word, translates each line, and suggests words worth keeping and a next question.

- **4.1** The original plays even if every AI step fails.
- **4.2** No paid call is made after the daily limit is reached.

### 5. Listen and keep

Arjun hears Appa with captions, taps a word to hear it again, and keeps it in Our Words.

- **5.1** Only Arjun can hear the story until he confirms it's Appa.
- **5.2** Tapping a word plays it in Appa's own voice.

### 6. Watch the story

A gentle story can be watched as a shadow-puppet show, in the spirit of tholu bommalattam, while Appa's own recording plays. Details are below.

- **6.1** Every scene points to words Appa really said, or it is dropped.
- **6.2** Only puppets from our own set appear. If one is missing, his word appears instead.
- **6.3** A show is offered only when a story is judged gentle. Sad, unsure, recipe and quick replies are not.
- **6.4** Nobody else sees the show until Arjun has previewed it, and he can remove any scene.
- **6.5** If the theatre fails, the original story still plays.

### 7. Reply, and Appa joins

Arjun replies, then invites Appa by email. Appa joins with a password to hear the reply. After his first story, or once he has joined, no private link works for him any more. Replies stay between the two of them.

- **7.1** Hearing replies and answering again always need a sign-in.
- **7.2** The story Appa told before joining is still his afterwards.

### 8. Come back

Someone who already has an account returns, usually from a link.

- **8.1** Someone still signed in goes straight to Home, with no password.
- **8.2** After signing in, they land on the story or reply their link was for.
- **8.3** A link opened from the wrong account shows nothing of the story.
- **8.4** A password reset never reveals who has an account, and signs out other phones.
- **8.5** Signing out, or being removed from a circle, ends access at once.

### 9. Invite more family

Arjun invites Paati by email. She can join, say no, or ignore it. If she already has an account, she signs in with that email and accepts. Stories she told before then stay hers.

- **9.1** An invitation works once, only for the invited email, for 7 days.
- **9.2** Opening or ignoring it never adds anyone.
- **9.3** Members of one circle can't see another circle's stories.

### 10. Delete a story

Someone who told a story changes their mind. Their recording goes too, and a reply can be deleted the same way.

- **10.1** Deleting a story also deletes everything made from it, including scenes and kept words.
- **10.2** Only the person who told a story can delete it.

### 11. Circles and profiles

Arjun is a core member of one circle and an ordinary member of another. A core member runs a circle: they invite people by email, remove them and look after children's profiles.

- **11.1** A circle holds up to 15 people, and up to 5 of them can be core members. Both numbers are settings.
- **11.2** One person can belong to many circles, and be a core member of several.
- **11.3** A circle always keeps at least one core member.
- **11.4** Everyone has one profile: name, language, city and time zone, plus a picture if they like. The city is typed in, never taken from their phone.
- **11.5** Being in two circles never shows one circle to the other.
- **11.6** When asking a question, a core member chooses whether it can be answered from a private link without joining. If they don't choose it, the person must join first.

### 12. Media

Voice, pictures, video and handwritten pages all go through one door.

- **12.1** Only the kinds and sizes we allow are accepted, checked from the file itself and not its name.
- **12.2** A file can be opened only by someone who can see the thing it belongs to, through an address that soon expires.
- **12.3** The place a picture was taken, and other hidden details, are never shown to anyone else.
- **12.4** Deleting something deletes its files.

### 13. Timelines

Everything that happens is an entry on a timeline. Each circle has one, and each person has their own.

- **13.1** An entry has two dates: when it arrived, and when it happened if anyone knows. "1974" and "June 1974" are good enough.
- **13.2** A personal timeline brings together everything its owner can see in all their circles, and their own private things.
- **13.3** Something private is seen by nobody else until its owner shares it, and it can be shared with one circle and not another.
- **13.4** Entries come in a steady order, a page at a time, with none missed or repeated when new ones arrive.
- **13.5** Someone removed from a circle loses its entries at once, everywhere.
- **13.6** Questions, stories and replies follow the rules they already have. A timeline never shows one to someone who couldn't open it before.

### 14. Messages and letters

Anyone in a circle can send words, voice, a picture, a video or a photo of a handwritten page, to one person or to the whole circle. It can go now, at a chosen time, or as a letter that travels.

- **14.1** A letter takes about as long as the post would between the two cities. Chennai to Singapore takes 3 days.
- **14.2** Until it lands, the person it's for sees only that a letter is on its way and from whom. They can't see what's inside, even through the API.
- **14.3** The sender can take it back until it lands.
- **14.4** It lands once, at the right moment in any time zone, even if the server was asleep.
- **14.5** If either person leaves the circle before it lands, it isn't delivered.
- **14.6** Someone who can't or won't type can speak a letter. It is written neatly, and they see or hear it before it goes. Their recording can go with it.
- **14.7** A handwritten page or recipe card can be read and typed out. The picture always stays beside it, because the reading may be wrong.
- **14.8** A letter can be read in the reader's own language, with the original one tap away. A family's private letter is translated only if its writer has allowed AI.

### 15. Memories

A memory gathers pictures, videos, stories and letters under a title. People choose what goes in, and nobody's face is recognised.

- **15.1** A memory starts private, and its owner chooses which circles see it.
- **15.2** Sharing a memory never shares something its owner couldn't share by itself.
- **15.3** If something in it is deleted, it disappears from the memory too.

### 16. A story in someone's voice

Any adult member can lend their voice, so a story such as the Ramayana can be read in it.

Our shelf holds tales told in our own words. A story that somebody told in a circle is free words too: anyone can type one, and whoever holds a private link can answer. So a copied voice never reads one, with a single exception: its owner's own story, when they ask for it themselves while signed in. Anyone who may hear a story can have it read in the standard voice.

- **16.1** A voice is used only after that person has recorded a short sample for this purpose and said yes. A story, letter or post is never used as a sample.
- **16.2** Without a yes, the story is read in a standard voice.
- **16.3** It is always labelled as made by AI, and names whose voice it is.
- **16.4** They can say no at any time. The sample and everything made with it are deleted.
- **16.5** It reads only stories from our shelf. Nobody can type words for someone else's voice to say.
- **16.6** The sample isn't kept as a saved voice at the AI company. It is sent with each request.

### 17. Children

- **17.1** A child's profile always belongs to a core member who is their parent or guardian. It has no email, password or sign-in.
- **17.2** That adult opens the child's view, which shows only what they approved for children.
- **17.3** A child's voice is never copied.
- **17.4** A story read aloud can come with a puppet show, only in a child's view. This is an alpha feature.
- **17.5** Removing the child's profile removes everything kept for them.

Sarvam has no video generation, so the show is drawn from our own puppets. A video model could be added later through `integrations/`.

### 18. The voice helper

Paati presses one large button and talks: "Any new messages?", "Play the one from Arjun", "Send a message to Arjun". The helper answers in her language and does it for her. It is for anyone who finds screens hard. Every screen also works without it.

- **18.1** It can check for news, play something, ask a question, record a message and send it, and nothing else. It can't delete, invite, remove, share, or change a setting or a consent.
- **18.2** It can never do or see more than the person it is helping. It holds a pass for that person alone, which ends with the conversation.
- **18.3** Before sending, it says who it is for and what it says, and waits for a clear yes. If two people could be meant, it asks which.
- **18.4** A message goes in her own recorded voice. The helper never speaks as her.
- **18.5** It listens only after she presses the button, shows that it is listening, and stops when she does or after a silence.
- **18.6** It says it is a computer. It plays family messages but never makes up what one says.
- **18.7** If it fails or the day's money runs out, the same buttons are still there.

It is used only by someone who has allowed AI. The words in a message are never treated as instructions to the helper.

### 19. Housekeeping

Anvaya clears up after itself in the database, in file storage and at outside services. How long each thing is kept is a setting. The same clean-up runs every night, or whenever we ask.

- **19.1** Every kind of thing below has its own setting, in days or `never`. A wrong value stops the app from starting.
- **19.2** Asking for a clean-up by hand first shows only what would go: how many and how big, never a name or a word. Nothing goes until it is confirmed.
- **19.3** It works in small batches, can be stopped and run again safely, and never holds up families using the app.
- **19.4** It finds files that no record points to, and records whose file is missing. The first are removed after a day. The second are reported, never guessed at.
- **19.5** A family's own things are never cleared by age unless that setting has been turned on. It is off by default.
- **19.6** Closing a circle removes everything in it, everywhere. So does closing an account, apart from what belongs to other people.
- **19.7** Everything can be wiped in one go when the hackathon ends. In the live app that needs the app's name typed in, and is never run by a schedule.
- **19.8** Each run leaves a short record of what kind, how many and when, and nothing else.

| Kept for                                        | Setting               | To start with |
| ----------------------------------------------- | --------------------- | ------------- |
| Uploads never used                              | `KEEP_UNUSED_UPLOADS` | 1 day         |
| Files that belong to nothing                    | `KEEP_LOST_FILES`     | 1 day         |
| Links and invitations, after they end           | `KEEP_ENDED_LINKS`    | 30 days       |
| Events and AI jobs, once done                   | `KEEP_FINISHED_WORK`  | 7 days        |
| Events and AI jobs that failed                  | `KEEP_FAILED_WORK`    | 30 days       |
| Records of clean-ups, and of what each day cost | `KEEP_RECORDS`        | 90 days       |
| Circles nobody has opened                       | `KEEP_QUIET_CIRCLES`  | `never`       |

## Stage 6 in detail: the shadow theatre

Sarvam's product list has no image or video generation. Sarvam directs the scenes, and Anvaya draws them from its own puppet set.

**Steps**

1. Sarvam Prism reads the transcript and picks its kind (`memory`, `tale`, `recipe`, `other`) and mood (`gentle`, `sad`, `unsure`). It gives a probability for each, and only a story it is very sure is gentle counts as `gentle`. This comes after the captions, so the theatre never uses up money they need.
2. Only if a show can be offered does Sarvam-105B read it and suggest scenes, so no money goes on scenes nobody will see.
3. The show is offered only for a `memory` or `tale` that is `gentle`. Anything `unsure` is not offered.
4. It is asked for 3 to 8 scenes, using only puppets from `shared/src/puppets.ts`. A very short story may have fewer.
5. The backend checks every scene and drops any that fails. If none is left, no show is offered.
6. Arjun previews, removes scenes if he wants, and approves.
7. The puppets move in time with the original recording.

**A scene**

| Field                  | Meaning                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `from_word`, `to_word` | Which transcript words it covers. These also give its start and end times.                                                                                |
| `quote`                | His own words for that range, exactly as transcribed. The model must quote them too: it may tidy the spelling of one word in four, but not change a word. |
| `place`                | One place from the set, or none                                                                                                                           |
| `people`               | Up to 3 from the set                                                                                                                                      |
| `objects`              | Up to 3 from the set                                                                                                                                      |
| `action`               | One of: enter, talk, eat, laugh, cry, surprise, grow, vanish                                                                                              |
| `imagined`             | True for things said in jest or imagined, such as the tooth tree. Shown in a different light.                                                             |
| `missing_word`         | A word shown on screen when no puppet fits                                                                                                                |

**First puppet set, about 20 pieces**

- People: child, father, mother, grandmother, grandfather
- Places: home, school, village street, temple, riverbank
- Objects: murukku, tooth, tree, lamp, bicycle, letter, cow, tortoise, hare, rain

**What the checks can and can't promise.** Matching the quote proves the words were said. It doesn't prove the picture is right, which is why Arjun previews every show. Mood detection can also be wrong, so Arjun can always turn a show off, and so can Appa once he has joined. If Appa turns it off, it stays off.

**Test story:** the swallowed tooth. Expected scenes: the boy eats murukku, the tooth vanishes, he cries, and Paati's tooth tree grows (`imagined`).

**Fallback:** if time runs short, only the tooth story and the tortoise and hare need to look good. The demo must say the puppet set is small.

## Data

| Owner        | Tables                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Circles      | person, circle, circle_member, relationship, call_name, invitation                                            |
| Stories      | thread, turn, link, heard                                                                                     |
| Trash        | file_to_delete                                                                                                |
| Media        | media                                                                                                         |
| Events       | event                                                                                                         |
| Posts        | post, post_circle, post_media                                                                                 |
| Letters      | letter, letter_delivery, letter_media, letter_draft, letter_draft_media                                       |
| Memories     | memory, memory_circle, memory_thing                                                                           |
| Voices       | voice, voice_circle                                                                                           |
| Readings     | reading                                                                                                       |
| Timelines    | timeline_key                                                                                                  |
| Theatre      | show_choice                                                                                                   |
| Words        | kept_word                                                                                                     |
| Consent      | consent                                                                                                       |
| Sessions     | session, password_reset                                                                                       |
| Jobs         | job, spending, derived (transcripts, translations, scenes, suggestions), letter_job, letter_made, reading_job |
| Housekeeping | clean_up                                                                                                      |

A person is separate from a login, so Appa can exist before he joins. Link and invitation tokens are stored only as hashes. Passwords are handled by Supabase, never by Anvaya.

## Technology

- `web/`: React and Vite. `api/`: Hono on one Cloudflare Worker. `shared/`: Zod contracts used by both.
- Supabase: Postgres and sign-in only.
- Cloudflare R2: every recording, picture and video, in private storage.
- The API is REST, and its rules are in [API.md](docs/API.md).
- Screens are one website, designed for a phone first and adapting to tablets and laptops. A phone app may come later and would use the same API, so nothing that matters may live only in the website.
- Sarvam does all the AI. Each product has a real job: see the table below.
- If beta Bulbul access arrives, it replaces v4 Flash through one setting.

### Which Sarvam product does what

| Product                            | Its job                                                                                                                                                                | Stage | Status        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------- |
| Sarvam 105B, through Token Factory | Translates a story, suggests words worth keeping and the next question, plans the puppet show. It reads the whole story at once: see [DECISIONS.md](docs/DECISIONS.md) | 4, 6  | In use        |
| Saaras v4                          | Writes a story down, with a time for every word                                                                                                                        | 4     | In use        |
| Bulbul v4 Flash                    | Reads questions and replies aloud                                                                                                                                      | 2, 7  | In use        |
| Transliteration                    | Spells a kept word in the reader's letters                                                                                                                             | 4     | In use        |
| Sarvam Prism                       | Judges what kind of story it is and whether it is gentle, with a probability                                                                                           | 6     | In use        |
| Sarvam Translate                   | Puts a letter in the reader's language                                                                                                                                 | 14    | Connected     |
| Dictate                            | Turns a spoken letter into a neatly written one                                                                                                                        | 14    | Connected     |
| Document AI                        | Reads handwritten letters and recipe cards                                                                                                                             | 14    | Connected     |
| Voice cloning, in Content Studio   | Reads a story in someone's voice, after their yes                                                                                                                      | 16    | Connected     |
| Voice Agents                       | The voice helper: does things in the app for someone who finds screens hard                                                                                            | 18    | After letters |

The four marked Connected were tried for real on 25 December 2026, with made-up letters, pages and a computer-made voice. No screen uses them yet: features only have to plug them in. **Connected** means our code has really called it and is tested against its real answer. **In use** means a family would meet it in the app. Paid tests are asked for first, and only made-up stories, pages and voices are sent.

### Providers

Each outside service sits behind an interface in `integrations/ports.ts`. A setting chooses who does the job, never a code change.

| Job      | Building and tests                                      | Live         |
| -------- | ------------------------------------------------------- | ------------ |
| Database | `memory`, or `folder` on the machine doing the building | `supabase`   |
| Files    | `memory` or `folder`                                    | `r2`         |
| Sign-in  | `rehearsal`                                             | `supabase`   |
| Email    | `rehearsal`                                             | To be chosen |
| AI       | `rehearsal`, or `ollama` with made-up stories           | `sarvam`     |

- The database is always Postgres. `memory` and `folder` use PGlite, which is Postgres in one open source package, so a privacy rule that passes a test is the same rule that runs live.
- Tables, relationships and rules are plain Postgres in `db/migrations`. Nothing in them may depend on Supabase, so they can move to any Postgres.
- The live app refuses to start with a building or rehearsal provider.

### At once, later, or at a set time

| At once                          | Seconds or minutes later                 | At a set time                |
| -------------------------------- | ---------------------------------------- | ---------------------------- |
| Signing in, and who can see what | Transcribing and translating             | A letter landing             |
| Saving a recording or a message  | Reading aloud, puppet scenes             | Links and invitations ending |
| Opening a timeline               | Emails, picture previews, deleting files |                              |

- When something is saved, an **event** saying so is saved in the same transaction. Neither can exist without the other.
- A worker turns events into jobs. Seeing an event twice does the work once.
- The database is the record. A queue may be added later to wake the worker sooner, but nothing may depend on it.
- An open screen asks for news every few seconds. There are no live connections yet.

## Build order

Foundations come first, because everything else stands on them.

1. **Runs on the build machine:** the whole backend with no account anywhere.
2. **Foundations:** circles, profiles and who can see what (11), events and media (12), timelines (13), housekeeping (19).
3. **What people do with them:** messages and letters (14), memories (15).
4. **The magic:** a story in someone's voice (16), the voice helper (18), then children and the kids' puppet show (17).
5. **Going live:** Supabase and R2, as soon as the accounts exist.
6. **Screens**, the demo video and the submission.

**If time runs out,** cut from the end of step 4 and work backwards.

**If time allows:** dubbing, search by meaning, and a helper that phones a grandparent.

## Not in this version

WhatsApp integration, phone apps, AI-generated images or video, live call recording, account switching on a shared phone.

## Still to decide or test

- Which visual theme to use. Inland letter is recommended.
- How long Appa's question link lasts. 7 days is proposed, the same as invitations.
- Whether the hackathon allows work begun before Dec 25.
- How accurate word timings are for older speakers. Test on a real recording first.
- How well Sarvam copies an older person's voice from 15 seconds. It is in beta.
- The tales on the shelf, in English and Hindi, must be checked by a family before real families hear them. More languages too.
- Whether a 5-minute recording streams within Cloudflare's free limits.
- Tamil wording needs a check by a fluent speaker.
