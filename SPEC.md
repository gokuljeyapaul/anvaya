# Anvaya: specification

Anvaya helps a family ask for a story, hear it in the teller's own voice, understand it across languages, and keep its words.

**Track:** Call Family More, Sarvam Year-End Hackathon
**Build window:** 12 AM IST Dec 25 to 12 AM IST Dec 30, 2026
**Status:** most stages have a tested backend. There are no screens yet. [FEATURES.md](docs/FEATURES.md) has the detail.

People in the examples: Arjun (36, Berlin) asks, Appa tells, Diya (7) listens, Paati is invited later.

## How to read this

The journey has twenty-six stages. Stages 1 to 10 follow one story. Stages 11 to 18 are the family's shared life around it, stage 19 keeps the house clean, stage 20 is about getting in, stage 26 gathers the family around a question, stages 27 and 28 are about sharing calmly, and taking back at once, and stage 30 is about who somebody is in each circle, and children circle by circle. Each check has a number: 3.2 is the second check of stage 3. Automated tests use the same numbers in their names. A stage is done when all its checks pass.

## Rules that apply everywhere

1. The original recording is stored before any AI runs, and what was said in it is never changed. Only hidden details are taken out of the file.
2. Every request passes one access check: `can(person, action, thing)`.
3. AI results are stored separately and can be remade or deleted.
4. Only `integrations/` knows about Supabase, Sarvam or email.
5. Paid calls need consent, and room in the daily limit (₹75 to start) and in that person's share of it (₹20 to start).
6. AI voices are always labelled. A person's voice is cloned only if they agree.
7. No streaks, no endless feed, no adverts. A timeline comes in pages and has an end.
8. No real family recordings, names or keys in the public repository.
9. Limits such as circle size, file size and travel times are settings, not numbers in the code.

## The journey

### 1. Start a circle

Arjun signs in, creates his family circle and adds Appa as a person.

- **1.1** Arjun can start with a passkey and only his name, or with an email and password.
- **1.2** Appa exists in the circle before he has any login.

### 2. Ask a question

Arjun records or types a question. It is translated and read aloud in Appa's language. Arjun shares a private link in any app he likes.

- **2.1** Appa's private link opens only this question.
- **2.2** A cancelled or expired link can't be used to record.
- **2.3** Someone with an account sees and hears what was said to them in their own language too, and nobody else can tell.

**Who gets what in which language, today:** a question, a story or a reply is put into the language of the one person it was said to. A letter can be read in any reader's language, when they ask for it (14.8). Everybody else in the circle gets a story as it was told, and as it was translated for whoever asked. Posts and memories stay as they were written.

### 3. Appa answers

Appa opens the link, hears the question and talks. Every instruction is also spoken. Before sending, he says whether Anvaya may write his story down and translate it. If he says no, Arjun still gets the recording.

- **3.1** Appa can send his first story without signing in.
- **3.2** That link lets him answer once and see nothing else.
- **3.3** If the connection drops, his recording isn't lost.

### 4. Understand the story

Sarvam transcribes with a time for every word, translates each line, and suggests words worth keeping and a next question.

- **4.1** The original plays even if every AI step fails.
- **4.2** No paid call is made after the daily limit is reached.

**What AI may cost**

- We work out ourselves how long a recording is, before anything is paid. The AI is only used for up to 30 minutes, dictated letters too. A longer one is kept and plays, and the page says that it is too long to write down. One whose length we can't work out gets no AI either. When its last word comes later than what we counted, the rest is paid for as well.
- Each person has a share of the day's money, `DAILY_SHARE_INR`. It is used by whoever made the thing: who told the story, wrote the draft, or asked for a reading or a translated letter. So nobody can use up the day for every other family. While a translated letter waits because the share of whoever asked is used up, another reader who asks takes it over.
- Everybody who answers through the private links of one person has one share together, beside that person's own. Once they have joined, they have their own. When it is used up, a story is still taken and kept, and only the AI waits for the next day.
- Everybody's work is taken in turns, so one person with a hundred recordings doesn't make the others wait.

**Yes and no**

- Whether somebody said yes is asked again before every paid call, and again when its answer is saved.
- Saying no later deletes what AI made of their stories: what was written down, its translations, its show and its readings, with their sound. The recording stays, and so do words that somebody kept.
- Saying yes again makes them anew. A story that was told with a no is never sent, whatever is said later.
- The next question, and everything else the AI is told, has only the names that the two people in that thread use. It never has what somebody else privately calls one of them.

### 5. Listen and keep

Arjun hears Appa with captions, taps a word to hear it again, and keeps it in Our Words.

- **5.1** Only Arjun can hear the story until he confirms it's Appa.
- **5.2** Tapping a word plays it in Appa's own voice.
- **5.3** Whoever kept a word can let it go. It stays while anybody else keeps it.
- **5.4** Either of the two talking can give their conversation a title, change it and take it away. Whoever may hear something in it reads the title, once it was checked.

**A title** is words that others see, so it is checked first, and reported like the rest. Until a new one was checked, or while it is held, everybody but whoever gave it goes on seeing the one from before, and nobody can tell. The other can then still give another, which counts instead. Two people changing it at once never undo each other without seeing it: whoever is behind has to look again. A core member who isn't one of the two can't change it, as they can't change anybody's words. They can report it, or take the story out of the circle. No AI gets it but the check, and it isn't on a private link or in an email.

### 6. Watch the story

A gentle story can be watched as a shadow-puppet show, in the spirit of tholu bommalattam, while Appa's own recording plays. Details are below.

- **6.1** Every scene points to words Appa really said, or it is dropped.
- **6.2** Only puppets from our own set appear. If one is missing, his word appears instead.
- **6.3** A show is offered only when a story is judged gentle. Sad, unsure, recipe and quick replies are not.
- **6.4** Nobody else sees the show until Arjun has previewed it, and he can remove any scene.
- **6.5** If the theatre fails, the original story still plays.

### 7. Reply, and Appa joins

Arjun replies, then invites Appa by email. Appa joins with a password to hear the reply. After his first story, or once he has joined, no private link works for him any more: he can still be asked, but needs an account to hear the question and answer. Replies stay between the two of them.

- **7.1** Hearing replies and answering again always need a sign-in.
- **7.2** The story Appa told before joining is still his afterwards.

### 8. Come back

Someone who already has an account returns, usually from a link.

- **8.1** Someone still signed in goes straight to Home, with no password.
- **8.2** After signing in, they land on the story or reply their link was for.
- **8.3** A link opened from the wrong account shows nothing of the story.
- **8.4** A password reset never reveals who has an account, and signs out other phones.
- **8.5** Signing out, or being removed from a circle, ends access at once.
- **8.6** Someone with a passkey signs in without typing anything.
- **8.7** Choosing a new password by email leaves whoever was in before with nothing: no phone, no passkey and no recovery code.
- **8.9** What is new goes by when somebody could first hear it. A story confirmed days after it was told comes first, as on their timeline. What was there before they came into the circle isn’t new.
- **8.10** Only what somebody has seen stops being new. A reply that comes while they listen is still new afterwards. What waits for them alone, such as a question from before they joined, is new until then too.
- **8.11** A post, a letter or a memory from somebody else is new until this person has opened it. Nobody else is ever told whether they have.
- **8.12** What is their own is never new, nor what came before they were in the circle, unless it is for them alone, nor what they can’t see. A letter is new once it has landed.

What somebody has opened is kept only so that it isn't shown to them as new again. No answer, email or report tells anybody else, not the writer, not a core member, and not by a count or a time. It goes with the thing itself, with their account, and when they leave the circle or it closes. Coming back, they begin afresh: nothing from before is new.

For them alone are the conversations they are one of the two people in, and letters to them and not to everyone. Those wait however long it takes them to join.

The news holds only what is said in conversations. Its entries belong to a thread, and are what the voice helper plays. Posts, letters and memories say `isNew` on the timeline.

### 9. Invite more family

Arjun invites Paati by email, or by name only. Without an email, he copies a link and passes it on himself. She can join, say no, or ignore it. She joins with a passkey, or with an email and password. If she already has an account, she signs in and accepts. Stories she told before then stay hers.

- **9.1** An invitation works once, for 7 days. One sent by email works only for that email.
- **9.2** Opening or ignoring it never adds anyone.
- **9.3** Members of one circle can't see another circle's stories.
- **9.4** Without an email, Arjun passes the link on himself. Whoever uses it first has joined, and nobody else can.
- **9.5** When Appa joins, everyone in the circle sees that he did, and who invited him.
- **9.6** What is private between him and anyone but his inviter stays closed until that person says "Yes, that's them". Then all of it opens, with its own dates.
- **9.7** Nobody can say it for someone else. Whoever writes is told that it waits, and Appa is told nothing.
- **9.8** After "Not them" it stays closed, and nothing private can be written to him until that person changes their mind.
- **9.9** Nothing opens because somebody leaves, comes back or closes something.
- **9.10** One person can send up to 30 invitations a day, and no name in an email can become a link.

