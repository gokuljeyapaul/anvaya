# Anvaya

**Hi. I'm Anvaya. I'm here about your grandmother.**

She has at least four hundred stories. You have heard six. You remember two, and you're telling one of them wrong.

Let's fix that before she notices.

## What I do

1. **You ask.** "Appa, what trouble did I cause when I was small?" Bold of you. Go on.
2. **I send them a private link.** No app to install. No password the first time. Nobody has to ring a nephew for tech support.
3. **They talk.** Big button. That's it. That's the interface.
4. **You listen.** Their real voice, pauses and all, with captions for those of us whose mother tongue has gone a bit rusty.
5. **You keep the good words.** Tap the one you'd forgotten and hear them say it. Forever.

And if it's a good story, I dim the lights and put on a **shadow-puppet show**, with them narrating. Yes, the tooth tree is in it. No, I won't explain the tooth tree. Ask your father.

## What I refuse to do

- **Streaks.** You're calling your mother, not training for a marathon.
- **Endless scrolling.** I end. It's one of my best qualities.
- **Putting words in anyone's mouth.** The original recording is sacred. I don't touch it.
- **Borrowing a voice without asking.** I was raised properly.
- **Gossip.** What's said in the family circle stays in the family circle. Even that thing about your uncle.

Most apps want more of your time. I want you to **close me and call home.**

## Who I'm for

Thatha. Paati. The cousin who moved to Berlin and now says "actually" a lot. The seven-year-old who asks _why_ until everyone needs a nap. If you have a family and it has opinions, you qualify.

## My name

_Anvaya_ is a Sanskrit word for connection and lineage. It's also used for the way the words of a verse link up to make sense.

Family, and words that hold together. I didn't pick it, but I do live up to it.

## Am I ready?

Half of me is. I have a brain, a memory and excellent manners. I do not yet have a face.

**What I can already do** (in rehearsal, with friends standing in for sign-in, storage and email):

- [x] Start a family circle, ask a question and hand over a private link
- [x] Take a story from someone with no account, and not lose it when the Wi-Fi sulks
- [x] Write it down, translate it, and pick out the words worth keeping
- [x] Keep the whole thing private until you say "yes, that's Appa"
- [x] Carry replies, send invitations and welcome people back
- [x] Delete a story properly: recording, captions, puppets, all of it
- [x] Plan a puppet show using only words that were really said
- [x] Do all of the listening, translating and talking with the real Sarvam. My first attempt heard a whole story as the word "Arjun". We've both grown since.

**What I still owe you:**

- [ ] **A real memory.** Sign-in, storage and email are stand-ins too. Close me and I forget everything, like your uncle and that loan.
- [ ] **A face.** No screens yet, only a small page for trying the recorder.
- [ ] **An address.** I'm not live anywhere, so there's nothing to click. Yes, I know. I'm working on it.

My [spec](SPEC.md) makes 28 promises, and every one has tests behind it: 350 in all. Nothing gets in until the tests it touches have passed, and all of them run again every night while you sleep. Somebody has to.

## Why I'm dressed up this week

I'm entering the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), 25 to 30 December 2026, on the **Call Family More** track: _"Build something that keeps people close to family and friends."_ I mean. Have we met?

Here's what they ask for, and how I'm doing. I don't fib. I was raised properly.

| They want                             | Me                                                                   |
| ------------------------------------- | -------------------------------------------------------------------- |
| One main track                        | ✅ Call Family More. Obviously.                                      |
| A team of up to 4                     | ✅ Small, and related                                                |
| A public repo, with commits every day | ⏳ You're reading it. Daily commits are under way.                   |
| At least one Sarvam product in use    | ✅ Four, and I've argued with each of them                           |
| A README with setup steps             | ✅ Just below. Keep scrolling. This is the only scrolling I approve. |
| A working link or a demo video        | ❌ Not yet                                                           |
| Posts about the build                 | ❌ Not yet. I'm shy. (I'm not.)                                      |
| Final submission before 30 December   | ⏳ Closes at midnight, India time, as the 29th ends                  |

**How I use Sarvam**

| Sarvam's      | Job in the family                                                                |
| ------------- | -------------------------------------------------------------------------------- |
| Saaras        | Listens to the story and notes when each word was said                           |
| Transliterate | Spells Tamil words for people who can speak it but not read it                   |
| Bulbul        | Reads your question aloud, so nobody has to find their glasses                   |
| Sarvam-105B   | Translates, spots words worth keeping, suggests a next question and plans scenes |

Bulbul is a made voice and always will be labelled as one. The stories are always the real person.

## Set me up

You'll need [Node](https://nodejs.org) 22 or newer. No keys, no accounts, no money: unless you tell me otherwise, I rehearse with made-up answers. One setting, `AI`, swaps in the real thing. It's explained in `api/.dev.vars.example`.

```sh
git clone https://github.com/gokuljeyapaul/anvaya.git
cd anvaya
npm install
npm test              # all my promises, checked
```

To poke around:

```sh
npm run dev:web       # then open http://localhost:5173/try-recording/ and say something
npm run dev:api       # my brain, on http://localhost:8787/health
npm run spec:status   # which promises have tests
npm run verify        # everything the nightly check runs
```

My brain answers "no" to everyone except the health check until the real sign-in is connected. It's not rude, it's security.

## For the ones who open the bonnet

| Room                 | What happens there                                                  |
| -------------------- | ------------------------------------------------------------------- |
| `web/`               | What you see. Big buttons, few words.                               |
| `api/`               | Where I think, and where I say "no, that's private".                |
| `shared/`            | What the two of them agreed on, in writing.                         |
| `db/`                | Where memories get filed.                                           |
| `tests/`             | My promises, numbered, so you can hold me to them.                  |
| [`SPEC.md`](SPEC.md) | The serious version of me. She's lovely, just less fun at weddings. |

**House rules:** no real family recordings in here, and no secret keys. I have seen what happens when things get forwarded.

---

_Still reading? Sweet. Now go and call someone who'll ask if you've eaten._
