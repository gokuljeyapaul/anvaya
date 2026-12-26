/** The owner's words, as in web/src/copy/en.ts. The numbers are in shared/src/contacts.json. */
export const help = {
  text: "If something is hard right now, you don't have to be alone with it. Here is somebody who listens.",
  emergency: 'Emergency',
  about: {
    tele_manas: 'Free, day and night. You can talk about anything that weighs on you.',
    emergency: 'When somebody is in danger now.',
    childline: 'For children. Free, day and night.',
  } as Record<string, string>,
  notIn: (country: string) => `Not in ${new Intl.DisplayNames('en', { type: 'region' }).of(country) ?? country}?`,
  elsewhere: 'Find somebody to talk to in your country.',
  danger: 'If you are in danger, call the emergency number where you are.',
  call: (name: string, digits: string) => `Call ${name}, ${digits}`,
  or: 'or',
}
