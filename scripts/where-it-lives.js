import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

/** Prints the address of the live app, which only api/wrangler.jsonc knows. */
const file = join(import.meta.dirname, '../api/wrangler.jsonc')
const { config } = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'))
process.stdout.write(config.vars.WEB_ORIGIN)
