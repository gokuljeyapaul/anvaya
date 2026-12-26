import { describe, expect, it } from 'vitest'
import { createCircle } from '../../web/src/flows/circle'
import { no, scripted, yes } from '../support/flows'

describe("taking off somebody's bad tag", () => {
  async function kept(answer: object) {
    const members = (tag: object | null) => [{ id: 'raman', name: 'Raman', tag }]
    const answers: Record<string, unknown> = {
      ...{
        seeProfile: yes({ id: 'arjun' }),
        seeCircle: yes({ id: 'circle', members: members({ id: 't', words: 'Old fool' }) }),
      },
      ...{
        seeCircleTimeline: yes({ items: [], next: null }),
        seeCircleChildren: yes({ items: [], next: null }),
        takeOutTag: answer,
      },
    }
    const backend = scripted(answers)
    const flow = createCircle({ call: backend.call, circleId: 'circle' as never, everyMs: 1000 })
    await flow.open()
    const now = () => (flow.now() as { data: { circle: { members: unknown[] }; tagOff: unknown } }).data
    const goes = () => (backend.answers.seeCircle = yes({ id: 'circle', members: members(null) }))
    return { backend, flow, now, goes }
  }

  it('takes it off, and shows the circle without it at once', async () => {
    const { backend, flow, now, goes } = await kept(yes({ done: true }))
    expect(now().tagOff).toBeNull()
    goes()
    const taking = flow.takeOffTag('raman' as never)
    expect(now().tagOff).toEqual({ personId: 'raman', is: 'working' })
    expect(await flow.takeOffTag('raman' as never)).toBe(false)
    expect(await taking).toBe(true)
    expect(now()).toMatchObject({ tagOff: { personId: 'raman', is: 'done' }, circle: { members: [{ tag: null }] } })
    expect(backend.asked.filter(({ name }) => name === 'takeOutTag')).toEqual([
      { name: 'takeOutTag', input: { circleId: 'circle', personId: 'raman' } },
    ])
    flow.close()
  })

  it.each([
    ['not_found', 'not_found'],
    ['offline', 'offline'],
  ])('says so when it could not: %s', async (error, is) => {
    const { flow, now } = await kept(no(error))
    expect(await flow.takeOffTag('raman' as never)).toBe(false)
    expect(now().tagOff).toEqual({ personId: 'raman', is })
    flow.close()
  })

  it('looks again when it was gone already', async () => {
    const { flow, now, goes } = await kept(no('not_found'))
    goes()
    await flow.takeOffTag('raman' as never)
    expect(now().circle.members).toEqual([{ id: 'raman', name: 'Raman', tag: null }])
    flow.close()
  })
})
