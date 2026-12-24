import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { specChecks } from '../support/spec'

const behaviour = new URL('../behaviour/', import.meta.url)

describe('spec coverage', () => {
  it('reads check numbers from the spec', () => {
    expect(specChecks('- **1.1** First.\n- **10.2** Last.\nSee **bold** and 3.3.')).toEqual(['1.1', '10.2'])
  })

  it('every check in SPEC.md has exactly one behaviour test, and no test is unspecified', async () => {
    const spec = specChecks(await readFile(new URL('../../SPEC.md', import.meta.url), 'utf8'))
    const files = (await readdir(behaviour)).filter((name) => name.endsWith('.test.ts'))
    const sources = await Promise.all(files.map((name) => readFile(new URL(name, behaviour), 'utf8')))
    const tested = sources.flatMap((source) =>
      [...source.matchAll(/\bit(?:\.todo)?\(\s*['"`](\d+\.\d+) /g)].map((match) => match[1]),
    )

    expect(spec.length).toBeGreaterThan(0)
    expect(tested.toSorted()).toEqual(spec.toSorted())
  })
})
