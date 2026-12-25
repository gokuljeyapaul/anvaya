# Screens

What each screen shows, which request it uses, and where the design and the backend differ today.

**When they disagree, `SPEC.md` and `shared/src/contract.ts` win.** The prototype decides layout, tone, colour and wording. It is one throwaway file with pretend data, so never copy its code.

Open `prototype/index.html` in a browser and press **Open the sample family as Meera**.

## Look

- Calm. One decision on a screen. One picture and one panel, side by side on a laptop and stacked on a phone. Design for the phone first.
- Light theme only. Georgia for headings, the system font for everything else.
- Colours: ink `#133e36`, soft ink `#426157`, paper `#faf8f0`, card `#fffefb`, pale green `#e8f0e9`, line `#e1e1d6`, clay `#b24d27` for the one thing that needs attention.
- Corners: 23px on cards, 14px on buttons. No shadows, badges or gradients.
- Touch targets of 48px or more and body text of 16px or more. Grandparents use this.
- Set `lang` on Tamil and Hindi text, and give it a line height of about 1.8.
- Plain words. "Send", not "Submit". Say what happened and what to do next.

## The screens

| Screen                             | Requests                                                                                                      | Notes                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Welcome, sign up, sign in          | `signUp`, `signIn`, `startGoogle`, `finishGoogle`                                                             | The prototype shows an email code. The backend uses a password of 10 or more characters, or Google. Build what the backend has.                         |
| Forgot password, `/reset-password` | `requestPasswordReset`, `finishPasswordReset`                                                                 | Not in the prototype. Always give the same reply, whether or not the email is known.                                                                    |
| Home, `/`                          | `home`                                                                                                        | The prototype's Family Circle tab: what is new first, then "Ask a question". Start a circle here if there is none.                                      |
| Your family                        | `seeCircle`, `startCircle`, `invite`, `setRole`, `removeMember`                                               | Show a core member as "Admin" and everyone else as "User". The prototype's relationships are not in the contract yet, so show `callName`.               |
| Joining, `/join`                   | `seeInvitation`, `join`, `acceptInvitation`, `declineInvitation`                                              | Works once, for 7 days, for the invited email only.                                                                                                     |
| Ask                                | `startUpload`, `ask`                                                                                          | Pick a person, then record or type. After sending, a private link to share. Use the phone's own share sheet, with Copy as a fallback.                   |
| Answer, `/answer`                  | `seeQuestion`, `startAnswerUpload`, `answer`                                                                  | **The most important screen.** No sign-in. Not in the prototype: see below.                                                                             |
| Listen, `/threads/:id`             | `seeThread`, `play`, `confirmSpeaker`, `markHeard`                                                            | The prototype's timeline: the words in your language, Listen, and the original words one tap away. The person who asked first confirms who is speaking. |
| Reply                              | `reply`, `deleteTurn`                                                                                         | In the same timeline.                                                                                                                                   |
| Family timeline                    | `seeCircleTimeline`, `seeTimeline`                                                                            | Grouped by day. It comes in pages and has an end.                                                                                                       |
| My Cocoon                          | `createPost`, `seeTimeline`, `seePost`, `deletePost`, `sharePost`, `unsharePost`, `startMedia`, `finishMedia` | A private post is one with no circles. See below.                                                                                                       |
| Shadow show                        | `seeShow`, `directShow`                                                                                       | Not in the prototype. Built in the backend and rare in other apps, so worth a screen if time allows.                                                    |

### Answer, in detail

Appa opens a link from WhatsApp. He may be 70, on an old Android phone, and has never heard of Anvaya.

1. "Arjun has a question for you." One large button plays it. The words are underneath, in his language.
2. One large microphone button. While recording, it becomes a stop button and shows the time.
3. He can listen to it, or record it again.
4. One question before sending: "May Anvaya write this down and translate it, so Arjun can understand?" **Yes** or **No, just send my voice**. Neither is chosen for him. No is a proper answer, and Arjun still gets the recording.
5. "Arjun can hear you now." Nothing else to do.

`SPEC.md` says every instruction is also spoken. The backend reads only the question aloud, so agree how to do the rest: a few short recordings in each language would be simplest.

It needs every state: link expired or already used, microphone refused, no connection, sending again after a dropped connection. `web/src/recording/outbox.ts` already keeps the recording safe, so use it.

### My Cocoon, in detail

A private journal for people aged 16 and over, called **My Cocoon**.

- **Works with today's backend:** writing about your day, adding pictures or a voice recording, keeping it private, and sharing one entry with a whole circle.
- **Needs backend work:** turning a spoken entry into words, the suggested title and "thought to keep", editing an entry, sharing with chosen people, and asking for private entries only.
- Until there is a private-only request, load pages of `seeTimeline` and show the entries marked `private`, plus your own posts.

### States every screen needs

Loading, empty, offline, signed out, not found, and "try again". AI results arrive later: while `understanding.status` is `waiting`, play the original and say the words are coming. For `failed` and `daily_limit`, the original still plays.

## Where the design asks for more than the backend has

These are decisions, not bugs. Agree on each before anyone builds it.

| Design                                                                        | Backend today                                                                                                |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| A conversation stays between its two people                                   | Once the asker confirms the speaker, everyone in the circle can hear the story. Replies stay between the two |
| A child under 16 asks and listens, and a parent ticks or crosses each message | Stage 17, not built. The spec has a child's view of what an adult approved, but not a child asking           |
| One tap saves a story to My Shared Memories                                   | Stage 15, not built. The nearest thing is keeping single words                                               |
| Each person has a second language and can switch                              | One language each                                                                                            |
| Relationships, such as "Meera's mother"                                       | A table exists. The contract offers only `callName`                                                          |
| Someone else can join in and add to a story                                   | Not planned                                                                                                  |
| "I understand" or "I didn't follow"                                           | Not planned. A reply does the job                                                                            |
