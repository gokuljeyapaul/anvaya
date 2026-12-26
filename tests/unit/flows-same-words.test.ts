import { describe, expect, it } from 'vitest'
import { sameWords, withSameWords } from '../../web/src/flows/same-words'
import { say } from '../../web/src/flows/say'
import { sentencesOf, wordsFrom } from '../../web/src/flows/words'
import { en } from '../../web/src/copy/en'
import { countryIn } from '../../web/src/flows/languages'

describe('the words that are the same in every design', () => {
  it('are all for people only, so no machine ever translates one', () => {
    const sentences = sentencesOf(sameWords)
    expect(sentences.length).toBeGreaterThan(200)
    expect(sentences.filter(({ isForPeople }) => !isForPeople)).toEqual([])
  })

  it('stand in their places beside the words of a design', () => {
    const words = withSameWords({
      ask: { title: 'Ask', hello: say('Hello, {name}') },
      children: { trouble: { offline: 'No connection.' } },
    })
    const { words: said } = wordsFrom(words, null)
    expect([said.ask.title, said.ask.agree]).toEqual(['Ask', 'I agree. Send it'])
    expect(said.ask.hello({ name: 'Meera' })).toBe('Hello, Meera')
    expect(said.children.trouble).toMatchObject({ offline: 'No connection.', guardian: expect.any(String) as string })
    expect(said.report.title).toBe(wordsFrom(sameWords, null).words.report.title)
  })

  it("can't be replaced by a design, neither one sentence nor a whole group", () => {
    expect(() => withSameWords({ ask: { agree: 'Go' } })).toThrow('ask.agree is the same in every design')
    expect(() => withSameWords({ help: { text: 'Call us' } })).toThrow('help is the same in every design')
    expect(() => withSameWords({ children: 'Children' })).toThrow('children is the same in every design')
  })

  it('say about help exactly what the owner decided', () => {
    const [same, ours] = [wordsFrom(sameWords.help, null).words, wordsFrom(en.help, null).words]
    const { notIn, ...words } = ours
    expect(same).toMatchObject(words)
    const india = { country: countryIn('IN') }
    expect(same.notIn(india)).toBe(notIn(india))
  })
})
