import type { Stopped } from '../../../web/src/flows'
import { byPeople, say } from '../../../web/src/flows/say'

/** What waits before others see it, who will see it, and what is gone. */
export const calm = {
  calm: byPeople({
    title: 'It opens soon',
    opens: say('Opens at {time}'),
    opensIn: say('Opens at {time} in {circle}'),
    until: 'Nobody else sees it before then.',
    stop: 'Stop it',
    stopping: 'One moment…',
    tooLate: 'It has opened already.',
    stopped: {
      unseen: 'Stopped. Nobody saw it.',
      taken_back: 'Taken back.',
      gone: "It isn't here any more.",
    } satisfies Record<Stopped, string>,
    stoppedIn: {
      unseen: say('Stopped in {circle}. Nobody there saw it.'),
      taken_back: say('Taken back from {circle}.'),
      gone: say('It is gone for everybody in {circle}.'),
    } satisfies Record<Stopped, unknown>,
    link: say('It opens at {time}. Send the link after that.'),
    anew: 'If you save, it waits anew before it opens.',
    share: {
      title: say('Share this with {circle}?'),
      people: say('{names} will see it.'),
      /** Those without an account. */
      notYet: say('Not yet in Anvaya, and will see it once they join: {names}.'),
      nobody: 'Nobody else is in it yet. Whoever joins sees it.',
      child: 'It is about a child.',
      later: say('It opens at {time}, and until then you can stop it.'),
      now: 'It opens at once.',
      remember: 'Whoever has seen it can remember it or take a picture of it.',
      yes: 'Yes, share it',
      no: 'Not now',
    },
    takeOut: {
      title: say('Take it back from {circle}?'),
      text: 'It goes for everybody there. What somebody has seen, they have seen.',
      yes: 'Yes, take it back',
      no: 'No, leave it',
    },
    gone: { title: "This isn't here any more", text: 'That can happen. There is nothing you need to do.' },
  }),
}
