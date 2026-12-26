import type { VoiceTrouble } from '../../../web/src/flows'
import { say } from '../../../web/src/flows/say'

const FAILED = "That didn't work. Please try again in a moment."

/** Lending one's voice, and stories read aloud in a voice that was lent. */
export const lent = {
  lend: {
    open: 'Lend your voice',
    title: 'Stories in your voice',
    record: 'Read a few lines aloud',
    recordAgain: 'Record your voice again, if you like',
    lines: 'It rained all night. In the morning the garden was full of birds, and the whole house smelled of coffee.',
    limit: 'Between 3 and 14 seconds, in a quiet room. Any words will do.',
    circles: 'In which circles?',
    noCircle: 'You can lend your voice once you are in a circle.',
    going: 'One moment… Please leave this page open.',
    since: say('Since {day}'),
    changeIt: 'Change the circles or the recording',
    trouble: {
      too_short: 'That was too short. Please talk for at least three seconds.',
      sample_refused: "That recording can't be used. Please record it once more.",
      storage_full: 'There is no more room for your recordings. Delete one first.',
      too_many_files: 'You have sent as much as one can in a day. Try again tomorrow.',
      offline: 'No connection. Nothing has changed, and your recording is still here.',
      signed_out: 'You were signed out. Sign in, and try again. Your recording is still here.',
      not_found: "You aren't in one of those circles any more. Please load this page again.",
      failed: `${FAILED} Nothing has changed.`,
    } satisfies Record<VoiceTrouble, string>,
  },
  aloud: {
    open: 'Stories read aloud',
    title: 'Stories read aloud',
    text: 'Choose a tale, and AI reads it for everybody in this circle.',
    voices: 'Who lent their voice',
    you: 'You',
    noVoices: 'Nobody has lent a voice here that you could use. A tale can still be read in a standard voice.',
    tales: 'Choose a tale',
    language: 'In which language?',
    voice: 'In whose voice?',
    standard: 'A standard voice',
    go: 'Have it read',
    going: 'One moment…',
    readings: 'Read so far',
    none: 'Nothing has been read here yet.',
    noTitle: 'A tale that is no longer on our shelf',
    story: 'A story from this circle',
    play: say('Listen to {title}'),
    status: {
      waiting: 'AI is reading it. This can take a few minutes.',
      failed: "It couldn't be read. You can ask for it again.",
      daily_limit: 'That is all AI can read today. It comes on another day.',
    },
    delete: 'Delete it for everybody',
    trouble: {
      offline: 'No connection. Nothing has changed.',
      signed_out: 'You were signed out. Please load this page again.',
      not_found: "It isn't here any more.",
      failed: FAILED,
    },
  },
}
