import { expect } from 'vitest'
import type { Call } from '../../web/src/api/client'
import type { World } from './world'

/** `later` is when it isn't made yet, or when it was there already. `at` is the request that shows what is new. */
interface Asked {
  asks: string
  gives: number
  later?: number
  at?: string
}
const is = (asks: string, gives: number, more: Omit<Asked, 'asks' | 'gives'> = {}): Asked => ({ asks, gives, ...more })

/** Every request of version 1, by name. A new one belongs here before it is built. */
export const REQUESTS: Record<string, Asked> = {
  signUp: is('POST /accounts', 201),
  startPasskeyAccount: is('POST /accounts/passkey/options', 200),
  finishPasskeyAccount: is('POST /accounts/passkey', 201),
  signIn: is('POST /sessions', 200),
  signOut: is('DELETE /sessions/current', 204),
  signOutOthers: is('DELETE /sessions', 204),
  startPasskeySignIn: is('POST /sessions/passkey/options', 200),
  finishPasskeySignIn: is('POST /sessions/passkey', 200),
  startRecovery: is('POST /recoveries/options', 200),
  finishRecovery: is('POST /recoveries', 200),
  requestPasswordReset: is('POST /password-resets', 204),
  finishPasswordReset: is('POST /password-resets/completion', 204),

  seeProfile: is('GET /me', 200),
  updateProfile: is('PUT /me', 200),
  closeAccount: is('POST /me/closure', 204),
  seeNews: is('GET /me/news', 200),
  markHeard: is('PUT /me/news/:threadId', 204),
  seeConsents: is('GET /me/consents', 200),
  setConsent: is('PUT /me/consents/:kind', 204),
  seeTimeline: is('GET /me/timeline', 200),
  seeChanges: is('GET /me/changes', 200),
  startProof: is('POST /me/proofs', 200),
  seeWaysIn: is('GET /me/ways-in', 200),
  startPasskey: is('POST /me/passkeys/options', 200),
  finishPasskey: is('POST /me/passkeys', 201),
  removePasskey: is('POST /me/passkeys/:passkeyId/closure', 204),
  addPassword: is('PUT /me/password', 200),
  newRecoveryCode: is('POST /me/recovery-codes', 201),
  seeVoice: is('GET /me/voice', 200),
  lendVoice: is('PUT /me/voice', 200),
  takeVoiceBack: is('DELETE /me/voice', 204),

  seeCircles: is('GET /circles', 200),
  markSeen: is('PUT /me/seen', 204),
  pinCircles: is('PUT /me/pinned-circles', 204),
  startCircle: is('POST /circles', 201, { later: 200, at: 'seeCircle' }),
  seeCircle: is('GET /circles/:circleId', 200),
  changeCircle: is('PATCH /circles/:circleId', 200),
  closeCircle: is('POST /circles/:circleId/closure', 204),
  addMember: is('POST /circles/:circleId/members', 201, { at: 'seeMember' }),
  leaveCircle: is('DELETE /circles/:circleId/members/me', 204),
  seeMyTag: is('GET /circles/:circleId/members/me/tag', 200),
  setMyTag: is('PUT /circles/:circleId/members/me/tag', 200),
  removeMyTag: is('DELETE /circles/:circleId/members/me/tag', 204),
  takeOutTag: is('DELETE /circles/:circleId/members/:personId/tag', 204),
  seeCircleChildren: is('GET /circles/:circleId/children', 200),
  seeChildCircles: is('GET /children/:childId/circles', 200),
  allowChild: is('PUT /children/:childId/circles/:circleId', 204),
  keepChildOut: is('DELETE /children/:childId/circles/:circleId', 204),
  seeParents: is('GET /children/:childId/parents', 200),
  askParent: is('PUT /children/:childId/parents/:personId', 204),
  takeBackAsking: is('DELETE /children/:childId/parents/:personId', 204),
  seeParentRequests: is('GET /me/parent-requests', 200),
  becomeParent: is('PUT /children/:childId/parents/me', 204),
  stepBack: is('DELETE /children/:childId/parents/me', 204),
  removeMember: is('DELETE /circles/:circleId/members/:personId', 204),
  seeMembers: is('GET /circles/:circleId/members', 200),
  seeMember: is('GET /circles/:circleId/members/:personId', 200),
  changeMember: is('PATCH /circles/:circleId/members/:personId', 200),
  changeRelationship: is('PATCH /circles/:circleId/members/:personId/relationship', 200),
  invite: is('POST /circles/:circleId/invitations', 201),
  seeInvitations: is('GET /circles/:circleId/invitations', 200),
  takeBackInvitation: is('DELETE /circles/:circleId/invitations/:invitationId', 204),
  seeInvitation: is('GET /invitation', 200),
  join: is('POST /invitation/accounts', 201),
  startPasskeyJoin: is('POST /invitation/accounts/passkey/options', 200),
  finishPasskeyJoin: is('POST /invitation/accounts/passkey', 201),
  acceptInvitation: is('POST /invitation/membership', 204),
  declineInvitation: is('DELETE /invitation', 204),

  startUpload: is('POST /recordings', 201),
  ask: is('POST /circles/:circleId/threads', 201, { later: 200, at: 'seeThread' }),
  seeThreads: is('GET /circles/:circleId/threads', 200),
  cancelLink: is('DELETE /threads/:threadId/link', 204),
  seeQuestion: is('GET /question', 200),
  startAnswerUpload: is('POST /question/recordings', 201),
  answer: is('PUT /question/answer', 204),
  seeThread: is('GET /threads/:threadId', 200),
  renameThread: is('PATCH /threads/:threadId', 200),
  reply: is('POST /threads/:threadId/turns', 201, { later: 200 }),
  seeGathering: is('GET /threads/:threadId/gathering', 200),
  leaveGathering: is('DELETE /threads/:threadId/gathering', 204),
  addSide: is('POST /threads/:threadId/sides', 201, { later: 200, at: 'seeThread' }),
  seeSideHint: is('POST /threads/:threadId/sides/hint', 200),
  handOver: is('POST /threads/:threadId/handover', 201, { later: 200, at: 'seeThread' }),
  play: is('GET /turns/:turnId/recording', 200),
  confirmSpeaker: is('PUT /turns/:turnId/speaker-confirmation', 200),
  deleteTurn: is('DELETE /turns/:turnId', 204),
  keepWord: is('POST /turns/:turnId/words', 201, { later: 200 }),
  letWordGo: is('DELETE /words/:wordId', 204),
  ourWords: is('GET /circles/:circleId/words', 200),
  seeShow: is('GET /turns/:turnId/show', 200),
  directShow: is('PUT /turns/:turnId/show', 200),

  seeLimits: is('GET /limits', 200),
  startMedia: is('POST /media', 201, { at: 'seeMedia' }),
  finishMedia: is('PATCH /media/:mediaId', 200),
  seeMedia: is('GET /media/:mediaId', 200),
  deleteMedia: is('DELETE /media/:mediaId', 204),

  createPost: is('POST /posts', 201, { later: 200, at: 'seePost' }),
  seePosts: is('GET /posts', 200),
  seePost: is('GET /posts/:postId', 200),
  changePost: is('PATCH /posts/:postId', 200),
  deletePost: is('DELETE /posts/:postId', 204),
  seePostSharing: is('GET /posts/:postId/circles/:circleId', 200),
  sharePost: is('PUT /posts/:postId/circles/:circleId', 204),
  unsharePost: is('DELETE /posts/:postId/circles/:circleId', 204),
  seeCircleTimeline: is('GET /circles/:circleId/timeline', 200),

  sendLetter: is('POST /letters', 201, { later: 200, at: 'seeLetter' }),
  seeLetters: is('GET /letters', 200),
  seeLetter: is('GET /letters/:letterId', 200),
  takeBackLetter: is('DELETE /letters/:letterId', 204),
  removeLetter: is('DELETE /letters/:letterId/copy', 204),
  readLetterIn: is('PUT /letters/:letterId/translations/:language', 200, { later: 202 }),
  seeLetterIn: is('GET /letters/:letterId/translations/:language', 200),
  seeEnvelopes: is('GET /envelopes', 200),
  startLetterDraft: is('POST /letter-drafts', 200, { later: 202, at: 'seeLetterDraft' }),
  seeLetterDraft: is('GET /letter-drafts/:draftId', 200),

  createMemory: is('POST /memories', 201, { later: 200, at: 'seeMemory' }),
  seeMemories: is('GET /memories', 200),
  seeMemory: is('GET /memories/:memoryId', 200),
  changeMemory: is('PUT /memories/:memoryId', 200),
  deleteMemory: is('DELETE /memories/:memoryId', 204),
  seeMemorySharing: is('GET /memories/:memoryId/circles/:circleId', 200),
  shareMemory: is('PUT /memories/:memoryId/circles/:circleId', 204),
  unshareMemory: is('DELETE /memories/:memoryId/circles/:circleId', 204),
  seeCircleMemories: is('GET /circles/:circleId/memories', 200),

  seeVoices: is('GET /circles/:circleId/voices', 200),
  seeTales: is('GET /tales', 200),
  askForReading: is('POST /circles/:circleId/readings', 200, { later: 202, at: 'seeReading' }),
  seeReadings: is('GET /circles/:circleId/readings', 200),
  seeReading: is('GET /readings/:readingId', 200),
  deleteReading: is('DELETE /readings/:readingId', 204),

  seeChildren: is('GET /children', 200),
  createChild: is('POST /children', 201, { at: 'seeChild' }),
  seeChild: is('GET /children/:childId', 200),
  updateChild: is('PUT /children/:childId', 200),
  removeChild: is('DELETE /children/:childId', 204),
  seeChildPosts: is('GET /children/:childId/posts', 200),
  previewForChild: is('POST /children/:childId/previews', 201),
  seeShelf: is('GET /children/:childId/stories', 200),
  putOnShelf: is('PUT /children/:childId/stories/:turnId', 204),
  takeOffShelf: is('DELETE /children/:childId/stories/:turnId', 204),

  seeAgreement: is('GET /me/agreement', 200),
  agree: is('PUT /me/agreement', 204),
  dispute: is('POST /disputes', 204),
  report: is('POST /reports', 201),
  seeReports: is('GET /reports', 200),
  takeBackReport: is('DELETE /reports/:reportId', 204),
  seeBlocked: is('GET /blocks', 200),
  block: is('PUT /blocks/:personId', 204),
  unblock: is('DELETE /blocks/:personId', 204),
  takeOutPost: is('DELETE /circles/:circleId/posts/:postId', 204),
  takeOutMemory: is('DELETE /circles/:circleId/memories/:memoryId', 204),
  takeOutStory: is('DELETE /circles/:circleId/turns/:turnId', 204),

  startAdmin: is('POST /admin/sessions', 204),
  endAdmin: is('DELETE /admin/sessions/current', 204),
  seeCases: is('GET /admin/cases', 200),
  seeCase: is('GET /admin/cases/:caseId', 200),
  lookAtCase: is('POST /admin/cases/:caseId/looks', 200),
  askWhoItIs: is('POST /admin/cases/:caseId/disclosures', 200),
  decideCase: is('PUT /admin/cases/:caseId/decision', 204),
  shutDown: is('PUT /admin/cases/:caseId/closures/:of', 204),
  openAgain: is('DELETE /admin/cases/:caseId/closures/:of', 204),
  takeOrder: is('POST /admin/cases', 201, { at: 'seeCase' }),
  seeRecords: is('GET /admin/records', 200),

  seeHelper: is('GET /helper', 200),
  startHelper: is('POST /helper/conversations', 201),
  tellHelper: is('POST /helper/conversations/:conversationId/turns', 200),
  endHelper: is('DELETE /helper/conversations/:conversationId', 204),
  openChildView: is('POST /child-sessions', 201, { at: 'seeChildView' }),
  seeChildPhones: is('GET /children/:childId/sessions', 200),
  endChildViews: is('DELETE /children/:childId/sessions', 204),
  seeChildView: is('GET /child-sessions/current', 200),
  seeChildStories: is('GET /child-sessions/current/stories', 200),
  seeChildStory: is('GET /child-sessions/current/stories/:turnId', 200),
  startLeavingChildView: is('POST /child-sessions/current/closure/options', 200),
  leaveChildView: is('POST /child-sessions/current/closure', 204),
}

