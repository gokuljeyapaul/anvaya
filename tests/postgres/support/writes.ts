import { VOICE_PROMISES } from '@anvaya/shared'
import type { CircleId, GatheringId, PersonId, ThreadId, TurnId } from '@anvaya/shared'
import type { Pool } from 'pg'
import { hashOfLink } from '../../../api/src/access/secret-token'
import type { Result } from '../../../web/src/api/client'
import { createChild, removeChild } from '../../support/children'
import { invite, leaveCircle, PASSWORD, removeMember, send, setRole } from '../../support/circles'
import type { Someone } from '../../support/circles'
import { pinCircles } from '../../support/circles-at-home'
import { markSeen } from '../../support/seen'
import { closeCircle } from '../../support/closing'
import { LINK_SECRET } from '../../support/live'
import { sendLetter, writeTo } from '../../support/letters'
import { WEBM } from '../../support/made/voices'
import { changeMemory, createMemory, deleteMemory, put, shareMemory } from '../../support/memories'
import {
  allowChild,
  askParent,
  becomeParent,
  keepChildOut,
  keepOutChildren,
  stepBack,
  takeBackAsking,
} from '../../support/parents'
import { askFor, takeVoiceBack } from '../../support/readings'
import { childs, inviteAs, members, removeMyTag, setMyTag, takeOutTag } from '../../support/tags'
import { changePost, createPost, deletePost, sharePost, unsharePost } from '../../support/timelines'
import { accepts } from '../../support/invitations'
import { allFoundFine } from './found-fine'
import type { Outside, Server } from './servers'

export interface People {
  /** Runs the circle as well, and takes Ravi out. */
  arjun: Someone
  /** Does everything in the list below. */
  ravi: Someone
  meera: Someone
  /** Has an account, and an invitation to take the place of Appa, but isn't in the circle. */
  diya: Someone
}
export interface Family extends People {
  circle: { id: CircleId; name: string }
  /** Has never signed in. */
  appaId: PersonId
  /** Meera asked Ravi. */
  threadId: ThreadId
  /** Meera told it to Ravi, and it is written down. */
  storyId: TurnId
  /** Ravi asked Arjun, whose story the circle can hear, and Meera added a side to it. */
  openId: ThreadId
  openStoryId: TurnId
  gatheringId: GatheringId
  sideId: ThreadId
  sideStoryId: TurnId
  /** Ravi's own. Those that are `mine` are in no circle yet. */
  postId: string
  memoryId: string
  myPostId: string
  meerasPostId: string
  myMemoryId: string
  mySampleId: string
  /** Ravi's own, and allowed in this circle. He has asked Meera to look after the child too, and she hasn't answered. */
  childId: string
  /** Ravi asked Appa for his child, and gave him this link. */
  sentId: ThreadId
  linkUrl: string
  invitationToken: string
}

/** A family with one of everything, in a circle of its own. Made at once, since hundreds of them are needed. */
export async function aFamily(pool: Pool, people: People): Promise<Family> {
  const token = crypto.randomUUID().replaceAll('-', '')
  // One adult has only so many, and Ravi has one in every family that was made before. So it is with his invitations.
  await pool.query('delete from child')
  await pool.query('truncate guess')
  const { rows } = await pool.query<
    Omit<Family, keyof People | 'circle' | 'linkUrl' | 'invitationToken'> & { circleId: CircleId }
  >(MADE, [
    people.arjun.id,
    people.ravi.id,
    people.meera.id,
    await hashOfLink(LINK_SECRET, token),
    JSON.stringify({ language: 'en-IN', words: [{ text: 'sea', startMs: 0, endMs: 90 }] }),
  ])
  const [made] = rows
  if (!made) throw new Error('No family was made')
  await allFoundFine(pool)
  const { circleId, ...ids } = made
  const linkUrl = `https://anvaya.test/answer#${token}`
  return { ...people, ...ids, circle: { id: circleId, name: 'Raman family' }, linkUrl, invitationToken: token }
}

