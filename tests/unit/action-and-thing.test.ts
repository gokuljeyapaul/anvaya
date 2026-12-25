import type { Access } from '@anvaya/shared'
import { expect, it } from 'vitest'
import type { Can } from '../../api/src/access/can'
import { member } from '../../shared/src/contract/parts'

/** Checked by `npm run typecheck`: each line below that says so must fail to compile, or this file does. */
it('an action goes only with a thing that it is about', () => {
  const stranger = { kind: 'stranger' } as const
  const asksWrongly = (can: Can) => [
    can(stranger, 'see_post', { kind: 'post', id: '1' }),
    // @ts-expect-error A letter is not a post.
    can(stranger, 'see_post', { kind: 'letter', id: '1' }),
  ]
  // @ts-expect-error Changing a post says nothing about a circle.
  const wrongEndpoint = member('change_post', 'circle')
  // @ts-expect-error Nor can it be written down without the helper.
  const wrongAccess: Access = { who: 'member', action: 'see_circle', thing: 'post', param: 'postId' }
  expect([typeof asksWrongly, wrongEndpoint.who, wrongAccess.who]).toEqual(['function', 'member', 'member'])
})
