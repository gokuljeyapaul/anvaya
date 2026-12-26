import type { VoicePromise } from '@anvaya/shared'
import type { VoiceTrouble } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'

const FAILED = "That didn't work. Please try again in a moment."

/** Lending one's voice, and stories read aloud in a voice that was lent. */
export const lent = {
  lend: {
    open: 'Lend your voice',
    title: 'Stories in your voice',
    text: byPeople(
      'AI can read an old tale in a copy of your voice, for the people in a circle you choose. You decide, and you can take it back.',
    ),
    record: 'Read a few lines aloud',
    recordAgain: 'Record your voice again, if you like',
    lines: 'It rained all night. In the morning the garden was full of birds, and the whole house smelled of coffee.',
    limit: 'Between 3 and 14 seconds, in a quiet room. Any words will do.',
    circles: 'In which circles?',
    noCircle: 'You can lend your voice once you are in a circle.',
    agree: byPeople('What you agree to'),
    promises: byPeople({
      this_is_my_own_voice: 'This is my own voice, and nobody else speaks in the recording.',
      i_am_an_adult: 'I am 18 or older.',
      reads_our_tales_and_my_stories:
        'It reads only the tales on our shelf, and my own stories when I ask for that. Nobody can type words for it to say.',
      only_in_the_circles_i_chose: 'It is used only in the circles I chose.',
      sample_goes_to_sarvam_each_time:
        "My recording goes to Sarvam, the company whose AI makes the copy, each time something is read in my voice. We don't know yet how long they keep it.",
      always_labelled_as_a_copy: 'Whoever listens always sees that AI made it, and that I never recorded it.',
      a_no_deletes_everything:
        'I can take it back at any time. Then my recording is deleted here, and everything that was read in my voice.',
    } satisfies Record<VoicePromise, string>),
    yes: byPeople('Yes, all of this is true, and I agree'),
    go: byPeople('Lend my voice'),
    change: byPeople('Save the change'),
    going: 'One moment… Please leave this page open.',
    lentIn: byPeople(say('Your voice is lent in {names}')),
    since: say('Since {day}'),
    changeIt: 'Change the circles or the recording',
    takeBack: byPeople('Take my voice back'),
    sure: byPeople({
      title: 'Take your voice back?',
      text: 'Your recording is deleted, and everything that was read in your voice, for everybody. It works at once.',
      yes: 'Yes, take it back',
      no: 'No, leave it',
    }),
    takenBack: byPeople(
      'Your voice is yours alone again. The recording and everything that was read in it are deleted.',
    ),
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
    confirm: byPeople({
      title: say('Is this really {name}?'),
      text: say(
        'Somebody has joined in the place that was kept for {name}. If you say yes, what is private between you two is open to them. Nobody is told what you say.',
      ),
      yes: say("Yes, that's {name}"),
      no: say("No, that isn't {name}"),
    }),
    voices: 'Who lent their voice',
    you: 'You',
    noVoices: 'Nobody has lent a voice here that you could use. A tale can still be read in a standard voice.',
    tales: 'Choose a tale',
    language: 'In which language?',
    voice: 'In whose voice?',
    standard: 'A standard voice',
    go: 'Have it read',
    going: 'One moment…',
    inStandard: byPeople("That voice isn't lent here any more, so it comes in a standard voice."),
    readings: 'Read so far',
    none: 'Nothing has been read here yet.',
    noTitle: 'A tale that is no longer on our shelf',
    story: 'A story from this circle',
    /** Beside each one, also while it plays. */
    made: byPeople({
      copied: say("Made by AI in a copy of {name}'s voice. {name} never recorded this."),
      yours: 'Made by AI in a copy of your voice. You never recorded this.',
      standard: 'Read by AI in a standard voice. It is nobody in your family.',
    }),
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
