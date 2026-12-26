# Who, what and why: the model behind the API

Read this before adding a request. [API.md](API.md) says how requests behave, and [openapi.json](openapi.json) has every detail of each. An address is a thing from part 3, never a screen, a mode or an action. If what somebody wants to do has no thing here, the model is missing something, so add it here first.

## 1. Who

| Who                   | How we know them                                                                     | What they can reach                                                        |
| --------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| **Visitor**           | Not at all                                                                           | Opening an account, signing in, coming back with a code                    |
| **Link holder**       | A private link to one question. Appa, before he joins                                | That question, and one answer, while whoever made the link runs the circle |
| **Invitation holder** | An invitation's link                                                                 | Who invites them and to where, joining, saying no                          |
| **Member**            | A session, and a place in the circle                                                 | What the circle shares, and what is between them and one other person      |
| **Core member**       | The same, with the role                                                              | Also the circle itself, its people and invitations                         |
| **Child**             | A phone that an adult handed over                                                    | The shelf that adult filled, and nothing else                              |
| **Admin**             | One of two accounts that a secret names, with a fresh proof and a session of its own | One case at a time. No circle, no timeline, no names                       |

A person is not one of these for good. The same member is **asker** of one thread and **teller** in another, **sender** or **reader** of a letter, **owner** of a post or memory, **guardian** of a child, and may have lent a voice. Those decide what they may do with that one thing. `can()` holds every such rule, and somebody who may not hears the same `404` as if the thing weren't there.

Sarvam calling back and the nightly work are not users of this API. They have no address in it. Whoever runs the app is one only as an admin, below `/admin`. `can()` never knows an admin, and to everybody else those addresses aren't there.

## 2. What they do

|                                                                                        | Who                   | Can they today? |
| -------------------------------------------------------------------------------------- | --------------------- | --------------- |
| **Get in**                                                                             |                       |                 |
| Open an account, sign in, sign out, come back                                          | Visitor               | Yes             |
| See and change ways in                                                                 | Member                | Yes             |
| Change their profile                                                                   | Member                | Yes             |
| Say yes or no to AI                                                                    | Member                | Yes             |
| See what they said yes to, and since when: AI, and a lent voice                        | Member                | Yes             |
| Close their account                                                                    | Member                | Yes             |
| **Circle**                                                                             |                       |                 |
| Start one, see theirs, leave                                                           | Member                | Yes             |
| Rename one                                                                             | Core member           | Yes             |
| Invite, remove, choose core members, close it                                          | Core member           | Yes             |
| See who is invited, and take an invitation back                                        | Core member           | Yes             |
| Say where somebody lives who hasn't joined                                             | Core member           | Yes             |
| Correct the name or language of somebody who hasn't joined                             | Core member           | Yes             |
| Add somebody without an account to a circle that is there already                      | Core member           | Yes             |
| Say "Yes, that's them"                                                                 | Member                | Yes             |
| Change what they call somebody, such as "Appa"                                         | Member                | Yes             |
| **Ask and tell**                                                                       |                       |                 |
| Ask, cancel the link                                                                   | Asker                 | Yes             |
| See the questions of a circle, and which still wait                                    | Member                | Yes             |
| Answer from a link                                                                     | Link holder           | Yes             |
| Hear, reply, confirm who spoke, delete their own                                       | Asker, teller         | Yes             |
| Give a conversation a title, change it, take it away                                   | Asker, teller         | Yes             |
| Keep a word                                                                            | Member                | Yes             |
| Add their own side to a story, and see them together                                   | Member                | Yes             |
| Ask further, ask somebody else instead                                                 | Asker                 | Yes             |
| Start a new story from one they heard                                                  | Member                | Yes             |
| Make a side a story of its own                                                         | Asker, its teller     | Yes             |
| Let a kept word go. It stays while anybody else keeps it                               | Whoever kept it       | Yes             |
| Watch a show, choose its scenes, turn it off                                           | Member, asker, teller | Yes             |
| **Share**                                                                              |                       |                 |
| Write a post, also spoken or by hand, share it, delete it                              | Owner                 | Yes             |
| Correct a post. Others see that it changed, never when                                 | Owner                 | Yes             |
| See only the posts and memories they have kept private                                 | Owner                 | Yes             |
| See who would see it before sharing it, and stop it before it opens                    | Owner                 | Yes             |
| See only certain days of a timeline                                                    | Member                | Yes             |
| Send a letter now, later or by post, take it back, read it in their language           | Sender, reader        | Yes             |
| Gather and share a memory                                                              | Owner                 | Yes             |
| **Voices and children**                                                                |                       |                 |
| Lend a voice, take it back, have something read                                        | Member                | Yes             |
| Make a child's profile, fill the shelf, hand over the phone                            | Guardian              | Yes             |
| See which of their own phones a child holds, and end that                              | Guardian              | Yes             |
| Post or send a letter for their child, and see those posts together                    | Guardian              | Yes             |
| Ask something for their child                                                          | Guardian              | Yes             |
| See and hear the shelf                                                                 | Child                 | Yes             |
| Know what is new                                                                       | Member                | Yes             |
| Hear what an open screen has to take away                                              | Member                | Yes             |
| Talk with the voice helper                                                             | Member                | Yes             |
| **Keep safe**                                                                          |                       |                 |
| Agree that what they share is checked first                                            | Member                | Yes             |
| Dispute what is held                                                                   | Whoever shared it     | Yes             |
| Report something, see their reports, take one back                                     | Whoever received it   | Yes             |
| Block somebody, stop blocking                                                          | Member                | Yes             |
| Take a post, memory or story out of a circle                                           | Core member           | Yes             |
| See what waits, look at one thing, decide, take an order, close an account or a circle | Admin                 | Yes             |

