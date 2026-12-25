#!/usr/bin/env node
// Stands in for psql while Set up runs. It writes down what it was given, and lets nobody in with a wrong password.
/* global process */
const { appendFileSync, readFileSync } = require('node:fs')

const file = process.env.STAND_IN_STATE
const state = JSON.parse(readFileSync(file, 'utf8'))
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith('PG')))
const sql = readFileSync(0, 'utf8')
appendFileSync(`${file}.psql`, `${JSON.stringify({ argv: process.argv.slice(2), env, sql })}\n`)
if (env.PGPASSWORD !== state.password) {
  process.stderr.write(`${state.gossip}\n${sql}\n`)
  process.exitCode = 2
} else if (state.psqlFails) {
  process.stderr.write(`${state.gossip}\n${sql}\n`)
  process.exitCode = 3
}
