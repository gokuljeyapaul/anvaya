import * as shared from '@anvaya/shared'
import { expect, it } from 'vitest'
import { helplinesIn } from '../../scripts/integrate/house.js'

it('asks a design for every number a grown-up can call, and for where to look abroad', () => {
  expect(helplinesIn(shared)).toEqual(['14416', '1800-891-4416', '112', 'findahelpline.com'])
})

it('asks for none where the contract has none yet', () => {
  expect(helplinesIn({})).toEqual([])
})