## 3. The things

| Thing                                                    | What it is                                                                                                                                                                                           | Belongs to                            |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Account**, **session**, **passkey**, **recovery code** | Ways to be known                                                                                                                                                                                     | A person                              |
| **Person** (`me`)                                        | A name, language, city and picture                                                                                                                                                                   | Themselves                            |
| **Consent**                                              | A yes or no to AI, and when. A no deletes what AI made of their stories. A lent voice is listed beside it, but `/me/voice` is the only way to say yes to that                                        | A person                              |
| **Circle**                                               | A family                                                                                                                                                                                             | Its core members                      |
| **Member**                                               | A person's place in a circle, with a role                                                                                                                                                            | The circle                            |
| **Relationship**                                         | What I call them, and whether I say it's them. Only I see mine. A yes is about one place: when the same account takes another, I am asked again                                                      | Me, for one member                    |
| **Invitation**                                           | An open place for somebody. A list of them never shows a link or a secret. It ends when whoever invited them stops running the circle or closes their account. Taken back, it isn't emailed any more | The circle                            |
| **Thread**                                               | One question, the story it got and the replies                                                                                                                                                       | Asker and teller                      |
| **Gathering**                                            | A question with all that belongs to it: its story, the sides, further questions. Made of threads, and has no owner. Each sees in it only what they may hear                                          | The circle                            |
| **Side**                                                 | What somebody added to a story without being asked. A thread of its own, with a story and no question                                                                                                | Asker, and whoever told it            |
| **Turn**                                                 | One thing said in a thread, by voice or in writing                                                                                                                                                   | Whoever said it                       |
| **Recording**                                            | The voice of a turn. Its sound is never changed                                                                                                                                                      | Whoever spoke                         |
| **Show**                                                 | Puppets for one story                                                                                                                                                                                | The story                             |
| **Kept word**                                            | A word somebody liked, in the teller's voice. Several people can keep the same one                                                                                                                   | Everybody who kept it, for the circle |
| **Post**                                                 | Something told without being asked. Correcting when it happened doesn't change when it arrived. It can't be corrected while it is shared with a circle its owner is no longer in                     | Its owner                             |
| **Letter**                                               | Words for one person or all, that land at a moment                                                                                                                                                   | Sender, then each reader              |
| **Envelope**                                             | A letter on its way, seen by whoever it's for. Says who and when, never what                                                                                                                         | Its reader                            |
| **Draft**                                                | A spoken or handwritten letter, turned into text                                                                                                                                                     | Its writer                            |
| **Translation**                                          | A letter in one language                                                                                                                                                                             | The letter                            |
| **Memory**                                               | Things gathered under a title                                                                                                                                                                        | Its owner                             |
| **Sharing**                                              | One post or memory in one circle: who sees it, and when it opens. It is there to look at before it is made                                                                                           | Whoever owns the thing                |
| **Media**                                                | A picture, video, page or voice file that one of these holds                                                                                                                                         | Its owner                             |
| **Timeline**                                             | Everything above in order of time. Only for reading                                                                                                                                                  | A person or a circle                  |
| **News**                                                 | What I haven't heard yet                                                                                                                                                                             | Me                                    |
| **Changes**                                              | What I could see and can't any more, and whether there is anything new. Names only kinds and ids, and is kept for a day                                                                              | Me                                    |
| **Voice**                                                | A copy that somebody allowed                                                                                                                                                                         | Its owner                             |
| **Tale**                                                 | An old story from our shelf                                                                                                                                                                          | Everybody                             |
| **Reading**                                              | A tale or story read aloud by AI                                                                                                                                                                     | Whoever asked                         |
| **Child**                                                | A nickname, an age group and a shelf                                                                                                                                                                 | One or two parents                    |
| **A child in a circle**                                  | Allowed there while every parent says yes                                                                                                                                                            | Each parent, their own yes            |
| **Tag**                                                  | Who somebody says they are in one circle                                                                                                                                                             | Whom it is about                      |
| **Child session**                                        | A phone in a child's hand                                                                                                                                                                            | The guardian                          |
| **Helper conversation**                                  | One talk with the voice helper                                                                                                                                                                       | One person                            |
| **Agreement**                                            | That what I share is checked first, and since when                                                                                                                                                   | A person                              |
| **Check**                                                | How something I share is doing: checking, waiting, held, disputed, or fine with help to show. Has no address, and is part of the thing                                                               | Whoever shared it                     |
| **Dispute**                                              | "Look again", which lets an admin see this one thing                                                                                                                                                 | Whoever shared it                     |
| **Report**                                               | "This shouldn't be here." Hides it from me until I take it back                                                                                                                                      | Whoever reported it                   |
| **Block**                                                | Somebody who can't reach me directly                                                                                                                                                                 | Whoever blocked                       |
| **Case**                                                 | One thing that waits for an admin, without whose it is                                                                                                                                               | The admins                            |
| **Record**                                               | What an admin did, and when. Never changed                                                                                                                                                           | Nobody                                |

