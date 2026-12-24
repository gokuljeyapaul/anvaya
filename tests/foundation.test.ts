import { describe, expect, it } from 'vitest'
import { Scene } from '../shared/src'
import app from '../api/src'
import { can } from '../api/src/access/can'

const tooth = {
  fromWord: 0, toWord: 3, quote: 'the tooth was gone', place: 'home', people: ['child'],
  objects: ['tooth'], action: 'vanish', imagined: false, missingWord: null,
}

describe('foundation', () => {
  it('the backend answers', async () => {
    expect((await app.request('/health')).status).toBe(200)
  })

  it('access is refused until a rule allows it', () => {
    expect(can({ kind: 'stranger' }, 'hear', { kind: 'turn', id: 't1' })).toBe(false)
    expect(can({ kind: 'member', personId: 'p1' }, 'hear', { kind: 'turn', id: 't1' })).toBe(false)
  })

  it('a scene may only use puppets we have', () => {
    expect(Scene.safeParse(tooth).success).toBe(true)
    expect(Scene.safeParse({ ...tooth, objects: ['spaceship'] }).success).toBe(false)
  })
})
