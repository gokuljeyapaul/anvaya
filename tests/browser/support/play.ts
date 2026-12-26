import { ARJUN, PAATI, PAATI_LOGIN } from '../../support/people'
import type { Person } from './steps'

/** Called after each thing that somebody did, with who and what. A film or a picture can be made there. */
export type Told = (who: 'Arjun' | 'Appa' | 'Kamala', what: string) => Promise<void> | void

interface Family {
  origin: string
  /** Each with a browser of their own. */
  arjun: Person
  appa: Person
  told?: Told
}

/** Long enough that nobody takes it for two quick taps. */
export const talks = () => new Promise((resolve) => setTimeout(resolve, 2500))

export async function signsIn({ origin, arjun, told = () => undefined }: Omit<Family, 'appa'>): Promise<void> {
  await arjun.open(`${origin}/`)
  await arjun.types('sign-in.email', ARJUN.email)
  await arjun.types('sign-in.password', ARJUN.password)
  await told('Arjun', 'types his email and password')
  await arjun.taps('sign-in.go')
  await arjun.sees('home.ask')
  await told('Arjun', 'is at home')
}

/**
 * Arjun asks, Appa answers, Arjun listens. Knows only the names of the steps, so it plays any design. Arjun's account
 * and a circle with Appa in it have to be there already.
 */
export async function asksAnswersListens({ origin, arjun, appa, told = () => undefined }: Family): Promise<void> {
  await signsIn({ origin, arjun, told })

  await arjun.taps('home.ask')
  await arjun.sees('ask.record')
  if (await arjun.isThere('ask.who')) await arjun.taps('ask.who')
  await told('Arjun', 'chooses Appa')
  await arjun.taps('ask.record')
  await arjun.sees('ask.stop')
  await talks()
  await told('Arjun', 'asks his question aloud')
  await arjun.taps('ask.stop')
  await arjun.taps('ask.play-back')
  await told('Arjun', 'hears it first')
  await arjun.taps('ask.send')
  const link = await arjun.reads('ask.link')
  await told('Arjun', 'gets a link for Appa')

  await appa.open(link)
  await appa.sees('answer.open')
  await told('Appa', 'opens the link, without an account')
  await appa.taps('answer.open')
  await appa.sees('answer.question')
  await told('Appa', 'hears the question')
  await appa.taps('answer.record')
  await appa.sees('answer.stop')
  await talks()
  await told('Appa', 'presses the big button and talks')
  await appa.taps('answer.stop')
  await appa.taps('answer.play-back')
  await told('Appa', 'hears his own story')
  await appa.taps('answer.ai-yes')
  await told('Appa', 'lets Anvaya write it down')
  await appa.taps('answer.send')
  await appa.sees('answer.thanks')
  await told('Appa', 'has sent it')

  await arjun.open(`${origin}/`)
  await arjun.sees('home.new-answer')
  await told('Arjun', 'sees that Appa has answered')
  await arjun.taps('home.new-answer')
  await arjun.taps('listen.play')
  await arjun.sees('listen.words')
  await told('Arjun', 'listens, and reads along')
  await arjun.taps('listen.yes-its-them')
  await arjun.sees('listen.ask-next')
  await told('Arjun', 'says that it is Appa')
}

interface NewFamily {
  origin: string
  /** Each with a browser of their own, and no account yet. */
  arjun: Person
  kamala: Person
  told?: Told
}

/** Opens what is optional in some designs, if it is there. */
async function opens(person: Person, step: string, then: string): Promise<void> {
  await person.seesOneOf(step, then)
  if (!(await person.isThere(then))) await person.taps(step)
}

/** Arjun opens an account and a circle, and invites Kamala, who joins from the link. */
export async function aFamilyBegins({ origin, arjun, kamala, told = () => undefined }: NewFamily): Promise<void> {
  await arjun.open(`${origin}/`)
  await opens(arjun, 'sign-up.open', 'sign-up.name')
  await arjun.types('sign-up.name', ARJUN.name)
  await arjun.types('sign-up.email', ARJUN.email)
  await arjun.types('sign-up.password', ARJUN.password)
  await told('Arjun', 'opens an account')
  await arjun.taps('sign-up.go')
  await arjun.types('circle.name', 'Raman family')
  await told('Arjun', 'starts a circle')
  await arjun.taps('circle.start')
  await arjun.sees('home.ask')
  await arjun.seesOneOf('invite.open', 'circle.open')
  await told('Arjun', 'has a circle')
  await opens(arjun, 'circle.open', 'invite.open')
  await arjun.taps('invite.open')
  await arjun.types('invite.name', PAATI.name)
  await told('Arjun', 'invites Kamala')
  await arjun.taps('invite.go')
  const link = await arjun.reads('invite.link')
  await told('Arjun', 'gets a link for Kamala')

  await kamala.open(link)
  await kamala.sees('join.password')
  await told('Kamala', 'opens the invitation')
  if (await kamala.isThere('join.email')) await kamala.types('join.email', PAATI_LOGIN.email)
  await kamala.types('join.password', PAATI_LOGIN.password)
  await kamala.taps('join.go')
  await kamala.sees('home.ask')
  await told('Kamala', 'has joined')
}

/** Arjun asks Kamala, who has an account, and she tells her story there. */
export async function kamalaTells({ origin, arjun, kamala, told = () => undefined }: NewFamily): Promise<void> {
  await arjun.open(`${origin}/`)
  await arjun.taps('home.ask')
  await arjun.sees('ask.record')
  if (await arjun.isThere('ask.who')) await arjun.taps('ask.who')
  await arjun.taps('ask.record')
  await arjun.sees('ask.stop')
  await talks()
  await arjun.taps('ask.stop')
  await arjun.taps('ask.send')
  await told('Arjun', 'asks Kamala')

  await kamala.open(`${origin}/`)
  await kamala.sees('home.new-question')
  await told('Kamala', 'sees a question')
  await kamala.taps('home.new-question')
  await opens(kamala, 'listen.tell', 'answer.record')
  await told('Kamala', 'opens it')
  await kamala.taps('answer.record')
  await kamala.sees('answer.stop')
  await talks()
  await kamala.taps('answer.stop')
  await kamala.sees('answer.play-back')
  await kamala.taps('answer.ai-yes')
  await told('Kamala', 'has told her story')
  await kamala.taps('answer.send')
  await kamala.sees('answer.thanks')
  await told('Kamala', 'has sent it')

  await arjun.open(`${origin}/`)
  await arjun.sees('home.new-answer')
  await told('Arjun', 'sees that Kamala has answered')
}