## 4. How a thing gets its address

1. **A list, then one by its id:** `GET /letters`, `GET /letters/{id}`. `POST` to the list makes one. `PATCH` changes some of it, `PUT` puts all of it, `DELETE` ends it. When a `PATCH` has several fields, each has its own rule, and one that is refused changes nothing at all.
2. **What a circle holds is below the circle** when it is made or listed: `/circles/{id}/threads`. One of them has a short address of its own: `/threads/{id}`.
3. **What a person owns isn't below a circle**, even when a circle sees it: `/posts`, `/letters`, `/memories`, `/children`. The circle is named in the body, or shared with by `PUT /posts/{id}/circles/{id}`.
4. **Something there is only one of has no id:** `/me`, `/turns/{id}/show`, `/sessions/current`.
5. **Every list is** `{ items, next }`. A list that already gives whole things needs no address for one. `GET` never starts or pays for anything.
6. **A secret is never in an address.** A link's secret travels in a header, for a question and for an invitation alike. Neither works as the other, and the answers are `no-store`.
7. **What needs a proof to end** is `POST …/closure`, because a `DELETE` has no body.

## 5. The addresses

The last column has the name each request goes by in the contract.

### Getting in

|        | Address                     |     | Name                   |
| ------ | --------------------------- | --- | ---------------------- |
| POST   | /accounts                   |     | `signUp`               |
| POST   | /accounts/passkey           |     | `finishPasskeyAccount` |
| POST   | /accounts/passkey/options   |     | `startPasskeyAccount`  |
| POST   | /sessions                   |     | `signIn`               |
| POST   | /sessions/passkey           |     | `finishPasskeySignIn`  |
| POST   | /sessions/passkey/options   |     | `startPasskeySignIn`   |
| DELETE | /sessions                   |     | `signOutOthers`        |
| DELETE | /sessions/current           |     | `signOut`              |
| POST   | /recoveries                 |     | `finishRecovery`       |
| POST   | /recoveries/options         |     | `startRecovery`        |
| POST   | /password-resets            |     | `requestPasswordReset` |
| POST   | /password-resets/completion |     | `finishPasswordReset`  |

