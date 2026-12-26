import { expect } from 'vitest'
import { APPA, invites, linkIn, posts, theRamans, withoutAccount } from './support/doings'
import { journey } from './support/journey'
import { emailOf } from './support/person'

journey(
  'Arjun opens a circle and asks his family in',
  { rules: ['1.1', '1.2', '8.1', '9.2', '9.4', '9.5', '11.4', '11.7', '11.9', '11.10'] },
  async ({ say, place, phone, arrives, joins, onlyTheseSee }) => {
    say('Arjun opens an account with his email, and Nila, who lives next door, opens one too.')
    const arjun = await arrives('Arjun')
    const nila = await arrives('Nila')
    const { agreedAt } = await arjun.does('seeAgreement')
    expect(agreedAt, 'he heard that what he shares is checked first').not.toBeNull()
    await arjun.does('agree')
    expect((await arjun.does('seeAgreement')).agreedAt).toBe(agreedAt)

    say('He starts a circle and puts Appa in it, who has no account and needs none.')
    const circle = await arjun.does('startCircle', { name: 'Raman family', teller: APPA })
    const appaId = withoutAccount(circle)
    await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun])

    say('He passes a link on to Meera. Looking at it adds nobody, and whoever uses it first has joined.')
    const link = await invites(arjun, circle, 'Meera')
    const meerasPhone = phone('Meera')
    expect(await meerasPhone.with(link).does('seeInvitation')).toMatchObject({
      invitedBy: 'Arjun',
      circleName: 'Raman family',
    })
    await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun])
    const meera = await joins('Meera', link)
    await phone()
      .with(link)
      .cannot('join', { password: 'a-second-somebody', email: 'x@journeys.invalid' }, 'link_unusable')
    await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun, meera])

    say('Everybody in the circle sees that she joined, and who asked her.')
    const { items } = await arjun.does('seeMembers', { circleId: circle.id })
    expect(items.find(({ id }) => id === meera.id)).toMatchObject({ name: 'Meera', role: 'member', joined: true })
    const who = { circleId: circle.id, personId: meera.id }
    expect((await arjun.does('seeMember', who)).invitedBy).toMatchObject({ name: 'Arjun' })
    await nila.cannot('seeMembers', { circleId: circle.id })
    await nila.cannot('seeMember', who)

    say('She calls him "Anna", and nobody else is told.')
    const he = { circleId: circle.id, personId: arjun.id }
    await meera.does('changeRelationship', { ...he, callName: 'Anna' })
    expect((await meera.does('seeMember', he)).callName).toBe('Anna')
    expect((await arjun.does('seeMember', he)).callName).toBeNull()
    await nila.cannot('changeRelationship', { ...he, callName: 'Anna' })

    say('Arjun corrects how Appa is spelt, and renames the circle. Meera runs nothing here, so she can do neither.')
    const correction = { circleId: circle.id, personId: appaId, name: 'S. Raman' }
    await meera.cannot('changeMember', correction)
    await arjun.does('changeMember', correction)
    await arjun.cannot('changeMember', { ...correction, personId: meera.id }, 'invalid_request')
    await meera.cannot('changeCircle', { circleId: circle.id, name: 'Meera’s family' })
    await arjun.does('changeCircle', { circleId: circle.id, name: 'The Ramans' })
    const seen = await place.eventually(async () => meera.does('seeCircle', { circleId: circle.id }))
    expect(seen).toMatchObject({ name: 'The Ramans' })
    expect(seen.members.map(({ name }) => name).toSorted()).toEqual(['Arjun', 'Meera', 'S. Raman'])

    say('Meera says where she lives. The others see her city, and never her time zone.')
    await meera.does('updateProfile', {
      name: 'Meera',
      language: 'hi-IN',
      city: { name: 'Singapore', country: 'SG' },
      timeZone: 'Asia/Singapore',
      pictureId: null,
    })
    expect(await meera.does('seeProfile')).toMatchObject({ language: 'hi-IN', timeZone: 'Asia/Singapore' })
    const asSeen = await arjun.does('seeMember', who)
    expect(asSeen.city).toEqual({ name: 'Singapore', country: 'SG' })
    expect(JSON.stringify(asSeen)).not.toContain('Asia/Singapore')
  },
)

