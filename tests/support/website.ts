import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { FLOWS } from '../../scripts/integrate/flows.js'

const HEAD = '<meta charset="utf-8" /><title>Anvaya</title><link rel="icon" href="/icon.svg" />'
export const STEPS = FLOWS.flatMap(({ steps }) => steps.filter(({ optional }) => !optional).map(({ name }) => name))

/** A made-up design that Vite can build. It says every step that a real one must have, unless a test leaves some out. */
export async function writeDesign(folder: string, { steps = STEPS, head = HEAD, icon = true } = {}): Promise<void> {
  await mkdir(join(folder, 'public'), { recursive: true })
  const body = '<div id="root"></div><script type="module" src="/main.js"></script>'
  await writeFile(join(folder, 'index.html'), `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body>`)
  // One by one, because a list is packed into one text.
  const code = steps.map((name) => `document.body.append(${JSON.stringify(name)})`)
  await writeFile(join(folder, 'main.js'), code.join('\n'))
  await writeFile(join(folder, 'vite.config.ts'), 'export default {}\n')
  if (icon) await writeFile(join(folder, 'public/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" />')
}
