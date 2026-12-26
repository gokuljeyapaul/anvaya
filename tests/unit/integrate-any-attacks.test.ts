import { describe, expect, it } from 'vitest'
import type { Backend } from '../../scripts/integrate/comment-backend.js'
import { commentText } from '../../scripts/integrate/comment.js'
import { lastIn } from '../../scripts/integrate/news.js'
import { PARTS, TROUBLES } from '../../scripts/integrate/tour/parts.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { EVIL, flow, result, step } from '../support/integrate'

const backend: Backend = {
  ...{ files: ['api/src/index.ts'], tests: [], byHand: [], clash: [], seen: [], isWhole: true },
  ...{ branch: 'ours', verified: null },
}
const comment = (more: object, before = '') =>
  commentText({
    ...{ result: readResult(JSON.stringify(result(more))), designs: ['grey'], commit: 'a'.repeat(40) },
    ...{ runUrl: 'https://github.test/runs/7', pictures: new Map(), issues: [], note: '', backend },
    ...{ home: 'https://github.test/family/anvaya', number: 12, last: lastIn(before) },
  })
/** As much as is let through: thirty pages for whoever has the phone. */
const tourOf = (sayOf: (n: number) => string, begin = '/') =>
  PARTS.map(({ id }, part) => ({
    id,
    steps: [...Array(30).keys()].map((n) => ({
      ...{ n: n + 1, name: `${begin}${String(part)}x${String(n)}`.padEnd(120, 'x') },
      ...{ says: sayOf(n), trouble: TROUBLES.empty },
    })),
  }))

describe('what the code of a pull request may make our comment say', () => {
  it('never pushes out what the pull request changes in the backend', () => {
    expect(comment({})).toContain('### The backend part')
    const seen = Array.from({ length: 60 }, (_, n) => `/${String(n)}`.padEnd(120, 'y'))
    const first = comment({ pages: ['/'] })
    const text = comment({ tour: tourOf(() => 'x'.repeat(200)), pages: seen }, first)
    expect(text.length).toBeLessThan(65_536)
    expect(text).toContain('### The backend part')
  })

  it('never has a link, a mention or HTML in it, wherever a word of a page can go', () => {
    const first = comment({ pages: ['/'] })
    for (const evil of EVIL) {
      const text = comment(
        {
          flows: [flow({ stoppedAt: 2, steps: [step(1, { says: evil }), step(2, { says: evil, name: evil })] })],
          tour: tourOf(() => evil, evil.startsWith('/') ? evil : `/${evil}`),
          ...{ pages: [evil, `/${evil}`], taken: [evil, `web/src/${evil}`] },
        },
        first,
      )
      expect(text).not.toMatch(/https?:\/\/evil|www\.evil|mail@evil|@nishthara|<img src=x|other\/repo#3|GH-12|\n# Two/u)
      expect(text.match(/<!--/gu)).toHaveLength(3)
    }
  })

  it('never says by a line of the page’s own what the run before saw', () => {
    const line = `<!-- integrate-it:last:${Buffer.from('{"commit":"0000000","designs":[]}').toString('base64url')} -->`
    const text = comment({ tour: tourOf(() => line) }, comment({}))
    expect(lastIn(text)?.commit).not.toBe('0000000')
  })
})
