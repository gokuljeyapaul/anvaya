import { describe, expect, it } from 'vitest'
import { Scene } from '../../shared/src'
import { asArjun, IDS } from '../support/api'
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
  it('refuses an action that has no rule yet, without asking the database', async () => {
    const untouched = () => Promise.reject(new Error('asked the database'))
    const can = createCan({ query: untouched, transaction: untouched })

    expect(await can(asArjun, 'direct_show', { kind: 'turn', id: IDS.turn })).toBe(false)
    expect(await can({ kind: 'stranger' }, 'see_circle', { kind: 'circle', id: IDS.circle })).toBe(false)
  })

  it('a scene may only use puppets we have', () => {
    expect(Scene.safeParse(tooth).success).toBe(true)
    expect(Scene.safeParse({ ...tooth, objects: ['spaceship'] }).success).toBe(false)
  })
})
