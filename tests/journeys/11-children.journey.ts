import { expect } from 'vitest'
import { TOOTH_SHOW } from '../../api/src/integrations/fake/ai'
import { withoutIds } from '../support/without-ids'
import { appaTells, posts, theRamans, theWaitGoesBy, writes } from './support/doings'
import type { Told } from './support/doings'
import { journey } from './support/journey'
import type { Journey } from './support/journey'
import { expectAllRefused, isForAChild } from './support/trying-everything'

const KUTTIMA = { name: 'Kuttima', ageBand: '4-6', iAmTheirGuardian: true } as const
const TITLE = 'The tooth tree'

/** Meera runs the circle too, has a profile there for her daughter, and has said yes to the circle for her. */
async function kuttimasFamily(all: Journey) {
  const family = await theRamans(all)
  const { arjun, meera, circle } = family
  await arjun.does('changeMember', { circleId: circle.id, personId: meera.id, role: 'core' })
  const child = await meera.does('createChild', { circleId: circle.id, ...KUTTIMA })
  await meera.does('allowChild', { childId: child.id, circleId: circle.id })
  return { ...family, child }
}

/** Meera looks at a story as her daughter will see it, and puts it on the shelf. */
async function shelves({ meera, child }: Awaited<ReturnType<typeof kuttimasFamily>>, { storyId: turnId }: Told) {
  const chosen = { childId: child.id, turnId, title: TITLE }
  const { mark } = await meera.does('previewForChild', chosen)
  await meera.does('putOnShelf', { ...chosen, mark })
}

journey(
  'Meera makes a profile for her daughter, and posts for her',
  { rules: ['17.1', '17.5', '17.8', '17.9', '17.10', '27.2'], needs: ['time'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const family = await kuttimasFamily(all)
    const { arjun, meera, ravi, nila, vikram, circle, child } = family

    say('Only Meera sees the profile. Not even Arjun, who runs the circle with her, opens it.')
    await onlyTheseSee({ kind: 'child', id: child.id }, [meera])
    expect((await arjun.does('seeCircle', { circleId: circle.id })).members.map(({ name }) => name)).not.toContain(
      'Kuttima',
    )
    for (const somebody of [ravi, nila, vikram]) {
      await somebody.cannot('createChild', { circleId: circle.id, ...KUTTIMA })
    }

    say('She posts a drawing for her. The family sees the nickname and that it is from Meera, and never the age group.')
    const post = await posts(meera, 'I drew a mango', [circle], { forChildId: child.id })
    const letter = await writes(meera, circle, arjun, { text: 'And one for you', forChildId: child.id })
    await onlyTheseSee({ kind: 'post', id: post.id }, [meera])
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [meera])
    await theWaitGoesBy(place)
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun, meera])
    const seen = await arjun.does('seePost', { postId: post.id })
    expect(seen).toMatchObject({ author: { name: 'Meera' }, forChild: { name: 'Kuttima' } })
    expect((await arjun.does('seeLetter', { letterId: letter.id })).forChild).toEqual({ name: 'Kuttima' })
    expect(JSON.stringify(seen)).not.toContain(child.id)
    expect(withoutIds(seen)).not.toContain(KUTTIMA.ageBand)

    say('She remembers that an older post was for her too. She finds both in one place, and nobody else does.')
    const older = await posts(meera, 'Her first tooth')
    await meera.does('changePost', { postId: older.id, forChildId: child.id })
    const hers = await meera.does('seeChildPosts', { childId: child.id })
    expect(hers.items.map(({ id }) => id).toSorted()).toEqual([post.id, older.id].toSorted())
    await onlyTheseSee({ kind: 'post', id: older.id }, [meera])

    say('Nobody else can open, change or remove anything of the child’s.')
    const about = { childId: child.id }
    for (const somebody of [arjun, nila]) {
      await somebody.cannot('seeChildPosts', about)
      await somebody.cannot('updateChild', { ...about, name: 'Hers', ageBand: '0-3' })
      await somebody.cannot('removeChild', about)
      await somebody.cannot('seeShelf', about)
      await somebody.cannot('openChildView', about)
    }
    await phone().cannot('seeChild', about, 'sign_in_required')

    say('She changes the nickname, and later removes the profile. The posts stay hers, and name no child any more.')
    await meera.does('updateChild', { ...about, name: 'Chellam', ageBand: '7-9' })
    await meera.does('removeChild', about)
    await onlyTheseSee({ kind: 'child', id: child.id }, [])
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    const after = await arjun.does('seePost', { postId: post.id })
    expect(after.text).toBe('I drew a mango')
    expect(after).not.toHaveProperty('forChild')
  },
)

