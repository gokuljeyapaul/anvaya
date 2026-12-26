import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPage } from '../../web/src/flows/page'
import { createSignIn } from '../../web/src/flows/sign-in'
import { no, NO_PASSKEYS, scripted, yes } from '../support/flows'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('any page', () => {
  it.each([
    ['offline', 'offline'],
    ['sign_in_required', 'signed_out'],
    ['not_found', 'not_found'],
    ['internal', 'failed'],
  ])('turns %s into %s', async (error, show) => {
    const page = createPage(() => Promise.resolve(no(error) as never))
    expect(page.now()).toEqual({ show: 'loading' })
    await page.open()
    expect(page.now()).toEqual({ show })
  })

  it('keeps what it shows when the line drops later, but not when they are signed out', async () => {
    const backend = scripted({ seeCircles: yes({ items: [], next: null }) })
    const page = createPage(() => backend.call('seeCircles', {}), 1000)
    await page.open()
    backend.answers.seeCircles = no('offline')
    await vi.advanceTimersByTimeAsync(1000)
    expect(page.now()).toMatchObject({ show: 'ready' })
    backend.answers.seeCircles = no('sign_in_required')
    await vi.advanceTimersByTimeAsync(1000)
    expect(page.now()).toEqual({ show: 'signed_out' })
    page.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('a page that looks again by itself', () => {
  it('leaves whoever is typing their password alone', async () => {
    const backend = scripted({ seeCircles: no('sign_in_required') })
    const page = createPage(() => backend.call('seeCircles', {}), 1000)
    await page.open()
    await vi.advanceTimersByTimeAsync(5000)
    expect(backend.times('seeCircles')).toBe(1)
    backend.answers.seeCircles = yes({ items: [], next: null })
    await page.open()
    expect(page.now()).toMatchObject({ show: 'ready' })
    page.close()
  })

  it('comes back when the line does, without blinking meanwhile', async () => {
    const backend = scripted({ seeCircles: no('offline') })
    const page = createPage(() => backend.call('seeCircles', {}), 1000)
    await page.open()
    const shown: string[] = []
    page.watch(() => shown.push(page.now().show))
    await vi.advanceTimersByTimeAsync(2000)
    backend.answers.seeCircles = yes({ items: [], next: null })
    await vi.advanceTimersByTimeAsync(1000)
    expect(new Set(shown)).toEqual(new Set(['offline', 'ready']))
    page.close()
  })
})

describe('signing in', () => {
  it.each([
    ['wrong_credentials', 'wrong'],
    ['invalid_request', 'wrong'],
    ['too_many_tries', 'too_many_tries'],
    ['offline', 'offline'],
    ['internal', 'failed'],
  ])('%s shows as %s, and the form stays', async (error, trouble) => {
    const flow = createSignIn(scripted({ signIn: no(error) }).call, NO_PASSKEYS)
    await flow.signIn('arjun@example.com', 'wrong')
    expect(flow.now()).toEqual({ show: 'form', canPasskey: false, sending: false, trouble })
  })
})
