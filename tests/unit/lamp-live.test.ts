import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { build } from 'vite'
import type { Rolldown } from 'vite'
import { beforeAll, describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../..')
const LAMP = join(ROOT, 'web-lamp')
const settings = join(ROOT, 'api/wrangler.jsonc')
const { vars } = ts.parseConfigFileTextToJson(settings, readFileSync(settings, 'utf8')).config as {
  vars: { WEB_ORIGIN: string }
}

let files: Rolldown.RolldownOutput['output']
const textOf = (ending: string) =>
  files
    .filter(({ fileName }) => fileName.endsWith(ending))
    .map((file) => (file.type === 'chunk' ? file.code : String(file.source)))
    .join('\n')

beforeAll(async () => {
  const configFile = join(LAMP, 'vite.config.ts')
  const built = await build({ root: LAMP, configFile, logLevel: 'error', build: { write: false } })
  files = (built as Rolldown.RolldownOutput).output
}, 60_000)

describe('web-lamp, as it goes online', () => {
  it('has an icon, words and a picture for a link, each in a file of its own', () => {
    const page = textOf('.html')
    const icons = [...page.matchAll(/rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/gu)].map(([, file]) => file)
    const picture = /property="og:image" content="([^"]+)"/u.exec(page)?.[1] ?? ''
    expect(icons).toHaveLength(2)
    expect(picture.startsWith(`${vars.WEB_ORIGIN}/`)).toBe(true)
    for (const file of [...icons, new URL(picture).pathname])
      expect(existsSync(join(LAMP, 'public', file ?? ''))).toBe(true)
    expect(page).toMatch(/<title>\S/u)
    expect(page).toMatch(/name="description" content="\S/u)
  })

  it('holds nothing that the live page may not show or run', () => {
    const page = textOf('.html')
    expect(page).not.toMatch(/<style|<script(?![^>]*\bsrc=)|\sstyle=|\son\w+=/u)
    expect(page + textOf('.css')).not.toMatch(/data:[a-z]+\//u)
    expect(textOf('.css')).not.toMatch(/url\(["']?https?:/u)
  })

  it('knows no address of this machine', () => {
    expect(textOf('.html') + textOf('.css') + textOf('.js')).not.toMatch(/localhost|127\.0\.0\.1/u)
  })
})
