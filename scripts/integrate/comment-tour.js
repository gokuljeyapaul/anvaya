import { PARTS } from './tour/parts.js'
/** @import { Design } from './untrusted.js' */

/** @param {string} id */
export const partCalled = (id) => PARTS.find((part) => part.id === id)

/**
 * What the tour showed, one line for whoever had the phone, and below it what is wrong or missing.
 *
 * @param {Design} design
 * @param {{ get: (name: string) => string | undefined }} pictures
 */
export function aboutTour({ id, tour, isCut }, pictures) {
  if (tour.length === 0) return isCut ? ['_The time was up before a tour of the other pages._'] : []
  const lines = tour.flatMap(({ id: part, steps }) => {
    const film = pictures.get(`${id}-${part}.mp4`)
    const title = partCalled(part)?.title ?? part
    const pages = new Set(steps.flatMap(({ page }) => (page ? [page] : []))).size
    return [
      `- 🧭 **${film ? `[${title}](${film})` : title}**: ${String(pages)} ${pages === 1 ? 'page' : 'pages'}`,
      ...steps.filter(({ trouble }) => trouble).map(({ says, trouble }) => `  - ⚠️ ${says}: ${trouble}`),
    ]
  })
  return [
    `**A tour of the pages that no story above gets to.** It opens what is there, and tries what everybody does at first by what is written on it.${isCut ? ' The time was up before all of them were shown.' : ''}`,
    lines.join('\n'),
  ]
}

/** What was taken from the pull request although main changed it too. @param {string[]} taken */
export function aboutTaken(taken) {
  if (taken.length === 0) return []
  const named = taken.slice(0, 5).map((path) => `\`${path}\``)
  const more = taken.length > 5 ? ` and ${String(taken.length - 5)} more` : ''
  return [
    `This branch and \`main\` both changed ${named.join(', ')}${more}. The film shows them as they are in this PR, on the newest backend. Before a merge, please bring \`main\` into this branch.`,
  ]
}
