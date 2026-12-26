import type { VoicePromise } from '@anvaya/shared'
import { byPeople, say } from '../say'

export const voice = {
  lend: {
    text: byPeople(
      'AI can read an old tale in a copy of your voice, for the people in a circle you choose. You decide, and you can take it back.',
    ),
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
    lentIn: byPeople(say('Your voice is lent in {names}')),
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
  },
  aloud: {
    confirm: byPeople({
      title: say('Is this really {name}?'),
      text: say(
        'Somebody has joined in the place that was kept for {name}. If you say yes, what is private between you two is open to them. Nobody is told what you say.',
      ),
      yes: say("Yes, that's {name}"),
      no: say("No, that isn't {name}"),
    }),
    inStandard: byPeople("That voice isn't lent here any more, so it comes in a standard voice."),
    /** Beside each one, also while it plays. */
    made: byPeople({
      copied: say("Made by AI in a copy of {name}'s voice. {name} never recorded this."),
      yours: 'Made by AI in a copy of your voice. You never recorded this.',
      standard: 'Read by AI in a standard voice. It is nobody in your family.',
    }),
  },
}
