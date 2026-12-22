/*
 * Email. No provider is chosen yet: in development each email is printed in
 * the API's terminal, and in production sending refuses, so a code is never
 * lost or logged without anyone noticing.
 */
export type Mail = { to: string; subject: string; body: string }

type Sender = (mail: Mail) => Promise<void>

const printed: Sender = async (mail) => {
  if (process.env.NODE_ENV === 'production') throw new Error('No email provider is set up yet')
  console.log(`\n--- email to ${mail.to}\n${mail.subject}\n\n${mail.body}\n---\n`)
}

let sender: Sender = printed

export const sendMail = (mail: Mail) => sender(mail)

/** For tests: catch the emails instead. */
export const setSender = (s: Sender) => void (sender = s)
