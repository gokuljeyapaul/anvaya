import type { SafetyCategory, SafetyThing } from '@anvaya/shared'
import type { SafetyTrouble } from '../report'
import { byPeople, say } from '../say'

/** Said of what was reported, and to an admin. */
const HARM = {
  sexual: 'Something sexual',
  child_sexual: 'Something sexual with a child',
  intimate: 'A private picture or recording',
  violence: 'Violence',
  threats: 'A threat',
  self_harm: 'Somebody may hurt themselves',
  fraud: 'Somebody asks for money or secrets',
  other: 'Something else',
} satisfies Record<SafetyCategory, string>
const THINGS = {
  post: 'Something that was shared',
  letter: 'A letter',
  memory: 'A memory',
  turn: 'A question, a story or a reply',
  person: 'A name or a picture of somebody',
  circle: 'The name of a circle',
  thread: 'A title',
  tag: 'What somebody is called in a circle',
} satisfies Record<SafetyThing['kind'], string>

export const safety = {
  /** Of anything they shared that has no words of its own. */
  check: byPeople({
    checking: 'It is being checked. Others see it as soon as that is done.',
    waiting: "We can't check it right now. Others see it as soon as we could.",
    held: "This stays with you. We weren't sure that it is safe to share.",
    disputed: 'A person will look at it. Until then it stays with you.',
    too_long: 'It is kept, but too long to share for now.',
  }),
  safety: byPeople({
    harm: HARM,
    things: THINGS,
    trouble: {
      too_many_tries: 'That is all for today. Please come back tomorrow.',
      offline: 'No connection. Please try again.',
      signed_out: 'You were signed out. Sign in below, and try again.',
      not_found: "It isn't here any more.",
      failed: "That didn't work. Please try again in a moment.",
    } satisfies Record<SafetyTrouble, string>,
  }),
  report: byPeople({
    open: 'Something is wrong here',
    /** Where a question and its story stand on one page, so that a screen reader can tell them apart. */
    openQuestion: 'Something is wrong with this question',
    openStory: 'Something is wrong with this story',
    openName: {
      person: 'Something is wrong with this name or picture',
      circle: 'Something is wrong with the name of this circle',
      thread: 'Something is wrong with this title',
    },
    title: 'What is wrong?',
    text: "You won't see it any more. We tell nobody that you said so.",
    onlyAnAdmin: 'It then closes for everybody. Only one of the two people who look after Anvaya can open it again.',
    send: 'Send',
    sending: 'Sending…',
    done: {
      title: 'Thank you',
      text: "You won't see it any more.",
      closed: 'It is closed for everybody now.',
      list: 'You find what you reported on your own page.',
    },
    takeBack: 'Take it back',
    takenBack: {
      title: 'Taken back',
      text: 'You see it again as soon as others can.',
      closed: 'It stays closed until one of the people who look after Anvaya has decided.',
    },
  }),
  reports: byPeople({
    title: 'What you reported',
    text: 'Only you see this list. What was in it stays hidden from you until you take it back.',
    none: 'You have reported nothing.',
    done: 'Taken back.',
  }),
  blocking: byPeople({
    title: 'People you blocked',
    text: 'Only you see this list.',
    none: 'You have blocked nobody.',
    who: 'Do you want to block somebody?',
    ask: say('Block {name}?'),
    means: "They won't be told. You still share a circle, and won't see their picture or what they share there.",
    block: say('Block {name}'),
    keep: 'No, leave it as it is',
    unblock: 'Unblock',
    unblockThem: say('Unblock {name}'),
    did: { blocked: 'Blocked.', unblocked: 'Unblocked.' },
  }),
  /** On the first page, while `openedAgainAt` is there. */
  openedAgain: byPeople({
    title: 'Your account is open again',
    text: "It was closed for a while. Please look at how one can sign in, and take away what isn't yours.",
    look: 'Look at it now',
  }),
  dispute: byPeople({
    about: {
      sexual: 'It sounded as if it was about something sexual, and we are often wrong about that.',
      intimate: 'It sounded as if it was about a private picture, and we are often wrong about that.',
      violence: 'It sounded as if it was about violence, and we are often wrong about that.',
      threats: 'It sounded as if it was about a threat, and we are often wrong about that.',
      fraud: 'It sounded as if it was about somebody asking for money or secrets, and we are often wrong about that.',
    },
    answered: {
      once: 'Somebody has looked at it, and it stays with you. You can ask once more.',
      twice: 'Somebody has looked at it twice, and it stays with you.',
    },
    changing: 'If you change it, we look again, but sometimes a person has to look first.',
    open: 'Ask a person to look',
    title: 'May a person look at it?',
    text: 'One of the two people who look after Anvaya then sees or hears this, and nothing else you shared. They also read how often something of yours was held. We tell them whose it is only if a child may be in it, or if the police or a court ask.',
    yes: 'Yes, they may',
    asking: 'Asking…',
    no: 'No, leave it',
  }),
}