Whoever holds a link by email has shown that they can read that email. So someone whose account has no email may accept it too, but not someone whose account has a different one.

**Someone who was here before they joined**

Appa was in the circle before he joined. Meera may have asked him something in private, heard his answer and written to him. Arjun chose where his invitation went, so neither a copied link nor an email proves to Meera who used it. Only she can tell, by talking to him. Checks 9.5 to 9.9 are about anyone who takes a place that was already there, with a new account or one they had. Someone new joins without any of it.

- **What stays closed.** Questions and answers between the two of them, and letters from one to the other, from before he joined and after. He can't open, answer or delete any of it. What the whole circle can see opens at once, and so does everything between him and Arjun.
- **Everyone is asked, whether or not they have anything private.** Asking only those who do would tell the others something. It is one tap each: "Yes, that's them" or "Not them". Appa taps nothing more than before, and Arjun only if he wants to hear Appa's copied voice.
- **What Meera is told.** Appa is marked `waiting` for her among the members, and a letter she sent him `waits_for_you`. The screens ask her there, and where she writes to him, and suggest that she calls him first.
- **What Appa is told.** Nothing, not even that something waits. In a small family that alone would tell whoever invited him that Meera had written. No email says so either.
- **What he writes himself** goes to Meera at once, and he can see it. Her answer waits for her yes.
- **Changing one's mind.** Yes and no can be said again at any time. Arjun counts as having said yes for what is private between them, but not for a copied voice (16.7), and can say no when his link reached the wrong person.
- **When someone goes, closed wins.** An answer counts for that account in that circle, also after either of them left and came back. Without an answer it stays closed for good if Meera leaves or closes her account. If the circle closes, a letter that still waited was never delivered, and Meera keeps hers. If Arjun closes his account, nobody is shown as the inviter, and nothing opens.
- **Whoever has the account can close it,** and then everything Appa told goes, as for any account.

There is one rule, in `api/src/access`. Everything that shows, counts, sends or changes something between two people asks it: `can()`, questions, stories and replies, playing and reading aloud, shows and kept words, news, both timelines, letters, envelopes and their pictures, and emails. Later things must ask it as well: spoken, handwritten and translated letters, memories, and the voice helper.

### 10. Delete a story

Someone who told a story changes their mind. Their recording goes too, and a reply can be deleted the same way.

- **10.1** Deleting a story also deletes everything made from it, including scenes and kept words.
- **10.2** Only the person who told a story can delete it.

### 11. Circles and profiles

Arjun is a core member of one circle and an ordinary member of another. A core member runs a circle: they invite people by email, remove them, and can make profiles for their own children.

- **11.1** A circle holds up to 15 people, and up to 5 of them can be core members. Both numbers are settings.
- **11.2** One person can belong to many circles, and be a core member of several.
- **11.3** A circle always keeps at least one core member.
- **11.4** Everyone has one profile: name, language, city and time zone, plus a picture if they like. The city is typed in, never taken from their phone.
- **11.5** Being in two circles never shows one circle to the other.
- **11.6** When asking a question, a core member chooses whether it can be answered from a private link without joining. If they don't choose it, the person must join first.
- **11.7** A core member can rename a circle.
- **11.8** A core member sees who is invited: their name, by whom, and until when, and the email only if they invited them. They can take an invitation back, and then its link is as dead as an unknown one.
- **11.9** Each member chooses what they call another, and nobody else sees it.
- **11.10** A core member can correct the name and language of somebody who hasn't joined, and of nobody who has.
- **11.11** Everyone can see what they said yes to, and when.
- **11.12** Closing a circle needs its exact name and a fresh proof of who they are.
- **11.13** A core member can add somebody without an account to a circle that is there already. They can then be asked by a private link, and join later, exactly like the first.
- **11.14** Somebody can pin up to 3 of their circles, in an order of their own. It is the same on every phone, and nobody else sees it.
- **11.15** For each of their circles they are told when something last arrived there, and whether something there is new for them. What they can’t see changes neither, not even the time.
- **11.16** One person can be in up to 30 circles, which is a setting. After that they can’t start or join another, and are told why. An invitation stays good until they have left one.

What arrived is what the timeline of that circle shows this person, their own things among it. A letter to only some isn’t on it. New is whatever on that timeline is new to them: what somebody else asked, told or replied, until they have heard it (8.9 and 8.10), and what somebody else posted, wrote to everyone or shared as a memory, until they have opened it (8.11 and 8.12). A letter to only some is marked as new on their own timeline.

### 12. Media

Voice, pictures, video and handwritten pages all go through one door.

- **12.1** Only the kinds and sizes we allow are accepted, checked from the file itself and not its name.
- **12.2** A file can be opened only by someone who can see the thing it belongs to, through an address that soon expires.
- **12.3** The place a picture was taken, and other hidden details, are never shown to anyone else.
- **12.4** Deleting something deletes its files.

**Limits**

- One person can send 100 files and 500 MB in a day, and keep 2 GB in all: `MEDIA_DAILY_FILES_MAX`, `MEDIA_DAILY_MB_MAX` and `MEDIA_TOTAL_MB_MAX`. What they say to the voice helper has a count of its own, also 100: `MEDIA_DAILY_CLIPS_MAX`.
- All who answer through the private links of one person are counted together, beside that person. Whatever others have sent, there is always room for one recording for each link that waits for an answer. One person can make 10 private links in a day, `LINKS_DAILY_MAX`, and none while what came through their links is more than one may keep. Asking without one always works.
- The address to play or see a file works for 5 minutes, and for nobody any more once somebody who has it may no longer open the file (27.10). When it ends while something plays, the screen asks for a new one. The address to send a file works for an hour.
- Voices are cleaned as well as pictures and videos. Only the sound is kept, so a voice that has a picture or a film in it is refused.
- A picture has at most 50 million dots, counted before anybody's phone has to open it.

### 13. Timelines

Everything that happens is an entry on a timeline. Each circle has one, and each person has their own.

- **13.1** An entry has two dates: when it arrived, and when it happened if anyone knows. "1974" and "June 1974" are good enough.
- **13.2** A personal timeline brings together everything its owner can see in all their circles, and their own private things.
- **13.3** Something private is seen by nobody else until its owner shares it, and it can be shared with one circle and not another.
- **13.4** Entries come in a steady order, a page at a time, with none missed or repeated when new ones arrive.
- **13.5** Someone removed from a circle loses its entries at once, everywhere.
- **13.6** Questions, stories and replies follow the rules they already have, and stand on a timeline together as one entry (26.8). A timeline never shows one to someone who couldn't open it before.
- **13.7** Whoever wrote a post can correct its words and when it happened, and others see that it was changed. They are never told when, and it keeps its place.
- **13.8** Somebody can list only what they have kept private.
- **13.9** A post can start as something spoken or handwritten, by the same rules as a letter (14.6 and 14.7).
- **13.10** Whatever is posted, for oneself or for a child, is found by exactly those it was shared with, file and all, and by nobody else once it is taken back or they have left.
- **13.11** Somebody can look at certain days only, by when things arrived or by when they happened. What happened in "June 1974" or "1974" is found on any day of it.

**Days.** The first and the last day are both included, and either can be left out. A day when something arrived begins and ends in the time zone of whoever is looking, or in UTC if they never said. By when things happened, what nobody can date is left out, as always. Pages go on as before, and where one ended is good only for the same days.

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
- **15.4** Whoever changes a memory on two phones never loses a picture without meaning it. The phone that is behind has to look again first.

### 16. A story in someone's voice

Any adult member can lend their voice, so a story such as the Ramayana can be read in it.

Our shelf holds tales told in our own words. A story that somebody told in a circle is free words too: anyone can type one, and whoever holds a private link can answer. So a copied voice never reads one, with a single exception: its owner's own story, when they ask for it themselves while signed in. Anyone who may hear a story can have it read in the standard voice.

- **16.1** A voice is used only after that person has recorded a short sample for this purpose and said yes. A story, letter or post is never used as a sample.
- **16.2** Without a yes, the story is read in a standard voice.
- **16.3** It is always labelled as made by AI, and names whose voice it is.
- **16.4** They can say no at any time. The sample and everything made with it are deleted.
- **16.5** It reads only stories from our shelf. Nobody can type words for someone else's voice to say.
- **16.6** The sample isn't kept as a saved voice at the AI company. It is sent with each request.
- **16.7** When somebody took a place that was already there, their copied voice is closed to each person until that person has said "Yes, that's them" themselves. Inviting them doesn't count. "Not them" closes it again at once.

Closed means that nobody is told there is such a voice: it isn't offered, and nothing read in it is shown. Asking gives the standard voice, as for anyone who hasn't lent theirs. Whoever lent it isn't told who has said yes. Somebody who joined as a new person needs no such yes.

### 17. Children

Arjun picks two of Appa's stories for his daughter, hands her his phone, and gets it back with everything else still his.

