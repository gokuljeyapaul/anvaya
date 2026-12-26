import { describe, expect, it } from 'vitest'
import { FLOWS } from '../../scripts/integrate/flows'
import { readTried } from '../../scripts/integrate/ai/tried'

const fine = JSON.stringify({ problems: [] })
const played = (stopped: Record<string, number | null>) => {
  const flows = Object.entries(stopped).map(([id, stoppedAt]) => ({
    id,
    stoppedAt,
    steps: (FLOWS.find((flow) => flow.id === id)?.steps ?? []).map(({ name, says }, i) => ({ n: i + 1, name, says })),
  }))
  return JSON.stringify({ version: 1, designs: [{ id: 'grey', flows, gaps: [] }] })
}
const read = (result: string | null, more: object = {}) =>
  readTried({ design: 'grey', code: 'ask.send listen.play', result, errors: null, checked: fine, ...more })

describe('what came of a round', () => {
  it('is fine when every flow that is drawn was played to its end, and the checks are clean', () => {
    expect(read(played({ begin: 3, ask: null, listen: null }))).toMatchObject({ ok: true, problems: [] })
    expect(read(played({ ask: null }), { checked: null }).ok).toBe(false)
    expect(read(played({ ask: null }), { checked: '{"problems":["Types:"]}' }).ok).toBe(false)
  })

  it('says which step a flow waited for', () => {
    const { ok, flows, problems } = read(played({ ask: null, listen: 2 }), { errors: 'It broke\n' })
    expect(ok).toBe(false)
    expect(flows).toMatchObject([
      { ok: true },
      { ok: false, stopped: FLOWS.find(({ id }) => id === 'listen')?.steps[1]?.name },
    ])
    expect(problems.join('\n')).toMatch(/listen\.play[^]*It broke/)
  })

  it('counts every flow of a design that has no step names yet', () => {
    expect(read(played({ begin: 1, ask: 1 }), { code: '' }).flows).toHaveLength(2)
  })

  it.each([null, '', 'nonsense', '{"version":1}', played({})])('is not fine when nothing was played: %s', (result) => {
    expect(read(result)).toMatchObject({ ok: false, played: 0, flows: [] })
  })

  it('takes only so much of what a design could have written itself', () => {
    const { problems } = read(null, { errors: `${'x'.repeat(10_000)}\n`.repeat(1000), checked: '{"problems":7}' })
    expect(problems.join('\n').length).toBeLessThan(30_000)
  })
})