const MADE = `
  with home as (insert into circle (name) values ('Raman family') returning id),
  kid as (
    insert into child (circle_id, name, age_band) select id, 'Kuttima', '4-6' from home returning id),
  appa as (insert into person (name, language) values ('Raman', 'ta-IN') returning id),
  places as (
    insert into circle_member (circle_id, person_id, role)
    select home.id, who.id, who.role from home, (
      select $1::uuid as id, 'core' as role union all select $2, 'core' union all select $3, 'member'
      union all select id, 'member' from appa) who returning person_id),
  asked as (insert into thread (circle_id, asked_by, teller_id) select id, $3, $2 from home returning id),
  told as (insert into thread (circle_id, asked_by, teller_id) select id, $2, $3 from home returning id),
  sent as (insert into thread (circle_id, asked_by, teller_id) select home.id, $2, appa.id from home, appa returning id),
  open as (insert into thread (circle_id, asked_by, teller_id) select id, $2, $1 from home returning id, gathering_id),
  side as (
    insert into thread (circle_id, asked_by, teller_id, gathering_id, side_of, told_under)
    select home.id, $2, $3, open.gathering_id, open.id, open.id from home, open returning id),
  heard_by_all as (
    insert into turn (thread_id, author_id, kind, text, speaker_confirmed_by, speaker_confirmed_at)
    select id, $1::uuid, 'story', 'It was cold', $2::uuid, now() from open
    union all select id, $3::uuid, 'story', 'It was hot', $3::uuid, now() from side returning id, thread_id),
  questions as (
    insert into turn (thread_id, author_id, kind, text, child_id)
    select id, $3, 'question', 'What was it like?', null::uuid from asked
    union all select told.id, $2, 'question', 'What was it like?', kid.id from told, kid
    union all select id, $2, 'question', 'What was it like?', null from open
    union all select sent.id, $2, 'question', 'What was it like?', kid.id from sent, kid returning id),
  story as (
    insert into turn (thread_id, author_id, kind, audio_path)
    select id, $3, 'story', gen_random_uuid()::text from told returning id),
  words as (insert into derived (turn_id, kind, content) select id, 'transcript', $5::jsonb from story returning 1),
  way as (
    insert into link (thread_id, person_id, token_hash, expires_at)
    select sent.id, appa.id, $4, now() + interval '7 days' from sent, appa returning 1),
  invited as (
    insert into invitation (circle_id, invited_by, person_id, name, language, token_hash, expires_at)
    select home.id, $1, appa.id, 'Raman', 'ta-IN', $4, now() + interval '7 days' from home, appa returning 1),
  parents as (
    insert into guardian (child_id, person_id, agreed_at, asked_by)
    select id, $2, now(), null from kid union all select id, $3, null, $2 from kid returning 1),
  allowed as (insert into child_circle (child_id, circle_id, person_id) select kid.id, home.id, $2 from kid, home returning 1),
  tags as (
    insert into tag (circle_id, person_id, what, of_person_id, of_child_id)
    select home.id, $2::uuid, 'friend', $3::uuid, null::uuid from home
    union all select home.id, $3, 'aunt', null, kid.id from home, kid returning 1),
  post as (insert into post (author_id, text, child_id) select $2, 'The beach', id from kid returning id),
  shared as (insert into post_circle (post_id, circle_id) select post.id, home.id from post, home returning 1),
  my_post as (insert into post (author_id, text) values ($2, 'Only mine') returning id),
  meeras_post as (insert into post (author_id, text) values ($3, 'The rain') returning id),
  meeras_shared as (
    insert into post_circle (post_id, circle_id) select meeras_post.id, home.id from meeras_post, home returning 1),
  memory as (insert into memory (owner_id, title) values ($2, 'The beach') returning id),
  shown as (insert into memory_circle (memory_id, circle_id) select memory.id, home.id from memory, home returning 1),
  my_memory as (insert into memory (owner_id, title) values ($2, 'Only mine') returning id),
  sample as (
    insert into media (id, owner_id, kind, content_type, bytes, upload_path, path, status)
    values (gen_random_uuid(), $2, 'voice_sample', 'audio/wav', 10, gen_random_uuid()::text, gen_random_uuid()::text, 'ready') returning id)
  select home.id as "circleId", appa.id as "appaId", asked.id as "threadId", sent.id as "sentId", story.id as "storyId",
         post.id as "postId", memory.id as "memoryId", my_post.id as "myPostId", meeras_post.id as "meerasPostId", my_memory.id as "myMemoryId",
         sample.id as "mySampleId", kid.id as "childId",
         open.id as "openId", open.gathering_id as "gatheringId", side.id as "sideId",
         (select id from heard_by_all where thread_id = open.id) as "openStoryId",
         (select id from heard_by_all where thread_id = side.id) as "sideStoryId"
    from open, side, home, appa, asked, sent, story, post, memory, my_post, meeras_post, my_memory, sample, kid`