### Me

|        | Address                   |                                                              | Name              |
| ------ | ------------------------- | ------------------------------------------------------------ | ----------------- |
| GET    | /me                       |                                                              | `seeProfile`      |
| PUT    | /me                       |                                                              | `updateProfile`   |
| POST   | /me/closure               |                                                              | `closeAccount`    |
| GET    | /me/consents              | AI and a lent voice, each with `granted` and `changedAt`     | `seeConsents`     |
| PUT    | /me/consents/{kind}       | For AI only                                                  | `setConsent`      |
| GET    | /me/ways-in               |                                                              | `seeWaysIn`       |
| POST   | /me/proofs                |                                                              | `startProof`      |
| POST   | /me/passkeys              |                                                              | `finishPasskey`   |
| POST   | /me/passkeys/options      |                                                              | `startPasskey`    |
| POST   | /me/recovery-codes        |                                                              | `newRecoveryCode` |
| POST   | /me/passkeys/{id}/closure |                                                              | `removePasskey`   |
| PUT    | /me/password              |                                                              | `addPassword`     |
| GET    | /me/timeline              |                                                              | `seeTimeline`     |
| GET    | /me/changes               | `?since=` what the last answer gave. Asked every few seconds | `seeChanges`      |
| GET    | /me/news                  |                                                              | `seeNews`         |
| PUT    | /me/news/{threadId}       | Up to which turn one has heard it. That much isn't news      | `markHeard`       |
| PUT    | /me/seen                  | A post, letter or memory one has opened. Nobody else is told | `markSeen`        |
| PUT    | /me/pinned-circles        | All of them at once, in order                                | `pinCircles`      |
| GET    | /me/voice                 |                                                              | `seeVoice`        |
| PUT    | /me/voice                 | The only way to say yes                                      | `lendVoice`       |
| DELETE | /me/voice                 |                                                              | `takeVoiceBack`   |

The home screen has no address, because it is a screen: `/me`, `/circles` and `/me/news` give what it needs.

### Circles

|        | Address                                       |                                                                      | Name                 |
| ------ | --------------------------------------------- | -------------------------------------------------------------------- | -------------------- |
| GET    | /circles                                      |                                                                      | `seeCircles`         |
| POST   | /circles                                      |                                                                      | `startCircle`        |
| GET    | /circles/{id}                                 |                                                                      | `seeCircle`          |
| PATCH  | /circles/{id}                                 | Its name, and whether it is without children                         | `changeCircle`       |
| POST   | /circles/{id}/closure                         |                                                                      | `closeCircle`        |
| GET    | /circles/{id}/members                         |                                                                      | `seeMembers`         |
| GET    | /circles/{id}/members/{personId}              |                                                                      | `seeMember`          |
| PATCH  | /circles/{id}/members/{personId}              | Role, and of somebody who hasn't joined also name, language and city | `changeMember`       |
| DELETE | /circles/{id}/members/{personId}              |                                                                      | `removeMember`       |
| DELETE | /circles/{id}/members/me                      |                                                                      | `leaveCircle`        |
| PATCH  | /circles/{id}/members/{personId}/relationship | `isThem` and `callName`                                              | `changeRelationship` |
| GET    | /circles/{id}/members/me/tag                  | Who I am here, and what was suggested                                | `seeMyTag`           |
| PUT    | /circles/{id}/members/me/tag                  | My words, or whose and what                                          | `setMyTag`           |
| DELETE | /circles/{id}/members/me/tag                  |                                                                      | `removeMyTag`        |
| DELETE | /circles/{id}/members/{personId}/tag          | Core member                                                          | `takeOutTag`         |
| GET    | /circles/{id}/children                        | Those who are allowed here, with their parents                       | `seeCircleChildren`  |
| GET    | /circles/{id}/invitations                     |                                                                      | `seeInvitations`     |
| POST   | /circles/{id}/invitations                     |                                                                      | `invite`             |
| DELETE | /circles/{id}/invitations/{invitationId}      |                                                                      | `takeBackInvitation` |
| GET    | /circles/{id}/timeline                        |                                                                      | `seeCircleTimeline`  |
| GET    | /circles/{id}/words                           |                                                                      | `ourWords`           |
| GET    | /circles/{id}/voices                          |                                                                      | `seeVoices`          |
| GET    | /circles/{id}/memories                        |                                                                      | `seeCircleMemories`  |

