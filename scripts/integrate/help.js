/* global document, getComputedStyle, NodeFilter */

/**
 * Runs inside the page, so it has everything it needs in itself. Whether somebody who isn't well is really shown help:
 * `lines` when all of these can be read and tapped, `words` when there are none to look for, and null when nothing is
 * there, it can't be read, or one is missing.
 *
 * @param {string[]} lines numbers, and addresses of pages without "https://"
 */
export function seesHelp(lines) {
  const SMALLEST_PX = 9
  const clearness = (/** @type {Element} */ element) => {
    let clear = 1
    for (let one = /** @type {Element | null} */ (element); one; one = one.parentElement) {
      clear *= Number(getComputedStyle(one).opacity)
    }
    // "rgb(1, 2, 3)" is there in full, and "rgba(1, 2, 3, 0)" not at all.
    const [, , , alpha = '1'] = getComputedStyle(element).color.match(/[\d.]+/g) ?? []
    return clear * Number(alpha)
  }
  /** Whether it can be read, and nothing else lies on it. */
  const isRead = (/** @type {Node} */ text) => {
    const around = text.parentElement
    if (!around?.checkVisibility({ visibilityProperty: true })) return false
    if (clearness(around) < 0.5 || parseFloat(getComputedStyle(around).fontSize) < SMALLEST_PX) return false
    around.scrollIntoView({ block: 'center', behavior: 'instant' })
    const range = document.createRange()
    range.selectNodeContents(text)
    const { x, y, width, height } = range.getBoundingClientRect()
    const onTop = width > 0 ? document.elementFromPoint(x + width / 2, y + height / 2) : null
    return onTop !== null && (around.contains(onTop) || onTop.contains(around))
  }

  let words = ''
  /** Where a tap goes. @type {string[]} */
  const opens = []
  for (const help of document.querySelectorAll('[data-step="check.help"]')) {
    const all = document.createTreeWalker(help, NodeFilter.SHOW_TEXT)
    while (all.nextNode()) {
      if (!isRead(all.currentNode)) continue
      words += `${all.currentNode.textContent ?? ''}\n`
      opens.push(all.currentNode.parentElement?.closest('a')?.href ?? '')
    }
  }
  if (!/\p{L}{3}/u.test(words)) return null
  if (lines.length === 0) return 'words'

  const isThere = (/** @type {string} */ line) => {
    if (/[a-z]/i.test(line)) {
      const page = new RegExp(`^https://(?:www\\.)?${line.replaceAll('.', '\\.')}/?$`, 'i')
      return opens.some((one) => page.test(one))
    }
    const digits = line.replaceAll(/\D/g, '')
    // However it is written: "555 0100", "555-0100", or in two parts.
    const written = new RegExp(`(?<!\\d)${digits.split('').join('[\\s().-]*')}(?!\\d)`)
    const isCalled = opens.some((one) => one.startsWith('tel:') && one.replaceAll(/\D/g, '') === digits)
    return digits !== '' && written.test(words) && isCalled
  }
  return lines.every(isThere) ? 'lines' : null
}
