// The only imported code is the service's checked-in analyzer, never repository code.
import { analyze } from '../src/analysis/index.ts'
import { writeFile } from 'node:fs/promises'
const [url, out] = process.argv.slice(2)
function report(message) { console.log(JSON.stringify({message: String(message).slice(0, 280)})) }
try {
  const tour = await analyze(url, report, AbortSignal.timeout(65000))
  await writeFile(out, JSON.stringify(tour))
} catch (error) {
  const message = String(error?.message || 'Unable to analyze the repository.').slice(0, 280)
  console.log(JSON.stringify({error: message}))
  process.exitCode = 1
}
