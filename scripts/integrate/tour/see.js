/* global document, getComputedStyle, innerHeight, innerWidth, location, performance, requestAnimationFrame */

// These run inside the page, so each has everything it needs in itself.

/**
 * What somebody sees at this moment.
 *
 * @typedef {{ path: string, title: string, text: string, more: number, alert: string, links: string[], isEmpty: boolean, controls: number, asksWho: boolean, fields: number }} Seen
 * @returns {Seen}
 */
export function seePage() {
  const isSeen = (/** @type {Element} */ one) => {
    const { width, height } = one.getBoundingClientRect()
    return width > 1 && height > 1 && getComputedStyle(one).visibility !== 'hidden'
  }
  const textOf = (/** @type {Element | undefined} */ one) =>
    /** @type {HTMLElement | undefined} */ (one)?.innerText?.replaceAll(/\s+/g, ' ').trim() ?? ''
  const all = (/** @type {string} */ what) => [...document.querySelectorAll(what)].filter(isSeen)
  const text = textOf(document.body)
  const around = all('header, nav, footer').map(textOf).join(' ')
  const heading = ['h1', 'h2, [role=heading]', 'h3'].flatMap((what) => all(what).map(textOf)).find((one) => one !== '')
  const title = heading ?? (text === '' ? '' : document.title)
  const links = /** @type {HTMLAnchorElement[]} */ (all('a[href]'))
    .filter(({ origin }) => origin === location.origin)
    .map(({ pathname }) => pathname)
  const isAround = (/** @type {Element} */ one) => one.closest('header, nav, footer') !== null
  const isBack = (/** @type {Element} */ one) => /^(?:back|home|‹|←)?$/i.test(textOf(one))
  return {
    path: location.pathname,
    title: title.slice(0, 80),
    text: text.slice(0, 5000),
    more: Math.max(0, text.length - title.length - around.length),
    alert: all('[role=alert]').map(textOf).join(' ').slice(0, 200),
    links: [...new Set(links)].slice(0, 100),
    isEmpty: text === '' && all('img, svg, canvas, video').length === 0,
    controls: all('button, a[href], input, select, textarea, [role=button]').filter(
      (one) => !isBack(one) && !isAround(one),
    ).length,
    asksWho: all('input[type=password], input[type=email]').length > 0 || /passkey/i.test(text),
    fields: all('input, textarea').length,
  }
}

/** Down to the end, slowly enough to read along, and up again. Gives back whether there was more. @param {number} pace */
export async function scrollCalmly(pace) {
  const canMove = [document.scrollingElement, ...document.querySelectorAll('main, div, section, ul')].filter(
    (one) =>
      one !== null &&
      one.clientHeight > innerHeight / 2 &&
      one.scrollHeight - one.clientHeight > 40 &&
      (one === document.scrollingElement || /auto|scroll/.test(getComputedStyle(one).overflowY)),
  )
  const thing = canMove[0]
  if (!thing) return false
  const end = thing.scrollHeight - thing.clientHeight
  const move = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ ms) =>
    new Promise((done) => {
      const begun = performance.now()
      const go = () => {
        const part = ms <= 0 ? 1 : Math.min(1, (performance.now() - begun) / ms)
        const calm = part < 0.5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2
        thing.scrollTo({ top: from + (to - from) * calm, behavior: 'instant' })
        if (part < 1) requestAnimationFrame(go)
        else done(undefined)
      }
      go()
    })
  const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms * pace))
  await move(0, end, Math.min(4500, 700 + end * 2.2) * pace)
  await wait(900)
  await move(end, 0, Math.min(1200, 400 + end) * pace)
  await wait(300)
  return true
}

/**
 * What can be tapped, and has one of these names, or null. The first name counts most. It is marked for the ring, like
 * the things that have a step.
 *
 * @param {string[]} names regular expressions
 * @param {string[]} not names that were tried already
 * @param {string} never another regular expression, for what nobody may tap
 */
export function findNamed(names, not, never) {
  const THINGS = 'button, a[href], [role=button], input[type=submit], input[type=button]'
  const nameOf = (/** @type {any} */ one) =>
    String(one.getAttribute('aria-label') || one.innerText || one.value || '')
      .replaceAll(/\s+/g, ' ')
      .trim()
  const all = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(THINGS)]).filter((one) => {
    const { width, height } = one.getBoundingClientRect()
    return (
      width > 0 &&
      height > 0 &&
      !one.matches(':disabled, [aria-disabled=true]') &&
      nameOf(one) !== '' &&
      !new RegExp(never, 'i').test(nameOf(one))
    )
  })
  const thing = names
    .map((name) => all.find((one) => new RegExp(name, 'i').test(nameOf(one)) && !not.includes(nameOf(one))))
    .find((one) => one !== undefined)
  if (!thing) return null
  return { name: nameOf(thing).slice(0, 80), ...bringOut(thing) }

  function bringOut(/** @type {HTMLElement} */ one) {
    for (const old of document.querySelectorAll('[data-integrate-it=here]')) old.removeAttribute('data-integrate-it')
    one.setAttribute('data-integrate-it', 'here')
    let box = one.getBoundingClientRect()
    const low = document.elementFromPoint(box.x + box.width / 2, box.bottom - Math.min(4, box.height / 2))
    const isUnder = low !== null && !one.contains(low) && !low.contains(one)
    if (box.top < 0 || box.bottom > innerHeight || box.right > innerWidth || isUnder) {
      one.scrollIntoView({ block: 'center', behavior: 'instant' })
      box = one.getBoundingClientRect()
    }
    const { x, y, width, height } = box
    return { x, y, width, height, isRound: parseFloat(getComputedStyle(one).borderRadius) >= height / 2 }
  }
}

/**
 * The next field that is empty and that we know something for, or null. Fields that may stay empty do.
 *
 * @param {{ of: string, words: string }[]} known `of` is a regular expression for what the field is called
 */
export function findField(known) {
  const TYPES = 'input:not([type]), input[type=text], input[type=email], input[type=password], textarea'
  const labelOf = (/** @type {any} */ one) =>
    [one.type, one.autocomplete, ...[...(one.labels ?? [])].map(({ innerText }) => innerText)]
      .concat(one.getAttribute('aria-label') ?? '', one.placeholder, one.name, one.id)
      .join(' ')
  for (const old of document.querySelectorAll('[data-integrate-it=here]')) old.removeAttribute('data-integrate-it')
  for (const one of /** @type {HTMLInputElement[]} */ ([...document.querySelectorAll(TYPES)])) {
    const { width, height } = one.getBoundingClientRect()
    const label = labelOf(one)
    if (width === 0 || height === 0 || one.value !== '' || one.disabled || /optional/i.test(label)) continue
    const words = known.find(({ of }) => new RegExp(of, 'i').test(label))?.words
    if (words === undefined) continue
    one.setAttribute('data-integrate-it', 'here')
    one.scrollIntoView({ block: 'center', behavior: 'instant' })
    const box = one.getBoundingClientRect()
    return { words, x: box.x, y: box.y, width: box.width, height: box.height, isRound: false }
  }
  return null
}
