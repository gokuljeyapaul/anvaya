import { describe, expect, it } from 'vitest'
import { FLOWS } from '../../scripts/integrate/flows.js'
import { readingTime, together, toVtt, withoutWaits } from '../../scripts/integrate/subtitles.js'

describe('subtitles', () => {
  const lines = [
    { n: 1, says: 'Arjun opens Anvaya', from: 0, to: 2500 },
    { n: 2, says: 'He types his email', from: 2500, to: 3_723_004 },
  ]

  it('are numbered, and say when', () => {
    expect(toVtt(lines)).toBe(`WEBVTT

1
00:00:00.000 --> 00:00:02.500
1. Arjun opens Anvaya

2
00:00:02.500 --> 01:02:03.004
2. He types his email
`)
  })

  it('can’t be broken out of by what they say', () => {
    const says = 'One\n\n9\n00:00:00.000 --> 00:00:09.000\n<b onclick="x">Two</b> & $(rm -rf /) `three`'
    const vtt = toVtt([{ n: 1, says, from: 0, to: 1000 }])
    expect(vtt.match(/-->/g)).toHaveLength(1)
    expect(vtt.split('\n')).toHaveLength(6)
    expect(vtt).toContain('&lt;b onclick="x"&gt;Two&lt;/b&gt; &amp; $(rm -rf /)')
  })

  it('of the whole film come one flow after the other', () => {
    const one = { length: 4000, lines: [{ n: 1, says: 'a', from: 1000, to: 4000 }] }
    const two = { length: 3000, lines: [{ n: 1, says: 'b', from: 500, to: 3000 }] }
    expect(together([one, two])).toEqual([
      { n: 1, says: 'a', from: 1000, to: 4000 },
      { n: 1, says: 'b', from: 4500, to: 7000 },
    ])
  })

  it('stay long enough to be read, and never for ever', () => {
    expect(readingTime('He listens')).toBeGreaterThanOrEqual(2000)
    expect(readingTime('Appa taps the big button and talks about the tooth')).toBeGreaterThan(readingTime('He listens'))
    expect(readingTime('word '.repeat(500))).toBeLessThanOrEqual(7000)
  })
})

it('long waits are cut out of the film, and what comes after moves up', () => {
  const at = withoutWaits([
    { from: 1000, to: 6000 },
    { from: 8000, to: 9000 },
  ])
  expect([0, 1000, 3000, 6000, 7000, 8500, 10_000].map(at)).toEqual([0, 1000, 1000, 1000, 2000, 3000, 4000])
  expect(withoutWaits([])(1234)).toBe(1234)
})

describe('the flows', () => {
  // Asked aloud, so nobody types a question. FRONTEND.md has the names.
  it('use the step names that both designs agreed on, with plain words', () => {
    expect(FLOWS.map(({ id }) => id)).toEqual(['help', 'begin', 'ask', 'answer', 'listen'])
    for (const { id, title, steps } of FLOWS) {
      expect(id).toMatch(/^[a-z]+$/)
      expect(title.length).toBeGreaterThan(5)
      expect(steps.length).toBeLessThanOrEqual(30)
      for (const { name, says } of steps) {
        expect(name).toMatch(/^[a-z-]+\.[a-z-]+$/)
        expect(says.length).toBeLessThanOrEqual(80)
      }
    }
    const agreed = {
      help: 'home.ask ask.who ask.write ask.question ask.send check.help',
      begin:
        'sign-up.open sign-up.with-password sign-up.name sign-up.email sign-up.password sign-up.go circle.name circle.start circle.open invite.open invite.name invite.go invite.link join.with-password join.email join.password join.go home.ask',
      ask: 'sign-in.with-password sign-in.email sign-in.password sign-in.go home.ask ask.who ask.record ask.stop ask.play-back ask.send ask.link',
      answer:
        'answer.open answer.question answer.record answer.stop answer.play-back answer.ai-yes answer.send answer.thanks',
      listen: 'home.new-answer listen.play listen.words listen.yes-its-them listen.ask-next',
    }
    const names = FLOWS.map(({ id, steps }) => [id, steps.map(({ name }) => name).join(' ')])
    expect(Object.fromEntries(names)).toEqual(agreed)
  })
})
