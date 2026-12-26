import { chmod, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const STAND_IN = fileURLToPath(new URL('cloudflare-stand-in.cjs', import.meta.url))
const PSQL = fileURLToPath(new URL('psql-stand-in.cjs', import.meta.url))

export const CLOUDFLARE = { token: 'made-up-setup-token', account: 'made-up-cloudflare-account' }

export interface Hyperdrive {
  id: string
  name: string
  origin: { host: string; port: number; database: string; scheme: string; user: string }
  caching?: { disabled?: boolean }
  mtls?: { ca_certificate_id?: string; sslmode?: string }
}
/** What the stand-in for Cloudflare knows, and how it behaves. */
export interface Known {
  token: string
  account: string
  password: string
  certificates: { id: string; name: string; ca: boolean; certificates: string }[]
  /** Which certificates Hyperdrive may use. */
  enabled: string[]
  /** How often it answers that a certificate is still on its way. */
  pendingFor: number
  asks: Record<string, number>
  hyperdrives: Hyperdrive[]
  /** The number of the error for each address it can't get into. */
  refuses: Record<string, number>
  /** What it saves in place of what it was told. */
  savesInstead: Partial<Hyperdrive>
  buckets: string[]
  cors: unknown[] | null
  keepsOldRules: boolean
  isPublic: boolean
  domains: { domain: string; enabled: boolean }[]
  /** Which Worker has which address. */
  addresses: { hostname: string; service: string }[]
  dnsRecords: string[]
  /** Which version of the app answers, each time somebody asks. The last one stays. Empty is no Worker at all. */
  answering: string[]
  /** The Worker that gets an address between somebody's question and what they do next. */
  takenMeanwhile: string | null
  silent: boolean
  /** The database lets its owner in, and then does nothing it is told. */
  psqlFails: boolean
  /** Of Supabase's sign-in service, asked in the same script. */
  supabaseKey: string
  supabaseSays: { status: number; body: unknown }
  /** What the live address says of itself, asked in the same script. Null is nothing at all. */
  health: unknown
  /** How Sarvam answers our key, for something that isn't there. */
  sarvamSays: number
  /** What it says about an error, which must never be repeated. */
  gossip: string
}
export interface Asked {
  method: string
  host: string
  path: string
  sent?: Record<string, unknown>
  argv: string[]
  waited?: number
}

/** What the database was told, through psql. */
export interface Told {
  argv: string[]
  env: Record<string, string>
  sql: string
}

export const NOTHING_YET: Known = {
  ...CLOUDFLARE,
  password: '',
  certificates: [],
  enabled: [],
  pendingFor: 2,
  asks: {},
  hyperdrives: [],
  refuses: {},
  savesInstead: {},
  buckets: ['anvaya'],
  cors: null,
  keepsOldRules: false,
  isPublic: false,
  domains: [],
  addresses: [],
  dnsRecords: [],
  answering: [],
  takenMeanwhile: null,
  silent: false,
  psqlFails: false,
  supabaseKey: '',
  supabaseSays: { status: 200, body: { disable_signup: true, external: { email: true, google: false } } },
  health: null,
  sarvamSays: 404,
  gossip: 'gossip: password authentication failed for made-up-gossip',
}

/** Scripts started with this `env` talk to a made-up Cloudflare, kept in the folder. */
export function standInCloudflare(folder: string) {
  const file = join(folder, 'cloudflare.json')
  return {
    env: { NODE_OPTIONS: `--require=${STAND_IN}`, STAND_IN_STATE: file },
    begin: async (known: Partial<Known>) => {
      for (const kind of ['asked', 'psql']) await rm(`${file}.${kind}`, { force: true })
      await writeFile(file, JSON.stringify({ ...NOTHING_YET, ...known }))
    },
    /** The `PATH` with a psql in it that only writes down what it is given. */
    psqlIn: async (path: string) => {
      const bin = join(folder, 'bin')
      await mkdir(bin, { recursive: true })
      await copyFile(PSQL, join(bin, 'psql'))
      await chmod(join(bin, 'psql'), 0o755)
      return `${bin}${delimiter}${path}`
    },
    told: () => linesOf<Told>(`${file}.psql`),
    known: async () => JSON.parse(await readFile(file, 'utf8')) as Known,
    asked: () => linesOf<Asked>(`${file}.asked`),
  }
}

async function linesOf<T>(file: string): Promise<T[]> {
  const text = await readFile(file, 'utf8').catch(() => '')
  const lines = text.split('\n').filter((line) => line !== '')
  return lines.map((line) => JSON.parse(line) as T)
}
