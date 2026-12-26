import { event, print } from './github.js'
import { takeAway } from './release.js'

print(`${String(await takeAway(Number(event().pull_request.number)))} files are gone.`)
