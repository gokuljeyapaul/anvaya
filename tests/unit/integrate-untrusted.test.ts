import { describe, expect, it } from 'vitest'
import { assetName, isFine, plain, readResult } from '../../scripts/integrate/untrusted.js'
import { EVIL, flow, result, step } from '../support/integrate'

describe('text from the run', () => {
  it.each(EVIL)('is only words: %j', (text) => {
    const said = plain(text)
    // eslint-disable-next-line no-control-regex -- That is what must not be there.
    expect(said).not.toMatch(/[@#[\]<>`*_~|\\$&{}\n\r\0\u200B\u202E]/)
    expect(said).not.toMatch(/https?:|www\.|\bGH-\d/i)
  })

  it('keeps ordinary words in any of our languages, and not too many', () => {
    const says = "Appa's big button: he taps, and talks (slowly)!"
    expect(plain(says)).toBe(says)
    expect(plain('உன் பல் காணாமல் போச்சு. क्‍ष')).toBe('உன் பல் காணாமல் போச்சு. क्‍ष')
    expect(plain('a'.repeat(5000)).length).toBeLessThanOrEqual(200)
    for (const odd of [undefined, null, 7, {}, []]) expect(plain(odd)).toBe('')
  })
})

const read = (value: unknown) => readResult(JSON.stringify(value))

describe('the file with what happened', () => {
  it('is read when it is as we write it', () => {
    expect(read(result())?.designs[0]).toMatchObject({ id: 'grey', flows: [{ id: 'ask', stoppedAt: null }] })
  })

  it.each([
    ['no JSON', '{'],
    ['another shape', '[]'],
    ['another version', JSON.stringify({ ...result(), version: 2 })],
    ['far too long', JSON.stringify(result({ junk: 'x'.repeat(600_000) }))],
  ])('is nothing when it is %s', (_why, text) => {
    expect(readResult(text)).toBeNull()
  })

  it('leaves out every design, flow, step and gap that can’t be ours', () => {
    const fails = { kind: 'fails', method: 'GET', route: '/v1/a', status: 500, flow: 'ask', step: 1 }
    const designs = [
      { id: '../../etc', flows: [flow()], gaps: [] },
      { id: 'constructor', flows: [flow()], gaps: [] },
      {
        id: 'grey',
        flows: [flow({ id: 'a b' }), flow({ steps: [step(0), step(1.5), step(99), step(3), step(3)] })],
        gaps: [
          { ...fails, route: '/v1/a`b' },
          { ...fails, route: '//evil.test/a' },
          { ...fails, method: 'EVIL' },
          { ...fails, status: 404 },
          { ...fails, step: '1' },
          { kind: 'marked', words: '<@#>', flow: 'ask', step: 1 },
          { kind: 'other' },
          { ...fails, more: '@x' },
        ],
      },
      { id: 'grey', flows: [], gaps: [] },
    ]
    const [grey, ...others] = read({ version: 1, designs })?.designs ?? []
    expect(others).toEqual([])
    expect(grey?.flows).toHaveLength(1)
    expect(grey?.flows[0]?.steps.map(({ n }) => n)).toEqual([3])
    expect(grey?.gaps).toEqual([fails])
  })

  it('has an end, however much is in it', () => {
    const steps = Array.from({ length: 30 }, (_, i) => step(i + 1))
    const flows = Array.from({ length: 50 }, (_, i) => flow({ id: 'f'.repeat(i + 1), steps }))
    const gaps = Array.from({ length: 500 }, (_, i) => ({
      kind: 'marked',
      words: `w${String(i)}`,
      flow: 'ask',
      step: 1,
    }))
    const [grey] = read(result({ flows, gaps }))?.designs ?? []
    expect(grey?.flows).toHaveLength(8)
    expect(grey?.gaps).toHaveLength(50)
  })
})

describe('the pictures and films', () => {
  const bytes = (...some: (number | string)[]) =>
    Buffer.concat(some.map((one) => (typeof one === 'string' ? Buffer.from(one) : Buffer.from([one]))))
  const JPG = bytes(0xff, 0xd8, 0xff, 'more')
  const MP4 = bytes(0, 0, 0, 24, 'ftypisom')

  it('are only those with our names, and what their name says', () => {
    expect(isFine('grey-ask-04.jpg', JPG)).toBe(true)
    expect(isFine('grey-ask.gif', bytes('GIF89a…'))).toBe(true)
    expect(isFine('grey-whole.mp4', MP4)).toBe(true)
    expect(isFine('app-ask.vtt', bytes('WEBVTT\n'))).toBe(true)
    expect(isFine('grey-ask-04.jpg', bytes('<svg onload=x>'))).toBe(false)
    expect(isFine('grey-ask.gif', bytes('<html>'))).toBe(false)
    expect(isFine('app-ask.vtt', bytes('<html>'))).toBe(false)
  })

  it.each([
    '../grey-ask-01.jpg',
    'grey-ask.svg',
    'grey-ask.html',
    'x-ask-01.jpg',
    'grey-ask-04.jpg.exe',
    'grey-$(id)-01.jpg',
    '',
  ])('are never "%s"', (name) => {
    expect(isFine(name, JPG)).toBe(false)
  })

  it('are never too big', () => {
    expect(isFine('grey-ask-04.jpg', Buffer.concat([JPG, Buffer.alloc(3_000_000)]))).toBe(false)
    expect(isFine('grey-whole.mp4', Buffer.concat([MP4, Buffer.alloc(61_000_000)]))).toBe(false)
  })

  it('have a new name for every run, so that nobody sees an old one', () => {
    expect(assetName({ number: 12, run: '77' }, 'grey-ask.gif')).toBe('pr-12-run-77-grey-ask.gif')
  })
})
