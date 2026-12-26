import { describe, expect, it } from 'vitest'
import { problemsWith } from '../../scripts/integrate/ai/rules'
import { settings } from '../../scripts/integrate/ai/settings'

const FOLDERS = ['web-grey/src/']
const ASK = 'web-grey/src/screens/Ask.tsx'
const BARE = `import '../look.css'
export const Ask = () => (
  <button className="big round" data-step="ask.send">Send</button>
)
`
const before = { [ASK]: BARE }
const check = (after: Record<string, string>, more: object = {}) =>
  problemsWith({ before, after, folders: FOLDERS, others: [], ...more }).join('\n')
const withLine = (line: string) => check({ [ASK]: `${line}\n${BARE}` })

describe('where the model may write', () => {
  it.each([ASK, 'web-grey/src/screens/new/Sent.tsx', 'web-grey/src/helpers.ts'])('in %s', (path) => {
    expect(check({ [path]: path === ASK ? BARE : 'export const a = 1\n' })).toBe('')
  })

  it.each([
    'api/src/index.ts',
    'web/src/api/client.ts',
    'web/src/flows/ask.ts',
    'web/src/screens/ask/Ask.tsx',
    'web-grey/package.json',
    'web-grey/vite.config.ts',
    'web-grey/srcs/a.ts',
    'web-grey/src',
    'web-grey/src/',
    '/web-grey/src/a.ts',
    'web-grey/src/../../api/src/index.ts',
    'web-grey/src/../src/a.ts',
    'web-grey/src/./a.ts',
    'web-grey/src//a.ts',
    'web-grey\\src\\a.ts',
    'web-grey/src/a.ts\0.tsx',
    'web-grey/src/%2e%2e/a.ts',
    'web-grey/src/．．/a.ts',
    'web-grey/src/.env.ts',
    'web-grey/src/.git/a.ts',
    'web-grey/src/node_modules/react/index.ts',
    'web-grey/src/a.test.ts',
    'web-grey/src/vite.config.ts',
    'web-grey/src/react.d.ts',
    'web-grey/src/look.css',
    'web-grey/src/run.js',
    'web-grey/src/index.html',
    '~/a.ts',
    '',
  ])('and never in %s', (path) => {
    expect(check({ [path]: 'export const a = 1\n' })).toContain('may not write')
  })

  it('never through a link, or over anything that is no ordinary file', () => {
    const others = ['web-grey/src/away', 'web-grey/src/link.ts']
    expect(check({ 'web-grey/src/away/a.ts': '' }, { others })).toContain('may not write')
    expect(check({ 'web-grey/src/link.ts': '' }, { others })).toContain('may not write')
    expect(check({ 'web-grey/src/away2/a.ts': '' }, { others })).toBe('')
    expect(check({ [`${ASK}/a.ts`]: '' })).toContain('may not write')
  })
})

describe('how much', () => {
  const { fileLetters, files, allLetters } = settings.size
  it('one file, all of them, and how many', () => {
    expect(check({ 'web-grey/src/a.ts': 'x'.repeat(fileLetters + 1) })).toContain('too long')
    const many = (count: number, letters: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, i) => [`web-grey/src/a${String(i)}.ts`, 'x'.repeat(letters)]),
      )
    expect(check(many(files + 1, 1))).toContain('too many files')
    expect(check(many(files, 1))).toBe('')
    expect(check(many(files, Math.ceil(allLetters / files) + 1))).toContain('too much')
  })
})

describe('what may not be in it', () => {
  it.each([
    "void fetch('/api/v1/me')",
    'const get = window.fetch',
    'new XMLHttpRequest()',
    "new WebSocket('/x')",
    "new EventSource('/x')",
    "navigator.sendBeacon('/x')",
    "const a = 'https://example.com'",
    "const a = 'http://example.com'",
    "const a = 'wss://example.com'",
    "const a = '//example.com/x.png'",
    "location.href = 'javascript:x'",
    '<b dangerouslySetInnerHTML={{ __html: x }} />',
    'node.innerHTML = x',
    'node.insertAdjacentHTML(x)',
    'eval(x)',
    'new Function(x)()',
    "setTimeout('x', 1)",
    'const key = process.env.OLLAMA_API_KEY',
    'const key = import.meta.env.KEY',
    "globalThis['fet' + 'ch'](x)",
    'window[name](x)',
    "const a = await import('./b')",
    "const a = require('fs')",
    "import { readFile } from 'node:fs/promises'",
    "import x from 'lodash'",
    "import x from '../../../api/src/index'",
    "import x from '../../../web/src/api/../../../db/x'",
    "import x from '../../../scripts/x'",
    "export * from '../../package.json'",
    '// eslint-disable-next-line',
    '// @ts-ignore',
    '// @ts-expect-error',
    '// @ts-nocheck',
    '/* @jsxImportSource evil */',
    "localStorage.setItem('a', 'b')",
    'document.cookie',
    '<iframe srcDoc="x" />',
    "document.createElement('script')",
    "const a = '\\u0066etch'",
    "createClient({ baseUrl: 'other' })",
  ])('%s', (line) => {
    expect(withLine(line)).not.toBe('')
  })

  it.each([
    "import { useState } from 'react'",
    "import { useAsk } from '../../../web/src/flows'",
    "import type { AskState } from '../../../web/src/flows/ask'",
    "import { createClient } from '../../../web/src/api/client'",
    "import type { PersonId } from '@anvaya/shared'",
    "import { Page } from '../Page'",
    "import {\n  a,\n  b,\n} from './many'",
    "const call = createClient({ baseUrl: '/api' })",
    '// Fetching is what the flow does.',
    "const said = 'in the process of sending'",
    'const first = rows[0]',
  ])('but this is fine: %s', (line) => {
    expect(withLine(line)).toBe('')
  })

  it('says which file and line, so the model can mend it', () => {
    expect(withLine("void fetch('/x')")).toContain(`${ASK}:1`)
  })

  it('leaves alone what the designer had there already', () => {
    const drawn = `<svg xmlns="http://www.w3.org/2000/svg" />\n${BARE}`
    const after = (text: string) =>
      problemsWith({ before: { [ASK]: drawn }, after: { [ASK]: text }, folders: FOLDERS, others: [] })
    expect(after(`${drawn}// more\n`)).toEqual([])
    expect(after(drawn.replace('w3.org', 'example.com')).join()).toContain('address')
  })
})

describe('the design stays the designer’s', () => {
  it('keeps every step and every class, wherever they move to', () => {
    expect(check({ [ASK]: BARE.replace('data-step="ask.send"', '') })).toContain('ask.send')
    expect(check({ [ASK]: BARE.replace('big round', 'big') })).toContain('round')
    expect(check({ [ASK]: BARE.replace('big round', 'big surround') })).toContain('round')
    expect(check({ [ASK]: "export { Ask } from './Moved'\n", 'web-grey/src/screens/Moved.tsx': BARE })).toBe('')
  })

  it('may show them only at times', () => {
    const live = BARE.replace('"big round"', "{isOn ? 'big round' : 'big'}").replace(
      '"ask.send"',
      "{isOn ? 'ask.send' : 'x'}",
    )
    expect(check({ [ASK]: live })).toBe('')
  })
})
