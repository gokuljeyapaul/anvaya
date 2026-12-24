import { describe, expect, it } from 'vitest'
import { Scene } from '../../shared/src'
import { IDS } from '../support/api'
import { createCan } from '../../api/src/access/can'

const tooth = {
  fromWord: 0,
  toWord: 3,
  quote: 'the tooth was gone',
  place: 'home',
  people: ['child'],
  objects: ['tooth'],
  action: 'vanish',
  imagined: false,
  missingWord: null,
}

describe('foundation', () => {
  it('refuses a stranger without asking the database', async () => {
    const untouched = () => Promise.reject(new Error('asked the database'))
    const can = createCan({ query: untouched, transaction: untouched })

    expect(await can({ kind: 'stranger' }, 'see_circle', { kind: 'circle', id: IDS.circle })).toBe(false)
  })

  it('a scene may only use puppets we have', () => {
    expect(Scene.safeParse(tooth).success).toBe(true)
    expect(Scene.safeParse({ ...tooth, objects: ['spaceship'] }).success).toBe(false)
  })
})
