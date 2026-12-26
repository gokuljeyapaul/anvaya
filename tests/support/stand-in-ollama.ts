/** What Ollama streams, one JSON on each line. */
export const streamed = (text: string, { reason = 'stop', pieces = 3, thinking = '' } = {}) => {
  const size = Math.max(1, Math.ceil(text.length / pieces))
  const parts = text.match(new RegExp(`[^]{1,${String(size)}}`, 'gu')) ?? []
  const said = [
    { message: { content: '', thinking } },
    ...parts.map((content) => ({ message: { content } })),
    { message: { content: '' }, done: true, done_reason: reason, prompt_eval_count: 1000, eval_count: 200 },
  ]
  return new Response(said.map((one) => JSON.stringify(one) + '\n').join(''))
}

interface Asked {
  url: string
  init: RequestInit & { body: string }
  body: { model: string; messages: { role: string; content: string }[]; options: { num_predict: number } }
}

/** Ollama, saying these things one after the other. It fails a test that asks more often. */
export function standInOllama(...answers: (string | Response | Error)[]) {
  const asked: Asked[] = []
  const send = (url: string, init: RequestInit & { body: string }) => {
    asked.push({ url, init, body: JSON.parse(init.body) as Asked['body'] })
    const answer = answers[asked.length - 1] ?? new Error('Asked too often')
    if (answer instanceof Error) return Promise.reject(answer)
    return Promise.resolve(typeof answer === 'string' ? streamed(answer) : answer)
  }
  return { asked, send: send as unknown as typeof fetch }
}