### Holding an invitation (its secret in a header)

|        | Address                              |     | Name                |
| ------ | ------------------------------------ | --- | ------------------- |
| GET    | /invitation                          |     | `seeInvitation`     |
| POST   | /invitation/accounts                 |     | `join`              |
| POST   | /invitation/accounts/passkey         |     | `finishPasskeyJoin` |
| POST   | /invitation/accounts/passkey/options |     | `startPasskeyJoin`  |
| POST   | /invitation/membership               |     | `acceptInvitation`  |
| DELETE | /invitation                          |     | `declineInvitation` |

### Asking and telling

|        | Address                          |                                                    | Name                |
| ------ | -------------------------------- | -------------------------------------------------- | ------------------- |
| GET    | /circles/{id}/threads            | `?waiting=true` for those without a story yet      | `seeThreads`        |
| POST   | /circles/{id}/threads            |                                                    | `ask`               |
| GET    | /threads/{id}                    |                                                    | `seeThread`         |
| DELETE | /threads/{id}/link               |                                                    | `cancelLink`        |
| POST   | /threads/{id}/turns              |                                                    | `reply`             |
| GET    | /threads/{id}/gathering          | The same from each of its threads                  | `seeGathering`      |
| DELETE | /threads/{id}/gathering          | Only a side can leave                              | `leaveGathering`    |
| POST   | /threads/{id}/sides              | Sending the same one twice adds one                | `addSide`           |
| POST   | /threads/{id}/sides/hint         | Keeps nothing                                      | `seeSideHint`       |
| POST   | /threads/{id}/handover           | Makes a new thread with the same question          | `handOver`          |
| DELETE | /turns/{id}                      |                                                    | `deleteTurn`        |
| GET    | /turns/{id}/recording            |                                                    | `play`              |
| PUT    | /turns/{id}/speaker-confirmation |                                                    | `confirmSpeaker`    |
| GET    | /turns/{id}/show                 |                                                    | `seeShow`           |
| PUT    | /turns/{id}/show                 |                                                    | `directShow`        |
| POST   | /turns/{id}/words                |                                                    | `keepWord`          |
| DELETE | /words/{id}                      | Only one's own                                     | `letWordGo`         |
| POST   | /recordings                      | Says how big it is, as `/question/recordings` does | `startUpload`       |
| GET    | /question                        |                                                    | `seeQuestion`       |
| POST   | /question/recordings             |                                                    | `startAnswerUpload` |
| PUT    | /question/answer                 | Sending the same one twice changes nothing         | `answer`            |

### Sharing

|        | Address                               |                                                                         | Name               |
| ------ | ------------------------------------- | ----------------------------------------------------------------------- | ------------------ |
| GET    | /posts                                | One's own. `?private=true` for what nobody else sees                    | `seePosts`         |
| POST   | /posts                                | `draftId` for a spoken or handwritten one, `forChildId` for one's child | `createPost`       |
| GET    | /posts/{id}                           |                                                                         | `seePost`          |
| DELETE | /posts/{id}                           |                                                                         | `deletePost`       |
| PATCH  | /posts/{id}                           | Its words, when it happened, and which child it is for                  | `changePost`       |
| GET    | /posts/{id}/circles/{circleId}        | Who would see it, and when. Shares nothing                              | `seePostSharing`   |
| PUT    | /posts/{id}/circles/{circleId}        | With the mark from the GET                                              | `sharePost`        |
| DELETE | /posts/{id}/circles/{circleId}        |                                                                         | `unsharePost`      |
| GET    | /letters                              |                                                                         | `seeLetters`       |
| POST   | /letters                              | `circleId` in the body                                                  | `sendLetter`       |
| GET    | /letters/{id}                         |                                                                         | `seeLetter`        |
| DELETE | /letters/{id}                         |                                                                         | `takeBackLetter`   |
| DELETE | /letters/{id}/copy                    |                                                                         | `removeLetter`     |
| GET    | /letters/{id}/translations/{language} | How it is going. Starts nothing                                         | `seeLetterIn`      |
| PUT    | /letters/{id}/translations/{language} | Asks for it                                                             | `readLetterIn`     |
| GET    | /envelopes                            |                                                                         | `seeEnvelopes`     |
| POST   | /letter-drafts                        |                                                                         | `startLetterDraft` |
| GET    | /letter-drafts/{id}                   |                                                                         | `seeLetterDraft`   |
| GET    | /memories                             | `?private=true` for what nobody else sees                               | `seeMemories`      |
| POST   | /memories                             |                                                                         | `createMemory`     |
| GET    | /memories/{id}                        |                                                                         | `seeMemory`        |
| PUT    | /memories/{id}                        |                                                                         | `changeMemory`     |
| DELETE | /memories/{id}                        |                                                                         | `deleteMemory`     |
| GET    | /memories/{id}/circles/{circleId}     | Who would see it, and when. Shares nothing                              | `seeMemorySharing` |
| PUT    | /memories/{id}/circles/{circleId}     | With the mark from the GET                                              | `shareMemory`      |
| DELETE | /memories/{id}/circles/{circleId}     |                                                                         | `unshareMemory`    |
| POST   | /media                                |                                                                         | `startMedia`       |
| GET    | /media/{id}                           |                                                                         | `seeMedia`         |
| DELETE | /media/{id}                           |                                                                         | `deleteMedia`      |
| PATCH  | /media/{id}                           | `{ "status": "sent" }`                                                  | `finishMedia`      |

