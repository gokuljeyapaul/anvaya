import { describe, expect, it } from 'vitest'
import { compareRuns } from '../../evals/runs/compare'
import { pageOf } from '../../evals/runs/page'
import { runOf, seenIn } from '../../evals/runs/run'
import { summaryOf } from '../../evals/runs/summary'
import type { Answered } from '../../evals/support/ask'
import { check } from '../../evals/support/check'
import { traced } from '../../evals/support/trace'
import type { Trace } from '../../evals/support/trace'
import { PLAYED_BACK } from '../support/recorded'

function answered(id: string, score: number, answer = 'an answer'): Answered {
  return {
    ...{ provider: 'sarvam', job: 'captions', traces: [] },
    one: { id, language: 'ta-IN', rows: ['captions'], paise: 0, run: () => Promise.resolve([]) },
    checks: [check('captions', 'Says who came', score, answer)],
  }
}
const runWith = (...all: Answered[]) =>
  runOf(all, { isPart: false, cases: seenIn('Sarvam', all), exam: { graded: [], compared: [], missing: [] } })

describe('two runs', () => {
  it('show what got better and worse, even when the score stays the same', () => {
    const [before, after] = [
      runWith(answered('mango', 1), answered('rain', 0), answered('old', 1)),
      runWith(answered('mango', 0), answered('rain', 1), answered('new', 1)),
    ]
    expect(compareRuns(before, after)).toMatchObject({
      worse: [{ id: 'mango', before: 1, after: 0, what: ['falls short now: Says who came'] }],
      better: [{ id: 'rain', before: 0, after: 1 }],
      added: ['Sarvam: captions, new'],
      gone: ['Sarvam: captions, old'],
    })
  })

  it('are put side by side for a pull request', () => {
    const text = summaryOf(runWith(answered('mango', 0)), runWith(answered('mango', 1)))
    expect(text).toMatch(/True to the story \| 0\.0% \| 0% to 80% \| -100\.0 \| 1 of 1 \| Tamil, 0\.0%/u)
    expect(text).toContain('**Worse than on main: 1**')
    expect(summaryOf(runWith(answered('mango', 1)), null)).toContain('Main could not be compared')
  })

  it('never let what an AI wrote become part of the page', () => {
    const page = pageOf(runWith(answered('mango', 0, '<script>alert(1)</script>')), null)
    expect(page).not.toContain('<script>')
    expect(page).toContain('alert(1)')
  })
})

describe('a trace', () => {
  const ask = async (send: typeof fetch, system: string) => {
    const traces: Trace[] = []
    const body = { model: 'gemma4:31b', messages: [{ role: 'system', content: system }] }
    const url = 'https://ollama.com/v1/chat/completions'
    await traced('judges', send, traces)(url, { method: 'POST', body: JSON.stringify(body) })
    return traces[0]
  }
  const answer = { usage: { prompt_tokens: 12, completion_tokens: 3 } }

  it('says who was asked, by which instructions, and what came back', async () => {
    const first = await ask(() => Promise.resolve(Response.json(answer)), 'Be kind')
    expect(first).toMatchObject({
      answer,
      call: { job: 'judges', model: 'gemma4:31b', tokensIn: 12, tokensOut: 3, paise: 0, reused: false },
    })
    const second = await ask(() => Promise.resolve(Response.json(answer)), 'Be strict')
    expect(second?.call.instructions).not.toBe(first?.call.instructions)
  })

  it('says when nobody was asked', async () => {
    const old = () => Promise.resolve(Response.json(answer, { headers: { [PLAYED_BACK]: 'yes' } }))
    expect((await ask(old, 'Something asked long ago'))?.call).toMatchObject({ reused: true, ms: null })
  })
})
