import * as shared from '@anvaya/shared'
import { expect, it } from 'vitest'
import { helplinesIn } from '../../scripts/integrate/house.js'

const ALL = ['14416', '1800-891-4416', '112', 'findahelpline.com']

it('asks a design for every number a grown-up can call, and for where to look abroad', () => {
  expect(helplinesIn(shared).all).toEqual(ALL)
})

it('asks only for the first ones at once where the contract folds the rest away', () => {
  const helpFor = (country: string, forChild: boolean) => ({
    first: country === 'IN' && !forChild ? [{ phones: ['14416'] }, { phones: ['112'] }] : [],
    more: [{ phones: ['1800-891-4416'] }],
  })
  expect(helplinesIn({ ...shared, helpFor })).toEqual({ first: ['14416', '112'], all: ALL })
  expect(helplinesIn({ ...shared, helpFor: undefined })).toEqual({ first: ALL, all: ALL })
})

it('asks for none where the contract has none yet', () => {
  expect(helplinesIn({})).toEqual({ first: [], all: [] })
})