export type On = Pick<Server, 'browser'> & Pick<Outside, 'files'>
export type Write = (family: Family, on: On) => Promise<Result<unknown>>
const SAID = { kind: 'text', text: 'What was it like?' } as const

/** Everything that somebody in a circle can put into it, or change there. A new one belongs here before it is built. */
export const WRITES: Record<string, Write> = {
  ask: ({ ravi, meera, circle }) =>
    ravi.call('ask', { circleId: circle.id, tellerId: meera.id, question: SAID, withoutJoining: false }),
  askFurther: ({ ravi, meera, circle, gatheringId }) => {
    const asked = { circleId: circle.id, tellerId: meera.id, question: SAID, withoutJoining: false }
    return ravi.call('ask', { ...asked, gatheringId })
  },
  startFrom: ({ ravi, meera, circle, openId }) => {
    const asked = { circleId: circle.id, tellerId: meera.id, question: SAID, withoutJoining: false }
    return ravi.call('ask', { ...asked, startedFrom: openId })
  },
  handOver: ({ ravi, meera, sentId }) =>
    ravi.call('handOver', { threadId: sentId, tellerId: meera.id, withoutJoining: false }),
  addSide: ({ ravi, openId }) => ravi.call('addSide', { threadId: openId, said: SAID }),
  addSideToSide: ({ ravi, sideId }) => ravi.call('addSide', { threadId: sideId, said: SAID }),
  reply: ({ ravi, threadId }) => ravi.call('reply', { threadId, said: SAID }),
  confirmSpeaker: ({ ravi, storyId }) => ravi.call('confirmSpeaker', { turnId: storyId }),
  keepWord: ({ ravi, storyId }) => ravi.call('keepWord', { turnId: storyId, word: 0 }),
  directShow: ({ ravi, storyId }) => ravi.call('directShow', { turnId: storyId, status: 'off', keepScenes: [] }),
  createPost: ({ ravi, circle }) => createPost(ravi.call, { text: 'Hello', circleIds: [circle.id] }),
  sharePost: ({ ravi, circle, myPostId }) => sharePost(ravi.call, myPostId, circle),
  changePost: ({ ravi, postId }) => changePost(ravi.call, postId, { text: 'Changed' }),
  sendLetter: ({ ravi, meera, circle }) => writeTo(ravi.call, circle, meera, 'Hello'),
  createMemory: ({ ravi, circle, myPostId }) =>
    createMemory(ravi.call, { title: 'New', circleIds: [circle.id], things: [put('post', myPostId)] }),
  shareMemory: ({ ravi, circle, myMemoryId }) => shareMemory(ravi.call, myMemoryId, circle),
  changeMemory: ({ ravi, memoryId, postId }) =>
    changeMemory(ravi.call, memoryId, { title: 'Changed', things: [put('post', postId)] }),
  lendVoice: ({ ravi, circle, mySampleId }) =>
    send(ravi.call, 'lendVoice', { mediaId: mySampleId, circleIds: [circle.id], understood: [...VOICE_PROMISES] }),
  askForReading: ({ ravi, circle }) => askFor(ravi.call, circle),
  markSeen: ({ ravi, meerasPostId }) => markSeen(ravi.call, 'post', meerasPostId),
  pinCircles: ({ ravi, circle }) => pinCircles(ravi.call, [circle.id]),
  changeRelationship: ({ ravi, meera, circle }) =>
    send(ravi.call, 'changeRelationship', { circleId: circle.id, personId: meera.id, callName: 'Akka' }),
  setMyTag: ({ ravi, circle }) => setMyTag(ravi.call, circle, { words: 'Chotu' }),
  setMyTagOfSomebody: ({ ravi, meera, circle }) => setMyTag(ravi.call, circle, members(meera.id, 'brother')),
  becomeParent: ({ meera, circle, childId }) => becomeParent(meera.call, childId, [circle]),
}

/** Those of them that only ask, tell or say something about it. */
export const TOLD = `ask askFurther startFrom handOver addSide addSideToSide reply confirmSpeaker keepWord
  directShow`.split(/\s+/)