- **17.1** A child's profile always belongs to one or two people who each say they are the parent or guardian. A core member makes it. It is a nickname and an age group. It has no email, password, passkey, sign-in or private link.
- **17.2** That adult opens the child's view, which shows only what they put there, one thing at a time, after seeing it as the child will. Only stories judged gentle can be put there.
- **17.3** A child's voice is never copied. What an adult records for a child is never used as anybody's voice.
- **17.4** A story in the child's view comes with its puppet show, if one was approved. This is an alpha feature.
- **17.5** Removing the child's profile removes everything kept for them.
- **17.6** Leaving the child's view takes the adult's own password or passkey. Until then, that phone can do nothing else.
- **17.7** One adult can keep up to 12 children's profiles.
- **17.8** An adult can post or send something for their own child. It stays the adult's own, and whoever sees it sees the child's nickname, and never their age group.
- **17.9** That adult finds everything they posted for a child in one place, and can put the child on a post or take them off later.
- **17.10** When the child's profile goes, what was posted for them stays the adult's, without the nickname.
- **17.11** An adult can ask something for their own child. Whoever is asked, and the circle, see that it is for that child, with the adult named as the one who asks.
- **17.12** When that adult hands the phone over, they choose 10, 20 or 30 minutes, or no limit, and their last choice for that child is remembered. Once the time is over, the child's view opens nothing more, whatever the phone's clock or the page says. A story that is playing may come to its end. More time takes the adult's own password or passkey.
- **17.13** From another phone, that adult sees which of their own phones are in the child's view, and can end it there. Such a phone opens nothing more, and stays locked. The other parent's phones are never shown.

**In detail**

- **A child isn't a person in the circle.** They are in no list of members, take up no place, and can't be asked, written to, invited or named. Only their own parents know that the profile exists, until they allow the child in a circle (30.8) or send a letter for them. "The adult" below is each parent for themselves: what one of them posts or puts on the shelf isn't the other's.
- **As little as possible is kept:** a nickname, and one of `0-3`, `4-6`, `7-9` and `10-12`. No birthday, picture or recording is part of the profile. Neither ever goes to an AI, a log or an email, and the check of what is shared (21) isn't given them either. What the adult writes themselves is checked as it is, also when they name the child in it.
- **Posting for a child.** A six-year-old can't use a phone, so their adult posts for them, in any circle the adult can post in and where the child is allowed (30.8). The adult is the author, with the same rights as over any other post. The nickname is shown only on what they shared for the child, as it is now, and on the envelope of a letter. The child's id is told to nobody but the adult, and naming somebody else's child is refused as if there were none.
- **Asking for a child.** The question is the adult's, with the same rights as over any other, and it waits before anybody else sees it, as in stage 27. The nickname is there only for whoever can see the question, also on a private link, and goes with the profile. The question is checked without it, and a new nickname never closes the question. The voice helper names only the adult. The answer is a story like any other, so it reaches the child's shelf only when the adult looks at it and puts it there.
- **A child's recording** is a file like any other of the adult's. Turning it into text sends it to Sarvam, as with any draft, and only when the adult asks for it and has allowed AI.
- **When the only adult goes, closed wins.** If they leave the circle where they made it, are taken out, stop being a core member, or close their account, or if the circle closes, the profile and its shelf are removed at once. If there is another parent, this one steps back, and the profile stays with the other. Nobody else inherits a child. It costs them a nickname and a list of choices, and coming back means making it again.
- **The shelf** holds stories told by voice in that circle, whose speaker was confirmed and which Sarvam Prism judged a gentle `memory` or `tale`, as for a puppet show. Sad, unsure and unjudged ones can't be put there, and the adult is told why. The adult gives each a title, because the question it answered was never judged.
- **Seeing it first.** The preview is exactly what the child will get: title, teller, sound and scenes. It carries a mark, and only that mark puts the story on the shelf. If anything about it changes later, such as its scenes or its judgement, or if the adult can no longer hear it, the child can't open it until the adult has looked again.
- **Taking it back.** When whoever told a story deletes it, it is gone from every shelf. The adult can take it off too.
- **The child's view** turns the session on that one phone into one that can do five things: see whose shelf it is, see the shelf, open a story, and ask for and give the proof to leave. Everything else is refused by the server, also signing in, a private link and the voice helper, so reloading the page or typing an address changes nothing.
- **The time limit** is kept by the server from the moment the phone is handed over, and nothing on that phone moves it: not loading the page anew, a second tab, pressing twice, or another clock. Once it is over, the shelf is empty for that phone, no story opens, and no link to a sound or a scene is made. A link that was given before plays for 5 minutes, as every link to a recording does, so that a story can come to its end. The page stops it by then, says good night without a countdown, and offers nothing to the child. More time means leaving with the password or passkey, and handing the phone over anew. Without a connection, the page ends by its own running time, and nothing new can be opened.
- **Whose choice it is.** The last choice is each parent's own, and the other parent never sees it. Only their own phones are shown, also when there are two parents. When a parent ends the view from another phone, the page there stops a story that plays, within about 10 seconds. A link that was given before still works for the rest of its 5 minutes, for whoever would copy it out of the page. When all other phones are signed out, the view ends on them as well.
- **Guessing the way out.** After ten wrong guesses the way out is closed until the next day (24 hours after the first guess), except with a passkey, or by removing the profile from another phone. These guesses are counted apart, so a child who guesses never locks the adult out of anything else.
- **Signing in late changes nothing.** If a sign-in began before the view was opened and finishes after it, the phone stays in the child's view and the new session ends at once. An account or a place in a circle that was made this way stays, and its owner can sign in elsewhere.
- **It never falls back to the adult's session.** If the profile goes while the view is open, the phone is signed out. What is kept of an open view goes 90 days after it was opened, when its session is surely over, whatever `KEEP_ENDED_LINKS` says. Someone who has neither a password nor a passkey can't open a child's view, because they couldn't close it.
- **What isn't there:** messages, counts, streaks, likes, "next", or anything that starts by itself.
- **What we can't promise.** Judging can be wrong, which is why an adult looks first. We also can't hear whether somebody records a child as a sample of "their own" voice: they must say that it is their own and that they are an adult (16.1).

Sarvam has no video generation, so the show is drawn from our own puppets. Stories read aloud from our shelf of tales (16) can join the child's shelf later, by the same rules.

### 18. The voice helper

Paati presses one large button and talks: "Any new messages?", "Play the one from Arjun", "Send a message to Arjun". The helper answers in her language and does it for her. It is for anyone who finds screens hard. Every screen also works without it.

- **18.1** It can check for news, play something, ask a question, record a message and send it, and nothing else. It can't delete, invite, remove, share, or change a setting or a consent.
- **18.2** It can never do or see more than the person it is helping. Its conversation belongs to that person on that one phone, and ends after 10 minutes.
- **18.3** Before sending, it says who it is for and plays back what she recorded, and waits for a clear yes. If two people could be meant, it asks which.
- **18.4** A message goes in her own recorded voice. The helper never speaks as her.
- **18.5** It listens only after she presses the button, shows that it is listening, and stops when she does or after a silence.
- **18.6** It says it is a computer. It plays family messages but never makes up what one says.
- **18.7** If it fails or the day's money runs out, the same buttons are still there.

It is used only by someone who has allowed AI. The words in a message are never treated as instructions to the helper.

**In detail**

- **How it works.** She presses the button and says something short. Saaras writes it down, Sarvam-105B picks one thing from the list in 18.1 and perhaps one name, and Bulbul reads out our answer. Anvaya does the rest itself, exactly as if she had tapped. We don't use Voice Agents for it: see [DECISIONS.md](docs/DECISIONS.md).
- **What Sarvam gets** is the short thing she said, the names of people in her circles, and our own sentence to read out. Never a session, key or link of ours, and never a message, hers or anybody's.
- **Somebody it doesn't know:** a message or a question for a name that isn't among hers counts as one for nobody yet, and Anvaya asks who it is for. A name alone is answer enough to that. Our own code knows it, by the person's name or by what she calls them, and only asks the model when nobody fits.
- **What the model may answer** is `news`, `play`, `ask`, `message`, `stop` or `unclear`, and one of the names it was given. It may also say `cannot_do`, for what the list in 18.1 doesn't have, and `not_for_helper`, for what was said to somebody else. Both count as `unclear`, and after the first she hears "I can't do that here". Anything else counts as `unclear` too. It never answers with an id, and never decides that something may be sent.
- **A clear yes** is ours to recognise, not the model's. It is all she says, and one of a short list of words kept for her language, or the English "yes". "Yes, but" isn't one. It counts only for the message she was just asked about, and only once. She can also tap yes or no. After a no, that message is forgotten. After anything else, nothing is sent and she is asked again.
- **Two people** with the same name are told apart by their circles, and she picks one. One person in two circles is still one person: the message goes through the first circle they shared.
- **News** is what she hasn't heard yet, and letters that landed in the last 7 days. To play one, it opens the newest from that person, and the page plays or shows it as it always does.
- **What it says** is written beforehand by us, in English and Tamil first. Someone with another language gets English until somebody has checked theirs. Only names are filled in.
- **What is kept:** while a conversation lasts, whose it is, a fingerprint of the session on that phone, when it ends, and which recording waits for whom. All of it goes when it ends, when she signs out, or when she takes back her yes to AI. The sound of what she said to the helper is deleted once it has been written down, and the words are never saved or logged. A recording that was never sent is cleared like any unused upload.
- **Her share of the day:** each person can say `HELPER_DAILY_MAX` things to it in a day, 40 unless set, which begins at midnight in India. So nobody can use up the family's money by talking. After that it says kindly, once aloud, that it can help again tomorrow, and listens to nothing more. A message that waits still goes with a tap. Its hello is read aloud as many times a day, and then only shown. Only how often she spoke to it and opened it is counted, nobody else is told, and the count goes once the day is over or with her account.
- **The same limits:** every step asks `can()`, "Yes, that's them" and the day's budget. A tap needs no AI, so a message that is waiting can still be sent when the money runs out.
- `HELPER` chooses who does the work: `rehearsal`, `sarvam`, or `off`, which leaves everything else as it is. Nothing chosen means the same as `AI`.

