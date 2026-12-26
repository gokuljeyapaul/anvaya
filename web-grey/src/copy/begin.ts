import type { EntryTrouble, NewcomerTrouble, StartCircleTrouble, TellTrouble } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'
import type { Copy } from '../../../web/src/flows/say'

const FAILED = "That didn't work. Please try again in a moment."
const OFFLINE = 'No connection. Please try again.'

const entry = {
  name: "That can't be a name. Please write it without a web address.",
  email: "That isn't an email address. Please check it.",
  password_too_short: 'Please choose a password with at least 10 characters.',
  password_too_long: 'That password is too long. Please choose a shorter one.',
  taken: 'There is an account with this email already. Sign in with its password instead.',
  no_passkey: 'No passkey was made. Try again, or use a password.',
  too_many_circles: 'You are in as many circles as one person can be. When you leave one, there is room again.',
  offline: OFFLINE,
  failed: FAILED,
}

/** How a family begins, and telling a story from an account. */
export const begin = {
  account: {
    name: 'Your name',
    email: 'Email',
    password: 'A new password',
    passwordHint: 'At least 10 characters.',
    language: 'The language you like to read',
    or: 'or',
    passkey: 'Use a passkey instead',
    passkeyHint: 'Nothing to remember: this phone knows you by your finger, your face or its code.',
  },
  signUp: {
    open: 'Open an account',
    title: 'Open an account',
    text: 'For you and the people you love.',
    go: 'Open my account',
    going: 'One moment…',
    trouble: {
      ...entry,
      too_many_tries: 'Too many new accounts today. Please try again tomorrow.',
    } satisfies Record<EntryTrouble, string>,
  },
  recovery: {
    title: 'Write this down',
    text: 'If you lose this phone, this code lets you back in. Nobody can show it to you again, not even us.',
    done: 'I have written it down',
  },
  start: {
    title: 'Start a circle',
    text: 'A circle is a family, or anybody who belongs together. Or ask somebody to invite you to theirs.',
    name: 'What is it called?',
    placeholder: 'Raman family',
    go: 'Start it',
    going: 'Starting…',
    seeCircles: 'See your circles',
    trouble: {
      name: entry.name,
      offline: OFFLINE,
      signed_out: 'You were signed out. Please load this page again.',
      not_found: FAILED,
      failed: FAILED,
      too_many_circles: entry.too_many_circles,
      already_sent: 'It was started already, with the name from before.',
    } satisfies Record<StartCircleTrouble, string>,
    onlyYou: say('{circle} has only you in it so far.'),
  },
  newcomer: {
    name: 'Their name',
    callName: 'What do you call them?',
    callNameHint: 'Such as Appa or Paati. Only you see this. You can leave it empty.',
    language: 'The language they like to read',
    circle: 'In which circle?',
    trouble: {
      name: entry.name,
      offline: OFFLINE,
      signed_out: 'You were signed out. Sign in, and then try again.',
      not_allowed: 'Only somebody who runs the circle can do this.',
      circle_full: 'This circle is full.',
      too_many_today: "That's all the invitations for today. Please try again tomorrow.",
      failed: FAILED,
    } satisfies Record<NewcomerTrouble, string>,
  },
  invite: {
    open: 'Invite somebody',
    title: 'Whom do you invite?',
    into: say('To {circle}'),
    here: 'Already here, without an account',
    theirPlace: say('Invite {name}'),
    somebodyNew: 'Somebody new',
    go: 'Make the invitation',
    going: 'Making it…',
    done: { title: say('Now send it to {name}') },
    emailed: 'The invitation is on its way.',
    once: byPeople('It works for one person. Whoever has it can join, so send it only to them.'),
    shareText: say('{name}, come and join us on Anvaya:'),
    another: 'Invite somebody else',
  },
  join: {
    title: say('{from} invites you'),
    text: say('To {circle}. You are {name} there.'),
    go: 'Join',
    going: 'One moment…',
    signedInAs: say('You are signed in as {name}.'),
    haveAccount: 'I have an account already',
    noAccount: "I don't have an account",
    decline: 'No, thank you',
    declined: { title: 'That is fine', text: 'You haven’t joined. You can close this page.' },
    unusable: {
      title: 'This invitation is closed',
      text: 'Perhaps it was used already, or it is too old. Please ask for a new one.',
    },
    trouble: {
      ...entry,
      too_many_tries:
        'Too many accounts came from this internet connection today. Your invitation is still good. It may work now with mobile data, or tomorrow.',
    } satisfies Record<EntryTrouble, string>,
  },
  add: {
    open: 'Somebody new',
    title: 'Who is it?',
    text: "They don't need an account. You send them a link, and they answer with their voice.",
    go: 'Add them',
    going: 'Adding…',
    cancel: 'Never mind',
  },
  tell: {
    open: 'Tell your story',
    aiKnown: byPeople('What you said about AI before counts here too.'),
    trouble: {
      offline: 'No connection. Your story is safe on this phone.',
      signed_out: 'You were signed out. Sign in, and then send it. Your story is safe on this phone.',
      check_needed: 'One thing first.',
      not_open:
        "It can't be sent yet, because whoever asked hasn't said that this is really you. Your story is safe here.",
      being_checked: byPeople('What you told before is still being checked. You can send this after that.'),
      too_many_files: 'You have sent as much as one can in a day. Your story is safe on this phone. Send it tomorrow.',
      storage_full: 'There is no more room for your recordings. Delete one first. Your story is safe on this phone.',
      said_not_them: "You said that this isn't them, so you can't send them anything private.",
      you_blocked_them: "You have blocked them, so you can't send them anything.",
      failed: `${FAILED} Your story is safe on this phone.`,
    } satisfies Record<TellTrouble, Copy>,
    check: byPeople({
      checking: 'It is being checked. They can hear it as soon as that is done.',
      waiting: "We can't check it right now. They can hear it as soon as we could.",
      held: "This stays with you. We weren't sure that it is safe to share.",
      disputed: 'A person will look at it. Until then it stays with you.',
      too_long: "Your story is safe with us. It is longer than we can share for now, so your family can't hear it yet.",
    }),
    thanks: { open: say('{name} can hear your story now.'), closed: 'Your story has arrived.' },
    see: 'See it',
  },
}
