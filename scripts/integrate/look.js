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
    for (const old of document.querySelectorAll('[data-integrate-it=here]')) old.removeAttribute('data-integrate-it')
    thing.setAttribute('data-integrate-it', 'here')
    let box = thing.getBoundingClientRect()
    // Half under a bar at the edge is not in sight either.
    const low = document.elementFromPoint(box.x + box.width / 2, box.bottom - Math.min(4, box.height / 2))
    const isUnder = low !== null && !thing.contains(low) && !low.contains(thing)
    if (box.top < 0 || box.bottom > innerHeight || isUnder) {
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

/** Shows softly what is meant, and stays with it when the page moves. It is beside the page, and nothing can tap it. */
export function showRing(/** @type {boolean} */ isRound) {
  const thing = document.querySelector('[data-integrate-it=here]')
  if (!thing) return
  const ring = document.createElement('div')
  ring.setAttribute('data-integrate-it', 'ring')
  ring.setAttribute('aria-hidden', 'true')
  Object.assign(ring.style, {
    ...{ position: 'fixed', boxSizing: 'border-box', border: '3px solid #c8643c', pointerEvents: 'none' },
    ...{ zIndex: '2147483647', opacity: '0', transition: 'opacity 300ms ease, transform 300ms ease' },
    ...{ transform: 'scale(1.04)', boxShadow: '0 0 0 6px rgb(200 100 60 / 18%)' },
  })
  const follow = () => {
    const { x, y, width, height } = thing.getBoundingClientRect()
    const place = { left: x - 6, top: y - 6, width: width + 12, height: height + 12 }
    for (const [name, value] of Object.entries(place)) ring.style.setProperty(name, `${value}px`)
    ring.style.borderRadius = isRound ? `${height / 2 + 6}px` : '22px'
    // What is gone needs no ring.
    if (!thing.isConnected) ring.remove()
    if (ring.isConnected) window.requestAnimationFrame(follow)
  }
  document.documentElement.append(ring)
  follow()
  window.requestAnimationFrame(() => Object.assign(ring.style, { opacity: '1', transform: 'none' }))
}

export function hideRing() {
  for (const ring of document.querySelectorAll('[data-integrate-it=ring]')) ring.remove()
}

/** What a designer marked as missing in the backend, where somebody can see it. */
export const findMarks = () =>
  [...document.querySelectorAll('[data-needs-backend]')]
    .filter((one) => one.getClientRects().length > 0)
    .map((one) => (one.getAttribute('data-needs-backend') ?? '').slice(0, 500))
    .slice(0, 50)
