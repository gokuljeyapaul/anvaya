import type { ChildStory } from '@anvaya/shared'
import { sceneAt } from '../../../web/src/flows'
import type { PlayerState } from '../../../web/src/flows'
import { CAST } from '../puppets/cast'
import { OnStage } from '../puppets/puppet'
import { OBJECTS, PLACES } from '../puppets/scenery'

type Scene = ChildStory['scenes'][number]

/** Where people stand between the curtains: those who are alone in the middle, and two of them face each other. */
const PLACE_FOR: Record<number, number[]> = { 1: [178], 2: [134, 256], 3: [108, 196, 284] }

/** A shadow play. It says nothing in letters, and somebody who can't see it gets the words of the teller. */
function Stage({ scene }: { scene: Scene }) {
  const { people, objects, place, action, imagined, quote } = scene
  const xs = PLACE_FOR[people.length] ?? []
  return (
    <svg viewBox="0 0 390 340" role="img" aria-label={quote} data-step="show.scene">
      <path className="screen" d="M0 0H390V340H0Z" />
      <circle className="glow" cx="195" cy="196" r="156" />
      {place && (
        <g className="place" transform="translate(0 304)">
          {PLACES[place]}
        </g>
      )}
      <g className={`${action} ${imagined ? 'imagined' : ''}`}>
        {people.map((who, n) => (
          <g key={who} transform={`translate(${String(xs[n] ?? 195)} 306)`}>
            <path d="M0-60V40" stroke="currentColor" strokeWidth="3" />
            <g className="acts">
              <OnStage
                figure={who}
                size={(who === 'child' ? 178 : 214) / CAST[who].tall}
                isTurned={n > 0 && n === people.length - 1}
              />
            </g>
          </g>
        ))}
        {objects.map((object, n) => (
          <g
            key={object}
            className="thing"
            transform={`translate(${String(195 + (n - (objects.length - 1) / 2) * 84)} 66)`}
          >
            <path d="M0-70V-20" stroke="currentColor" strokeWidth="2" />
            <g className="acts">{OBJECTS[object]}</g>
          </g>
        ))}
      </g>
      <path className="floor" d="M0 306Q195 290 390 306V340H0Z" />
      <path
        className="drape"
        d="M0 0H64Q60 120 26 214Q34 262 30 312H0ZM390 0H326Q330 120 364 214Q356 262 360 312H390Z"
      />
      <path
        className="drape-fold"
        d="M18 0H30Q28 120 10 214H4Q18 110 18 0ZM372 0H360Q362 120 380 214H386Q372 110 372 0ZM44 0H52Q50 90 30 170Q44 90 44 0ZM346 0H338Q340 90 360 170Q346 90 346 0Z"
      />
      <path
        className="drape"
        d="M0 0H390V16Q357 40 325 16Q292 40 260 16Q227 40 195 16Q162 40 130 16Q97 40 65 16Q32 40 0 16Z"
      />
    </svg>
  )
}

/** The scene that goes with what is heard. The first one while nothing plays, and nothing without a show. */
export function ShowOf({ story: { scenes }, sound }: { story: ChildStory; sound: PlayerState }) {
  const scene = scenes[sound.is === 'playing' ? sceneAt(scenes, sound.atMs, sound.ofMs) : 0]
  if (!scene) return null
  return (
    <div className="theatre">
      <Stage key={scene.fromWord} scene={scene} />
    </div>
  )
}
