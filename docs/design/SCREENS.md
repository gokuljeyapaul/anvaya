# Screens

What each screen looks like, and which requests it uses. Checked against `main` on 26 December 2026.

[FRONTEND.md](../FRONTEND.md) explains the requests, and `SPEC.md` and the contract decide what they do. This folder decides how things look, their order and the words. When they disagree, follow the backend and open an issue.

Open `prototype/index.html` in a browser and press **Open the sample family as Meera**. It is one throwaway file with pretend data. Copy how it looks, never its code.

## Look

- Calm. One decision on a screen. Design for a phone first.
- Light theme only. Georgia for headings, the system font for everything else.
- Colours: ink `#133e36`, soft ink `#426157`, paper `#faf8f0`, card `#fffefb`, pale green `#e8f0e9`, line `#e1e1d6`, sand `#f4f1e6`.
- Clay `#b24d27` is for the one thing that needs attention.
- Memory dots: family `#c25a2e`, My Cocoon `#4a6fa5`. A key under the calendar names both.
- Corners: 23px on cards, 14px on buttons. No badges or gradients. A shadow only on the + button and its menu.
- Touch targets of 48px or more, and body text of 16px or more.
- Tamil and Hindi need a line height of about 1.8, and no tight letter spacing.

## Words on screen

| Say                                      | For                                                          |
| ---------------------------------------- | ------------------------------------------------------------ |
| Circle                                   | A circle. Never "group" or "family account"                  |
| Admin, User                              | `core`, `member`                                             |
| My Cocoon                                | Someone's own private posts                                  |
| Shared Memories                          | Memories shared with a circle                                |
| Save to Shared Memories                  | `createMemory` with the story in it, shared with that circle |
| Every family has a story. Ask for yours. | The line under the greeting on the home page                 |

## Home

From top to bottom:

1. **Greeting**, and the line under it.
2. **Circles**, side by side. A circle with more people is a little bigger. Each shows up to four faces, its name and how many people. A clay dot means something is waiting there. The last one is "New circle".
3. **The circle that was tapped** opens underneath, with its people. Tapping a person opens their conversation. Admins also see "Manage circle".
4. **Waiting for you**: new questions and stories, only when there are any.
5. **Calendar** of one month. Days with memories have up to three dots. Tapping a day shows only that day.
6. **Timeline** beside the calendar, or under it on a phone. It shows the whole month by day, with the time of each memory on a line. Tapping a memory opens its first words, and "Open" goes to it.
7. **The + button**, always in reach at the bottom centre. It opens three choices: Ask a question, Add today's memory, New circle.

| Part               | Requests                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| Circles and people | `seeCircles`                                                                                            |
| Waiting for you    | `seeNews`, and `seeThreads` with `waiting: true` for questions to answer                                |
| Calendar, timeline | `seeTimeline`, ordered by `happened`. Keep `memory` entries, and `post` entries. A private post is blue |

- Load pages until the month on screen is covered. Say when more is loading.
- Give every memory a full date when it is made, or it can't be placed on a day. Something with only a year or a month goes in a line above the timeline, not on a day.
- `happened` has no time of day. Show a time only when the entry has one that is true.

### The people in a circle

The prototype draws a family tree: one row for each generation, joined by lines. The backend doesn't know yet how people are related.

- **Until it does:** show the people in rows of faces, with what this person calls them. Put yourself first. No lines, because a guessed relationship is worse than none.
- **After that:** draw the tree as in the prototype. Its order and lines are worked out in the functions `rows` and `wires`.

## Conversation

One page for each question, at `/threads/:threadId`.

- **The title** is at the top with a pencil beside it. It starts as "Kamala Paati tells Diya a story", and can be changed at any time.
- Then the question, the story and the replies, with Listen on each, and "See the original words" when it was translated.
- Before confirming who is speaking, say that the whole circle will be able to hear it.
- Under the story: **Save to Shared Memories**, and the words "Everyone in Our family will see it under this title."
- Once saved, the button becomes "In Shared Memories" and opens the memory.

**How the title works.** A question has no title of its own in the backend. Changing the title makes a private memory with `createMemory`: that title, the story in `things`, the day it was told in `happened`, and no circles. Saving is then `shareMemory`. Renaming later is `changeMemory`, which needs everything sent again. Only whoever made the memory can rename it, so show the pencil only to them once it exists.

## Shared Memories

Cards with the title, the first words, who told it and the date. From `seeCircleMemories` for each circle, newest first. Anyone can open one, and only its owner can change it.

## Ask

1. Choose a person. People are listed under each circle.
2. **Who is asking?** "Me", or one of their own children. Shown only to someone with a child's profile.
3. Choose a suggested question, or say or type your own.
4. Send, then share the link.

**When a child is asking**, the adult types or chooses the question. Never open the microphone, because Anvaya doesn't record a child to ask. The question goes from the adult with the child's nickname in its words: "Diya asks: What did you play when you were my age?" Say before sending that the circle will see the nickname.

## Appa answers

The most important screen. The prototype doesn't have it.

1. "Arjun has a question for you." One large button plays it, with the words underneath in his language.
2. One large microphone. While recording it becomes a stop button and shows the time.
3. He can listen, or record again.
4. "May Anvaya write this down and translate it, so Arjun can understand?" **Yes**, or **No, just send my voice**. Neither is chosen for him.
5. "Arjun can hear you now." Nothing else to do. Then, quietly, an offer to join.

One thing at a time, large enough to read at arm's length. `SPEC.md` says every instruction is also spoken. The backend reads only the question aloud, so agree how to do the rest. A few short recordings in each language would be simplest.

## My Cocoon

A private journal, from `seePosts`. Not in a child's view.

- "Add today's memory" opens "How was your day?" with one large microphone, and "Type instead".
- A spoken entry is written down with `startLetterDraft`. The writer checks the words, and can add pictures.
- Every entry says "Only you", or "Shared with" and the circle names. Sharing is `sharePost`, one circle at a time.
- `happened` is today, with the full date.
- Leave out the prototype's title and "thought to keep" for now. A post has neither.

## Children

| Prototype                    | Build                                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| Diya in the family tree      | Only on her own parent's page, from `seeChildren`. Nobody else may know that the profile exists |
| Tick or cross under a story  | "Show this to Diya?" opens the preview from `previewForChild`. Yes is `putOnShelf`              |
| PIN to go back to the parent | `leaveChildView`, with the adult's password or passkey                                          |
| Stories for you              | `seeChildStories`, one large card at a time                                                     |

Ask for a nickname and an age group, not an age. When a story can't go on the shelf, say why in plain words.

## Every screen needs

Loading, empty, offline, signed out, not found, waiting for AI, and failed. The original recording plays in all of them. Mark what AI wrote, translated or spoke.

## In the prototype, but not to build now

- A code by email. Use a passkey, or an email and password.
- A second language for each person, and the switch at the top.
- Asking a third person to join a conversation.
- "I understand" and "I didn't follow". A reply does the job.
- Sharing a Cocoon page with the title and thought.