### Voices, children and the helper

|        | Address                                  |                                         | Name                    |
| ------ | ---------------------------------------- | --------------------------------------- | ----------------------- |
| GET    | /tales                                   |                                         | `seeTales`              |
| GET    | /circles/{id}/readings                   |                                         | `seeReadings`           |
| POST   | /circles/{id}/readings                   |                                         | `askForReading`         |
| GET    | /readings/{id}                           |                                         | `seeReading`            |
| DELETE | /readings/{id}                           |                                         | `deleteReading`         |
| GET    | /children                                |                                         | `seeChildren`           |
| POST   | /children                                | `circleId` in the body                  | `createChild`           |
| GET    | /children/{id}                           |                                         | `seeChild`              |
| PUT    | /children/{id}                           |                                         | `updateChild`           |
| DELETE | /children/{id}                           |                                         | `removeChild`           |
| GET    | /children/{id}/circles                   | Where allowed, and whose yes is missing | `seeChildCircles`       |
| PUT    | /children/{id}/circles/{circleId}        | One parent's yes                        | `allowChild`            |
| DELETE | /children/{id}/circles/{circleId}        | One no is enough                        | `keepChildOut`          |
| GET    | /children/{id}/parents                   | With whoever was asked                  | `seeParents`            |
| PUT    | /children/{id}/parents/{personId}        | Asks them                               | `askParent`             |
| DELETE | /children/{id}/parents/{personId}        | Until they said yes                     | `takeBackAsking`        |
| PUT    | /children/{id}/parents/me                | Their own yes, and to which circles     | `becomeParent`          |
| DELETE | /children/{id}/parents/me                | A no, or stepping back                  | `stepBack`              |
| GET    | /me/parent-requests                      |                                         | `seeParentRequests`     |
| GET    | /children/{id}/posts                     | One's own posts for that child          | `seeChildPosts`         |
| GET    | /children/{id}/stories                   |                                         | `seeShelf`              |
| PUT    | /children/{id}/stories/{turnId}          |                                         | `putOnShelf`            |
| DELETE | /children/{id}/stories/{turnId}          |                                         | `takeOffShelf`          |
| POST   | /children/{id}/previews                  | Keeps nothing                           | `previewForChild`       |
| GET    | /children/{id}/sessions                  | One's own phones, and the last limit    | `seeChildPhones`        |
| DELETE | /children/{id}/sessions                  | On all of them. They stay locked        | `endChildViews`         |
| POST   | /child-sessions                          | `childId` in the body                   | `openChildView`         |
| GET    | /child-sessions/current                  |                                         | `seeChildView`          |
| GET    | /child-sessions/current/stories          |                                         | `seeChildStories`       |
| GET    | /child-sessions/current/stories/{turnId} |                                         | `seeChildStory`         |
| POST   | /child-sessions/current/closure          |                                         | `leaveChildView`        |
| POST   | /child-sessions/current/closure/options  |                                         | `startLeavingChildView` |
| GET    | /helper                                  | Whether there is one                    | `seeHelper`             |
| POST   | /helper/conversations                    | Ends the one before                     | `startHelper`           |
| POST   | /helper/conversations/{id}/turns         | For 10 minutes, on one phone            | `tellHelper`            |
| DELETE | /helper/conversations/{id}               |                                         | `endHelper`             |

