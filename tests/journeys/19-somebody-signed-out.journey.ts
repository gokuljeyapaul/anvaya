import { theRamans } from './support/doings'
import { journey } from './support/journey'
import { expectAllRefused, isForAChild, needsNoSession } from './support/trying-everything'
import { contract } from '@anvaya/shared'

const who = (name: keyof typeof contract) => contract[name].access.who

journey('Somebody without an account tries everything there is', { rules: ['7.1', '8.1'] }, async (all) => {
  const { say, phone } = all
  const { arjun } = await theRamans(all)

  say('Every single request is refused, whether what they ask for is there or not.')
  await expectAllRefused(phone(), 'sign_in_required', needsNoSession)

  say('Without a private link or an invitation, those pages are closed as well, and an account doesn’t open them.')
  const [link, invitation] = ['link_holder', 'invitation_holder']
  for (const somebody of [phone(), arjun]) {
    await expectAllRefused(somebody, 'sign_in_required', (name) => ![link, invitation].includes(who(name)))
  }

  say('Someone with an account isn’t a child: what is meant for a child’s phone is closed to them.')
  await expectAllRefused(arjun, 'sign_in_required', (name) => !isForAChild(name))
})
