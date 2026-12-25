import { describe, expect, it } from 'vitest'
import { whereTo } from '../../scripts/where-to'

const LIVE = 'https://anvaya.example'

describe('where the journeys go', () => {
  it('stays in memory unless an address is given, and passes on what is meant for Vitest', () => {
    expect(whereTo([])).toMatchObject({ at: null })
    expect(whereTo(['--tell', '-t', 'letters'])).toMatchObject({ at: null, tell: true, rest: ['-t', 'letters'] })
  })

  it.each(['http://localhost:8787', 'http://127.0.0.1:8787/', 'http://[::1]:8787'])('goes to %s', (at) => {
    const address = at.replace(/\/$/, '')
    expect(whereTo(['--at', at])).toMatchObject({ at: address, isLocal: true, origin: 'http://localhost:5173' })
  })

  it.each([
    LIVE,
    'http://localhost.example',
    'http://127.0.0.1.example',
    'http://localhost@anvaya.example',
    'http://192.168.0.7:8787',
  ])('refuses %s without a second yes', (at) => {
    expect(() => whereTo(['--at', at])).toThrow('--even-if-live')
    expect(() => whereTo(['--at', at, '--with-ai'])).toThrow('--even-if-live')
    expect(whereTo(['--at', at, '--even-if-live'])).toMatchObject({ isLocal: false, withAi: false })
  })

  it('leaves out what costs money unless told so', () => {
    expect(whereTo(['--at', 'http://localhost:1'])).toMatchObject({ withAi: false })
    expect(whereTo(['--at', 'http://localhost:1', '--with-ai'])).toMatchObject({ withAi: true })
  })

  it.each([
    [['--at']],
    [['--at', '--with-ai']],
    [['--at', 'somewhere']],
    [['--at', 'file:///etc']],
    [['--even-if-live']],
  ])('says what is wrong with %j', (typed) => {
    expect(() => whereTo(typed)).toThrow()
  })
})
