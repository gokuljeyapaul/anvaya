import type { Helpline } from '@anvaya/shared'

/** The words of docs/FRONTEND.md, "Where to find help". The numbers aren't here. */
export const help = {
  text: "If something is hard right now, you don't have to be alone with it. Here is somebody who listens.",
  about: {
    tele_manas: 'Free, day and night. You can talk about anything that weighs on you.',
    emergency: 'When somebody is in danger now.',
    childline: 'For children. Free, day and night.',
  } satisfies Record<Helpline['id'], string>,
  call: (name: string, digits: string) => `Call ${name}, ${digits}`,
  or: 'or',
  abroad: {
    title: 'Not in India?',
    link: 'Find somebody to talk to in your country',
    danger: 'If you are in danger, call the emergency number where you are.',
  },
}