/** The same, for whoever runs it. */
export const CORE_WRITES = {
  askWithoutJoining: ({ ravi, appaId, circle }) =>
    ravi.call('ask', { circleId: circle.id, tellerId: appaId, question: SAID, withoutJoining: true }),
  askForChild: ({ ravi, meera, circle, childId }) => {
    const asked = { circleId: circle.id, tellerId: meera.id, question: SAID, withoutJoining: false }
    return send(ravi.call, 'ask', { ...asked, forChildId: childId })
  },
  invite: ({ ravi, circle }) => invite(ravi.call, circle, `Diya-${crypto.randomUUID().slice(0, 8)}`),
  createChild: ({ ravi, circle }) => createChild(ravi.call, circle),
  setMyTagOfChild: ({ ravi, circle, childId }) => setMyTag(ravi.call, circle, childs(childId)),
  inviteAsSomebodys: ({ ravi, circle, childId }) =>
    inviteAs(ravi.call, circle, `Diya-${crypto.randomUUID().slice(0, 8)}`, childs(childId, 'aunt')),
  allowChild: ({ ravi, circle, childId }) => allowChild(ravi.call, childId, circle),
  askParent: ({ ravi, meera, childId }) => askParent(ravi.call, childId, meera),
  createPostForChild: ({ ravi, circle, childId }) =>
    createPost(ravi.call, { text: 'Hello', circleIds: [circle.id], forChildId: childId }),
  changePostForChild: ({ ravi, postId, childId }) => changePost(ravi.call, postId, { forChildId: childId }),
  sendLetterForChild: ({ ravi, meera, circle, childId }) =>
    sendLetter(ravi.call, circle, { to: { personId: meera.id }, text: 'Hello', forChildId: childId }),
  changeMember: ({ ravi, circle, appaId }) =>
    send(ravi.call, 'changeMember', { circleId: circle.id, personId: appaId, name: 'Raman Iyer' }),
  changeCircle: ({ ravi, circle }) => send(ravi.call, 'changeCircle', { circleId: circle.id, name: 'Iyer family' }),
  answerByLink: async ({ linkUrl }, { browser, files }) => {
    const holder = browser(linkUrl)
    const started = await holder('startAnswerUpload', WEBM)
    if (!started.ok) return started
    files.receive(started.data.uploadUrl)
    return holder('answer', { audioId: started.data.audioId, aiAllowed: true })
  },
} satisfies Record<string, Write>

/** Taking away, and closing. */
export const UNDOINGS: Record<string, Write> = {
  cancelLink: ({ ravi, sentId }) => ravi.call('cancelLink', { threadId: sentId }),
  deletePost: ({ ravi, postId }) => deletePost(ravi.call, postId),
  unsharePost: ({ ravi, postId, circle }) => unsharePost(ravi.call, postId, circle),
  deleteMemory: ({ ravi, memoryId }) => deleteMemory(ravi.call, memoryId),
  deleteTurn: ({ meera, storyId }) => meera.call('deleteTurn', { turnId: storyId }),
  removeMyTag: ({ ravi, circle }) => removeMyTag(ravi.call, circle),
  takeOutTag: ({ arjun, ravi, circle }) => takeOutTag(arjun.call, circle, ravi.id),
  keepChildOut: ({ ravi, circle, childId }) => keepChildOut(ravi.call, childId, circle),
  keepOutChildren: ({ arjun, circle }) => keepOutChildren(arjun.call, circle),
  takeBackAsking: ({ ravi, meera, childId }) => takeBackAsking(ravi.call, childId, meera),
  stepBack: ({ meera, childId }) => stepBack(meera.call, childId),
  deleteGatheredStory: ({ arjun, openStoryId }) => arjun.call('deleteTurn', { turnId: openStoryId }),
  deleteSide: ({ meera, sideStoryId }) => meera.call('deleteTurn', { turnId: sideStoryId }),
  leaveGathering: ({ ravi, sideId }) => ravi.call('leaveGathering', { threadId: sideId }),
  removeChild: ({ ravi, childId }) => removeChild(ravi.call, childId),
  takeVoiceBack: ({ ravi }) => takeVoiceBack(ravi.call),
  leaveCircle: ({ ravi, circle }) => leaveCircle(ravi.call, circle),
  removeMember: ({ arjun, ravi, circle }) => removeMember(arjun.call, circle, ravi.id),
  setRole: ({ arjun, ravi, circle }) => setRole(arjun.call, circle, ravi.id, 'member'),
  closeCircle: ({ arjun, circle }) => closeCircle(arjun.call, circle, circle.name, { password: PASSWORD }),
}

/** Everything Appa said and was sent goes to an account that was there before. */
export const JOINING: Record<string, Write> = {
  acceptInvitation: ({ diya, invitationToken }) => accepts(diya.call, invitationToken),
}
