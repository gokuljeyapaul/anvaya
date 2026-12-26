import { expect, it } from 'vitest'
import { startsChrome } from './support/chrome'
import { holdsPhone } from './support/steps'

const start = startsChrome()

it('a page that crashes says so, and no test waits for it until its end', async () => {
  const tab = await start()
  const arjun = await holdsPhone(tab)
  const waits = expect(arjun.sees('home.ask')).rejects.toThrow('The page crashed')
  const asks = expect(tab.run('new Promise(() => {})')).rejects.toThrow('The page crashed')
  void tab.ask('Page.navigate', { url: 'chrome://crash' }).catch(() => undefined)
  await asks
  await waits
}, 40_000)
