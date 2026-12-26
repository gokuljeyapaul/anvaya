import './falls.js'
import { print, say, setting } from '../github.js'
import { askNow } from './now.js'
import { settings } from './settings.js'
import { paidSoFar } from './turns.js'

// Runs in each job that has the key, before the step that has it. Whoever starts only that job again is asked about too.
const may = await askNow(Number(setting('NUMBER')), setting('HEAD'))
say({ go: may.go ? 'yes' : 'no' })
// The step with the key has no right to ask GitHub. If nobody can count, it asks nobody who has to be paid.
if (may.go && settings.provider === 'tokenFactory') {
  const spent = await paidSoFar().then(
    ({ run, today }) => ({ run, today }),
    () => null,
  )
  say({ spent: JSON.stringify(spent) })
}
print(may.go ? 'A model may be asked.' : `No model is asked. ${may.why}`)