/** Every way each one can go well, as numbers in order. */
export const statusesOf = ({ gives, later }: Asked): number[] =>
  (later === undefined ? [gives] : [gives, later]).toSorted((a, b) => a - b)

export const askedOf = (name: string): { method: string; path: string } => {
  const [method = '', path = ''] = REQUESTS[name]?.asks.split(' ') ?? []
  return { method, path }
}

/** Where the two admins go. For everybody else these are no addresses at all. */
export const isForAdmins = (name: string): boolean => askedOf(name).path.startsWith('/admin/')

type Asker = Pick<World, 'send' | 'cookieOf'>

/** What the server itself says to somebody, before the web client reads it. */
export function answerTo(world: Asker, call: Call, name: string, input: object = {}): Promise<Response> {
  const { method, path } = askedOf(name)
  const rest = new Map(Object.entries(input))
  const address = path.replaceAll(/:(\w+)/g, (_match, param: string) => {
    const value = String(rest.get(param))
    rest.delete(param)
    return value
  })
  const cookie = world.cookieOf(call)
  if (method === 'GET' || method === 'DELETE') return world.send(method, address, { cookie })
  const headers = { cookie, 'content-type': 'application/json' }
  return world.send(method, address, headers, JSON.stringify(Object.fromEntries(rest)))
}

/** All of an answer that somebody could compare. */
export async function everythingIn(answer: Response): Promise<unknown> {
  // As a list, because an object keeps only one of two cookies.
  const headers = [...answer.headers].filter(([name]) => name !== 'date')
  return { status: answer.status, headers, body: await answer.text() }
}

/** That somebody hears of the admins' addresses exactly what they hear of an address that isn't there. */
export async function expectNowhere(world: Asker, call: Call, name: string, input: object = {}): Promise<void> {
  const { method } = askedOf(name)
  const headers = { cookie: world.cookieOf(call), 'content-type': 'application/json' }
  const nowhere = await world.send(method, '/nowhere', headers, method === 'GET' ? undefined : '{}')
  expect(nowhere.status).toBe(404)
  const heard = await everythingIn(await answerTo(world, call, name, input))
  expect(heard, name).toEqual(await everythingIn(nowhere))
}
