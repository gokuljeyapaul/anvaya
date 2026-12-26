/* global document, getComputedStyle, innerHeight, window */

// These run inside the page, so each has everything it needs in itself.

/**
 * Where the first of these steps is that can be used now, or null. `named` prefers the one that says so.
 *
 * @param {string[]} names
 * @param {string} [named]
 */
export function findStep(names, named) {
  const TYPED = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea'
  for (const name of names) {
    const all = [...document.querySelectorAll('[data-step]')].filter((one) => {
      const { width, height } = one.getBoundingClientRect()
      const { visibility } = getComputedStyle(one)
      const isOff = one.matches(':disabled, [aria-disabled=true]')
      return one.getAttribute('data-step') === name && width > 0 && height > 0 && visibility !== 'hidden' && !isOff
    })
    const step = all.find((one) => named && one.textContent?.includes(named)) ?? all[0]
    if (!step) continue
    const field = step.matches(TYPED) ? step : step.querySelector(TYPED)
    const thing = field ?? step
    let box = thing.getBoundingClientRect()
    if (box.top < 0 || box.bottom > innerHeight) {
      thing.scrollIntoView({ block: 'center', behavior: 'instant' })
      box = thing.getBoundingClientRect()
    }
    const says = [step.getAttribute('href'), /** @type {any} */ (thing).value, step.textContent].join(' ')
    const { x, y, width, height } = box
    const { borderRadius } = getComputedStyle(thing)
    const isRound = borderRadius === '50%' || parseFloat(borderRadius) >= height / 2
    return { name, x, y, width, height, isRound, isField: field !== null, says }
  }
  return null
}

/** Shows softly what is meant. It is beside the page, and nothing can tap it. */
export function showRing(/** @type {any} */ { x, y, width, height, isRound }) {
  const ring = document.createElement('div')
  ring.setAttribute('data-integrate-it', '')
  ring.setAttribute('aria-hidden', 'true')
  const radius = isRound ? `${height / 2 + 6}px` : '22px'
  Object.assign(ring.style, {
    ...{
      position: 'fixed',
      left: `${x - 6}px`,
      top: `${y - 6}px`,
      width: `${width + 12}px`,
      height: `${height + 12}px`,
    },
    ...{ boxSizing: 'border-box', border: '3px solid #c8643c', borderRadius: radius, pointerEvents: 'none' },
    ...{ zIndex: '2147483647', opacity: '0', transition: 'opacity 300ms ease, transform 300ms ease' },
    ...{ transform: 'scale(1.04)', boxShadow: '0 0 0 6px rgb(200 100 60 / 18%)' },
  })
  document.documentElement.append(ring)
  window.requestAnimationFrame(() => Object.assign(ring.style, { opacity: '1', transform: 'none' }))
}

export function hideRing() {
  for (const ring of document.querySelectorAll('[data-integrate-it]')) ring.remove()
}

/** What a designer marked as missing in the backend, where somebody can see it. */
export const findMarks = () =>
  [...document.querySelectorAll('[data-needs-backend]')]
    .filter((one) => one.getClientRects().length > 0)
    .map((one) => (one.getAttribute('data-needs-backend') ?? '').slice(0, 500))
    .slice(0, 50)
