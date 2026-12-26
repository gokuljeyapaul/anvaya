import { expect, it } from 'vitest'
import { en } from '../../web/src/copy/en'
import { help } from '../../web-grey/src/copy/help'

it('says about help exactly what the owner decided', () => {
  const { notIn, ...words } = en.help
  expect(help).toMatchObject(words)
  expect([help.notIn('IN'), notIn('IN')]).toEqual(['Not in India?', 'Not in India?'])
})
