import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Language } from '@anvaya/shared'
import type { LanguageFile } from '../../web/src/flows/words'

const pathOf = (folder: string, language: string) => join(folder, 'languages', `${language}.json`)

export const isThere = (folder: string, language: Language) => existsSync(pathOf(folder, language))

export function readFile(folder: string, language: Language): LanguageFile {
  if (isThere(folder, language)) return JSON.parse(readFileSync(pathOf(folder, language), 'utf8')) as LanguageFile
  return { language, byAi: { checked: null, sentences: {} }, byPeople: { checked: null, sentences: {} } }
}

export function save(folder: string, file: LanguageFile): void {
  mkdirSync(join(folder, 'languages'), { recursive: true })
  writeFileSync(pathOf(folder, file.language), `${JSON.stringify(file, null, 2)}\n`)
}
