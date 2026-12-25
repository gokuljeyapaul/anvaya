import { expect } from 'vitest'
import { invites, linkIn, posts, theRamans, writes } from './support/doings'
import { journey } from './support/journey'
import { newKeys } from './support/keys'
import { closesAccount, comesInOn } from './support/person'
import type { Person } from './support/person'

journey(
  'Kamala does everything without an email or a password',
  { rules: ['1.1', '8.6', '20.1', '20.3', '20.5', '20.7', '20.8', '20.12'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)

    say('She joins Arjun’s circle with a passkey on her phone. She types nothing but the name she gives that phone.')
    const kamala = await all.joinsWithPasskey('Kamala', await invites(arjun, circle, 'Kamala'))
    await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun, meera, ravi, kamala])
    const post = await posts(kamala, 'I am here!', [circle])
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi, kamala])

    say('She comes in on a tablet with the same passkey. On a website that only looks like ours, it is worth nothing.')
    const tablet = phone('Kamala’s tablet')
    await comesInOn(all, kamala, tablet)
    expect((await tablet.does('seeProfile')).id).toBe(kamala.id)
    const { options } = await tablet.does('startPasskeySignIn')
    const stolen = await kamala.keys.get(options, { origin: 'https://anvaya.invalid' })
    await phone().cannot('finishPasskeySignIn', { passkey: stolen }, 'wrong_credentials')

    say('She adds the tablet as a second way in. Its passkey needs a proof that it is her.')
    const proof = await kamala.proves('add_passkey')
    const { options: toMake } = await kamala.does('startPasskey', { proof })
    const passkey = await newKeys().create(toMake, place)
    const added = await kamala.does('finishPasskey', { passkeyName: 'The tablet', passkey })
    const ways = await kamala.does('seeWaysIn')
    expect(ways.passkeys.map(({ name }) => name)).toContain('The tablet')
    expect(ways).toMatchObject({ hasPassword: false, hasRecoveryCode: true })

    say('The tablet is lost. She removes it, and that ends the recovery code too. Meera can’t remove anything of hers.')
    const hers = { password: meera.login?.password ?? '' }
    await meera.cannot('removePasskey', { passkeyId: added.id, proof: hers })
    await kamala.does('removePasskey', { passkeyId: added.id, proof: await kamala.proves('remove_passkey') })
    await phone().cannot('startRecovery', { code: kamala.recoveryCode ?? '' }, 'wrong_credentials')
    expect(await kamala.does('seeWaysIn')).toMatchObject({ hasRecoveryCode: false, recoveryCodeMadeAt: null })
    const [last] = (await kamala.does('seeWaysIn')).passkeys
    const removal = { passkeyId: last?.id ?? added.id, proof: await kamala.proves('remove_passkey') }
    await kamala.cannot('removePasskey', removal, 'last_way_in')

    say('She gets a new code. Then her phone falls into the well, and the code brings her back on another one, once.')
    const { recoveryCode: code } = await kamala.does('newRecoveryCode', {
      proof: await kamala.proves('new_recovery_code'),
    })
    const [another, keys] = [phone('Kamala'), newKeys()]
    const { options: toRecover } = await another.does('startRecovery', { code })
    const made = await keys.create(toRecover, place)
    const back = await another.does('finishRecovery', { code, passkeyName: 'My new phone', passkey: made })
    expect(back.person.id).toBe(kamala.id)
    await phone().cannot('startRecovery', { code }, 'wrong_credentials')
    await phone().cannot('finishRecovery', { code, passkeyName: 'Mine now', passkey: made }, 'wrong_credentials')
    Object.assign(kamala, another, { keys })

    say('Arjun writes to her as to anybody else, and at the end she closes her account with the passkey.')
    const letter = await writes(arjun, circle, kamala, { text: 'Good that you are back' })
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun, kamala])
    await closesAccount(kamala)
    const { options: tooLate } = await phone().does('startPasskeySignIn')
    await phone().cannot('finishPasskeySignIn', { passkey: await keys.get(tooLate, place) }, 'wrong_credentials')
    await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun, meera, ravi])
  },
)

