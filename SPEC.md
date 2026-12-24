# Anvaya: specification

Anvaya helps a family ask for a story, hear it in the teller's own voice, understand it across languages, and keep its words.

**Track:** Call Family More, Sarvam Year-End Hackathon
**Build window:** 12 AM IST Dec 25 to 12 AM IST Dec 30, 2026
**Status:** draft. Nothing here is built yet.

People in the examples: Arjun (36, Berlin) asks, Appa tells, Diya (7) listens, Paati is invited later.

## How to read this

The journey has ten stages. Each check has a number: 3.2 is the second check of stage 3. Automated tests use the same numbers in their names. A stage is done when all its checks pass.

## Rules that apply everywhere

1. The original recording is stored before any AI runs, and is never changed.
2. Every request passes one access check: `can(person, action, thing)`.
3. AI results are stored separately and can be remade or deleted.
4. Only `integrations/` knows about Supabase, Sarvam or email.
5. Paid calls need consent and room in the daily limit (₹75 to start).
6. AI voices are always labelled. A person's voice is cloned only if they agree.
7. No streaks, no endless feed, no adverts.
8. No real family recordings, names or keys in the public repository.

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

## Stage 6 in detail: the shadow theatre

Sarvam's product list has no image or video generation. Sarvam directs the scenes, and Anvaya draws them from its own puppet set.

**Steps**

1. Sarvam-105B reads the transcript once. It decides the kind (`memory`, `tale`, `recipe`, `other`) and mood (`gentle`, `sad`, `unsure`), and suggests scenes. This comes after the captions, so the theatre never uses up money they need.
2. The show is offered only for a `memory` or `tale` that is `gentle`. Anything `unsure` is not offered.
3. It is asked for 3 to 8 scenes, using only puppets from `shared/src/puppets.ts`. A very short story may have fewer.
4. The backend checks every scene and drops any that fails. If none is left, no show is offered.
5. Arjun previews, removes scenes if he wants, and approves.
6. The puppets move in time with the original recording.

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

| Owner   | Tables                                                                  |
| ------- | ----------------------------------------------------------------------- |
| Circles | person, circle, circle_member, relationship, call_name, invitation      |
| Stories | thread, turn, link, heard                                               |
| Trash   | file_to_delete                                                          |
| Theatre | show_choice                                                             |
| Words   | kept_word                                                               |
| Consent | consent                                                                 |
| Jobs    | job, spending, derived (transcripts, translations, scenes, suggestions) |

A person is separate from a login, so Appa can exist before he joins. Link and invitation tokens are stored only as hashes. Passwords are handled by Supabase, never by Anvaya.

## Technology

- `web/`: React and Vite. `api/`: Hono on one Cloudflare Worker. `shared/`: Zod contracts used by both.
- Supabase: sign-in, Postgres and private audio.
- Sarvam: Saaras v4, Bulbul v4 Flash, Sarvam-105B and transliteration first. Sarvam-105B also translates, because it reads the whole story at once: see [DECISIONS.md](docs/DECISIONS.md). Speaker labels, Vision, voice cloning, language identification and Sarvam-Translate next.
- If beta Bulbul access arrives, it replaces v4 Flash through one setting.

## Build order

| Day (IST) | Work                                                                         |
| --------- | ---------------------------------------------------------------------------- |
| Dec 25    | Stages 1 to 3, and one real recording through Saaras                         |
| Dec 26    | Stages 4 and 5                                                               |
| Dec 27    | Stages 7 and 8, then the "next" Sarvam uses                                  |
| Dec 28    | Stage 6, only if stages 1 to 5 work on two real phones. Then basic 9 and 10. |
| Dec 29    | Testing, demo video, submission. No new features.                            |

**If time allows:** dubbing, search by meaning, and the voice agent that phones a grandparent. These gave up their place to the shadow theatre.

## Not in this version

WhatsApp integration, phone apps, AI-generated images or video, live call recording, account switching on a shared phone.

## Still to decide or test

- Which visual theme to use. Inland letter is recommended.
- How long Appa's question link lasts. 7 days is proposed, the same as invitations.
- Whether the hackathon allows work begun before Dec 25.
- How accurate word timings are for older speakers. Test on a real recording first.
- Whether a 5-minute recording streams within Cloudflare's free limits.
- Tamil wording needs a check by a fluent speaker.
