import type { HelperPort, Understood } from '../ports'

type Answer = <T>(name: string, value: T) => Promise<T>

/** Hears these in turn, whatever is said, so everything the helper does can be tried without a microphone or a cost. */
const HEARD: ((name: string) => string)[] = [
  () => 'Any new messages?',
  (name) => `Play the one from ${name}`,
  (name) => `Send a message to ${name}`,
  () => 'Yes',
]
const WANTS: [RegExp, string][] = [
  [/new/i, 'news'],
  [/play/i, 'play'],
  [/message/i, 'message'],
]

export function rehearseHelper(answer: Answer): HelperPort {
  let heard = 0
  return {
    hear({ names: [name = 'nobody'] }) {
      const words = HEARD[heard % HEARD.length]?.(name) ?? ''
      heard += 1
      return answer('hear', words)
    },
    understand({ said, names }) {
      const want = WANTS.find(([word]) => word.test(said))?.[1] ?? 'unclear'
      const understood: Understood = { want, name: names.find((name) => said.includes(name)) ?? null }
      return answer('understand', understood)
    },
  }
}
