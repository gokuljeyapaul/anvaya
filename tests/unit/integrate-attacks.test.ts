import { describe, expect, it } from 'vitest'
import { commentFor } from '../../scripts/integrate/ai/comment'
import { newState } from '../../scripts/integrate/ai/round'
import { readTried } from '../../scripts/integrate/ai/tried'
import { commentText } from '../../scripts/integrate/comment'
import { readResult } from '../../scripts/integrate/untrusted'
import { flow, result, step } from '../support/integrate'
import { inside, readWorkflow, stepsOf, textOf, words } from '../support/workflow'
import type { Settings } from '../support/workflow'

// Each of these fails for as long as the hole it shows is there.
describe('attacks on integrate-it', () => {
  it('code of a pull request can’t keep a cache for main when it was started by hand there', async () => {
    const player = await readWorkflow('play.yml')
    const isShut = (...all: Settings[]) => all.some((one) => ['none', 'read'].includes(words(one['cache-mode'])))
    const open: string[] = []
    for (const name of ['integrate-it.yml', 'integrate-with-ai.yml']) {
      const workflow = await readWorkflow(name)
      expect(Object.keys(inside(workflow.on))).toContain('workflow_dispatch')
      for (const [id, one] of Object.entries(inside(workflow.jobs))) {
        const job = inside(one)
        const plays = words(job.uses).endsWith('/play.yml')
        const checks = stepsOf(job).some(({ run }) => words(run).includes('npm ci'))
        const around = plays ? [job, workflow, player, inside(inside(player.jobs).play)] : [job, workflow]
        if ((plays || checks) && !isShut(...around)) open.push(`${name}: ${id}`)
      }
    }
    // What reads such a cache beside the live keys.
    expect(await textOf('deploy.yml')).toContain('cache: npm')
    expect(open).toEqual([])
  })

  it('a push to any other pull request can’t throw a waiting one out of the queue', async () => {
    const { concurrency } = await readWorkflow('integrate-with-ai.yml')
    const { group, queue } = inside(concurrency)
    // GitHub keeps one waiting run for a group, and a newer one ends it, also when all its jobs are skipped later.
    const isApart = words(group).includes('github.event.workflow_run')
    expect(isApart || words(queue) === 'max', `group ${words(group)}, queue ${words(queue)}`).toBe(true)
  })

  it('what a round is said to have cost can’t call anybody, link or hide a mark in the comment', () => {
    const call = {
      round: 1,
      model: 'm',
      result: 'usable',
      tokensIn: '@nishthara [x](https://evil.test) <!-- integrate-it:gap:0 -->',
    }
    const last = { ...newState(12, 'a'.repeat(40)), round: 1, calls: [call] }
    // As it comes out of state.json, whose shape only is looked at.
    const read = JSON.parse(JSON.stringify(last)) as typeof last & { calls: [] }
    const body = commentFor({ repository: 'family/anvaya', commit: null, best: null, last: read })
    expect(body).not.toMatch(/@nishthara|evil\.test|integrate-it:gap/)
  })

  it('a flow that was never played doesn’t count as one that works', () => {
    // The player leaves a flow out when its time was up, or when it broke in the middle.
    const played = JSON.stringify(result({ flows: [flow()] }))
    const code = '<a data-step="ask.send" /><a data-step="listen.play" />'
    const tried = readTried({
      design: 'grey',
      code,
      result: played,
      errors: 'grey-listen: the time was up',
      checked: '{"problems":[]}',
    })
    expect({ ok: tried.ok, says: JSON.stringify(tried) }).toMatchObject({
      ok: false,
      says: expect.stringContaining('Arjun listens') as string,
    })
  })

  it.each([31, 0, '2', 1.5])('a flow that stopped at %j is never shown as played to the end', (stoppedAt) => {
    const read = readResult(JSON.stringify(result({ flows: [flow({ stoppedAt, steps: [step(1)] })] })))
    const body = commentText({
      ...{ result: read, designs: ['grey'], commit: 'abcdef0', runUrl: 'https://github.test/run' },
      ...{ pictures: new Map<string, string>(), issues: [], note: '' },
    })
    expect(body).not.toContain('played to the end')
  })
})
