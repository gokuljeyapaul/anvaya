import { event, must, print } from './github.js'
import { takeAway } from './release.js'

const number = Number(event().pull_request.number)
// It may be open again by now, with new films.
const { state } = await must('GET', `/pulls/${String(number)}`)
print(state === 'closed' ? `${String(await takeAway(number))} files are gone.` : 'It is open again, so all stays.')
