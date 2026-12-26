import process from 'node:process'
import { print, Said } from '../github.js'

// Every script here imports this first. Node would print the whole error, and a file name or a broken file in it could
// begin a line with "::", which the runner takes for an order. So whatever falls over says one sentence of ours.
process.on('uncaughtException', (error) => {
  print(error instanceof Said ? `It ended here. ${error.said}` : 'It ended here, because of something unexpected.')
  process.exit(1)
})
