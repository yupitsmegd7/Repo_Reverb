import { readFileSync } from 'node:fs'
import { parseRows, trimRoster } from './roster.js'

const csv = readFileSync(process.argv[2], 'utf8')
const rows = parseRows(csv)
const result = trimRoster(rows)
console.log(result.summary)
