import { createChildView } from '../../web/src/flows/child-view'
import { fakeSound, NO_PASSKEYS, scripted, yes } from './flows'

export const card = (turnId: string) => ({ turnId, title: `Story ${turnId}`, from: 'Appa' })
export const list = (...ids: string[]) => yes({ items: ids.map(card), next: null })
export const story = (more: object = {}) => ({
  ...{ ...card('s'), url: 'https://files.test/1', expiresAt: '2026-12-26T10:05:00Z', scenes: [], ...more },
})

/** The phone in a child's hand, with two stories on the shelf. */
export async function opened(answers: object = {}, passkeys = NO_PASSKEYS) {
  const backend = scripted({
    ...{ seeChildView: yes({ name: 'Kuttima' }), seeChildStories: list('s', 't'), seeChildStory: yes(story()) },
    ...{ leaveChildView: yes({ done: true }), startLeavingChildView: yes({ options: { challenge: 'c' } }), ...answers },
  })
  const sound = fakeSound()
  const flow = createChildView({ call: backend.call, sound: () => sound, passkeys })
  await flow.open()
  return { ...backend, flow, sound }
}
