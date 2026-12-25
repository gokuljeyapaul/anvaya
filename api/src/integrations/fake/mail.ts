import type { EmailPort } from '../ports'

export interface FakeEmail extends EmailPort {
  sent: { to: string; subject: string; text: string }[]
  broken: boolean
}

export function createFakeEmail(): FakeEmail {
  const fake: FakeEmail = {
    sent: [],
    broken: false,
    send({ to, subject, text }) {
      if (fake.broken) return Promise.reject(new Error(`Could not reach ${to}`))
      fake.sent.push({ to, subject, text })
      return Promise.resolve()
    },
  }
  return fake
}
