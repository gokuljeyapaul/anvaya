import { describe, expect, it } from 'vitest'
import { commentText } from '../../scripts/integrate/comment.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { flow, result, step } from '../support/integrate'
import { inside, readWorkflow } from '../support/workflow'

// Each of these was a hole once.
describe('attacks on integrate-it', () => {
  it('code of a pull request can’t leave anything in a cache, also when it was started by hand on main', async () => {
    const [workflow, player] = [await readWorkflow('integrate-it.yml'), await readWorkflow('play.yml')]
    expect(workflow['cache-mode']).toBe('none')
    expect(inside(inside(player.jobs).play)['cache-mode']).toBe('none')
  })

  it.each([31, 0, '2', 1.5, undefined, 'null'])('a flow that stopped at %j is never shown as played', (stoppedAt) => {
    const one = { ...flow({ steps: [step(1)] }), stoppedAt }
    const body = commentText({
      ...{ result: readResult(JSON.stringify(result({ flows: [one, flow({ id: 'listen' })] }))), designs: ['grey'] },
      ...{ commit: 'abcdef0', runUrl: 'https://github.test/run', pictures: new Map<string, string>() },
      ...{ issues: [], note: '' },
    })
    expect(body).toContain('**Arjun asks Appa**: not filmed this time')
    expect(body).not.toMatch(/Arjun asks Appa\*\*: played/)
  })
})
