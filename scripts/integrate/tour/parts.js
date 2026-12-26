import { FLOWS } from '../flows.js'

/** The parts of a tour, by who has the phone. */
export const PARTS = [
  { id: 'tournobody', title: 'Nobody is signed in' },
  { id: 'tournew', title: 'Somebody new' },
  { id: 'tourinvited', title: 'Somebody who is invited' },
  { id: 'tourmember', title: 'Arjun, with his family' },
  { id: 'tourlink', title: 'Appa, with a private link' },
]

/**
 * Whether a flow that every design has isn't there to its end. Then the tour is a part of the whole film too.
 *
 * @param {{ id: string, stoppedAt: number | null }[]} flows
 */
export const isNeeded = (flows) => FLOWS.some(({ id }) => flows.find((flow) => flow.id === id)?.stoppedAt !== null)

/** Said below a page in the film, and in the comment. Only these, so none of it is somebody else's. */
export const TROUBLES = {
  empty: 'It shows nothing',
  fails: 'The backend fails here',
  broke: 'Something in this page breaks',
  wrong: 'It says that something is wrong',
  odd: 'It shows something that only a computer understands',
  little: 'There isn’t more on it yet',
  stuck: 'We couldn’t find a way on',
  same: 'Nothing happens after that',
}