### 19. Housekeeping

Anvaya clears up after itself in the database, in file storage and at outside services. How long each thing is kept is a setting. The same clean-up runs every night, or whenever we ask.

- **19.1** Every kind of thing below has its own setting, in days or `never`. A wrong value stops the app from starting.
- **19.2** Asking for a clean-up by hand first shows only what would go: how many and how big, never a name or a word. Nothing goes until it is confirmed.
- **19.3** It works in small batches, can be stopped and run again safely, and never holds up families using the app.
- **19.4** It finds files that no record points to, and records whose file is missing. The first are removed after a day, but when more than 20, or more than one in ten, look lost, none is, until somebody confirms how many. The second are reported, never guessed at.
- **19.5** A family's own things are never cleared by age unless that setting has been turned on. It is off by default.
- **19.6** Closing a circle removes everything in it, everywhere. So does closing an account, apart from what belongs to other people.
- **19.7** Everything can be wiped in one go when the hackathon ends. In the live app that needs the app's name typed in, and is never run by a schedule.
- **19.8** Each run leaves a short record of what kind, how many and when, and nothing else.

A storage and its database both hold the same made-up id. When they don't match, nothing is removed. Both also count the clean-ups. When the database has the lower number, it was put back from a backup, and nothing at all is removed until somebody confirms how many files look lost. Up to three lost files never stop a clean-up, unless the database knows of no file at all.

| Kept for                                                                         | Setting               | To start with |
| -------------------------------------------------------------------------------- | --------------------- | ------------- |
| Uploads never used                                                               | `KEEP_UNUSED_UPLOADS` | 1 day         |
| Files that belong to nothing                                                     | `KEEP_LOST_FILES`     | 1 day         |
| Links, invitations and wrong tries, once over, and which things a phone has sent | `KEEP_ENDED_LINKS`    | 30 days       |
| Events and AI jobs, once done                                                    | `KEEP_FINISHED_WORK`  | 7 days        |
| Events and AI jobs that failed                                                   | `KEEP_FAILED_WORK`    | 30 days       |
| Records of clean-ups, and of what each day cost                                  | `KEEP_RECORDS`        | 90 days       |
| Circles nobody has opened                                                        | `KEEP_QUIET_CIRCLES`  | `never`       |

### 20. Ways in

Paati has no email. She types her name, looks at her phone, and is in. The phone keeps a passkey: a key that never leaves it, or that her own phone account copies to her other devices. Anvaya keeps only the public half, which opens nothing. Anyone who can't use a passkey uses an email and password, as before.

- **20.1** A passkey works only on our own site, and only after the phone has checked who is holding it.
- **20.2** What a phone is asked to sign works once, for 5 minutes, and only for what it was asked for.
- **20.3** Someone without an email gets a recovery code, shown once. It works once, and a new one takes its place.
- **20.4** Nobody can open an account for someone else, not even a core member. Losing every way in means joining again as a new person.
- **20.5** Someone signed in can add a passkey, see theirs by name and date, and remove one, but never their last way in.
- **20.6** Changing a way in needs a fresh proof of who they are, not only an open session.
- **20.7** Nobody can find out who has an account, or whose a passkey is, except in the few ways listed below.
- **20.8** Everything works without an email, from joining to closing the account.
- **20.9** Up to 10 new accounts a day can be opened from one home, and up to 200 in all of Anvaya. Both numbers are settings. The second number never stops anybody with a good invitation.
- **20.10** Whoever is refused for that can come back the next day. It never stops anybody who has an account from signing in.
- **20.11** Someone signed in can choose a new password with a fresh proof. That signs out every other phone, and puts a new recovery code in place of the old one. They can also sign those phones out and change nothing else.
- **20.12** Removing a passkey cancels the recovery code as well, and whoever looks at their ways in sees when theirs was made.
- **20.13** However often strangers guess, they never lock somebody out of a phone that has signed in to that account before.

**In detail**

- **Ways in** are a passkey and a password. There is no Google or other sign-in service. A recovery code isn't one: it is for when they are all lost.
- **A fresh proof** is the password, or a passkey asked for that one change: adding or removing a passkey, adding an email and password, a new password in place of the last, a new recovery code, closing the account, or closing a circle. An email proves nothing, because the whole family knows it. For a new password the recovery code is a proof as well, and it is used up.
- **The recovery code** is asked for on a new phone, and puts a passkey on it. Every other phone is signed out, and strangers' guesses count there again. The old passkeys stay in the list, so their owner can remove a lost one. The right code always works, however many wrong ones were tried. Someone with an email can ask for a code too.
- **Removing a passkey** also signs out every other phone, because the lost one may still be signed in. It ends the recovery code too, because whoever has that phone may have made one. The list of ways in shows when the code was made.
- **A new password** signs out every other phone, and takes the place of the recovery code: whoever had one is shown a new one, once. Links for a new password that were sent before stop working. Passkeys stay. A password that was chosen with a link from an email signs out this one too, and removes every passkey and the recovery code: whoever opened the account before may not be who reads that inbox. A way in that has just been replaced or removed opens nothing, not even for somebody who was coming in with it at that moment.
- **A password** has at least 10 letters or signs, and at most 72 bytes. In Tamil or Hindi one letter takes about three, so 24 letters always fit. One that is too long is refused before anything is made, and never cut short.
- **Every refusal sounds the same**, whether the passkey is unknown, late, used before, from another site or wrongly signed. Wrong codes are counted, as wrong passwords are. Links for a new password can be asked for 3 times a day for one email from one connection, and 20 times in all.
- **Wrong tries never lock anybody out for good.** On a phone where somebody came in with their password before, what strangers guess elsewhere doesn't count. That phone has 10 wrong tries a day of its own, for that one account, and what it keeps signs nobody in. Choosing a new password with a link from an email, or coming back with a recovery code, starts the count again. Wrong private links are counted apart from passwords. Anybody can always ask for a passkey, because what a phone is asked to sign is signed by us and kept nowhere until it is answered.
- **What can still be found out.** Opening an account with an email that has one is refused, so whoever tries learns that. One connection is told so at most 30 times a day. Whoever holds an invitation can learn the same about the email it was sent to, or any one they type if it has none. And somebody who opens an email link for a new password has shown that the inbox is theirs. Everything else answers the same for everybody.
- **Why no help from the circle:** whoever could let Paati back in could also let themselves in, and read what others told her in private. Her old things stay as they are, and she starts again as a new person.
- **New accounts** are counted however they are opened: with a passkey, with an email and password, or by joining. One home is one internet connection, so a phone on mobile data counts elsewhere. Phone companies, offices and halls often put many people behind one, so the 10 can be raised. Only an account that was made counts, and closing it gives no place back. A day is 24 hours from the first one. The refusal is the same whether or not the email has an account, and comes before a login is made. A refused invitation stays good. `NEW_ACCOUNTS_DAILY_MAX` sets the number for all of Anvaya, and `NEW_ACCOUNTS_NETWORK_MAX` the one for a connection. The connection is kept only as a fingerprint made with our own secret, as for wrong tries. With the newer addresses (IPv6) one home has a /64, and the /48 around it gets five times as much, here and for wrong tries.
- **The counter** that some passkeys keep is ignored. Those kept on several devices always say 0.
- Passkeys belong to one site for good. `PASSKEY_SITE_ID` says which, and starts as the host in `WEB_ORIGIN`. If it changes after families have joined, every passkey stops working. `PASSKEY_ORIGINS` lists the addresses that may use them, so a phone app can be added later.

### 21. Safe to share

Whatever somebody shares is looked at before anybody else sees it. Why, what it costs and what it can't do is in [docs/SAFETY.md](docs/SAFETY.md).