journey(
  'A shelf of stories, and the phone in a child’s hand',
  { rules: ['17.2', '17.4', '17.6'], needs: ['ai', 'rehearsal'] },
  async (all) => {
    const { say, place, phone } = all
    const family = await kuttimasFamily(all)
    const { arjun, meera, child } = family

    say('Appa told of the tooth tree. Arjun says yes to the first scene of its puppet show.')
    const told = await appaTells(all, family, true)
    const { storyId: turnId } = told
    const about = { childId: child.id, turnId, title: TITLE }
    await arjun.does('directShow', { turnId, status: 'approved', keepScenes: [0] })

    say('Meera looks at it as her daughter will, and puts it on the shelf. Arjun can do neither.')
    const { story, mark } = await meera.does('previewForChild', about)
    expect(story.scenes).toMatchObject([TOOTH_SHOW.scenes[0]])
    await arjun.cannot('previewForChild', about)
    await arjun.cannot('putOnShelf', { ...about, mark })
    await arjun.cannot('takeOffShelf', { childId: child.id, turnId })
    await meera.cannot('putOnShelf', { ...about, mark: 'something she never saw' }, 'look_again')
    await meera.does('putOnShelf', { ...about, mark })
    expect((await meera.does('seeShelf', { childId: child.id })).items).toEqual([
      { turnId, title: TITLE, isOpen: true },
    ])

    say('She hands her phone over. It shows this child, this one story and its show, and that is all.')
    expect(await meera.does('openChildView', { childId: child.id })).toEqual({ name: 'Kuttima' })
    expect(await meera.does('seeChildView')).toEqual({ name: 'Kuttima' })
    expect((await meera.does('seeChildStories')).items).toMatchObject([{ turnId, title: TITLE }])
    const opened = await meera.does('seeChildStory', { turnId })
    expect(opened.scenes).toHaveLength(1)
    expect(await place.open(opened.url)).not.toBeNull()
    await meera.cannot('seeCircles', {}, 'child_view_open')

    say('Arjun turns the show off on his own phone. The child’s story closes until Meera has looked again.')
    await arjun.does('directShow', { turnId, status: 'off', keepScenes: [] })
    expect((await meera.does('seeChildStories')).items).toEqual([])
    await meera.cannot('seeChildStory', { turnId })

    say('The child can’t get out by guessing. Meera can, with her password.')
    await meera.cannot('leaveChildView', { proof: { password: 'a-guess-by-a-child' } }, 'wrong_credentials')
    await meera.does('leaveChildView', { proof: { password: meera.login?.password ?? '' } })
    await meera.cannot('seeChildView', {}, 'sign_in_required')
    expect((await meera.does('seeShelf', { childId: child.id })).items).toMatchObject([{ isOpen: false }])

    say('She takes the story off. The story itself stays with the family.')
    await meera.does('takeOffShelf', { childId: child.id, turnId })
    expect((await meera.does('seeShelf', { childId: child.id })).items).toEqual([])
    await arjun.does('play', { turnId })
    for (const name of ['seeChildStories', 'startLeavingChildView'] as const) {
      await arjun.cannot(name, {}, 'sign_in_required')
      await phone().cannot(name, {}, 'sign_in_required')
    }
  },
)

journey('A sad story isn’t for a child', { rules: ['17.2'], needs: ['planted'] }, async (all) => {
  const { say, place } = all
  const family = await kuttimasFamily(all)
  const { meera, child } = family
  say('What Appa tells is judged sad. Meera can hear it, and can’t put it on her daughter’s shelf.')
  place.planted.judges({ kind: 'memory', mood: 'sad' })
  const sad = await appaTells(all, family, true)
  await meera.does('play', { turnId: sad.storyId })
  const about = { childId: child.id, turnId: sad.storyId, title: TITLE }
  await meera.cannot('previewForChild', about, 'not_for_children')
})

