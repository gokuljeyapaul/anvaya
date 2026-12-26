import { say } from '../../../web/src/flows/say'

/** For parents: what a child finds, and hearing it first. */
export const shelf = {
  shelf: {
    choose: say("Put it on {name}'s shelf"),
    title: say('A story for {name}'),
    name: 'What should it be called?',
    nameHint: say('{name} finds it under this title.'),
    look: 'Look at it first',
    looking: 'One moment…',
    gettingReady: 'Its sound is being made ready. It goes on by itself in a moment.',
    from: say('{name} tells it'),
    play: 'Hear the story',
    put: 'Put it on the shelf',
    putting: 'One moment…',
    rename: 'Another title',
    done: { title: say("It is on {name}'s shelf"), text: say('{name} finds it as “{title}”.'), back: say('To {name}') },
    onIt: 'On the shelf',
    none: 'Nothing yet. Open a story that was told aloud, and choose it there.',
    again: 'Look at it again',
    off: 'Take it off',
    trouble: {
      title: "That can't be a title. Please write a few words, without a web address.",
      offline: 'No connection. Please try again.',
      signed_out: 'You were signed out. Please load this page again.',
      not_found: "This story isn't here any more.",
      failed: "That didn't work. Please try again in a moment.",
    },
  },
}
