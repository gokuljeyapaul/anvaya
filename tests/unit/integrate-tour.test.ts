import { describe, expect, it } from 'vitest'
import { commentText } from '../../scripts/integrate/comment.js'
import { addressesIn, toTry } from '../../scripts/integrate/tour/addresses.js'
import { pagesFor, share, waysInFirst } from '../../scripts/integrate/tour/find.js'
import { TAKES_AWAY } from '../../scripts/integrate/tour/guide.js'
import { isNeeded } from '../../scripts/integrate/tour/parts.js'
import { readResult } from '../../scripts/integrate/untrusted.js'
import { EVIL, flow, result, step } from '../support/integrate'

describe('the addresses of a design', () => {
  it('are read out of its code, whichever way they are written', () => {
    const code =
      'a=`/circle`,b={"/me/voice":1},c=\'/sign-in\',d=`/threads/${e}`,f=/^\\/stories\\/([0-9a-f-]+)$/,g="/v1/me",h="/assets/x"'
    expect(addressesIn(code)).toEqual({
      whole: ['/circle', '/me/voice', '/sign-in'],
      begins: ['/threads/', '/stories/'],
    })
  })

  it('are tried from the start, and those that look like a request last', () => {
    const found = { whole: ['/me/news', '/cocoon'], begins: ['/threads/'] }
    const isAsked = (path: string) => path === '/me/news'
    expect(toTry(found, ['7', '8'], isAsked)).toEqual(['/', '/cocoon', '/threads/7', '/threads/8', '/me/news'])
  })

  it('somebody without an account opens the ways in first', () => {
    expect(waysInFirst(['/', '/circle', '/sign-up'])).toEqual(['/', '/sign-up', '/circle'])
  })
})

describe('looking for the pages', () => {
  /** A phone in whose app each address is a page that says its own name, but /none and what we made up. */
  const phone = () => {
    let path = ''
    return Promise.resolve({
      on: () => undefined,
      close: () => Promise.resolve(),
      ask: (method: string, { url = '' }: { url?: string } = {}) => {
        if (url) path = new URL(url).pathname
        const text = path.startsWith('/page') ? `This is ${path.slice(5)}` : 'Nothing here'
        return Promise.resolve(method === 'Runtime.evaluate' ? { result: { value: { path, text, links: [] } } } : {})
      },
    })
  }
  const all = ['/page-one', '/none', '/page-two', '/page-three', '/page-four']

  it('finds each, and says that nothing was left', async () => {
    const { pages, isCut } = await pagesFor('http://localhost', all, phone, () => false)
    expect(pages.map(({ path }) => path)).toEqual(['/page-one', '/page-two', '/page-three', '/page-four'])
    expect(isCut).toBe(false)
  })

  it('ends when the time is up, and says that some were left', async () => {
    const until = Date.now() + 900
    const { pages, isCut } = await pagesFor('http://localhost', all, phone, () => Date.now() > until)
    expect(pages.length).toBeLessThan(4)
    expect(isCut).toBe(true)
  })
})

describe('what may be tapped', () => {
  it('is nothing that takes something away', () => {
    for (const name of [
      'Leave the circle',
      'Close this circle',
      'Remove',
      'Delete my family',
      'Block',
      'No thank you',
      'Sign out',
    ])
      expect(TAKES_AWAY.test(name), name).toBe(true)
    for (const name of [
      'Invite someone',
      'Your family',
      'Join with a password',
      'Done',
      'Create account',
      'No account yet? Sign up',
    ])
      expect(TAKES_AWAY.test(name), name).toBe(false)
  })
})

describe('whose page it is', () => {
  const page = (path: string, asksWho = false) => ({
    path,
    route: path,
    seen: { asksWho, path, text: `a page named ${path.slice(1)}` } as never,
  })

  it('shows a page once: signed out where it asks who it is, and otherwise with the family', () => {
    const { nobody, member } = share(
      [page('/'), page('/sign-in', true), page('/show')],
      [page('/'), page('/sign-in'), page('/show')],
    )
    expect(nobody.map(({ path }) => path)).toEqual(['/', '/sign-in'])
    expect(member.map(({ path }) => path)).toEqual(['/', '/show'])
  })
})