journey(
  'Meera changes her password after somebody has seen it',
  { rules: ['1.1', '8.1', '8.5', '20.6', '20.11'] },
  async (all) => {
    const { say, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)
    const old = { email: meera.login?.email ?? '', password: meera.login?.password ?? '' }
    const post = await posts(arjun, 'For the family', [circle])
    const thief = phone('whoever has her password')
    await thief.does('signIn', old)
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    await thief.does('seePost', { postId: post.id })

    say('A wrong password proves nothing, even on her own phone.')
    const password = 'jasmine-by-the-well'
    await meera.cannot('addPassword', { password, proof: { password: 'a-wrong-guess' } }, 'wrong_credentials')
    await meera.cannot('startPasskey', { proof: { password: 'a-wrong-guess' } }, 'wrong_credentials')
    await meera.cannot('newRecoveryCode', { proof: { password: 'a-wrong-guess' } }, 'wrong_credentials')

    say('With the right one she chooses another. The other phone is out at once, and the old password opens nothing.')
    await meera.does('addPassword', { password, proof: { password: old.password } })
    meera.login = { email: old.email, password }
    await thief.cannot('seePost', { postId: post.id }, 'sign_in_required')
    await phone().cannot('signIn', old, 'wrong_credentials')
    await meera.does('seePost', { postId: post.id })

    say('She signs in on a tablet and forgets it at a friend’s. From her phone she signs out everywhere else.')
    const tablet = phone('Meera’s tablet')
    await tablet.does('signIn', meera.login)
    await meera.does('signOutOthers')
    await tablet.cannot('seeProfile', {}, 'sign_in_required')
    await meera.does('seeProfile')

    say('She signs out herself, and in again. Asking who is there says no more about her email than about any other.')
    await meera.does('signOut')
    await meera.cannot('seeCircles', {}, 'sign_in_required')
    await meera.cannot('signIn', { ...meera.login, email: `nobody.${old.email}` }, 'wrong_credentials')
    await meera.does('signIn', meera.login)
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
  },
)

journey(
  'Meera has forgotten her password and gets a link by email',
  { rules: ['8.4', '8.7'], needs: ['emails'] },
  async (all) => {
    const { say, place, phone } = all
    const { meera } = await theRamans(all)
    const old = { email: meera.login?.email ?? '', password: meera.login?.password ?? '' }
    const { recoveryCode } = await meera.does('newRecoveryCode', { proof: { password: old.password } })

    say('Whoever asks for a link hears the same, whether there is an account or not.')
    const anyPhone = phone()
    await anyPhone.does('requestPasswordReset', { email: `nobody.${old.email}` })
    await anyPhone.does('requestPasswordReset', old)
    const link = linkIn(await place.emailsTo(old.email), 'reset-password')
    const token = link.slice(link.indexOf('#') + 1)

    say('She chooses a new password. Every phone is signed out, and the recovery code is gone.')
    const password = 'the-lamp-by-the-river'
    await anyPhone.does('finishPasswordReset', { token, password })
    meera.login = { email: old.email, password }
    await meera.cannot('seeProfile', {}, 'sign_in_required')
    await phone().cannot('signIn', old, 'wrong_credentials')
    await phone().cannot('startRecovery', { code: recoveryCode }, 'wrong_credentials')

    say('The link works no second time. The new password does.')
    await anyPhone.cannot('finishPasswordReset', { token, password: 'and-one-more-time' }, 'link_unusable')
    await meera.does('signIn', meera.login)
  },
)

journey(
  'What a phone is asked to sign is good for five minutes, and only for one thing',
  { rules: ['20.2', '20.4'], needs: ['time'] },
  async (all) => {
    const { say, place, phone, arrivesWithPasskey } = all
    const kamala: Person = await arrivesWithPasskey('Kamala')

    say('Kamala starts to sign in, and goes to make tea. Six minutes later she has to start again.')
    const tablet = phone('Kamala’s tablet')
    const { options } = await tablet.does('startPasskeySignIn')
    const late = await kamala.keys.get(options, place)
    await place.minutesPass(6)
    await tablet.cannot('finishPasskeySignIn', { passkey: late }, 'wrong_credentials')
    await comesInOn(all, kamala, tablet)

    say('What she signed to come in can’t close her account.')
    const { options: again } = await tablet.does('startPasskeySignIn')
    const toComeIn = { passkey: await kamala.keys.get(again, place) }
    await kamala.cannot('closeAccount', { proof: toComeIn }, 'wrong_credentials')
    await kamala.does('seeProfile')
  },
)

journey(
  'One home opens ten accounts on one day, and no more',
  { rules: ['20.9', '20.10'], needs: ['time'] },
  async (all) => {
    const { say, place, phone, arrives } = all
    say('Ten people open an account from one home. The eleventh has to wait, but everybody there can still sign in.')
    const [first] = await Promise.all(Array.from({ length: 10 }, (_, n) => arrives(`Cousin${String(n)}`)))
    const eleventh = {
      name: 'Diya',
      email: `diya.${all.run}@journeys.invalid`,
      password: 'one-too-many',
      language: 'en-IN',
    }
    await phone('Diya').cannot('signUp', eleventh as never, 'too_many_tries')
    await phone().does('signIn', first?.login ?? { email: '', password: '' })

    say('The next day it works.')
    await place.daysPass(1)
    await arrives('Diya')
  },
)
