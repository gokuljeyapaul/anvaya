import { describe, expect, it } from 'vitest'
import { Scene } from '../../shared/src'
import { asArjun, IDS } from '../support/api'
import { can } from '../../api/src/access/can'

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
  it('access is refused until a rule allows it', async () => {
    expect(await can(asArjun, 'hear', { kind: 'turn', id: IDS.turn })).toBe(false)
  })

  it('a scene may only use puppets we have', () => {
    expect(Scene.safeParse(tooth).success).toBe(true)
    expect(Scene.safeParse({ ...tooth, objects: ['spaceship'] }).success).toBe(false)
  })
})
