import type { PageTrouble, SideTrouble } from '../../../web/src/flows'

const FAILED = "That didn't work. Please try again in a moment."

/** A question that gathers the family. */
export const gathering = {
  gathering: {
    waitsForYou: (name: string) => `${name} is waiting for you`,
    waitsText: 'They would love to hear it from you.',
    waitingFor: (name: string) => `Waiting for ${name}`,
    alsoWaitingFor: (name: string) => `Also waiting for ${name}`,
    waitingText: 'It shows here by itself as soon as there is a story.',
    tellToo: 'You can still tell it too',
    somebodyElse: 'Ask somebody else',
    side: (name: string) => `${name} added a side`,
    yourSide: 'You added a side',
    storyBy: (name: string) => `${name} tells`,
    sides: (count: number) => (count === 1 ? 'One side added' : `${String(count)} sides added`),
    latest: {
      question: (name: string) => `${name} asked`,
      story: (name: string) => `${name} told a story`,
      reply: (name: string) => `${name} replied`,
    },
    addSide: 'Add your side',
    addSideText: 'Everybody in the circle hears it.',
    askFurther: 'Ask one more thing',
    newStory: 'Start a new story',
    words: 'Read along',
    leave: 'Make this a story of its own',
    leaving: 'One moment…',
    startedFrom: 'It started from',
    ledTo: 'It led to',
    trouble: {
      offline: 'No connection. Nothing has changed.',
      signed_out: 'You were signed out. Sign in, and try again.',
      not_found: "That isn't possible here any more.",
      failed: `${FAILED} Nothing has changed.`,
    } satisfies Record<PageTrouble, string>,
  },
  side: {
    title: 'Add your side',
    to: (name: string) => `To the story that ${name} told. Everybody in the circle hears it.`,
    words: 'Your side',
    placeholder: 'What I remember is…',
    idle: 'Press and talk',
    send: 'Add it',
    sending: 'Adding it…',
    hint: 'AI thinks that this could be a story of its own.',
    here: 'Add it here',
    itsOwn: 'Make it a story of its own',
    done: { here: 'Your side is there now.', itsOwn: 'Your story is there now.' },
    trouble: {
      offline: 'No connection. What you said is still here.',
      signed_out: 'You were signed out. Sign in, and it is added. What you said is still here.',
      check_needed: 'One thing first.',
      no_story_yet: 'There is no story here that the circle can hear, so nothing can be added.',
      sides_full: 'You have added as many sides here as one can. Delete one first, or start a new story.',
      too_many_files: 'You have sent as much as one can in a day. Try again tomorrow, or write it instead.',
      storage_full: 'There is no more room for your recordings. Delete one first, or write it instead.',
      too_long: 'That is too long to share. Please record a shorter one.',
      failed: `${FAILED} What you said is still here.`,
    } satisfies Record<SideTrouble, string>,
  },
  instead: {
    title: 'Who can you ask instead?',
    text: 'They get this same question. Whoever you asked first can still tell it too.',
  },
}
