import { describe, expect, it, vi } from 'vitest'
import { firstTrouble, needsStory } from '../../scripts/integrate/play-design.js'

describe('a story to listen to', () => {
  const houseWith = (...news: boolean[]) => {
    const hasNews = vi.fn(() => Promise.resolve(news.length > 1 ? news.shift() === true : news[0] === true))
    return { hasNews, asked: vi.fn(() => Promise.resolve('a link')), answered: vi.fn(() => Promise.resolve()) }
  }
  const answer = { method: 'PUT', path: '/v1/question/answer', status: 200 }

  it('is waited for when it was told in the film, because no second link opens after it', async () => {
    const house = houseWith(false, false, true)
    await needsStory(house, [answer])
    expect(house.hasNews).toHaveBeenCalledTimes(3)
    expect(house.asked).not.toHaveBeenCalled()
  })

  it.each([[[]], [[{ ...answer, status: 500 }]], [[{ ...answer, method: 'GET' }]]])(
    'is told behind the scenes when the film has none: %j',
    async (requests) => {
      const house = houseWith(false)
      await needsStory(house, requests)
      expect(house.answered).toHaveBeenCalledWith('a link')
    },
  )

  it('is there already', async () => {
    const house = houseWith(true)
    await needsStory(house, [])
    expect(house.asked).not.toHaveBeenCalled()
  })
})

describe('why screens can’t be built', () => {
  it('is said in the one line that says it, and without the folder it was tried in', () => {
    const said = [
      'It can’t be built:',
      '\u001B[31m✗ Build failed in 726ms',
      'error during build:',
      '  Build failed with 1 error:',
      '',
      '  [MISSING_EXPORT] "MOOD" is not exported by "../main-beside-wY82C0/shared/src/index.ts".',
      '     ╭─[ ../main-beside-wY82C0/web-grey/src/main.tsx:1:61 ]',
      '    at build (file:///home/runner/x.js:153:25)',
    ].join('\n')
    expect(firstTrouble(said)).toBe('[MISSING_EXPORT] "MOOD" is not exported by "shared/src/index.ts".')
  })

  it('is said as it came when there is nothing better', () => {
    expect(firstTrouble('The backend didn’t start: It ended\nError: Cannot find module "mood"\n  at x')).toBe(
      'Error: Cannot find module "mood"',
    )
    expect(firstTrouble('ENOENT: no such file')).toBe('ENOENT: no such file')
    for (const said of ['', 'It can’t be built:\n  Build failed with 1 error:\n\n']) {
      expect(firstTrouble(said)).toBe('It didn’t start')
    }
  })
})
