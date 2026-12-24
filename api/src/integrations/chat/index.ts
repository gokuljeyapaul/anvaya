import { jsonIn, UnusableAnswer } from './story'
import type { Chat } from './story'

export { createStoryReader, UnusableAnswer } from './story'
export type { Chat } from './story'

/** Reads an answer in the format most chat services share. */
export function answerIn(response: unknown): unknown {
  const { choices } = response as { choices?: { finish_reason?: string; message?: { content?: unknown } }[] }
  const [choice] = choices ?? []
  if (choice?.finish_reason !== 'stop') throw new UnusableAnswer()
  return jsonIn(choice.message?.content)
}

/** The same request in the format most chat services share. */
export function asMessages({ system, user }: Parameters<Chat>[0]) {
  return {
    temperature: 0.1,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  }
}
