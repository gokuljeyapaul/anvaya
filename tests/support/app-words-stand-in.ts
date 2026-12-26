/** Stands in for a chat service that is asked about the words of the app. */
export interface AskedSentence {
  id: string
  english: string
  place: string
  text?: string
  one?: string
  two?: string
  before?: { text: string; why: string; better: string }
}
export interface AskedFor {
  url: string
  model: string
  system: string
  sentences: AskedSentence[]
}
type Answer = object | null

/** `answer` gives what to say about each sentence, or null for nothing. */
export function standIn(answer: (one: AskedSentence, asked: AskedFor) => Answer) {
  const sent: AskedFor[] = []
  const send: typeof fetch = (url, init) => {
    const { model, messages } = JSON.parse(init?.body as string) as { model: string; messages: { content: string }[] }
    const [system = '', user = '{}'] = messages.map(({ content }) => content)
    const { sentences } = JSON.parse(user) as { sentences: AskedSentence[] }
    const asked = { url: url as string, model, system, sentences }
    sent.push(asked)
    const said = sentences.flatMap((one) => {
      const found = answer(one, asked)
      return found ? [{ id: one.id, ...found }] : []
    })
    return Promise.resolve(
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ sentences: said }) } }],
        usage: { prompt_tokens: 1000, completion_tokens: 400 },
      }),
    )
  }
  return { sent, send }
}
