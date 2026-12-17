export function parseRows(csv) {
  return csv.split(/\r?\n/).slice(1).filter(Boolean).map(line => {
    const [name, email] = line.split(',')
    return { name, email }
  })
}

export function trimRoster(rows) {
  const seen = new Set()
  const kept = []
  let duplicates = 0
  for (const row of rows) {
    const key = row.email.trim().toLowerCase()
    if (seen.has(key)) {
      duplicates++
      continue
    }
    seen.add(key)
    kept.push(row)
  }
  const label = duplicates === 1 ? 'duplicate' : 'duplicates'
  const summary = `${rows.length} rows, ${kept.length} unique emails, ${duplicates} ${label}`
  return { kept, duplicates, summary }
}
