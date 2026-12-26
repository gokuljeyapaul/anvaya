import { existsSync, mkdirSync } from 'node:fs'
import { NotRecorded, recordedService } from '../../tests/support/recorded'

export type Recording = ReturnType<typeof recordedService>

/** One file of recorded answers. Without it, and unless it is being made now, nothing was ever asked. */
export function recordingIn(
  folder: URL,
  id: string,
  recording: boolean,
  { outside, reuse }: { outside?: typeof fetch; reuse?: boolean } = {},
): Recording {
  if (recording) mkdirSync(folder, { recursive: true })
  if (recording || existsSync(new URL(`${id}.json`, folder))) {
    return recordedService(id, { folder, recording, keepSound: false, outside, reuse })
  }
  const send = () => Promise.reject(new NotRecorded(id))
  return { send, recording: false, save: () => undefined }
}
