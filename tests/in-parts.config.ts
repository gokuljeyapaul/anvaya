import { defineConfig } from 'vitest/config'
import all from '../vitest.config'
import { ByLength } from './support/dealt'

/** The same tests, dealt into the parts that a pull request runs beside each other. */
export default defineConfig({ ...all, test: { ...all.test, sequence: { sequencer: ByLength } } })
