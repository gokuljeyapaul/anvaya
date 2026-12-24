import type { AudioContentType } from '@anvaya/shared'

/** Best first. Android browsers record WebM, and iPhones record MP4. */
const FORMATS: readonly AudioContentType[] = ['audio/webm', 'audio/mp4', 'audio/ogg']

export interface Recording {
  audio: Blob
  contentType: AudioContentType
}

/** Asks for the microphone and starts. Call the returned function to stop. Throws if it is not allowed. */
export async function startRecording(): Promise<() => Promise<Recording>> {
  const contentType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format))
  if (!contentType) throw new Error('This browser records in no format we know')

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const recorder = new MediaRecorder(stream, { mimeType: contentType })
  const pieces: Blob[] = []
  recorder.ondataavailable = ({ data }) => pieces.push(data)
  recorder.start()

  return () =>
    new Promise((resolve) => {
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop()
        resolve({ audio: new Blob(pieces, { type: contentType }), contentType })
      }
      recorder.stop()
    })
}
