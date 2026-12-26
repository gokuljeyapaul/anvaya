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
    expect(read(played({ help: null, begin: 3, ask: null, listen: null }))).toMatchObject({ ok: true, problems: [] })
    expect(read(played({ help: null, ask: null }), { checked: null }).ok).toBe(false)
    expect(read(played({ help: null, ask: null }), { checked: '{"problems":["Types:"]}' }).ok).toBe(false)
  })

  it('says which step a flow waited for', () => {
    const { ok, flows, problems } = read(played({ help: null, ask: null, listen: 2 }), { errors: 'It broke\n' })
    expect(ok).toBe(false)
    expect(flows).toMatchObject([
      { ok: true },
      { ok: true },
      { ok: false, stopped: FLOWS.find(({ id }) => id === 'listen')?.steps[1]?.name },
    ])
    expect(problems.join('\n')).toMatch(/listen\.play[^]*It broke/)
  })

  it('never calls it fine when a flow that is drawn is missing', () => {
    const late = read(played({ help: null, ask: null }), { errors: 'grey-listen: the time was up\n' })
    expect(late).toMatchObject({ ok: false, flows: [{ ok: true }, { ok: true }, { name: 'Arjun listens', ok: false }] })
    // No model could mend that.
    expect(late.problems).toEqual([])
    const broken = read(played({ help: null, ask: null }), { errors: 'grey: Error: it broke\n' })
    expect(broken.ok).toBe(false)
    expect(broken.problems.join('\n')).toMatch(/Arjun listens[^]*it broke/)
  })

  it('never calls it fine when somebody who isn’t well sees no help', () => {
    const { ok, problems } = read(played({ help: 6, ask: null, listen: null }))
    expect(ok).toBe(false)
    expect(problems.join('\n')).toMatch(/Somebody isn’t well.*data-step="check\.help"/)
    expect(read(played({ ask: null, listen: null })).ok).toBe(false)
  })

  it('names the step it waited for, also when some were left out before it', () => {
    const steps = [
      { n: 1, name: 'sign-up.name', says: '' },
      { n: 2, name: 'sign-up.email', says: '' },
    ]
    const flows = [{ id: 'begin', stoppedAt: 2, steps }]
    const result = JSON.stringify({ version: 1, designs: [{ id: 'grey', flows, gaps: [] }] })
    const { problems } = read(result, { code: 'sign-up.name' })
    expect(problems.join()).toMatch(/after 1 steps.*data-step="sign-up\.email" \(Her email\)/)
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
