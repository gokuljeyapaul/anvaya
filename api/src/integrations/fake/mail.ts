import type { EmailPort } from '../ports'

export interface FakeEmail extends EmailPort {
  sent: { to: string; subject: string; text: string }[]
  broken: boolean
}

export function createFakeEmail(): FakeEmail {
  const fake: FakeEmail = {
    sent: [],
    broken: false,
    send(message) {
      if (fake.broken) return Promise.reject(new Error(`Could not reach ${message.to}`))
      fake.sent.push(message)
      return Promise.resolve()
    },
  }
  return fake
}
