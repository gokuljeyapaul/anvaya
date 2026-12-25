import { hashToken } from './access/secret-token'
import type { EmailPort } from './integrations/ports'

/** The email with a link for a new password. Nobody is asked to send one while nobody sends email. */
export const sendResetWith =
  (email: EmailPort | null) =>
  async (to: string, linkUrl: string): Promise<void> => {
    await email?.send({
      key: `password_reset/${await hashToken(linkUrl)}`,
      to,
      subject: 'Choose a new password',
      text: `This link works once, for an hour.\n\n${linkUrl}`,
    })
  }
