import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { print, say, setting } from '../github.js'
import { openRepository } from './git.js'
import { askForRemarks } from './remarks.js'
import { settings } from './settings.js'

// It has the key, so like ask.js it only reads, and runs nothing of the pull request.
const key = setting('OLLAMA_API_KEY').trim()
const [main, head] = [setting('MAIN'), setting('HEAD')]

async function remark() {
  if (key === '') return 'No key for Ollama is saved, so nobody reads the backend part.'
  const repository = openRepository(setting('GITHUB_WORKSPACE'))
  repository.fetch(main, head)
  const together = repository.together(main, head)
  if (together === null) return 'It can’t be put together with main as it is, so nobody reads it.'
  const diff = repository.patch(main, together, settings.remarks.folders)
  if (diff === '') return 'There is no backend part to read.'
  // The rules as they are on main: a change can't bring its own.
  const rules = settings.remarks.rules.flatMap(({ path, part }) => {
    if (!repository.list(main, [path]).some(({ isFile }) => isFile)) return []
    const text = repository.read(main, path)
    return [{ path, text: part ? (text.split(/^(?=## )/m).find((one) => one.startsWith(part)) ?? '') : text }]
  })
  const answer = await askForRemarks({ key, send: fetch, diff, rules })
  mkdirSync(join(setting('WORK'), 'remarks'), { recursive: true })
  writeFileSync(join(setting('WORK'), 'remarks', 'remarks.json'), JSON.stringify(answer))
  say({ remarks: 'yes' })
  return answer.remarks
    ? `${String(answer.remarks.length)} remarks about the backend part.`
    : 'The answer could not be used.'
}

print(await remark())