const tour = [
  {
    id: 'tourmember',
    steps: [
      { n: 1, name: '/', says: 'Raman family (/)' },
      { n: 2, name: '/show', says: 'Tonight (/show)', trouble: 'There isn’t more on it yet' },
    ],
  },
]
const noNames = [flow({ stoppedAt: 1, steps: [step(1)] })]
const made = (value: unknown, more: object = {}) =>
  commentText({
    result: readResult(JSON.stringify(value)),
    ...{ designs: ['grey'], commit: 'abcdef0123456789', runUrl: 'https://github.test/runs/7' },
    pictures: new Map([
      ['grey-tourmember.mp4', 'https://github.test/tour.mp4'],
      ['grey-whole.mp4', 'https://github.test/whole.mp4'],
    ]),
    ...{ issues: [], note: '' },
    ...more,
  })

describe('what is said about a tour', () => {
  it('leads to its film without any step names, says what is missing, and still which names to put on', () => {
    const text = made(result({ flows: noNames, tour }))
    expect(text).toContain('[Arjun, with his family](https://github.test/tour.mp4)**: 2 pages')
    expect(text).toContain('⚠️ Tonight (/show): There isn’t more on it yet')
    expect(text).toContain('(https://github.test/whole.mp4)')
    expect(text).toMatch(/no step names yet.*`home\.ask`/)
  })

  it('is only what a tour can say', () => {
    const steps = EVIL.map((text, i) => ({ n: i + 1, name: text, says: text, trouble: text }))
    const read = readResult(
      JSON.stringify(
        result({
          tour: [
            { id: 'tourmember', steps },
            { id: 'evil', steps },
          ],
          pages: EVIL,
        }),
      ),
    )
    const [design] = read?.designs ?? []
    expect(design?.pages).toEqual([])
    expect(design?.tour.map(({ id }) => id)).toEqual(['tourmember'])
    expect(design?.tour[0]?.steps.every(({ page, trouble }) => page === '' && trouble === '')).toBe(true)
    expect(made(result({ flows: noNames, tour: [{ id: 'tourmember', steps }] }))).not.toMatch(
      /evil\.test\/x|onerror=|@nishthara/,
    )
  })

  it('says so when the time was up before it, or in the middle of it', () => {
    expect(made(result({ isCut: true }))).toContain('The time was up before a tour of the other pages')
    expect(made(result({ tour, isCut: true }))).toContain('The time was up before all of them were shown')
    expect(made(result({ tour }))).not.toContain('The time was up')
  })

  it('is a part of the whole film only while a story isn’t there to its end', () => {
    const all = ['help', 'begin', 'ask', 'answer', 'listen'].map((id) => ({ id, stoppedAt: null as number | null }))
    expect(isNeeded(all)).toBe(false)
    expect(isNeeded(all.slice(1))).toBe(true)
    expect(isNeeded(all.map((one, i) => (i === 2 ? { ...one, stoppedAt: 3 } : one)))).toBe(true)
  })
})

describe('files of the pull request that count', () => {
  it('are said in one line', () => {
    const text = made({ ...result(), taken: ['web/src/copy/en.ts', '.prettierignore'] })
    expect(text).toMatch(
      /both changed `web\/src\/copy\/en\.ts`, `\.prettierignore`\. The film shows them as they are in this PR/,
    )
  })

  it('are never anything but a design’s, whatever the run says', () => {
    const taken = [...EVIL, 'api/index.js', 'web/src/../../api/x.js', 'web/src/flows/ask.ts']
    expect(readResult(JSON.stringify({ ...result(), taken }))?.taken).toEqual([])
  })
})