- **21.1** All words are checked before anybody else sees them. Posts, letters, questions, replies, memories, names of people and circles, and the name in an invitation.
- **21.2** So is every picture, voice and film.
- **21.3** What somebody keeps for themselves is checked only when it is first shared.
- **21.4** Until it is checked, only its author sees it, as being checked, and for everybody else it is not there.
- **21.5** What is fine comes to the top when it can be seen, so nobody misses it. Its place is when it could first be seen. When it happened stays as its author said.
- **21.6** When in doubt it stays closed, and its author hears why and can change it or take it back. Once others could see it, they aren't told why any more, so that nobody can tell a report from the check. Once it is closed, its pictures and films open for nobody any more, and its words and voices only for its author. That is so whatever the reason, so its author can't tell a child case from anything else that people reported. Nobody else can tell that there is anything.
- **21.7** The same words or file are never paid for twice, and only what is new is checked. A fingerprint made with our own secret remembers them, not the words.
- **21.8** Somebody who writes of hurting themselves is never held, and only they are shown where to find help.
- **21.9** Anything sexual that may involve a child is closed at once, and never deleted by anybody. Nor is it sent to any other model. Its author hears only that it is held.
- **21.10** A voice is written down for the check, even without a yes to AI, and those words are used for nothing else and thrown away. With a yes, a story is written down once, for the check and for everything else.
- **21.11** What nobody can open to look at stays closed.
- **21.12** Without money, or while the service is down, things wait and say so, and nothing goes through. There is an amount a day for everybody, and a share for each person. One fifth of everybody's is only for words, so an ordinary message still opens when others have shared a lot. The AI for stories has other money.
- **21.13** Only how it went is kept, never a word of it.
- **21.14** Whoever was here before has to agree once, and new people hear it when they open an account.
- **21.15** What somebody reports is hidden from them at once, until they take that back.
- **21.16** Two people close it for everybody, and so does one with something serious, but nobody is told by whom. Serious is anything sexual with a child, and intimate pictures shared without a yes. What was reported as sexual with a child stays closed until an admin decides. So does the same file, for its author everywhere and for everybody in the circles where it was reported. For strangers elsewhere it is looked at again at once, and is open only if it is clearly fine by the strictest mark. It closes everywhere, for good, when a look finds it, a second person says so, or an admin agrees. Taking such a report back changes nothing until an admin decides. An intimate picture or film stays closed while it is still in there, whatever the words beside it say, until the report is taken back. Whoever reported something can still say that it is more serious, but not less. Only words reported as intimate open again for the others, when the first look finds nothing at all of that in them. Names, the title of a conversation, and the picture of a person always need two.
- **21.17** Reports are no weapon: only for what reached you, once each, and at most 10 a day.
- **21.18** Whoever is blocked reaches nobody directly, and never finds out. Directly means a letter, a question or a reply. What they share with the circle is hidden from whoever blocked them.
- **21.19** A core member can take a post, memory or story out of their circle, and its author keeps it.

**In detail**

