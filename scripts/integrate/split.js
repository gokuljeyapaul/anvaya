/** @typedef {{ path: string, mode?: string, type?: string, sha: string }} File as GitHub tells it in a tree */
/** @typedef {{ path: string, mode: string, type: 'blob', sha: string | null }} Change `sha` is null for a file that goes */

const BACKEND = /^(?:api|db|shared)\//
/** What decides how everything is built and checked, or what an AI is measured by. Nobody takes that over unseen. */
const BY_HAND =
  /^(?:\.|scripts\/|evals\/|[^/]*$)|(?:^|\/)(?:package(?:-lock)?\.json|\.[^/]+|wrangler\.[^/]+|[^/]+\.config\.[^/]+)$/
/** Only words, so they are nobody's secret way in. */
const WORDS = /\.md$/
/** But these words tell every coding model how to work here. */
const ORDERS = /(?:^|\/)(?:\.[^/]+\/.*|(?:AGENTS|CLAUDE|GEMINI|SKILL)[^/]*\.md)$/i
const FILE = '100644'
const PROGRAM = '100755'
/** Only these are repeated in a comment. A name can hold anything. */
const USUAL = /^[\w./-]{1,150}$/
const UNUSUAL = 'a file with an unusual name'
const MIGRATION = /^db\/migrations\/(\d+)_[^/]*\.sql$/

/** Only files: folders are there because of them. @param {File[]} tree */
const filesIn = (tree) => new Map(tree.filter(({ type }) => type !== 'tree').map((file) => [file.path, file]))
/** @param {File | undefined} one @param {File | undefined} other */
const isSame = (one, other) => one?.sha === other?.sha && one?.mode === other?.mode

/** @param {string} path */
const isByHand = (path) => ORDERS.test(path) || (BY_HAND.test(path) && !WORDS.test(path))
/** @param {Map<string, File>} now @param {Map<string, File>} was @param {string} path */
const isNewIn = (now, was, path) => now.has(path) && !isSame(now.get(path), was.get(path))

/**
 * What a pull request itself changes, by three trees: where it began, main now, and its own. An old branch lacks what
 * came to main since, and that is no change of its own. Nothing is read or run for this.
 *
 * @param {{ before: File[], main: File[], own: File[] }} trees
 */
export function split({ before, main, own }) {
  const [was, now, is] = [filesIn(before), filesIn(main), filesIn(own)]
  /** @type {{ backend: Change[], tests: string[], byHand: string[], clash: string[] }} */
  const found = { backend: [], tests: [], byHand: [], clash: [] }
  // Where main has put a file since, there is a folder of that name now.
  const moved = new Set([...now.keys()].filter((path) => isNewIn(now, was, path)).flatMap(foldersOf))
  for (const path of [...new Set([...was.keys(), ...is.keys()])].toSorted()) {
    const [old, mine, theirs] = [was.get(path), is.get(path), now.get(path)]
    if (isSame(old, mine) || isSame(mine, theirs)) continue
    const isFile = [FILE, PROGRAM].includes(mine?.mode ?? FILE)
    if (!USUAL.test(path)) found.byHand.push(UNUSUAL)
    else if (path.startsWith('tests/') && isFile) found.tests.push(path)
    else if (isByHand(path) || !isFile) found.byHand.push(path)
    else if (BACKEND.test(path)) {
      if (!isSame(old, theirs) || moved.has(path) || foldersOf(path).some((one) => isNewIn(now, was, one)))
        found.clash.push(path)
      else found.backend.push({ path, mode: mine?.mode ?? FILE, type: 'blob', sha: mine?.sha ?? null })
    }
  }
  return found
}

/** Each folder it is in, from the outside. @param {string} path */
const foldersOf = (path) => path.split('/').flatMap((_, i, all) => (i === 0 ? [] : [all.slice(0, i).join('/')]))
/** @param {string} path */
const isContract = (path) => path.startsWith('shared/src/contract/')
/** The names of the requests in a part of the contract. @param {string} text */
const requestsIn = (text) => [...text.matchAll(/^ {2}(\w{1,60}): \{\n {4}method:/gm)].map(([, name = '']) => name)

/** Whose text is worth reading. @param {string} path */
export const isRead = (path) => isContract(path) || path.startsWith('tests/journeys/')

/**
 * What is plain to see in the backend's part, without running it. `verify` checks far more.
 *
 * @param {ReturnType<typeof split> & { before: File[], main: File[], own: File[], texts: Record<string, string> }} all
 * `texts` holds what is in the contract's and the journeys' changed files, by their sha
 */
export function lookAt({ backend, clash, tests, main, own, texts }) {
  const [now, is] = [filesIn(main), filesIn(own)]
  const paths = [...backend.map(({ path }) => path), ...clash]
  const folders = new Set([...now.keys()].flatMap((path) => foldersOf(path).slice(0, 2)))
  const numbers = new Set([...now.keys()].map((path) => MIGRATION.exec(path)?.[1]))
  const textOf = (/** @type {string} */ path) => texts[is.get(path)?.sha ?? ''] ?? ''
  const journeys = tests.filter((path) => path.startsWith('tests/journeys/')).map(textOf)
  const before = paths.map((path) => texts[now.get(path)?.sha ?? ''] ?? '').join('\n')

  const known = new Set(requestsIn(before))
  const said = []
  for (const path of paths) {
    const number = MIGRATION.exec(path)?.[1]
    if (number && now.has(path)) {
      said.push(`\`${path}\` is in \`main\` already, and a migration is never changed afterwards`)
    } else if (number && numbers.has(number)) said.push(`The number of \`${path}\` is taken in \`main\``)
    const [top = '', inside = top] = foldersOf(path)
    if (folders.has(top) && !folders.has(inside)) {
      said.push(`\`${path}\` is in a folder that \`main\` doesn’t have`)
    }
    for (const name of requestsIn(isContract(path) ? textOf(path) : '')) {
      const isUsed = journeys.some((text) => text.includes(`'${name}'`))
      if (!known.has(name) && !isUsed)
        said.push(`No changed journey uses the new request \`${name}\`, or is refused it`)
    }
  }
  return said
}
