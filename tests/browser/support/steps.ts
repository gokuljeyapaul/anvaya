import { writeFile } from 'node:fs/promises'
import { vi } from 'vitest'
import type { Tab } from './chrome'

/** A phone, as a design is drawn for. */
export const PHONE = { width: 390, height: 844 }
const PATIENCE_MS = 20_000

/** Somebody with a phone, who knows only the steps in docs/FRONTEND.md, and nothing of how a design looks. */
export interface Person {
  open: (url: string) => Promise<void>
  /** Waits until it can be seen. */
  sees: (step: string) => Promise<void>
  /** For what is optional in some designs. */
  seesOneOf: (...steps: string[]) => Promise<void>
  isThere: (step: string) => Promise<boolean>
  taps: (step: string) => Promise<void>
  types: (step: string, text: string) => Promise<void>
  /** What a field holds, a link leads to, or else what it says. */
  reads: (step: string) => Promise<string>
  /** All of its words, also when it has links in it. */
  says: (step: string) => Promise<string>
  photo: (file: string) => Promise<void>
  /** Another phone. */
  holds: (width: number, height: number) => Promise<void>
  /** In the page that is open. 16 is what a phone comes with. */
  needsLetters: (pixels: number) => Promise<void>
  /** How much of it there is to see before anybody scrolls. */
  hasInSight: (step: string) => Promise<'all' | 'some' | 'nothing'>
}

/** The first one that can be seen, scrolled to the middle. Null while there is none, or something lies on top of it. */
const FIND = `(step) => {
  const all = [...document.querySelectorAll('[data-step="' + step + '"]')]
  const element = all.find((one) => one.checkVisibility() && !one.disabled)
  if (!element) return null
  element.scrollIntoView({ block: 'center', behavior: 'instant' })
  const { left, top, width, height } = element.getBoundingClientRect()
  const [x, y] = [left + width / 2, top + height / 2]
  const above = document.elementFromPoint(x, y)
  return above && (element.contains(above) || above.contains(element)) ? { x, y } : null
}`
const IN_SIGHT = `(step) => {
  window.scrollTo(0, 0)
  const { top, bottom } = document.querySelector('[data-step="' + step + '"]').getBoundingClientRect()
  if (top >= 0 && bottom <= window.innerHeight) return 'all'
  return bottom <= 0 || top >= window.innerHeight ? 'nothing' : 'some'
}`
const READ = `(step) => {
  const named = document.querySelector('[data-step="' + step + '"]')
  const element = named.querySelector('input, textarea, a[href]') ?? named
  return element.value || element.href || element.textContent.trim()
}`

export async function holdsPhone(tab: Tab): Promise<Person> {
  const holds = async (width: number, height: number) => {
    await tab.ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true })
  }
  await holds(PHONE.width, PHONE.height)
  const on = (code: string, step: string) => tab.run(`(${code})(${JSON.stringify(step)})`)
  const find = async (step: string) => (await on(FIND, step)) as { x: number; y: number } | null
  const waitFor = (...steps: string[]) =>
    vi.waitFor(
      async () => {
        let place = null
        for (const step of steps) place ??= await find(step)
        if (!place)
          throw new Error(
            `Nothing to see for "${steps.join('" or "')}" at ${String(await tab.run('location.pathname'))}`,
          )
        return place
      },
      { timeout: PATIENCE_MS, interval: 100 },
    )

  const taps = async (step: string) => {
    const at = { ...(await waitFor(step)), button: 'left', clickCount: 1 }
    await tab.ask('Input.dispatchMouseEvent', { type: 'mousePressed', ...at })
    await tab.ask('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at })
  }
  return {
    // A page may take a secret out of its address at once, so where it is says nothing. The steps say when it is there.
    async open(url) {
      await tab.ask('Page.navigate', { url })
    },
    async sees(step) {
      await waitFor(step)
    },
    async seesOneOf(...steps) {
      await waitFor(...steps)
    },
    isThere: async (step) => (await find(step)) !== null,
    taps,
    async types(step, text) {
      await taps(step)
      await tab.ask('Input.insertText', { text })
    },
    async reads(step) {
      await waitFor(step)
      return String(await on(READ, step))
    },
    async says(step) {
      await waitFor(step)
      return String(await on(`(step) => document.querySelector('[data-step="' + step + '"]').innerText`, step))
    },
    holds,
    async needsLetters(pixels) {
      await tab.run(`document.documentElement.style.fontSize = '${String(pixels)}px'`)
    },
    hasInSight: async (step) => (await on(IN_SIGHT, step)) as 'all' | 'some' | 'nothing',
    async photo(file) {
      const { data } = await tab.ask('Page.captureScreenshot', { format: 'png' })
      await writeFile(file, Buffer.from(String(data), 'base64'))
    },
  }
}
