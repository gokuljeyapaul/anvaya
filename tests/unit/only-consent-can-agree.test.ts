import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const TRIAL = `${ROOT}api/src/trial.ts`
const START = `
import { voiceConsent } from './core/consent'
import type { AiPorts, DatabasePort } from './integrations/ports'
declare const ai: AiPorts
declare const db: DatabasePort
type PersonId = Parameters<typeof voiceConsent>[1]
declare const paati: PersonId
type Asked = Parameters<AiPorts['cloneVoice']['readAloud']>[0]
type Proof = Asked['consent']
const rest = { sample: new ArrayBuffer(1), text: 'x', language: 'ta-IN' } as const
export async function trial() {
  const yes = await voiceConsent(db, paati)
`

/** What TypeScript says about code that only this test sees. */
function complaints(line: string): string[] {
  const { config } = ts.readConfigFile(`${ROOT}tsconfig.json`, (path) => ts.sys.readFile(path)) as { config: object }
  const { options } = ts.parseJsonConfigFileContent({ ...config, include: [], files: [] }, ts.sys, ROOT)
  const host = ts.createCompilerHost(options)
  const real = ts.createCompilerHost(options)
  host.fileExists = (path) => path === TRIAL || real.fileExists(path)
  host.getSourceFile = (path, ...more) =>
    path === TRIAL
      ? ts.createSourceFile(path, `${START}${line}\n}\n`, ts.ScriptTarget.ES2023, true)
      : (known.get(path) ?? remember(path, real.getSourceFile(path, ...more)))
  const program = ts.createProgram([TRIAL], { ...options, types: [] }, host)
  return ts
    .getPreEmitDiagnostics(program, program.getSourceFile(TRIAL))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '))
}

/** Reading the libraries once is enough. */
const known = new Map<string, ts.SourceFile>()
function remember(path: string, file: ts.SourceFile | undefined) {
  if (file) known.set(path, file)
  return file
}

const SLOW = 40_000

describe('a voice is never copied without a yes, as far as TypeScript can tell', () => {
  it(
    'accepts the proof that core/consent gives',
    () => {
      expect(complaints('  if (yes) await ai.cloneVoice.readAloud({ ...rest, consent: yes })')).toEqual([])
    },
    SLOW,
  )

  it.each([
    ['no consent at all', 'await ai.cloneVoice.readAloud(rest)'],
    ['an answer that may be a no', 'await ai.cloneVoice.readAloud({ ...rest, consent: yes })'],
    ['true', 'await ai.cloneVoice.readAloud({ ...rest, consent: true })'],
    ['an object made on the spot', 'await ai.cloneVoice.readAloud({ ...rest, consent: {} })'],
    ['a likely shape', 'await ai.cloneVoice.readAloud({ ...rest, consent: { personId: paati, granted: true } })'],
    ['a new one', 'const made: Proof = { personId: paati }; return made'],
  ])(
    'refuses %s',
    (_what, line) => {
      // Without this, any unrelated mistake would look like a refusal.
      expect(complaints('  void ai.cloneVoice.readAloud')).toEqual([])
      expect(complaints(`  ${line}`)).not.toEqual([])
    },
    SLOW,
  )
})
