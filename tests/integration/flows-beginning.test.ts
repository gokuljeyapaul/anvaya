import { NewPasskey, UsedPasskey } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAsk } from '../../web/src/flows/ask'
import { loadHome } from '../../web/src/flows/home'
import { createInvite } from '../../web/src/flows/invite'
import { createJoin } from '../../web/src/flows/join'
import type { Passkeys } from '../../web/src/flows/passkeys'
import { createSignIn } from '../../web/src/flows/sign-in'
import { createSignUp } from '../../web/src/flows/sign-up'
import { createStartCircle } from '../../web/src/flows/start-circle'
import { createTell } from '../../web/src/flows/tell'
import { holding, linkTokenIn } from '../support/browser'
import { createMemoryDrafts } from '../support/drafts'
import { fakeMicrophone, fakeSound, NO_PASSKEYS } from '../support/flows'
import { ARJUN, must } from '../support/people'
import { newPhone } from '../support/software-passkey'
import type { CreateOptions, GetOptions } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Two quick taps are no recording, so a test has to talk for a moment. */
const talk = () => new Promise((resolve) => setTimeout(resolve, 1100))

function passkeysOfAPhone(): Passkeys {
  const phone = newPhone()
  return {
    possible: () => true,
    deviceName: () => 'Android',
    create: async (options) => NewPasskey.parse(await phone.create(options as CreateOptions)),
    use: async (options) => UsedPasskey.parse(await phone.get(options as GetOptions)),
  }
}

describe('a family begins, with the real backend', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('Arjun opens an account and a circle, Kamala joins with a passkey, and tells a story', async () => {
    const arjun = world.browser()
    const signUp = createSignUp(arjun, NO_PASSKEYS)
    await signUp.withPassword(ARJUN)
    expect(signUp.now()).toEqual({ show: 'signed_in' })
    const starting = createStartCircle(arjun)
    await starting.start('Raman family')
    const started = starting.now()
    if (started.show !== 'started') throw new Error(`Starting a circle shows ${JSON.stringify(started)}`)

    const inviting = createInvite({ call: arjun, circleId: started.circle.id })
    await inviting.open()
    await inviting.invite({ name: 'Kamala', callName: 'Paati', language: 'ta-IN' })
    const invited = inviting.now()
    if (invited.show !== 'invited' || !invited.linkUrl) throw new Error(`Inviting shows ${JSON.stringify(invited)}`)

    const kamala = world.browser()
    const phone = passkeysOfAPhone()
    const joining = createJoin(holding(kamala, linkTokenIn(invited.linkUrl)), phone)
    await joining.open()
    const invitation = { invitedBy: 'Arjun', circleName: 'Raman family', name: 'Kamala' }
    expect(joining.now()).toMatchObject({ show: 'invitation', invitation, me: null })
    await joining.withPasskey()
    expect(joining.now()).toMatchObject({ show: 'recovery_code' })

    // Later, on the same phone and without typing.
    const later = world.browser()
    const signIn = createSignIn(later, phone)
    await signIn.withPasskey()
    expect(signIn.now()).toMatchObject({ show: 'signed_in', me: { name: 'Kamala' } })

    const asking = createAsk({ call: arjun, put: world.put, listen: fakeMicrophone().listen, sound: fakeSound })
    await asking.open()
    asking.write('What did your kitchen smell of?')
    await asking.send()
    expect(asking.now()).toMatchObject({ show: 'sent', who: { name: 'Paati' }, reach: 'joined' })
    asking.close()
    await world.settle()

    const [news] = must(await loadHome(later)).news
    if (news?.kind !== 'question') throw new Error('Nobody told Kamala about the question')
    const tell = createTell({
      ...{ call: later, threadId: news.threadId, drafts: createMemoryDrafts(), put: world.put },
      ...{ listen: fakeMicrophone().listen, sound: fakeSound },
    })
    await tell.open()
    expect(tell.now()).toMatchObject({ show: 'question', mayAskAi: true, question: { author: { name: 'Arjun' } } })
    await tell.record()
    await talk()
    await tell.stop()
    tell.allowAi(true)
    await tell.send()
    expect(tell.now()).toMatchObject({ show: 'sent' })
    tell.close()
    await world.settle()
    expect(must(await loadHome(arjun)).news).toMatchObject([{ kind: 'story', from: { name: 'Paati' } }])
    expect(must(await loadHome(later)).news).toEqual([])
  }, 30_000)

  it('an email that has an account already is sent to sign in', async () => {
    await createSignUp(world.browser(), NO_PASSKEYS).withPassword(ARJUN)
    const again = createSignUp(world.browser(), NO_PASSKEYS)
    await again.withPassword({ ...ARJUN, password: 'another-password' })
    expect(again.now()).toMatchObject({ show: 'form', trouble: 'taken' })
  }, 30_000)
})
