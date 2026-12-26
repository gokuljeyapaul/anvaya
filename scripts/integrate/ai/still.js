import { print, say, setting } from '../github.js'
import { askNow } from './now.js'

// Runs in each job that has the key, before the step that has it. Whoever starts only that job again is asked about too.
const may = await askNow(Number(setting('NUMBER')), setting('HEAD'))
say({ go: may.go ? 'yes' : 'no' })
print(may.go ? 'A model may be asked.' : `No model is asked. ${may.why}`)
