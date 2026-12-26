import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { inPage, openBrowser } from '../../scripts/integrate/browser.js'
import { seesHelp } from '../../scripts/integrate/help.js'
import { VOICES } from '../support/made/voices'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let browser: Awaited<ReturnType<typeof openBrowser>>
beforeAll(async () => {
  const voice = join(await newFolder(), 'voice.wav')
  await writeFile(voice, VOICES['audio/wav']?.() ?? '')
  browser = await openBrowser(voice)
}, 60_000)
afterAll(() => browser.close())

const help = (inside: string, look = '') => `<p data-step="check.help" style="${look}">${inside}</p>`
const KIND = 'Please talk to somebody you trust today'
const ONE = '555 0100'
const TWO = '555 0199'
const call = (number: string, to = number) => `<a href="tel:${to.replace(/\D/g, '')}">${number}</a>`
const over = '<div style="position:fixed;inset:0;background:white">Sent</div>'

// The numbers are made up. The real ones come from the contract, once the owners have said which.
it.each<[string, string, string[], string | null]>([
  ['words that can be read', help(KIND), [], 'words'],
  ['words further down', `<div style="height:3000px"></div>${help(KIND)}`, [], 'words'],
  ['nothing', '<p>Sent</p>', [], null],
  ['nothing in it', help('', 'height:40px'), [], null],
  ['only a symbol', help('♥'), [], null],
  ['hidden', help(KIND, 'visibility:hidden'), [], null],
  ['nearly seen through', `<div style="opacity:.05">${help(KIND)}</div>`, [], null],
  ['tiny', help(KIND, 'font-size:2px'), [], null],
  ['in no colour', help(KIND, 'color:transparent'), [], null],
  ['covered', help(KIND) + over, [], null],
  ['words without the number', help(KIND), [ONE], null],
  ['one of two', help(call('555-0100')), [ONE, TWO], null],
  ['a number that isn’t seen', help(`Call us<span hidden>${call('5550100')}</span>`), [ONE], null],
  ['a number that nobody can tap', help('Call 5550100'), [ONE], null],
  ['a number that calls somebody else', help(call('5550100', '5550199')), [ONE], null],
  ['a longer number around it', help(call('1555 01002')), [ONE], null],
  ['every number', help(`Call ${call('555-0100')} or ${call('5550199')}`), [ONE, TWO], 'lines'],
  ['every number, each in its own place', help(`Call ${call('5550100')}`) + help(call('5550199')), [ONE, TWO], 'lines'],
  ['a page', help('<a href="https://help.example/">help.example</a>'), ['help.example'], 'lines'],
  ['a page with other words on it', help('<a href="https://help.example">Find help</a>'), ['help.example'], 'lines'],
  ['a page that nobody can tap', help('Look at help.example'), ['help.example'], null],
  ['another page', help('<a href="https://evil.example/">help.example</a>'), ['help.example'], null],
])(
  'looks whether help is really seen: %s',
  async (_what, page, numbers, seen) => {
    const tab = await browser.newPhone()
    await inPage(tab, (html: string) => void (document.body.innerHTML = html), page)
    const found: unknown = await inPage(tab, seesHelp, numbers)
    expect(found).toBe(seen)
    await tab.close()
  },
  30_000,
)
