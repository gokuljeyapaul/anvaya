import { describe, expect, it } from 'vitest'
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

  it.each([31, 0, '2', 1.5])('a flow that stopped at %j is never shown as played to the end', (stoppedAt) => {
    const read = readResult(JSON.stringify(result({ flows: [flow({ stoppedAt, steps: [step(1)] })] })))
    const body = commentText({
      ...{ result: read, designs: ['grey'], commit: 'abcdef0', runUrl: 'https://github.test/run' },
      ...{ pictures: new Map<string, string>(), issues: [], note: '' },
    })
    expect(body).not.toContain('played to the end')
  })
})
