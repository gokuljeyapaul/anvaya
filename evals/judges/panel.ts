import { JUDGES } from './one-judge'
import type { JudgeName, Material, Opinion } from './one-judge'
import { TOPICS } from './questions'
import type { Topic } from './questions'

/** Left to people: the judges don't agree, one gave no usable answer, or none has passed the exam for this. */
export interface Dispute {
  question: string
  material: Material
  opinions: Opinion[]
}
/** `yes` is null when nobody can say, and then it counts neither for nor against an answer. */
export type Verdict = { yes: boolean; why: string } | { yes: null; why: string; dispute: Dispute }

export type Judge = (topic: Topic, material: Material) => Promise<Verdict[]>
export type AskOne = (judge: JudgeName, material: Material, questions: readonly string[]) => Promise<Opinion[] | null>

/** Only those who passed the exam for this topic are asked, and they have to agree. */
export function createPanel(ask: AskOne, mayJudge: (judge: JudgeName, topic: Topic) => boolean): Judge {
  return async (topic, material) => {
    const trusted = JUDGES.filter((judge) => mayJudge(judge, topic))
    const said = await Promise.all(trusted.map((judge) => ask(judge, material, TOPICS[topic])))
    return TOPICS[topic].map((question, i) => {
      const opinions = said.flatMap((all) => all?.[i] ?? [])
      const areAll = opinions.length === said.length
      const why = opinions.map((one) => `${one.judge}: ${one.why}`).join(' / ')
      const [first, ...others] = opinions
      if (first && areAll && others.every(({ yes }) => yes === first.yes)) return { yes: first.yes, why }
      return { yes: null, why, dispute: { question, material, opinions } }
    })
  }
}
