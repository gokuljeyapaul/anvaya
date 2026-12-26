/** The first letter as somebody reads it. In Tamil and Hindi that is more than one character. */
export function initialOf(name: string): string {
  const [first] = new Intl.Segmenter().segment(name.trim())
  return first?.segment.toUpperCase() ?? ''
}

export function Face({ name, size = '' }: { name: string; size?: 'large' | 'small-face' | '' }) {
  return (
    <span className={`face ${size}`} aria-hidden="true">
      {initialOf(name)}
    </span>
  )
}
