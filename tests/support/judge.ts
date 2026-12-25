import type { Transcript } from '@anvaya/shared'
import { expect } from 'vitest'
import type { FakeAi } from '../../api/src/integrations/fake'
import type { AiPorts } from '../../api/src/integrations/ports'

export interface Judgement {
  kind: string
  mood: string
}
interface Judge {
  story: (transcript: Transcript) => Promise<Judgement>
}

export const KINDS = ['memory', 'tale', 'recipe', 'other']
export const MOODS = ['gentle', 'sad', 'unsure']
const JUDGE_PAISE = 10

/** Whoever judges the mood of a story. */
export function judgeIn(ai: AiPorts): Judge {
  const found = new Map<string, unknown>(Object.entries(ai)).get('judge')
  expect(found, 'ai.judge').toBeDefined()
  return found as Judge
}

/** What one judging costs. */
export const judgePrice = (ai: AiPorts) => new Map<string, number>(Object.entries(ai.prices)).get('judgeStory') ?? 0

/** A judge who says whatever a test wants. Named "judge" in `calls` and `broken`, like every other job. */
export function giveJudge(ai: FakeAi): { says: Judgement } {
  const judge = { says: { kind: 'memory', mood: 'gentle' } }
  const answer = () => {
    ai.calls.push('judge')
    return ai.broken.has('judge') ? Promise.reject(new Error('judge is down: உன் பல்')) : Promise.resolve(judge.says)
  }
  Object.assign(ai, { judge: { story: answer } })
  Object.assign(ai.prices, { judgeStory: JUDGE_PAISE })
  return judge
}

/** Prism's answer to one question, sure of one option unless told how sure. */
export function picked(options: string[], choice: string, probability = 1) {
  const rest = (1 - probability) / (options.length - 1)
  const probabilities = Object.fromEntries(options.map((one) => [one, one === choice ? probability : rest]))
  const confidence = (probability - 1 / options.length) / (1 - 1 / options.length)
  return { type: 'choice', choice, confidence, probabilities }
}

/** Prism's whole answer, under whatever names the questions were given. */
export function prismAnswer(body: unknown, answers: { kind?: unknown; mood?: unknown }) {
  const { questions } = body as { questions: Record<string, { criteria: Record<string, string> }> }
  // Whether it is safe to share. It is.
  if ('orders' in questions) {
    const no = { type: 'choice', choice: 'no', confidence: 0.99, probabilities: { yes: 0.01, no: 0.99 } }
    return {
      answers: Object.fromEntries(Object.keys(questions).map((id) => [id, no] as const)) as Record<string, unknown>,
    }
  }
  const named = Object.entries(questions).map(([id, { criteria }]) => [
    id,
    'gentle' in criteria ? answers.mood : answers.kind,
  ])
  return {
    model: 'sarvam-prism',
    answers: Object.fromEntries(named.filter(([, answer]) => answer !== undefined)) as Record<string, unknown>,
    usage: { input_tokens: 153, output_tokens: 0 },
  }
}
