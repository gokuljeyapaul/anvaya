import { describe, expect, it, vi } from 'vitest'
import { needsStory } from '../../scripts/integrate/play-design.js'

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