### Keeping safe

|        | Address                     |                                | Name             |
| ------ | --------------------------- | ------------------------------ | ---------------- |
| GET    | /me/agreement               |                                | `seeAgreement`   |
| PUT    | /me/agreement               | Opening an account does it too | `agree`          |
| POST   | /disputes                   | Says that an admin will see it | `dispute`        |
| POST   | /reports                    |                                | `report`         |
| GET    | /reports                    |                                | `seeReports`     |
| DELETE | /reports/{id}               |                                | `takeBackReport` |
| GET    | /blocks                     |                                | `seeBlocked`     |
| PUT    | /blocks/{personId}          | They are never told            | `block`          |
| DELETE | /blocks/{personId}          |                                | `unblock`        |
| DELETE | /circles/{id}/posts/{id}    | Core member                    | `takeOutPost`    |
| DELETE | /circles/{id}/memories/{id} | Core member                    | `takeOutMemory`  |
| DELETE | /circles/{id}/turns/{id}    | Core member                    | `takeOutStory`   |

### Admins

|        | Address                         |                                            | Name         |
| ------ | ------------------------------- | ------------------------------------------ | ------------ |
| POST   | /admin/sessions                 | Needs a proof. 15 minutes                  | `startAdmin` |
| DELETE | /admin/sessions/current         |                                            | `endAdmin`   |
| GET    | /admin/cases                    |                                            | `seeCases`   |
| POST   | /admin/cases                    |                                            | `takeOrder`  |
| GET    | /admin/cases/{id}               |                                            | `seeCase`    |
| POST   | /admin/cases/{id}/looks         | Written down                               | `lookAtCase` |
| POST   | /admin/cases/{id}/disclosures   | Child cases and orders only, with a reason | `askWhoItIs` |
| PUT    | /admin/cases/{id}/decision      |                                            | `decideCase` |
| PUT    | /admin/cases/{id}/closures/{of} | For now, or for good with both admins      | `shutDown`   |
| DELETE | /admin/cases/{id}/closures/{of} |                                            | `openAgain`  |
| GET    | /admin/records                  |                                            | `seeRecords` |

## 6. Where we don't go further, and why

- **A passkey takes two steps**, so `…/options` comes before it. Every site with passkeys does this.
- **`/letters/{id}` and `/letters/{id}/copy` are two DELETEs.** The first takes a letter back before it lands, the second clears one's own copy. In one address, a letter that lands a second earlier would be cleared instead of taken back.
- **No list of media, drafts or recordings.** Each belongs to something that has a list.
- **`thread` and `turn`** stay as names. A question, a story and a reply are kinds of turn, and share their rules.
- **A gathering is found through any of its threads**, and has no list. A circle's timeline is that list. Whoever may hear only one thread never sees that there are others.
- **`/sides/hint` is a POST that makes nothing.** Words nobody has shared don't belong in an address.
- **Not now:** a child who asks, changing pictures in a post, a family tree. Each has a place here, so none needs a `v2`. A tree is drawn from tags.
- **`GET /posts/{id}/circles/{circleId}` answers before the two are joined.** It is about what a `PUT` there would do, so it has the same address, and one rule says who may ask.
- **A tag isn't in the relationship.** That is what I call somebody and nobody else sees it. A tag is what they say of themselves to the whole circle. Two rules, so two addresses.
- **`/children/{id}/parents/me` is refused by its handler.** Whoever was asked is no parent yet, so `look_after` can't say who may.
- **`/me/changes` isn't a list**, and holds nothing to read. It says what to drop, and that asking again is worth it. So there is one way out for private things, and each time access is checked.
- **`GET /me/live` isn't in the tables**, because it is no request with an answer. It opens the line that says "ask again".
- **Keeping something for oneself has no address of its own.** A memory that is shared with nobody does it.
