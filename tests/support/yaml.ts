export type Yaml = string | Yaml[] | { [key: string]: Yaml }

interface Text {
  depth: number
  text: string
}

/** Reads the plain YAML that our workflows are written in. Every value stays text. */
export function readYaml(source: string): Yaml {
  const lines = source
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => ({ depth: line.length - line.trimStart().length, text: line.trim() }))
  return readBlock(
    // Comments stay for now, because a script may hold a "#".
    lines,
  )
}

function readBlock(lines: Text[]): Yaml {
  skipComments(lines)
  const first = lines[0]
  if (!first) return ''
  return first.text.startsWith('- ') ? readList(lines, first.depth) : readMap(lines, first.depth)
}

function readList(lines: Text[], depth: number): Yaml[] {
  const items: Yaml[] = []
  for (let line = next(lines, depth); line?.text.startsWith('- '); line = next(lines, depth)) {
    const text = line.text.slice(2).trim()
    if (isPair(text)) {
      line.depth += 2
      line.text = text
      items.push(readMap(lines, line.depth))
    } else {
      lines.shift()
      items.push(readValue(text))
    }
  }
  return items
}

function readMap(lines: Text[], depth: number): Record<string, Yaml> {
  const map: Record<string, Yaml> = {}
  for (let line = next(lines, depth); line && isPair(line.text); line = next(lines, depth)) {
    lines.shift()
    const at = line.text.search(/:(?:\s|$)/)
    const key = plain(line.text.slice(0, at))
    const value = line.text.slice(at + 1).trim()
    if (/^[|>][-+]?$/.test(value)) map[key] = readText(lines, depth, value.startsWith('|') ? '\n' : ' ')
    else map[key] = withoutComment(value) === '' ? readInside(lines, depth) : readValue(value)
  }
  return map
}

/** Whatever is further in, or a list at the same depth. Otherwise nothing. */
function readInside(lines: Text[], depth: number): Yaml {
  skipComments(lines)
  const [line] = lines
  const isInside = line && (line.depth > depth || (line.depth === depth && line.text.startsWith('- ')))
  return isInside ? readBlock(lines) : ''
}

function readText(lines: Text[], depth: number, between: string): string {
  const text: string[] = []
  for (let line = lines[0]; line && line.depth > depth; line = lines[0]) {
    text.push(line.text)
    lines.shift()
  }
  return text.join(between)
}

function next(lines: Text[], depth: number): Text | undefined {
  skipComments(lines)
  return lines[0]?.depth === depth ? lines[0] : undefined
}

function skipComments(lines: Text[]): void {
  while (lines[0]?.text.startsWith('#')) lines.shift()
}

const isPair = (text: string) => /^(?:"[^"]*"|'[^']*'|[\w.-]+):(?:\s|$)/.test(text)
const withoutComment = (text: string) => (/^["']/.test(text) ? text : text.replace(/(?:^|\s)#.*$/, '').trim())

function readValue(text: string): Yaml {
  const value = withoutComment(text)
  if (/^\[.*\]$/.test(value)) {
    const inside = value.slice(1, -1).trim()
    return inside === '' ? [] : inside.split(',').map((one) => plain(one.trim()))
  }
  if (value === '{}') return {}
  return plain(value)
}

function plain(text: string): string {
  const quoted = /^(["'])(.*?)\1/.exec(text)
  return quoted ? (quoted[2] ?? '') : text
}
