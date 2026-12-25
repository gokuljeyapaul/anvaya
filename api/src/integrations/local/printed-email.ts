import type { EmailPort } from '../ports'

/** Shows each email to whoever is building, because nobody will receive it. */
export function createPrintedEmail(print: (text: string) => void): EmailPort {
  return {
    send({ to, subject, text }) {
      print(`\n--- Email to ${to}: ${subject}\n\n${text}\n---\n`)
      return Promise.resolve()
    },
  }
}
