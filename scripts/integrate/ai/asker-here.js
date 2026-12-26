import { setting } from '../github.js'
import { chooseAsker } from './asker.js'

/** With the keys and the numbers of this job. */
export function askerHere() {
  const spent = setting('SPENT')
  return chooseAsker({
    keys: { tokenFactory: setting('TOKEN_FACTORY_KEY'), ollama: setting('OLLAMA_API_KEY') },
    send: fetch,
    // The step before wrote it, in this same job.
    spent: spent === '' ? null : JSON.parse(spent),
  })
}
