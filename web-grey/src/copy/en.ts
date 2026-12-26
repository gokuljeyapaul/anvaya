import type { AskTrouble, PageTrouble, PlayTrouble, SignInTrouble, Words } from '../../../web/src/flows'
import { begin } from './begin'
import { circle } from './circle'
import { gathering } from './gathering'
import { help } from './help'
import { post } from './post'

const TRY_AGAIN = 'Try again'
const FAILED = "That didn't work. Please try again in a moment."

/** Every visible word of the grey design. Plain words, and never an error code. */
export const en = {
  ...begin,
  ...circle,
  ...gathering,
  ...post,
  help,
  back: 'Back',
  loading: 'One moment…',
  tryAgain: TRY_AGAIN,
  stop: 'Stop',
  somebody: 'Somebody',
  /** Beside whoever asked, and never in their place. */
  forChild: (name: string) => `for ${name}`,
  bar: { label: 'Main', home: 'Home', ask: 'Ask', circles: 'Circles' },

  /** Of anything they shared that has no words of its own. */
  check: {
    checking: 'It is being checked. Others see it as soon as that is done.',
    waiting: "We can't check it right now. Others see it as soon as we could.",
    held: "This stays with you. We weren't sure that it is safe to share.",
    too_long: 'It is kept, but too long to share for now.',
  },

  trouble: {
    offline: {
      title: 'No connection',
      text: "We can't reach Anvaya. Check the internet on this phone, and try again.",
    },
    signed_out: { title: 'Sign in', text: '' },
    not_found: { title: 'Nothing here', text: "This page isn't there, or it isn't open to you." },
    failed: { title: 'Something went wrong', text: 'It is our fault, not yours. Please try again in a moment.' },
  } satisfies Record<PageTrouble, { title: string; text: string }>,

  sound: {
    offline: 'No connection, so it could not play. Try again.',
    still_working: 'The sound is still being made ready. Try again in a moment.',
    tap_again: 'Ready. Tap once more to listen.',
    failed: 'The sound did not play. Please try again.',
  } satisfies Record<PlayTrouble, string>,

  signIn: {
    title: 'Welcome back',
    text: 'The voices of the people you love, in their own words.',
    email: 'Email',
    password: 'Password',
    go: 'Sign in',
    going: 'Signing in…',
    passkey: 'Sign in with a passkey',
    newHere: 'New here?',
    trouble: {
      no_passkey: 'No passkey of yours was found on this phone. Please use your password.',
      wrong: "That email and password don't go together. Please check both.",
      too_many_tries: 'Too many wrong tries today. Please come back tomorrow.',
      offline: 'No connection. Please try again.',
      failed: FAILED,
    } satisfies Record<SignInTrouble, string>,
  },

  home: {
    hello: (name: string) => `Hello, ${name}`,
    answered: (name: string) => `${name} has answered`,
    listen: 'Listen now',
    hearQuestion: 'Hear it',
    nothingNew: 'Nothing new right now.',
    askIdea: 'Is there something you always wanted to ask?',
    you: 'You',
    all: (count: number) => `All ${String(count)}`,
    hasNews: 'something new',
    noCircles: "You aren't in a circle yet.",
    alsoNew: 'Also new',
    news: {
      question: (name: string) => `${name} has a question`,
      story: (name: string) => `${name} has told a story`,
      reply: (name: string) => `${name} has replied`,
    },
  },
  circles: {
    title: 'Your circles',
    order: 'Those with something new come first.',
    people: (count: number) => (count === 1 ? 'Only you' : `${String(count)} people`),
    new: 'Something new',
    needsPins: 'Keeping circles in a fixed place at home (pinning), and when something last happened in each circle',
  },
  recording: {
    start: 'Start recording',
    stop: 'Stop recording',
    idle: 'Press and talk',
    asking: 'Please allow the microphone',
    listening: 'Listening',
    listeningNote: 'Take your time. Press again to stop.',
    recorded: 'Hear it first',
    play: 'Listen to your recording',
    stopPlaying: 'Stop playing',
    again: 'Record it again',
    tooShort: 'That was too short. Press once, talk, and press again.',
    noMicrophone: "We can't hear you. Allow the microphone for this page, and press again.",
    upTo: (minutes: number) =>
      minutes === 1 ? 'You can talk for a minute.' : `You can talk for ${String(minutes)} minutes.`,
    left: (time: string) => `${time} left`,
  },
  ask: {
    title: 'What do you want to ask?',
    who: 'Who do you ask?',
    somebodyElse: 'Somebody else',
    how: 'How',
    say: 'Say it',
    write: 'Write it',
    words: 'Your question',
    sayHint: 'If you say it instead, they hear your own voice.',
    placeholder: 'What were you afraid of when you were my age?',
    spokenFirst: 'You have recorded a question, so that one is sent.',
    send: (name: string | null) => (name ? `Send it to ${name}` : 'Send it'),
    sending: 'Sending…',
    nobody: { title: 'Nobody to ask yet', text: 'You can ask somebody once they are in one of your circles.' },
    agree: 'I agree. Send it',
    checkFirst:
      'Before your family sees or hears anything you share, an AI checks it for harmful things. This happens even if you say no to AI for everything else. Then a recording is written down only for this check, and the words are thrown away.',
    trouble: {
      offline: 'No connection. Your question is still here.',
      signed_out: 'You were signed out. Sign in, and then send it. Your question is still here.',
      check_needed: 'One thing first.',
      too_many_links: "That's all the private links for today. You can ask them tomorrow, or today if they join.",
      links_full: 'Your private links have brought as much as we can keep. You can still ask them if they join.',
      too_many_files: 'You have sent as much as one can in a day. Try again tomorrow, or write it instead.',
      storage_full: 'There is no more room for your recordings. Delete one first, or write it instead.',
      too_long: 'That is too long to send. Please record a shorter one.',
      said_not_them: "You said that this isn't them, so you can't send them anything private.",
      you_blocked_them: 'You have blocked them, so you can’t send them anything.',
      not_waiting: 'There is a story now, or somebody else was asked instead already.',
      asked_enough: 'That is all that can be asked about this today. You can ask more tomorrow.',
      not_found: "They aren't in this circle any more, or you can't ask them here.",
      failed: `${FAILED} Your question is still here.`,
    } satisfies Record<AskTrouble, string>,
  },
  sent: {
    title: { link: (name: string) => `Now send it to ${name}`, joined: (name: string) => `${name} has your question` },
    joined: "It is waiting for them in Anvaya. You don't have to do anything else.",
    steps: ['They open the link. No account, no password.', 'They hear you ask.', 'They press one button and talk.'],
    link: 'The link',
    once: 'It works once, for a week. Whoever has it can answer, so send it only to them.',
    share: 'Share the link',
    shareText: (name: string) => `${name}, I have a question for you. Open this and listen:`,
    shared: {
      shared: 'Sent on.',
      copied: 'Copied. Now paste it in a message.',
      closed: '',
      not_possible: 'Hold the link to copy it.',
    },
    done: 'Back home',
    mustJoin: {
      title: (name: string) => `${name} needs to join now`,
      text: 'A private link is only for a first story. To answer this one, they need an account.',
      invite: 'Make an invitation',
      making: 'Making it…',
      failed: "We couldn't make an invitation. Only somebody who runs the circle can.",
      emailed: 'The invitation is on its way.',
      shareText: (name: string) => `${name}, come and join us on Anvaya:`,
    },
    check: {
      checking: 'It is being checked. The link works as soon as that is done.',
      waiting: "We can't check it right now. The link works as soon as we could.",
      held: "This stays with you. We weren't sure that it is safe to share, so the link won't work. Please ask in another way.",
      too_long: 'It is kept, but too long to share.',
    },
  },

  answer: {
    hello: (name: string, from: string) => ({ name: `${name},`, rest: `${from} has a question for you` }),
    open: 'Listen',
    openHint: 'Press the big button to hear it.',
    see: 'Open',
    seeHint: 'Press the big button to see it.',
    asks: (from: string) => `${from} asks`,
    again: 'Hear the question again',
    stopQuestion: 'Stop the question',
    readAloud: 'Hear it read by AI',
    byAi: 'Written or read by AI',
    onlySpoken: 'Press to hear the question again.',
    playing: 'This is the question.',
    idle: 'Now press and talk',
    /** Decided by the owner on 26 December 2026, for whoever has no account. Others read `ask.checkFirst`. */
    checkFirst:
      'Before your family hears it, an AI checks it for harm. For that your words are written down, even if you say no to AI, and then thrown away.',
    ai: 'May Anvaya write this down and translate it?',
    aiNote: 'It is done by AI. If you say no, your family still hears you.',
    yes: 'Yes',
    no: 'No',
    send: (name: string) => `Send it to ${name}`,
    chooseFirst: 'Please choose yes or no first.',
    sending: { title: 'Sending your story', text: 'Please leave this page open for a moment.' },
    kept: {
      title: 'Your story is safe on this phone',
      text: "It isn't sent yet. It goes by itself as soon as it can, also when you open this page again later.",
      now: 'Send it now',
    },
    refused: {
      title: "We couldn't send your story",
      text: 'It is still safe on this phone, and you can hear it. Please call whoever asked you, and ask for a new link.',
    },
    thanks: {
      title: 'Thank you',
      text: (name: string) => `Your story is on its way to ${name}. You can close this page.`,
    },
    whoAsked: 'your family',
    unusable: {
      title: 'This link is closed',
      text: 'Perhaps you have answered already, or it is more than a week old. Please ask for a new one.',
    },
    needsVoice: 'The sentences on this page, read aloud in the language of whoever opens it',
  },

  listen: {
    asks: (from: string | null, to: string) => `${from ?? 'You'} asked ${to}`,
    spoken: 'A spoken question',
    hearQuestion: 'Hear the question',
    story: 'In their own voice',
    play: (name: string) => `Listen to ${name}`,
    confirm: {
      title: (name: string) => `Is this really ${name}?`,
      text: 'Only you can hear this story now. If you say yes, everybody in the circle can.',
      yes: (name: string) => `Yes, that's ${name}`,
      saving: 'One moment…',
      done: 'Everybody in the circle can hear this story.',
    },
    byAi: 'Written down by AI, which can be wrong. The recording is the original.',
    words: {
      waiting: 'The words are being written down. You can listen already.',
      failed: "The words couldn't be written down. The recording is all here.",
      daily_limit: 'The words come on another day. You can listen already.',
      too_long: 'The recording is kept. It is too long to write down.',
      unknown_length: "The recording is kept. It can't be written down.",
      not_allowed: 'Only the voice, without written words.',
    } satisfies Record<Exclude<Words['is'], 'ready'>, string>,
    noWords: 'No words were heard in it.',
    next: 'You could ask next',
    nextByAi: 'An idea from AI',
    replies: 'Replies',
    reply: (name: string) => `Listen to the reply from ${name}`,
  },
}
