import type { Language } from '@anvaya/shared'
import { byPeople, say } from '../flows/say'

/** Every visible English word lives here. The other languages are in `languages/`, and `index.ts` has the hooks. */
export const en = {
  name: 'Anvaya',
  promise: 'Ask for a story. Hear it in their voice. Keep the words.',

  /** For the globe. Each language has its own name beside this. */
  language: {
    choose: 'Language',
    alsoStories: 'Your stories come in it too, once you are signed in.',
    byAi: 'AI translated these words, and nobody has checked them yet.',
    trouble: {
      not_loaded: 'That language did not come. Please try again.',
      not_saved: 'It changed on this phone, but not in your profile. Tap it again to try once more.',
    },
  },

  /** The owner decided these words on 26 December 2026. The numbers are in shared/src/contacts.json. */
  help: byPeople({
    text: "If something is hard right now, you don't have to be alone with it.",
    /** Opens the rest, which begins with `listens`. */
    more: 'More ways to get help',
    listens: 'Here is somebody who listens.',
    /** The quiet line that is always there, for everybody. */
    need: 'Need help?',
    emergency: 'Emergency',
    /** By the id of the helpline. */
    about: {
      tele_manas: 'Free, day and night. You can talk about anything that weighs on you.',
      emergency: 'When somebody is in danger now.',
      childline: 'For children. Free, day and night.',
    },
    /** Fill it in with `countryIn('IN')`. */
    notIn: say('Not in {country}?'),
    elsewhere: 'Find somebody to talk to in your country.',
    danger: 'If you are in danger, call the emergency number where you are.',
  }),
}

/**
 * The languages that a page behind a private link may be in: nobody can agree to what they can't read. Add one only once
 * people checked everything in `byPeople` in it. A test looks.
 */
export const forLinks: Language[] = []

/** For whoever translates: who reads each part, and when. */
export const about = {
  promise: 'Under the name on the first page. What the app is for.',
  language: 'Beside the globe where people choose the language of the app.',
}
