import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MouseEvent } from 'react'
import { goTo, Link } from '../../web-grey/src/router'

const phone = {
  went: [] as string[],
  scrolled: 0,
}

beforeEach(() => {
  Object.assign(phone, { went: [], scrolled: 0 })
  vi.stubGlobal('PopStateEvent', class extends Event {})
  vi.stubGlobal('window', {
    dispatchEvent: () => true,
    scrollTo: () => (phone.scrolled += 1),
    history: { pushState: (...what: unknown[]) => phone.went.push(String(what[2])) },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

type Props = Parameters<typeof Link>[0]
function taps(props: Props, keys: object = {}) {
  const event = {
    ...{ defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, ...keys },
    preventDefault() {
      event.defaultPrevented = true
    },
  }
  const link = Link(props) as { props: { onClick: (event: MouseEvent) => void } }
  link.props.onClick(event as unknown as MouseEvent)
  return event
}

it('a link goes to the top of the next page', () => {
  taps({ to: '/me' })
  expect(phone).toEqual({ went: ['/me'], scrolled: 1 })
})

it('a link can leave somebody where they had read to', () => {
  taps({ to: '/posts/p', stay: () => true })
  taps({ to: '/posts/q', stay: () => false })
  goTo('/posts/r', { stay: true })
  expect(phone).toEqual({ went: ['/posts/p', '/posts/q', '/posts/r'], scrolled: 1 })
})

it('a link does what else it is for first, which may also keep them here', () => {
  const order: string[] = []
  taps({ to: '/me', onClick: () => order.push(`before ${String(phone.went.length)}`) })
  expect([order, phone.went]).toEqual([['before 0'], ['/me']])
  taps({
    to: '/circles',
    onClick(event) {
      event.preventDefault()
    },
  })
  expect(phone.went).toEqual(['/me'])
})

it('a link that opens in another tab changes nothing here', () => {
  const clicked = vi.fn()
  expect(taps({ to: '/me', onClick: clicked }, { ctrlKey: true }).defaultPrevented).toBe(false)
  expect([phone.went, clicked.mock.calls.length]).toEqual([[], 0])
})
