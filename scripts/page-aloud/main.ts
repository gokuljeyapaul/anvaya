import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient } from '../../api/src/integrations/sarvam/client'
import { createVoice } from '../../api/src/integrations/sarvam/voice'
import { nameOf } from '../../web/src/flows/page-aloud'
import type { AllPageWords } from '../../web/src/flows/page-aloud'
import { charactersIn, fingerprint, languagesIn, missingFrom, paiseFor, piecesIn } from './plan'
import type { Piece, Recordings } from './plan'

export interface Needs {
  /** Has words.json and recordings.json, and gets the recordings. */
  folder: string
  settings: Partial<Record<string, string>>
  say: (line: string) => void
  /** Null when nobody sits there to answer. */
  ask: ((question: string) => Promise<string>) | null
  send: typeof fetch
}

const priceOf = (pieces: Piece[]) =>
  `${String(charactersIn(pieces))} characters, ₹${(paiseFor(pieces) / 100).toFixed(3)}`

/** Makes the recordings that are missing. It costs money, so only a person runs it, and only after a typed yes. */
export async function recordPage(needs: Needs): Promise<number> {
  const { folder, say } = needs
  const words = read(folder, 'words.json') as AllPageWords
  const recordings = read(folder, 'recordings.json') as Recordings
  for (const language of languagesIn(words)) {
    const whole = priceOf(piecesIn(words, language))
    say(`${language}: ${whole}${words[language]?.checked ? '' : '. Nobody has checked it, so it is left out'}.`)
  }
  const pieces = missingFrom(words, recordings, readdirSync(folder))
  if (pieces.length === 0) {
    say('There is nothing to record.')
    return 0
  }
  for (const { language, part, text } of pieces) say(`${nameOf(language, part)}: ${text}`)
  const apiKey = await keyAfterYes(needs, pieces)
  return apiKey && (await recordAll(needs, apiKey, pieces, recordings)) ? 0 : 1
}

async function keyAfterYes({ settings, say, ask }: Needs, pieces: Piece[]): Promise<string | null> {
  const apiKey = settings.SARVAM_API_KEY
  if (settings.CI || !ask || !apiKey) {
    say(apiKey ? 'Only a person makes these, at their own computer.' : 'SARVAM_API_KEY is missing.')
    return null
  }
  const reply = await ask(`Sarvam reads ${String(pieces.length)} parts: ${priceOf(pieces)}. Type "yes" to pay for it: `)
  if (reply.trim() === 'yes') return apiKey
  say('Nothing was asked, and nothing paid.')
  return null
}

/** Stops at the first trouble. Each one is kept as it comes, so it is never paid for twice. */
async function recordAll({ folder, say, send }: Needs, apiKey: string, pieces: Piece[], recordings: Recordings) {
  const voice = createVoice(createClient({ apiKey, send }))
  for (const { language, part, text } of pieces) {
    const name = nameOf(language, part)
    try {
      const { audio } = await voice.readAloud({ text, language })
      writeFileSync(join(folder, name), new Uint8Array(audio))
    } catch (error) {
      say(`${name} didn't work: ${String(error)}. It may have been paid for. What came before it is kept.`)
      return false
    }
    recordings[language] = { ...recordings[language], [part]: fingerprint(text) }
    writeFileSync(join(folder, 'recordings.json'), `${JSON.stringify(recordings, null, 2)}\n`)
    say(`${name} is there.`)
  }
  say('Listen to all of them before you commit them.')
  return true
}

const read = (folder: string, name: string): unknown => JSON.parse(readFileSync(join(folder, name), 'utf8'))
