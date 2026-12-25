import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { appaSends, browsersFor, listen, madeUpRecording, startsLocally, watchTerminal } from '../support/local'
import { ARJUN, arjunAsksAppa, must, storyIn } from '../support/people'
import { copyRepository, freePort, runsScripts } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'

const WEB_ORIGIN = 'http://localhost:4001'
const start = startsLocally()
const run = runsScripts()
const newFolder = temporaryFolders()

it('npm run dev:api keeps everything in a folder, even when it crashes', async () => {
  const folder = await newFolder()
  // Only the environment's choice of AI can start, and only this file knows the website.
  await copyRepository(folder, `AI=nobody\nWEB_ORIGIN=${WEB_ORIGIN}\n`)
  // The Worker has no database of its own, and asks the network when it starts.
  expect(await readFile(`${folder}/api/package.json`, 'utf8')).not.toContain('"dev": "wrangler')
  const DATA_FOLDER = `${folder}/kept`
  const url = `http://127.0.0.1:${String(await freePort())}`

  const script = run(folder, 'dev:api', { AI: 'rehearsal', DATA_FOLDER, PORT: new URL(url).port })
  await vi.waitFor(
    async () => {
      const health = await fetch(`${url}/health`).catch(() => null)
      expect(health?.status, script.output()).toBe(200)
    },
    { timeout: 20_000, interval: 100 },
  )
  const recording = madeUpRecording()
  const running = { browser: browsersFor(() => url, WEB_ORIGIN) }
  const asked = await arjunAsksAppa(running)
  await appaSends(running, asked.linkUrl, recording)
  // A recording is cleaned first. One that is interrupted there is begun again only after some minutes.
  const { id: turnId } = await storyIn(asked)
  await vi.waitFor(async () => must(await asked.arjun('play', { turnId })), { timeout: 20_000, interval: 100 })
  await script.crash()
  expect(existsSync(DATA_FOLDER)).toBe(true)

  // What the crashed server was using must not keep the next one out.
  watchTerminal()
  const next = await start({ DATA_FOLDER })
  const arjun = next.browser()
  must(await arjun('signIn', ARJUN))
  const { url: playing } = must(await arjun('play', { turnId }))
  expect(Buffer.from((await listen(playing)).bytes).equals(recording)).toBe(true)
}, 60_000)
