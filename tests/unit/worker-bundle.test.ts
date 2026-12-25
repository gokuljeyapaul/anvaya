import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { expect, it } from 'vitest'

/** Everything a file ends up containing or asking for, however far away it is imported. */
async function everythingIn(
  file: string,
  notice: (what: string, who: string) => void = () => undefined,
): Promise<string[]> {
  const input = fileURLToPath(new URL(`../../${file}`, import.meta.url))
  const built = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'notice',
        enforce: 'pre',
        resolveId(what, who) {
          if (who !== undefined) notice(what, who)
          return null
        },
      },
    ],
    build: { ssr: input, write: false, minify: false },
    ssr: { noExternal: true, target: 'node' },
  })
  if (!('output' in built)) throw new Error('Expected one build')
  return built.output.flatMap((chunk) =>
    chunk.type === 'chunk' ? [...chunk.moduleIds, ...chunk.imports, ...chunk.dynamicImports] : [],
  )
}
const MACHINE = /^(?:node:)?(?:fs|net|tls|dns)(?:\/|$)/
/** The database library, which reaches Hyperdrive with them. */
const DATABASE_LIBRARY = /node_modules\/(?:pg|pg-[\w-]+|pgpass)\//

/** Whoever asks for the files or the network of a machine, wherever that is. */
async function askingForTheMachine(file: string): Promise<string[]> {
  const asking = new Set<string>()
  await everythingIn(file, (what, who) => {
    if (MACHINE.test(what)) asking.add(who)
  })
  return [...asking]
}

const ONLY_FOR_BUILDING = /pglite|node-server|api\/src\/(?:local\.ts|integrations\/local\/)/

it('the deployed Worker holds nothing meant only for the build machine', async () => {
  const inside = await everythingIn('api/src/index.ts')

  expect(inside.some((name) => name.includes('hono'))).toBe(true)
  expect(inside.filter((name) => ONLY_FOR_BUILDING.test(name))).toEqual([])
})

it('only the database library asks for files or the network of a machine', async () => {
  const asking = await askingForTheMachine('api/src/index.ts')
  expect(asking.some((who) => DATABASE_LIBRARY.test(who))).toBe(true)
  expect(asking.filter((who) => !DATABASE_LIBRARY.test(who))).toEqual([])
})

it('would notice if it did', async () => {
  const inside = await everythingIn('tests/support/migrate.ts')

  expect(inside.some((name) => name.includes('pglite'))).toBe(true)
  expect(inside.filter((name) => ONLY_FOR_BUILDING.test(name)).length).toBeGreaterThan(1)
  expect((await askingForTheMachine('api/src/local.ts')).some((who) => who.includes('/api/src/'))).toBe(true)
})