- **Where it lives:** in the definitions of who may see a thing in `api/src/access`, so no list has to remember it. `check` on a thing is only ever sent to its author.
- **How long sharing waits:** up to 3 seconds for the first look, so mostly nobody ever reads "being checked". After that the answer says `checking`, and the check goes on by itself.
- **After a change:** a post, letter or memory is closed again until its new part was checked. For the name or picture of a person or a circle, others go on seeing the one before, and "?" when there was none.
- **Sure enough:** clearly fine is a chance of at most 0.2 for everything, and at most 0.05 for anything sexual with a child. These are first guesses, to be measured with `evals/stories/safety.ts` before a family uses it.
- **The yes to AI** still decides about everything else. The check needs its own yes, which is part of opening an account and of sending an answer from a private link. Both pages have to say so before anything is sent: [FRONTEND.md](docs/FRONTEND.md#what-is-shared-is-checked-first) has the words for each. Whoever answers from a private link reads shorter ones, decided by the owner on 26 December 2026: "Before your family hears it, an AI checks it for harm. For that your words are written down, even if you say no to AI, and then thrown away." `agreed_at` on a person keeps when, for everybody with an account.
- **Settings:** `SAFETY_DAILY_LIMIT_INR` (25), `SAFETY_PERSON_DAILY_INR` (5), and `SAFETY`, which follows `AI`. There is no way to turn it off. With ₹5 a day, the longest recording or film that can be shared has 9 minutes. ₹16 allow half an hour. Before that come `MESSAGE_MOST_SECONDS` (60) for a post, a letter, a question or a reply, and `STORY_MOST_SECONDS` (300) for a story told as an answer. A longer message is refused before it is saved, and a longer story is kept, closed.

### 22. Disputes, and the two admins

- **22.1** An author can dispute what is held, once and once more, and lets an admin see that one thing. Changing it is a fresh start. At most 10 a day. When an admin has looked since and it stays closed, its author reads so.
- **22.2** An admin is somebody the settings name, for 15 minutes after a fresh proof, and that opens no family.
- **22.3** To everybody else, every address of the admins looks as if it were not there.
- **22.4** The list says only what is needed to decide, and nothing about whose it is. What may be about a child comes first.
- **22.5** No admin hears of anything else but a child case, something serious that was reported, and an order.
- **22.6** Looking shows that one thing and nothing around it. Names inside the words themselves can't be hidden.
- **22.7** Whose it is can be asked only in a child case or for an order, with a reason.
- **22.8** What an admin lets through appears and stays through later reports, with one exception: once somebody says that it is about a child, it closes at once until an admin decides again. Each person can close exactly that so only once. An admin can also close it again.
- **22.9** Nobody decides about what they ever reported, or what was made for a child of theirs, an admin never sees a case about something of their own, and being in the same circle is noted.
- **22.10** One admin can close an account or a circle for now, and only both can for good. For now can be undone.
- **22.11** Every look and decision is written down, with what was closed and whether for good. It quotes nothing, and nobody can change or delete it. A decision can have a reason from a short list, which only the two admins ever read.
- **22.12** An admin gets a short message that something waits, and without any admin sharing still works.
- **22.13** While a child case waits, while a no to one stands, and while an order stands, nothing else opens what it is about: no report that is taken back, no look, no other words, and no answer to another case.

**In detail**

- **Who:** `ADMINS` is a secret with the ids of two accounts, never a name or an email in the repository. Both can do the same.
- **Their session** has its own cookie, `__Host-admin`. `can()` has never heard of admins, so no mistake there can open a family to one.
- **The message** goes to the email of their account, and says only that something waits.
- **What is written down** is in `admin_record`. The database itself refuses to change or delete a line.
- **A child case** shows in the list only that it is there. Opening it takes a second step, `mayShowAChild`. It stays when the post, the circle or the account has gone.
- **Where it ends:** with the session of the family's app that it was opened in, also when that is ended from elsewhere, and while that phone is in a child's hand.
- **About their own:** for an admin there is no case about something of theirs, whatever the reason, their own disputes included. Only the other one sees it. In the family's app they read what every author reads.
- **Copies:** a file that an admin closed because of a child, or that an order is about, is closed wherever it is. Letting one case through takes away only what was said because of that one: what somebody reported of other words still counts, and a picture that was closed because of a child stays closed after a yes to anything else about the same post. An order is lifted only by the answer about that order. When its words are also said to be about a child, a yes answers that first, and the case then goes on as one about the order. A no to a child case closes the files of all the older words it answers, too. What an admin let through closes when an admin closes a copy of it later. Nobody can close the account of an admin, and an admin can't close their own while the settings name them: `still_an_admin`.
- **What it is about** is the thing as it was then. Once its author changes it, that case waits for nobody, and nothing can be decided with it. When they go back to it, what was decided still holds. So changing it is a fresh start, and changing it back is not. After an order, after a no about a child, and where somebody said that it is about a child, changing it opens nothing: only an admin does.
- **A child case that waits** is the exception. It keeps its thing closed whatever that says by now, also a name, and also when only a look suspected it. The database refuses anything else. An admin's yes opens what they were asked about, and whatever is newer is looked at after it. Each no holds as well, also for newer words, for what the thing says at that moment when the no is about older words, and when nothing waits any more. It ends only with a yes to that very case, or with a yes to a child case about the same thing that was asked about after the no. A yes to one that was asked about before, also a repeated one, ends no other no. While a no stands, a dispute asks an admin about today's words as a child case, with the older ones beside it, and those are kept like any others. So a yes to a dispute opens what they saw. Only a name can still become another one after a no.
- **The price of that:** when a look was wrong about a child, changing the words doesn't help its author: they wait for an admin. They read the same words as about anything else that is held: that sometimes a person has to look first, and never why.
- **One case for one thing:** when its author changes it and that is held as a child case as well, an admin is asked only about the newest, and sees with it what it said before. Their answer is for all of it, but a yes opens only the newest. The older words stay closed, also when their author goes back to them, and all of it is kept as it was.
- **Said to be about a child, after an admin let exactly that through:** it closes as at a first report, the same file elsewhere included, it is kept for the police, and both admins hear of it. Taking the report back opens nothing. Whoever has said so of exactly this before, also before an admin's first answer, closes nothing with it any more. It is still kept, and the admins hear of it. For a picture, a film or a voice that counts for the file, whatever it is in: whoever had an answer about it closes it nowhere else again, and somebody new closes it everywhere. It closes for strangers only when a second person says the same of it, not just anything. A name needs two reports, as always, and once an admin has let it through no report closes it.
- **What an admin has answered by letting something through** counts no more, also when its author changes a word beside the same file. What somebody is called beside a question is no part of what was decided. It is still looked at each time it changes, and an unkind one keeps the question closed.
- **Messages** are at most 5 a day to each admin for each reason and each person that it comes from, and one more that says that more is waiting. So nobody can keep them from hearing of somebody else.
- **A decision names what the admin saw.** A case has a `version`, which grows with everything that somebody adds. With an older one the answer is `look_again`, and nothing is decided.
- **Let through, and closed all the same:** when a file in it is closed for another reason, it stays closed, and the case says `stillClosed`. It opens by itself once that reason is gone.
- **What has gone for them:** when its author has taken it back, or it is open again by itself, an ordinary case is `not_found`. A child case and an order stay.
- **For the police** what somebody is called in a question is kept too, apart from the words. An admin reads only the words.
- **An account that is closed** can't use a private link either, nor can anybody answer one that it sent. **The last core member** of a circle that is closed for now can't close their account: `last_core_member`, as for any other.
- **Closing a circle** takes everybody out at the same moment, and opening it puts back exactly those. Closing an account ends every session, every admin session of that person and every link for a new password, and lets nobody in. Its ways in stay. When whoever keeps the sessions can't be reached, it is closed all the same, and it opens again only once they are ended. For 30 days after that, its owner is asked to look at the ways in. What it shared stays, but what still waits (stage 27) opens for nobody, and begins its wait anew once the account is open again. Neither deletes anything. Whoever had no account yet can't get one by an invitation into that place.
- **An order about a person** is about them, also when somebody else typed their name. What was never shared can't be ordered closed.
- **A file** reaches an admin as a copy whose address says nothing. It is deleted after 15 minutes. An account that is closed can't be closed by its owner, or be opened by a new password.
- **Whoever reported it** can't decide even after they take their report back.
- **When the database or the sign-in is down,** the addresses of the admins still look as if they were not there.

### 26. A question gathers the family

Diya's father asks Appa how the two met. Appa tells, Paati has a funny side to it, and an uncle talks about his car. Everything stays with the question, and nobody loses sight of who still waits for an answer.

- **26.1** Whoever can hear a story can add their own side to it, spoken or written, and the circle hears it once it is found fine.
- **26.2** What the one who asked and the one who told say to each other stays between them, whoever adds a side.
- **26.3** A question waits for whoever was asked until they answer it, whatever others add.
- **26.4** Whoever asked can ask further in the same gathering, the same person or another, and each question waits by itself.
- **26.5** If somebody can’t answer, whoever asked can ask somebody else instead. The first isn’t waited for any more, and may still tell.
- **26.6** A new story can start from another, and each shows the other only to whoever may hear it.
- **26.7** A side can become a story of its own. The recording and who may hear it stay as they are.
- **26.8** A question with everything that belongs to it is one entry on a timeline, and comes up when somebody can hear something new in it.
- **26.9** Pages miss and repeat nothing while entries come up.
- **26.10** Whoever deletes their story deletes only that. The question and the sides stay.
- **26.11** Before a written side goes, its writer can hear that it sounds like a story of its own. Only with a yes to AI, and it decides nothing.
- **26.12** One person adds at most 5 sides to a gathering, and nobody is asked there more than 5 times a day.

**In detail**

- **A side** is a thread of its own, with its own teller. So a side can be heard, answered between two, kept words from, put on a shelf, reported and deleted like any story. Everybody who can hear a story there, also whoever asked or told it, can add one. Until the circle can hear a story, there is nothing to add to.
- **A gathering** is all threads of one question: the question with its story, the sides, further questions, and the question as it was put to somebody else. Its id belongs to none of them, so whoever may hear only one side never learns that there is more.
- **Asked instead:** the same words and the same voice, in a new thread. What was said to the first person stays with them. When the one asked instead can't answer any more, because they left or were taken out, closed their account, declined, or the question can't reach them, the first is waited for again, and somebody else can be asked. While the new question is still being checked, the first is waited for until the second can see it. Only the two and whoever asked notice any of it. That the second blocked whoever asked changes nothing, or it would tell. That one of their stories is held is never told.
- **Whoever asked for a child** is the one who asked, so all of this is theirs to do. A child does none of it.
- **Whoever opens a private link** without an account finds only their question. They see no side, and can't add one.
- **On a timeline** an entry stands where the newest thing in it that this reader may hear arrived, and that is also its day when a timeline is narrowed to some days. A side arrives when it opens, not when it was told. A reply moves it only for the two it is between. Pages go by the order at the moment the first page was read. An entry that came up meanwhile keeps its old place there, and has its new one when the timeline is opened again. In the order of when things happened a question has no date, so it isn't there.
- **Made a story of its own:** whoever asked, or whoever told that side, can do it. What was added to that side goes along. It is told to nobody as new, and each of the two gatherings links to the other.
- **What stays when somebody goes:** a question stays for as long as anybody's story or side is there. A side that has become a story of its own isn't there any more. Closing an account takes only what that person told.
- **The hint** gets the question, the story and the new words, each only with the yes to AI of whoever said it, given before they said it. It comes out of the writer's own share of the money. Without a yes, money or an answer there is simply no hint. Neither the words nor the hint is kept.

### 27. Calm sharing

Arjun shares a page of his diary with the whole family, sees it, and stops it before anybody has read it. Meera does the same with a picture of her daughter.

- **27.1** What was only one’s own waits ten minutes before a circle can see it. An ordinary post made straight into a circle doesn’t.
- **27.2** Whatever is for a child, or holds something that is, waits wherever it is shared.
- **27.3** Its author sees until when they can stop it, and nobody else can tell that anything is coming.
- **27.4** What is stopped in time was never seen by anybody and leaves no trace. Sharing it again waits again.
- **27.5** Changing it while it waits begins the wait anew. So does changing what is for a child, or making what is already shared be for one.
- **27.6** It is checked while it waits, so that costs no more time. What the check holds never opens.
- **27.7** Before something is shared, its owner can see who would see it, whether a child is in it and when it opens. Asking shares nothing.
- **27.8** A yes counts only for the people it was shown with. When somebody has joined since, they are asked again.
- **27.9** What is taken back is gone at once, for everybody and everywhere it could be found.
- **27.10** A link to a file that somebody got before stops working too, once they may no longer open it. Whoever still may just asks again.
- **27.11** An open screen hears at once what it may show no longer. Never why, never who, and nothing it couldn’t see before.
- **27.12** It hears that there is something new, and nothing at all of what waits, is held or was stopped.
- **27.13** A screen that was away for more than a day is told to clear everything and to start anew.
- **27.14** Whatever ends what somebody can see, their open screens hear of it.
- **27.15** Somebody can keep a thing from a circle for themselves. Nobody learns of it, it goes no further, and it is gone when they may no longer see it.

**In detail**

- **What waits:** a post or a memory that nobody else could see until then, also when it is in a circle with nobody else in it. And whatever is for a child: a post or a letter made for one, a question asked for one, and a memory that holds such a thing. Sharing with one more circle what others can see already doesn't wait, unless it is for a child. Later kinds follow the same two rules.
- **A question for a child** waits also when it goes out by a private link, which opens nothing until then. Whoever asked it can stop it for that long, and then it is gone. Nothing more can be said there before it has opened.
- **How long:** `SHARE_WAIT_MINUTES`, 10 unless set, and never less than 1. The time is written down when somebody shares, by the database's own clock, which also decides when it is over. So neither a phone's clock nor a server's can shorten it, and a new setting changes nothing that waits already.
- **Each circle waits by itself.** Somebody who is in two of them, and can see it through one, isn't told that it is on its way to the other.
- **Its author** finds it where they always do, with `waits` on it. They can go on reading it, change it, stop it or delete it.
- **A change that changes nothing** begins no new wait. Neither does sharing the same again while it is shared, however often a phone sends it. When a child is taken off something that is open, it stays open.
- **When its author leaves the circle** while something waits, or is taken out of it, it never opens there. Nobody could stop it any more.
- **What opens** arrives then, on a timeline and in a list, and not when it was shared.
- **The yes** is a mark that stands for the people in that circle, for the child, and for whether it waits. It is made with our own secret and kept nowhere. Joining and sharing wait for each other, so nobody can slip in between.
- **Who would see it** lists everybody in the circle but oneself, as the list of members does. So it can't tell somebody who has blocked them.
- **A yes counts once,** and only for the words it was given for. After a stop, or once the thing was changed, a phone that sends it again shares nothing and has to ask anew. While it is still shared, sending the same yes again changes nothing, and is answered as before.
- **When something comes to be for a child** that lies in a memory of the same person, that memory waits anew too, also where it was open.
- **Somebody who joins while something waits** sees it once it opens, as they see everything else that the circle has.
- **Only the circle where it opens** hears that there is something new. Whoever could see it somewhere else already hears nothing, and neither does anybody when it was held.
- **Changes** are kept for a day, and say what is gone and that there is something new. Something that can be seen again by the time a screen asks isn't named. What is too much to list, such as a whole circle, is `startAnew`. When a child's profile goes, that is so for everybody who could see the nickname.
- **One place in the code** knows for each kind who can see it. Whatever may end that, is done through that place: it looks who could see the thing before and who can after, and writes down the difference in the same transaction. A kind that isn't there doesn't compile.
- **Something new** is written down when it opens, by the regular minute's work for what has waited. So a screen may hear of it up to a minute later, though it can be seen on time.
- **Files.** We note who got a link to which file, until the link ends by itself. When somebody loses sight of it before that, the file is copied to a new place and the old one is removed, right after the change and again every minute until it worked. All tables go on using its first name, and one table knows where it lies. Whoever may still open it asks for a new link. A link works for 5 minutes, long enough for a story to play.
- **Keeping something for oneself** is a memory with that thing in it, shared with nobody. It is a pointer, so there is nothing to copy. The title is their own words, and stays.
- **What we can't promise:** what somebody has read, heard, photographed or saved can't be called back. That is what the wait is for.

### 28. The live line

Meera has the family's timeline open while Arjun takes a post back. It goes from her screen before she has looked up.

- **28.1** Within two seconds after something was taken back, another open screen was told to ask, and hears what to drop.
- **28.2** The live line says “ask again”, and nothing else.
- **28.3** Only somebody signed in, on our own website, gets one. Not a phone in a child’s hand, and not whoever holds a private link.
- **28.4** It ends at once with what it was opened with: signing out, another password, a child’s view, or the account.
- **28.5** Only those are told whose view has changed. What waits, is held or was stopped tells nobody but its author.
- **28.6** When somebody couldn’t be reached, they are told again every minute until they were, and meanwhile screens know to ask often.
- **28.7** Without live lines everything works, and screens ask every few seconds.
- **28.8** One connection to the internet can’t open lines without end.
- **28.9** What a screen sends is ignored, and one that sends much, or something big, is cut off.
- **28.10** When a screen has reached us for a minute in no way, it covers what others shared, until it has asked again. What is playing may come to its end.

**In detail**

- **It is a doorbell.** Over it comes the word `ring`, and `pong` when a screen says `ping`. All else is asked for with `seeChanges` and the usual requests, where access is checked each time. It isn't in the contract, because nothing is asked or answered over it.
- **Opening it:** `GET /v1/me/live` with the usual cookie. It is a WebSocket, which browsers let any website open with a visitor's cookie, so here the origin is checked for a `GET` too. Refused in this order: `wrong_origin`, `child_view_open`, `sign_in_required`, `not_ready` where there are no live lines, `too_many_tries`. Without `Upgrade: websocket` it is `invalid_request`. Whoever holds a private link counts as nobody here. Neither the address nor a message ever holds a secret.
- **Who is behind it** is written as a name made with our own secret, so whatever Cloudflare notes about an object leads to nobody.
- **Limits:** 10 lines for one person, where a new one takes the place of the oldest. 600 openings in an hour from one internet connection. 100 bytes for a message, and 20 messages in a minute.
- **It ends** in the same moment as the session: signing out, signing out other phones, another password, opening a child's view, closing the account. An hour is the longest. Then the screen connects again and shows who it is. Nobody waits longer than 2 seconds for a line, whatever holds it. One that couldn’t be ended is written down, tried again every minute, and rung no more.
- **Ringing:** what a change does to somebody's view is saved in the same transaction, so a ring can be late, but not lost. After the commit it rings before anything else is done, such as checks and emails. Whoever wasn't reached is tried again every minute, for a day.
- **Whose view didn't change** isn't rung, not even when something happens to what they could never see.
- **A child's phone** has no line. It asks `seeChildStories` every 10 seconds, and shows nothing that a circle takes back in the meantime for longer than that.
- **Settings:** `LIVE` is `cloudflare`, `memory` on one machine, or `off`.

### 30. Who am I here

At the school Arjun is "Meera's dad", and in the family he is "Chotu". His daughter is in the family's circle, and at his office nobody hears that he has one.

- **30.1** In each circle somebody can say who they are there, in their own words or as “whose” and “what”. Everybody in that circle sees it, and nobody in another one.
- **30.2** Whoever invites somebody can suggest it. Until they have said yes themselves, only they see it, once they are in.
- **30.3** Only they themselves can change it, or take it away. A core member can take a bad one away, and never put another in its place.
- **30.4** What somebody calls another stays private, beside what that one says of themselves.
- **30.5** A tag can name a child only where the child is allowed, also for their own parents. A no of either parent takes the name out of every tag there at once.
- **30.6** Words are checked before others see them, and two people can close them, like a name. Taking them away and saying the same again changes nothing of that, nor of what an admin decided about them.
- **30.7** When the one somebody named has gone from the circle, their name goes from it too.
- **30.8** A child is in no circle at first. Where a parent allows it, everybody sees the nickname and the parents who are there, and the parent can post in the child’s name.
- **30.9** Where a child isn’t allowed, the server refuses whatever is for them, and nobody but the parents can tell that there is a child.
- **30.10** A second parent joins only by their own yes. Each can step back, and neither can put the other out or take the profile away from them.
- **30.11** A child is in a circle only while every parent says yes to it. One no is enough, and the other sees only whose yes is missing.
- **30.12** When a yes is taken back, all that was made for the child goes from that circle at once, also from open screens. It stays its author’s own, and other circles keep theirs.
- **30.13** A circle can be without children, from the start or later. Then no child can be allowed or named in it, and what was there for one goes.

- **A circle that an admin has closed for now** (22.10) shows nobody its children, nor their parents its name. Nothing of theirs ends meanwhile, but by a parent’s no, and it is all there again once it is open. Whoever is asked to be a parent meanwhile hears of it too, by its name only if they were in it themselves, and else as a circle that is closed for now. If they say yes to being a parent and nothing about that circle, what is there for the child stays hidden once it opens, and ends only with a no. With their yes it is all there again.
- **No parent decides as an admin** about what was ever made for a child of theirs, whichever of the two made it, whoever it is for by now, whenever they said yes, and also once they have stepped back. For that alone we remember which adults were ever a parent of the same child, under a mark that isn’t the child’s id. It is all that is left once a profile is removed, and nothing leads from it to the child.

**In detail**

- **A tag** is up to 40 characters of somebody's own, or two parts: whose, and what. Whose is somebody in this circle, a child, or nobody. What is one of 16 words that each screen says in its own language: `mum`, `dad`, `grandmother`, `grandfather`, `aunt`, `uncle`, `brother`, `sister`, `cousin`, `husband`, `wife`, `son`, `daughter`, `friend`, `colleague`, `other`.
- **The parts are kept as they were said,** so that a family tree can be drawn one day from what people said themselves. Nothing is worked out from them, not even that Meera's husband has a wife, and one circle never reads another's.
- **A suggestion** is seen by whoever it is about, and by whoever made it. The invitation doesn't show it, because an invitation can be passed on. For somebody who never joins, nothing is shown. Setting or removing one's tag ends the suggestion. A suggestion that names somebody who is gone by then loses that name, too.
- **Words** are checked before others see them, as a name is, and until then others see the ones before. In two parts there is nothing to check but the names, which have their own check.
- **Naming a child:** only where the child is allowed. Whoever reads "Kuttima's dad" reads that there is a Kuttima, so that takes the yes of every parent, for the parents themselves too. They hear `child_not_allowed_here`, and allow the child first. Others hear `not_found`, as for a child there is none of. What somebody types in their own words is theirs, and we don't look for names in it.
- **When somebody leaves,** their tag goes with them, and coming back means saying it again. Their name goes from the tags of others, and so does a child's when the child is no longer allowed there, at once and from everybody's tag. "Kuttima's dad" is then "dad". A new yes doesn't put it back.
- **Allowed** means that every parent has said yes to that circle. Each says it for themselves, for a circle they are in, or for one that the other parent has said yes to. So both see the names of those circles, also of one that only the other is in. A yes to one circle says nothing about the next.
- **Where a child is allowed,** everybody in the circle sees the nickname and which parents are there. A parent who isn't in the circle isn't named. The child is still no member.
- **Who hears that something happened:** only whoever can see it. Open screens of others stay quiet about a new profile, a first yes of two, somebody who is asked, and a new nickname that they have on nothing made for the child.
- **What is refused:** to a child's own parents we say `child_not_allowed_here`. Everybody else hears what they would hear if there were no such child, and as quickly.
- **What goes with a yes:** posts for the child are no longer shared with that circle, and stay their author's own. So are questions in the child's name, when there are any. Letters that wait are taken back. One that has landed stays with its reader, without the nickname. All of it goes through the one place of 27, in the same transaction. A new yes brings nothing back. So a question that was kept back can't be handed over to somebody else either: that is refused with `kept_back`, and they ask it anew. They alone read on the question that it was kept back. Nobody but its asker and the child’s parents can answer such a question, or one that waits for a parent’s yes, nor leave it or add a side to it: they hear `not_found`, as for one that never was. What its asker added to it is hidden with it. Whoever was just recording an answer keeps the recording as their own. A story that was told before stays, and so does what can be said to it.
- **A second parent** is asked by the first, needs an account, and is somebody they share a circle with. The question names the child and the circles where the child is allowed. A yes says "I am the parent or guardian", and to which of these circles. The child goes from the others at that moment, but for one that is closed for now. There are never more than two, with whoever was asked.
- **When two parents fall out:** a no wins, everywhere and at once. Neither can put the other out, remove the profile, or see that the other said no, only that a yes is missing. Each can step back, also whoever made the profile, and then the child stays with the other. Whoever is the last can't step back, only remove the profile. What was posted by whoever stepped back stays theirs, without the nickname.
- **Asked by somebody they have blocked:** the answer is the same as always, and whoever blocked hears nothing.
- **A shelf each:** what a parent puts there comes from what only they can hear. So each has a shelf of their own for the child, and a phone they hand over shows theirs. The other never learns what is on it.
- **A circle without children** says so to everybody in it. Only a core member changes it. Making it one takes every yes and all that was made for a child away. Changing it back brings nothing back.
- **What there was before:** whoever made a profile is its one parent. The child is allowed in those circles where that parent has already shared something for them, and in no other, not even where the profile was made. So nothing that is shared goes, and nobody new learns of a child. A letter alone counts as no yes, because only its readers saw it. Each shelf belongs to whoever made it.
- **Memories** are no part of it: one can be shared where a child isn't allowed, but what was made for the child in it is left out for everybody else.
- **What we can't promise:** we can't know whether somebody is a parent. We have their word, and that of the other parent.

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

**Fallback:** if time runs short, only the tooth story and the tortoise and hare need to look good. Whoever shows it must say that the puppet set is small.

## Data

| Owner        | Tables                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Circles      | person, circle, circle_member, call_name, invitation, member_confirmation, tag                                                        |
| Stories      | thread, turn, link, heard                                                                                                             |
| Trash        | file_to_delete                                                                                                                        |
| Media        | media, upload_day                                                                                                                     |
| Events       | event                                                                                                                                 |
| Posts        | post, post_circle, post_media                                                                                                         |
| Letters      | letter, letter_delivery, letter_media, letter_draft, letter_draft_media                                                               |
| Memories     | memory, memory_circle, memory_thing                                                                                                   |
| Voices       | voice, voice_circle                                                                                                                   |
| Readings     | reading                                                                                                                               |
| Timelines    | timeline_key, seen                                                                                                                    |
| Theatre      | show_choice                                                                                                                           |
| Words        | kept_word, word_keeper                                                                                                                |
| Consent      | consent                                                                                                                               |
| Sessions     | session, password_reset                                                                                                               |
| Guessing     | guess                                                                                                                                 |
| Sending      | sent_once                                                                                                                             |
| Passkeys     | passkey, passkey_challenge, recovery_code, known_phone                                                                                |
| Jobs         | job, spending, spending_share, served, derived (transcripts, translations, scenes, suggestions), letter_job, letter_made, reading_job |
| Children     | child, child_shelf, child_view, guardian, child_circle, was_parent                                                                    |
| Helper       | helper_conversation, helper_day                                                                                                       |
| Safety       | safety_check, safety_left, safety_look, safety_spending, closed_file, report, block, taken_out, child_case                            |
| Admins       | admin_case, admin_closure, admin_session, admin_record                                                                                |
| Housekeeping | clean_up, storage_pair                                                                                                                |
| Screens      | change, hang_up                                                                                                                       |
| Files        | file_link, file_place                                                                                                                 |

A person is separate from a login, so Appa can exist before he joins. Link and invitation tokens are stored only as fingerprints made with our own secret, so after a new `LINK_SECRET` none works that was sent before. So are recovery codes and what a phone is asked to sign. Of a passkey, only the public half is kept. Passwords are handled by Supabase, never by Anvaya.

## Technology

- `web/`: React and Vite. `api/`: Hono on one Cloudflare Worker. `shared/`: Zod contracts used by both.
- Supabase: Postgres and sign-in only.
- Cloudflare R2: every recording, picture and video, in private storage.
- The API is REST, and its rules are in [API.md](docs/API.md).
- Screens are one website, designed for a phone first and adapting to tablets and laptops. A phone app may come later and would use the same API, so nothing that matters may live only in the website.
- Sarvam does all the AI. Each product has a real job: see the table below.
- If beta Bulbul access arrives, it replaces v4 Flash through one setting.

### Which Sarvam product does what

| Product                            | Its job                                                                                                                                                                | Stage | Status    |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------- |
| Sarvam 105B, through Token Factory | Translates a story, suggests words worth keeping and the next question, plans the puppet show. It reads the whole story at once: see [DECISIONS.md](docs/DECISIONS.md) | 4, 6  | In use    |
| Saaras v4                          | Writes a story down, with a time for every word                                                                                                                        | 4     | In use    |
| Bulbul v4 Flash                    | Reads questions and replies aloud                                                                                                                                      | 2, 7  | In use    |
| Transliteration                    | Spells a kept word in the reader's letters                                                                                                                             | 4     | In use    |
| Clef, through Token Factory        | Looks at pictures and stills of films before others see them                                                                                                           | 21    | Not tried |
| Sarvam Prism                       | Judges what kind of story it is and whether it is gentle, with a probability. Looks at all words before others see them                                                | 6     | In use    |
| Sarvam Translate                   | Puts a letter in the reader's language                                                                                                                                 | 14    | Connected |
| Dictate                            | Turns a spoken letter into a neatly written one. Writes down every voice, only for the check                                                                           | 14    | Connected |
| Document AI                        | Reads handwritten letters and recipe cards                                                                                                                             | 14    | Connected |
| Voice cloning, in Content Studio   | Reads a story in someone's voice, after their yes                                                                                                                      | 16    | Connected |
| Saaras, 105B and Bulbul together   | The voice helper: does things in the app for someone who finds screens hard                                                                                            | 18    | In use    |
| Voice Agents                       | Not used: it keeps a recording of every conversation. See [DECISIONS.md](docs/DECISIONS.md)                                                                            | None  | Not used  |

The four marked Connected were tried for real on 25 December 2026, with made-up letters, pages and a computer-made voice. No screen uses them yet: features only have to plug them in. **Connected** means our code has really called it and is tested against its real answer. **In use** means the backend does it by itself for families, though there are no screens yet. Paid tests are asked for first, and only made-up stories, pages and voices are sent.

### Providers

Each outside service sits behind an interface in `integrations/ports.ts`. A setting chooses who does the job, never a code change.

| Job      | Building and tests                                      | Live              |
| -------- | ------------------------------------------------------- | ----------------- |
| Database | `memory`, or `folder` on the machine doing the building | `supabase`        |
| Files    | `memory` or `folder`                                    | `r2`              |
| Sign-in  | `rehearsal`                                             | `supabase`        |
| Email    | `rehearsal`                                             | `off` or `resend` |
| AI       | `rehearsal`, or `ollama` with made-up stories           | `sarvam`          |
| Safety   | `rehearsal`, which finds only marks that a test planted | `sarvam`          |

- The database is always Postgres. `memory` and `folder` use PGlite, which is Postgres in one open source package, so a privacy rule that passes a test is the same rule that runs live.
- Tables, relationships and rules are plain Postgres in `db/migrations`. Nothing in them may depend on Supabase, so they can move to any Postgres.
- The live app refuses to start with a building or rehearsal provider.
- The live app has a login of its own at the database, `anvaya_app`. It can only read and write rows. Migrations and the clean-up use the owner's.

### At once, later, or at a set time

| At once                          | Seconds or minutes later                 | At a set time                |
| -------------------------------- | ---------------------------------------- | ---------------------------- |
| Signing in, and who can see what | Transcribing and translating             | A letter landing             |
| Saving a recording or a message  | Reading aloud, puppet scenes             | Links and invitations ending |
| Opening a timeline               | Emails, picture previews, deleting files |                              |

- When something is saved, an **event** saying so is saved in the same transaction. Neither can exist without the other.
- A worker turns events into jobs. Seeing an event twice does the work once.
- The database is the record. A queue may be added later to wake the worker sooner, but nothing may depend on it.
- An open screen is told at once to ask for news, over its live line. Without one, it asks every few seconds.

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
