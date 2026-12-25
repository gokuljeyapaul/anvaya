import { describe } from 'vitest'
import { createTestDatabase } from '../support/database'
import { startsPoolers } from '../support/pooler'
import { keepsTheDatabasePromise } from '../support/database-contract'
import { openProviders } from '../support/providers'
import { reaches, reachesDatabases } from '../support/supabase-database'

const open = openProviders()
const startPooler = startsPoolers()
const reach = reachesDatabases()

describe('the database on the build machine', () => {
  keepsTheDatabasePromise(async () => (await open({ DATABASE: 'memory', FILES: 'memory' })).database)
})

describe('Supabase, through its pooler', () => {
  keepsTheDatabasePromise(async () => (await reaches(reach, await startPooler(await createTestDatabase()))).database)
})
