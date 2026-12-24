import { startRecording } from '../src/recording/microphone'
import { createPhoneDrafts } from '../src/recording/phone-drafts'

const KEY = 'try-recording'
const drafts = createPhoneDrafts()

function find<E extends HTMLElement>(id: string, kind: new () => E): E {
  const element = document.getElementById(id)
  if (!(element instanceof kind)) throw new Error(`The page has no #${id}`)
  return element
}

const start = find('start', HTMLButtonElement)
const stop = find('stop', HTMLButtonElement)
const remove = find('delete', HTMLButtonElement)
const player = find('player', HTMLAudioElement)
const status = find('status', HTMLElement)

let finish: Awaited<ReturnType<typeof startRecording>> | null = null

async function show(): Promise<void> {
  const draft = await drafts.load(KEY)
  start.disabled = finish !== null
  stop.disabled = finish === null
  remove.disabled = draft === null
  player.hidden = draft === null
  if (finish) status.textContent = 'Recording.'
  else if (draft) {
    player.src = URL.createObjectURL(draft.recording)
    status.textContent = `Kept on this device: ${draft.contentType}, ${String(draft.recording.size)} bytes. Reload to check it is still here.`
  } else status.textContent = 'Nothing recorded.'
}

/** Runs one step, then shows the result or what went wrong. */
function on(button: HTMLButtonElement, step: () => Promise<void>): void {
  button.addEventListener('click', () => {
    step()
      .then(show)
      .catch((error: unknown) => {
        status.textContent = String(error)
      })
  })
}

on(start, async () => {
  finish = await startRecording()
})
on(stop, async () => {
  if (!finish) return
  const { audio, contentType } = await finish()
  finish = null
  await drafts.save(KEY, { recording: audio, contentType, aiAllowed: false, uploadedAs: null })
})
on(remove, () => drafts.remove(KEY))

void show()
