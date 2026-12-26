import { ARJUN } from '../../support/people'
import type { Person } from './steps'

/** Called after each thing that somebody did, with who and what. A film or a picture can be made there. */
export type Told = (who: 'Arjun' | 'Appa', what: string) => Promise<void> | void

interface Family {
  origin: string
  /** Each with a browser of their own. */
  arjun: Person
  appa: Person
  told?: Told
}

/** Long enough that nobody takes it for two quick taps. */
export const talks = () => new Promise((resolve) => setTimeout(resolve, 2500))

/**
 * Arjun asks, Appa answers, Arjun listens. Knows only the names of the steps, so it plays any design. Arjun's account
 * and a circle with Appa in it have to be there already.
 */
export async function asksAnswersListens({ origin, arjun, appa, told = () => undefined }: Family): Promise<void> {
  await arjun.open(`${origin}/`)
  await arjun.types('sign-in.email', ARJUN.email)
  await arjun.types('sign-in.password', ARJUN.password)
  await told('Arjun', 'types his email and password')
  await arjun.taps('sign-in.go')
  await arjun.sees('home.ask')
  await told('Arjun', 'is at home')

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