journey(
  'Arjun invites people by email, and changes his mind about one',
  { rules: ['9.1', '9.2', '9.10', '11.8'], needs: ['emails', 'time'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, circle } = await theRamans(all)
    const byEmail = async (name: string) => {
      const who = { kind: 'new', name, callName: name, language: 'en-IN' } as const
      const { linkUrl } = await arjun.does('invite', { circleId: circle.id, email: emailOf(all, name), who })
      expect(linkUrl, 'a link that only the email may have').toBeNull()
      return linkIn(await place.emailsTo(emailOf(all, name)), 'join')
    }

    say(
      'He invites Kavya and Dev by email. Only he sees which emails, and Meera, who runs nothing, sees no list at all.',
    )
    const [kavyas, devs] = [await byEmail('Kavya'), await byEmail('Dev')]
    const invited = await arjun.does('seeInvitations', { circleId: circle.id })
    expect(invited.items.map(({ name, email }) => [name, email]).toSorted()).toEqual([
      ['Dev', emailOf(all, 'Dev')],
      ['Kavya', emailOf(all, 'Kavya')],
    ])
    for (const token of [kavyas, devs]) expect(JSON.stringify(invited)).not.toContain(token.split('#')[1])
    await meera.cannot('seeInvitations', { circleId: circle.id })
    await meera.cannot('invite', {
      circleId: circle.id,
      who: { kind: 'new', name: 'Diya', callName: 'Diya', language: 'en-IN' },
    })

    say('He takes Dev’s back. That link is now as dead as one that never was.')
    const devsPlace = invited.items.find(({ name }) => name === 'Dev')
    const which = { circleId: circle.id, invitationId: devsPlace?.id ?? '' }
    await meera.cannot('takeBackInvitation', which)
    await arjun.does('takeBackInvitation', which)
    await phone().with(devs).cannot('seeInvitation', {}, 'link_unusable')
    await phone().with(devs).cannot('declineInvitation', {}, 'link_unusable')

    say('Nila, who has another email, can’t use Kavya’s invitation. Kavya joins with it, and it works only once.')
    expect((await nila.with(kavyas).tries('acceptInvitation', {})).ok).toBe(false)
    const kavya = await all.joins('Kavya', kavyas, true)
    await phone().with(kavyas).cannot('startPasskeyJoin', {}, 'link_unusable')
    await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun, meera, ravi, kavya])

    say('Priya says no, and Sita forgets hers for more than a week. Neither is in the circle, and neither link works.')
    const [priyas, sitas] = [await byEmail('Priya'), await byEmail('Sita')]
    await phone('Priya').with(priyas).does('declineInvitation')
    await phone('Priya').with(priyas).cannot('seeInvitation', {}, 'link_unusable')
    await place.daysPass(8)
    await phone('Sita').with(sitas).cannot('join', { password: 'too-late-by-a-day' }, 'link_unusable')
    expect((await arjun.does('seeInvitations', { circleId: circle.id })).items).toEqual([])
    expect((await arjun.does('seeCircle', { circleId: circle.id })).members.map(({ name }) => name)).not.toContain(
      'Sita',
    )
  },
)

journey('One person in many circles', { rules: ['8.5', '9.3', '11.1', '11.2', '11.3', '11.5'] }, async (all) => {
  const { say, onlyTheseSee } = all
  const { arjun, meera, ravi, nila, circle } = await theRamans(all)

  say('Meera starts a circle for the cousins. Ravi has an account already, so he only has to say yes to her link.')
  const cousins = await meera.does('startCircle', { name: 'Cousins' })
  const link = await invites(meera, cousins, 'Ravi')
  await ravi.with(link).does('acceptInvitation')
  await nila.with(link).cannot('acceptInvitation', {}, 'link_unusable')
  await onlyTheseSee({ kind: 'circle', id: cousins.id }, [meera, ravi])
  await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun, meera, ravi])

  say(
    'Neither circle shows that the other exists. Arjun doesn’t hear of the cousins, though he shares a circle with both.',
  )
  const seen = JSON.stringify([
    await arjun.does('seeCircle', { circleId: circle.id }),
    await arjun.does('seeMember', { circleId: circle.id, personId: meera.id }),
  ])
  expect(seen).not.toContain('Cousins')
  expect(seen).not.toContain(cousins.id)

  say('What is posted among the cousins stays there.')
  const post = await posts(ravi, 'The surprise for Arjun is ready', [cousins])
  await onlyTheseSee({ kind: 'post', id: post.id }, [meera, ravi])

  say('Meera makes Ravi run the cousins with her, and only then can she stop. Somebody always runs it.')
  const herself = { circleId: cousins.id, personId: meera.id, role: 'member' } as const
  await meera.cannot('changeMember', herself, 'last_core_member')
  await meera.cannot('leaveCircle', { circleId: cousins.id }, 'last_core_member')
  await meera.does('changeMember', { circleId: cousins.id, personId: ravi.id, role: 'core' })
  await meera.does('changeMember', herself)
  await meera.cannot('changeCircle', { circleId: cousins.id, name: 'Mine' })

  say('Ravi takes Meera out of the cousins. She loses all of it at once, and keeps the family.')
  await nila.cannot('removeMember', { circleId: cousins.id, personId: meera.id })
  await ravi.does('removeMember', { circleId: cousins.id, personId: meera.id })
  await onlyTheseSee({ kind: 'circle', id: cousins.id }, [ravi])
  await onlyTheseSee({ kind: 'post', id: post.id }, [ravi])
  await onlyTheseSee({ kind: 'circle', id: circle.id }, [arjun, meera, ravi])
})
