/** Every visible English word lives here. */
export const en = {
  name: 'Anvaya',
  promise: 'Ask for a story. Hear it in their voice. Keep the words.',

  /** The owner decided these words on 26 December 2026. The numbers are in shared/src/contacts.json. */
  help: {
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
    notIn: (country: string) => `Not in ${new Intl.DisplayNames('en', { type: 'region' }).of(country) ?? country}?`,
    elsewhere: 'Find somebody to talk to in your country.',
    danger: 'If you are in danger, call the emergency number where you are.',
  },
}
