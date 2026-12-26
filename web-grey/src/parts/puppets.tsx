import type { ChildStory } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { sceneAt } from '../../../web/src/flows'
import type { PlayerState } from '../../../web/src/flows'

type Scene = ChildStory['scenes'][number]
type Who = Scene['people'][number]

const PLACES: Record<NonNullable<Scene['place']>, ReactNode> = {
  home: <path d="M24 60l56-36 56 36v110H24zM64 170v-50h32v50" />,
  school: <path d="M16 70h170v100H16zM84 70V30h34v18H84M40 95h24v24H40zM138 95h24v24h-24z" />,
  village_street: <path d="M10 170v-70l30-24 30 24v70M84 170V90l30-24 30 24v80M230 170v-60l30-24 30 24v60" />,
  temple: <path d="M50 170V130h110v40M62 130l12-34h62l12 34M80 96l10-32h30l10 32M96 64l9-30 9 30" />,
  riverbank: (
    <path d="M0 150q20-12 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0M0 164q20-12 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0" />
  ),
}

const OBJECTS: Record<Scene['objects'][number], ReactNode> = {
  murukku: <path d="M20 6a14 14 0 11-14 14 10 10 0 1118 4 6 6 0 11-8-6" fill="none" strokeWidth="4" />,
  tooth: <path d="M8 8q12-6 24 0 4 10-2 18l-4 12-6-12-6 12-4-12Q4 18 8 8z" />,
  tree: <path d="M17 40V26a13 13 0 116 0v14z" />,
  lamp: <path d="M4 26h32q-4 12-16 12T4 26zM20 6q7 9 0 16-7-7 0-16z" />,
  bicycle: (
    <path
      d="M9 18a9 9 0 110 18 9 9 0 010-18zm22 0a9 9 0 110 18 9 9 0 010-18zM9 27l8-14h12l2 14M17 13l5 14"
      fill="none"
      strokeWidth="3"
    />
  ),
  letter: <path d="M3 10h34v24H3zM3 10l17 14 17-14" fill="none" strokeWidth="3" />,
  cow: <path d="M4 14h24l4-6 6 2-2 10-6 2v16h-4V28H12v10H8V26l-4-4z" />,
  tortoise: <path d="M6 30a13 13 0 0126 0h6v4H4v-4zM10 34v5h4v-5zM24 34v5h4v-5z" />,
  hare: <path d="M8 38a9 9 0 019-14l5-4-4-16 6 2 2 12a7 7 0 012 12l-2 8z" />,
  rain: <path d="M8 4l-4 10M20 4l-4 10M32 4l-4 10M14 20l-4 10M26 20l-4 10M38 20l-4 10" fill="none" strokeWidth="3" />,
}

/** How tall, and whether in a sari. */
const PEOPLE: Record<Who, { size: number; sari: boolean; bent: boolean }> = {
  child: { size: 0.62, sari: false, bent: false },
  father: { size: 1, sari: false, bent: false },
  mother: { size: 0.95, sari: true, bent: false },
  grandmother: { size: 0.86, sari: true, bent: true },
  grandfather: { size: 0.9, sari: false, bent: true },
}

function Person({ who, x }: { who: Who; x: number }) {
  const { size, sari, bent } = PEOPLE[who]
  return (
    <g transform={`translate(${String(x)} 172) scale(${String(size)})`}>
      <g className="puppet">
        <circle cx={bent ? 7 : 0} cy="-88" r="13" />
        {sari ? <path d="M-12-72h24l12 72h-48z" /> : <path d="M-13-72h26l3 38h-6L8 0H2L0-32-2 0h-6l-2-34h-6z" />}
        {sari && <circle cx={bent ? -6 : -13} cy="-92" r="6" />}
        {bent && <path d="M18-46h4V0h-4zM8-62l12 14-4 4L4-54z" />}
      </g>
    </g>
  )
}

/** A shadow play in grey. It says nothing in letters, and somebody who can't see it gets the words of the teller. */
export function Puppets({ scene }: { scene: Scene }) {
  const { people, objects, place, action, imagined, quote } = scene
  const apart = 150 / Math.max(1, people.length)
  return (
    <svg
      viewBox="0 0 320 190"
      role="img"
      aria-label={quote}
      className={`show ${action} ${imagined ? 'imagined' : ''}`}
      data-step="show.scene"
    >
      {place && <g className="place">{PLACES[place]}</g>}
      <path d="M0 172h320v18H0z" />
      {people.map((who, n) => (
        <Person key={who} who={who} x={160 + n * apart} />
      ))}
      {objects.map((object, n) => (
        <g key={object} transform={`translate(${String(250 - n * 62)} ${object === 'rain' ? '16' : '40'}) scale(1.3)`}>
          <g className="thing">{OBJECTS[object]}</g>
        </g>
      ))}
    </svg>
  )
}

/** The scene that goes with what is heard. The first one while nothing plays, and nothing without a show. */
export function ShowOf({ story: { scenes }, sound }: { story: ChildStory; sound: PlayerState }) {
  const scene = scenes[sound.is === 'playing' ? sceneAt(scenes, sound.atMs, sound.ofMs) : 0]
  return scene ? <Puppets key={scene.fromWord} scene={scene} /> : null
}
