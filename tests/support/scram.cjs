// What Postgres keeps in place of a password (RFC 5802 and 7677). Shared by the stand-ins, which can load no TypeScript.
/* global Buffer */
const { createHash, createHmac, pbkdf2Sync } = require('node:crypto')

const VERIFIER = /SCRAM-SHA-256\$(\d+):([A-Za-z\d+/=]+)\$([A-Za-z\d+/=]+):([A-Za-z\d+/=]+)/g
const sign = (key, text) => createHmac('sha256', key).update(text).digest()

function scram(password, salt, rounds = 4096) {
  const salted = pbkdf2Sync(password, Buffer.from(salt, 'base64'), rounds, 32, 'sha256')
  const stored = createHash('sha256').update(sign(salted, 'Client Key')).digest('base64')
  return `SCRAM-SHA-256$${rounds}:${salt}$${stored}:${sign(salted, 'Server Key').toString('base64')}`
}

/** Whether this SQL sets exactly this password, without saying it. */
function setsPassword(sql, password) {
  const [found, ...others] = [...sql.matchAll(VERIFIER)]
  return found !== undefined && others.length === 0 && scram(password, found[2], Number(found[1])) === found[0]
}

module.exports = { scram, setsPassword }
