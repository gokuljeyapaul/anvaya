import { readdir, readFile } from 'node:fs/promises'

const folder = new URL('../tests/behaviour/', import.meta.url)
let done = 0
let total = 0

for (const file of (await readdir(folder)).toSorted()) {
  const source = await readFile(new URL(file, folder), 'utf8')
  const checks = [...source.matchAll(/\bit(\.todo)?\(\s*['"`](\d+\.\d+ [^'"`\n]+)/g)]
  for (const [, todo, name] of checks) {
    total += 1
    if (!todo) done += 1
    process.stdout.write(`${todo ? '[ ]' : '[x]'} ${name}\n`)
  }
}
process.stdout.write(`\n${done} of ${total} spec checks have a real test\n`)
