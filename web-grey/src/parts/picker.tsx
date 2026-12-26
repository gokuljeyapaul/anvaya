import { useEffect, useRef } from 'react'
import { FILE_TYPES } from '../../../web/src/flows'
import type { Picked } from '../../../web/src/flows'
import { en } from '../copy/en'

interface PickerProps {
  kind: 'picture' | 'page'
  files: Picked[]
  add: (files: File[], kind: 'picture' | 'page') => void
  remove: (key: string) => void
}

/** Taking or choosing pictures and films, and seeing what was chosen. */
export function Picker({ kind, files, add, remove }: PickerProps) {
  const pictures = FILE_TYPES.picture.join()
  const take = (some: File[]) => {
    add(some, kind)
  }
  return (
    <div className="col">
      <p className="small soft">{en.post.about[kind]}</p>
      <div className="chips">
        <Take name={en.post.take[kind]} accept={pictures} camera take={take} />
        {kind === 'picture' && <Take name={en.post.film} accept="video/*" camera take={take} />}
        <Take
          name={en.post.choose}
          accept={kind === 'picture' ? [pictures, ...FILE_TYPES.video].join() : pictures}
          take={take}
          step={`post.choose-${kind}`}
        />
      </div>
      <ul className="picked">
        {files.map((one) => (
          <li key={one.key} data-step="post.file">
            <Preview {...one} />
            <button
              className="plain"
              aria-label={en.post.removeWhat(en.post.file[one.kind])}
              onClick={() => {
                remove(one.key)
              }}
            >
              {en.post.remove}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface TakeProps {
  name: string
  accept: string
  camera?: boolean
  take: (files: File[]) => void
  step?: string
}

function Take({ name, accept, camera = false, take, step }: TakeProps) {
  return (
    <label className="chip take">
      {name}
      <input
        type="file"
        className="unseen"
        accept={accept}
        {...(camera ? { capture: 'environment' } : { multiple: true })}
        onChange={({ target }) => {
          take([...(target.files ?? [])])
          // So that the same one can be chosen again.
          target.value = ''
        }}
        data-step={step}
      />
    </label>
  )
}

function Preview({ kind, file }: Picked) {
  const shown = useRef<HTMLImageElement & HTMLVideoElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (shown.current) shown.current.src = url
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [file])
  const label = en.post.file[kind]
  return kind === 'video' ? (
    <video ref={shown} controls playsInline aria-label={label} />
  ) : (
    <img ref={shown} alt={label} />
  )
}
