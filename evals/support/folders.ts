import { pathToFileURL } from 'node:url'

/** Everything the evals keep. A rehearsal keeps its own somewhere else. */
export function kept(folder: 'recorded' | '.asked' | '.runs'): URL {
  const { EVALS_FOLDER: elsewhere } = process.env
  return new URL(`${folder}/`, elsewhere ? pathToFileURL(`${elsewhere}/`) : new URL('../', import.meta.url))
}