journey(
  'Whoever holds a phone in a child’s view can do nothing else with it',
  { rules: ['17.3', '17.6'], needs: ['ai', 'rehearsal'] },
  async (all) => {
    const { say, everybody, place } = all
    const family = await kuttimasFamily(all)
    const { meera, child } = family
    await shelves(family, await appaTells(all, family, true))

    say('Kamala has only a passkey, and hands her phone to her grandson. He tries everything there is.')
    const kamala = await all.arrivesWithPasskey('Kamala')
    const home = await kamala.does('startCircle', { name: 'Kamala’s' })
    const grandson = await kamala.does('createChild', { circleId: home.id, ...KUTTIMA, name: 'Kannan' })
    await kamala.does('openChildView', { childId: grandson.id })
    await meera.does('openChildView', { childId: child.id })
    for (const held of [kamala, meera]) await expectAllRefused(held, 'child_view_open', isForAChild)

    say('Kamala leaves with her passkey, asked for just this. The one of somebody else doesn’t do.')
    const { options } = await kamala.does('startLeavingChildView')
    await meera.cannot(
      'leaveChildView',
      { proof: { passkey: await kamala.keys.get(options, place) } },
      'wrong_credentials',
    )
    const { options: again } = await kamala.does('startLeavingChildView')
    await kamala.does('leaveChildView', { proof: { passkey: await kamala.keys.get(again, place) } })
    expect(await kamala.does('seeCircles')).toMatchObject({ items: [{ name: 'Kamala’s' }] })
    await meera.does('leaveChildView', { proof: { password: meera.login?.password ?? '' } })
    expect(everybody).toContain(kamala)
  },
)

journey(
  'Ten minutes, and then good night',
  { rules: ['17.6', '17.12', '17.13'], needs: ['ai', 'rehearsal', 'time'] },
  async (all) => {
    const { say, place, phone } = all
    const family = await kuttimasFamily(all)
    const { arjun, meera, child } = family
    const told = await appaTells(all, family, true)
    await shelves(family, told)
    const about = { childId: child.id }
    const login = { email: meera.login?.email ?? '', password: meera.login?.password ?? '' }
    const herOther = phone()
    await herOther.does('signIn', login)

    say('Meera hands her phone over for ten minutes. On her other phone she sees that it is in the child’s view.')
    expect(await herOther.does('seeChildPhones', about)).toEqual({ openOn: [], lastTimeLimit: null })
    const opened = await meera.does('openChildView', { ...about, timeLimit: '10_minutes' })
    expect(opened.secondsLeft).toBeGreaterThan(9 * 60)
    expect(await herOther.does('seeChildPhones', about)).toEqual({
      openOn: [{ until: expect.any(String) as string }],
      lastTimeLimit: '10_minutes',
    })
    for (const name of ['seeChildPhones', 'endChildViews'] as const) await arjun.cannot(name, about)

    say('Ten minutes later nothing opens any more. The phone stays the child’s until Meera says who she is.')
    await meera.does('seeChildStory', { turnId: told.storyId })
    await place.minutesPass(10)
    expect(await meera.does('seeChildView')).toEqual({ name: 'Kuttima', secondsLeft: 0 })
    expect((await meera.does('seeChildStories')).items).toEqual([])
    await meera.cannot('seeChildStory', { turnId: told.storyId })
    await meera.cannot('openChildView', { ...about, timeLimit: '30_minutes' }, 'child_view_open')
    await meera.does('leaveChildView', { proof: { password: login.password } })

    say('She gives her a little more. Then dinner is ready, and she ends it from her other phone.')
    await meera.does('openChildView', { ...about, timeLimit: '20_minutes' })
    await meera.does('seeChildStory', { turnId: told.storyId })
    await herOther.does('endChildViews', about)
    expect(await meera.does('seeChildView')).toEqual({ name: 'Kuttima', secondsLeft: 0, endedByParent: true })
    await meera.cannot('seeChildStory', { turnId: told.storyId })
    await meera.cannot('seeCircles', {}, 'child_view_open')
  },
)
