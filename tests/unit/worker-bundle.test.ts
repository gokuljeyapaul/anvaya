import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { expect, it } from 'vitest'

/** Everything a file ends up containing or asking for, however far away it is imported. */
async function everythingIn(file: string): Promise<string[]> {
  const input = fileURLToPath(new URL(`../../${file}`, import.meta.url))
  const built = await build({
    configFile: false,
    logLevel: 'silent',
    build: { ssr: input, write: false, minify: false },
    ssr: { noExternal: true, target: 'node' },
  })
  if (!('output' in built)) throw new Error('Expected one build')
  return built.output.flatMap((chunk) =>
    chunk.type === 'chunk' ? [...chunk.moduleIds, ...chunk.imports, ...chunk.dynamicImports] : [],
  )
}
const ONLY_FOR_BUILDING = /pglite|(?:^|:)fs(?:\/promises)?$|api\/src\/local\.ts/

it('the deployed Worker holds nothing meant only for the build machine', async () => {
  const inside = await everythingIn('api/src/index.ts')

  expect(inside.some((name) => name.includes('hono'))).toBe(true)
  expect(inside.filter((name) => ONLY_FOR_BUILDING.test(name))).toEqual([])
})

it('would notice if it did', async () => {
  const inside = await everythingIn('tests/support/migrate.ts')

  expect(inside.some((name) => name.includes('pglite'))).toBe(true)
  expect(inside.filter((name) => ONLY_FOR_BUILDING.test(name)).length).toBeGreaterThan(1)
})
