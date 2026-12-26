import { contract, ERROR_STATUS, ErrorBody } from '@anvaya/shared'
import { IDS } from '../support/api'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'

const all = Object.entries<Endpoint>(contract)
/** What is made for a circle or a child names it in what is sent. */
const IN_BODY = ['createChild', 'openChildView', 'sendLetter']

describe('the contract', () => {
  it('has one endpoint for each method and path', () => {
    const routes = all.map(([, e]) => `${e.method} ${e.path.replaceAll(/:\w+/g, ':id')}`)
    expect(new Set(routes).size).toBe(routes.length)
  })

  it.each(all)('%s declares every path parameter as an input', (_name, e) => {
    const params = [...e.path.matchAll(/:(\w+)/g)].map((match) => match[1])
    expect(Object.keys(e.input.shape)).toEqual(expect.arrayContaining(params))
  })

  it.each(all.filter(([, e]) => e.access.who === 'member'))(
    '%s says which thing it protects, in its path unless that is only named',
    (name, e) => {
      if (e.access.who !== 'member') throw new Error('filtered above')
      expect(Object.keys(e.input.shape)).toContain(e.access.param)
      if (!IN_BODY.includes(name)) expect(e.path).toContain(`:${e.access.param}`)
    },
  )

  it('lets only these through without an account or a link', () => {
    const known = ['admin', 'admin_to_be', 'child_view', 'invited_member', 'link_holder', 'member', 'signed_in']
    const open = all.filter(([, e]) => !known.includes(e.access.who)).map(([name]) => name)
    expect(open.toSorted()).toEqual([
      'declineInvitation',
      'finishPasskeyAccount',
      'finishPasskeyJoin',
      'finishPasskeySignIn',
      'finishPasswordReset',
      'finishRecovery',
      'join',
      'requestPasswordReset',
      'seeInvitation',
      'seeLimits',
      'signIn',
      'signUp',
      'startPasskeyAccount',
      'startPasskeyJoin',
      'startPasskeySignIn',
      'startRecovery',
    ])
  })

  it('gives a link holder one question to see and one to answer, and nothing else', () => {
    const link = all.filter(([, e]) => e.access.who === 'link_holder').map(([name]) => name)
    expect(link.toSorted()).toEqual(['answer', 'seeQuestion', 'startAnswerUpload'])
  })

  it('accepts a used link only for asking whether the story arrived', () => {
    const evenIfUsed = all.filter(([, e]) => e.access.who === 'link_holder' && e.access.evenIfUsed)
    expect(evenIfUsed.map(([name]) => name)).toEqual(['answer'])
  })

  it.each([
    ['seeProfile', 'GET', '/me', { who: 'signed_in' }],
    ['updateProfile', 'PUT', '/me', { who: 'signed_in' }],
    ['seeConsents', 'GET', '/me/consents', { who: 'signed_in' }],
    ['changeCircle', 'PATCH', '/circles/:circleId', { who: 'member', thing: 'circle' }],
    ['seeInvitations', 'GET', '/circles/:circleId/invitations', { who: 'member', thing: 'circle' }],
    [
      'takeBackInvitation',
      'DELETE',
      '/circles/:circleId/invitations/:invitationId',
      { who: 'member', thing: 'circle' },
    ],
    ['seeThreads', 'GET', '/circles/:circleId/threads', { who: 'member', action: 'see_circle' }],
    ['seePosts', 'GET', '/posts', { who: 'signed_in' }],
    ['changePost', 'PATCH', '/posts/:postId', { who: 'member', action: 'change_post', thing: 'post' }],
    ['letWordGo', 'DELETE', '/words/:wordId', { who: 'member' }],
    ['seeNews', 'GET', '/me/news', { who: 'signed_in' }],
    ['markHeard', 'PUT', '/me/news/:threadId', { who: 'member', thing: 'thread' }],
    ['seeCircles', 'GET', '/circles', { who: 'signed_in' }],
    ['markSeen', 'PUT', '/me/seen', { who: 'signed_in' }],
    ['pinCircles', 'PUT', '/me/pinned-circles', { who: 'signed_in' }],
    ['seeMembers', 'GET', '/circles/:circleId/members', { who: 'member', action: 'see_circle' }],
    ['seeMember', 'GET', '/circles/:circleId/members/:personId', { who: 'member', action: 'see_circle' }],
    ['changeMember', 'PATCH', '/circles/:circleId/members/:personId', { who: 'member', thing: 'circle' }],
    ['leaveCircle', 'DELETE', '/circles/:circleId/members/me', { who: 'member', action: 'see_circle' }],
  ])('offers %s at %s %s', (name, method, path, access) => {
    expect(new Map(all).get(name)).toMatchObject({ method, path, access })
  })

  it('takes any word of a long story, and no number that a database can’t keep', () => {
    const takes = (word: number) => contract.keepWord.input.safeParse({ turnId: IDS.turn, word }).success
    expect([0, 100_000, 2 ** 31, Number.MAX_SAFE_INTEGER].map(takes)).toEqual([true, true, false, false])
  })

  it('says why a circle cannot change, as a conflict and not a mistake', () => {
    const conflict = {
      circle_full: 409,
      core_full: 409,
      last_core_member: 409,
      must_join_first: 409,
      too_many_circles: 409,
    }
    expect(ERROR_STATUS).toMatchObject(conflict)
  })

  it('has a readable body for every error', () => {
    for (const [code, status] of Object.entries(ERROR_STATUS)) {
      expect(ErrorBody.safeParse({ type: 'about:blank', title: 'Words', status, code }).success, code).toBe(true)
    }
  })

  /**
   * The router asks can() about one thing for each request. Whatever else a request names is checked by its handler, so a
   * new one is added here by hand, together with a test that somebody else's is refused.
   */
  it('names whatever the router leaves for a handler to check', () => {
    const names = ['to', 'things', 'who', 'what', 'voiceOf', 'said', 'question', 'turn', 'startedFrom', 'tag']
    const left = all.flatMap(([name, { access, input }]) =>
      Object.keys(input.shape)
        .filter((key) => /Ids?$/.test(key) || names.includes(key))
        .filter((key) => access.who !== 'member' || access.param !== key)
        .map((key) => `${name}.${key}`),
    )
    expect(left.toSorted()).toEqual([
      'addSide.said',
      'allowChild.circleId',
      'answer.audioId',
      'ask.forChildId',
      'ask.gatheringId',
      'ask.question',
      'ask.sendId',
      'ask.startedFrom',
      'ask.tellerId',
      'askForReading.voiceOf',
      'askForReading.what',
      'askParent.personId',
      'askWhoItIs.caseId',
      'becomeParent.childId',
      'becomeParent.circleIds',
      'block.personId',
      'changeMember.personId',
      'changeMemory.things',
      'changePost.forChildId',
      'changeRelationship.personId',
      'createMemory.circleIds',
      'createMemory.sendId',
      'createMemory.things',
      'createPost.circleIds',
      'createPost.draftId',
      'createPost.forChildId',
      'createPost.mediaIds',
      'createPost.sendId',
      'decideCase.caseId',
      'dispute.what',
      'endHelper.conversationId',
      'handOver.tellerId',
      'invite.who',
      'keepChildOut.circleId',
      'lendVoice.circleIds',
      'lendVoice.mediaId',
      'lookAtCase.caseId',
      'markHeard.turnId',
      'markSeen.what',
      'openAgain.caseId',
      'pinCircles.circleIds',
      'previewForChild.turnId',
      'putOnShelf.turnId',
      'removeMember.personId',
      'removePasskey.passkeyId',
      'reply.said',
      'report.what',
      'seeCase.caseId',
      'seeChildStory.turnId',
      // Here, and for one's own timeline, a day and nobody.
      'seeCircleTimeline.to',
      'seeMember.personId',
      'seeMemorySharing.circleId',
      'seePostSharing.circleId',
      'seeTimeline.to',
      'sendLetter.draftId',
      'sendLetter.forChildId',
      'sendLetter.mediaIds',
      'sendLetter.sendId',
      'sendLetter.to',
      'setMyTag.tag',
      'shareMemory.circleId',
      'sharePost.circleId',
      'shutDown.caseId',
      'startCircle.sendId',
      'startLetterDraft.mediaIds',
      'stepBack.childId',
      'takeBackAsking.personId',
      'takeBackInvitation.invitationId',
      'takeBackReport.reportId',
      'takeOffShelf.turnId',
      'takeOutMemory.memoryId',
      'takeOutPost.postId',
      'takeOutStory.turnId',
      'takeOutTag.personId',
      'tellHelper.conversationId',
      'tellHelper.turn',
      'unblock.personId',
      'unshareMemory.circleId',
      'unsharePost.circleId',
      'updateProfile.pictureId',
    ])
  })
})
