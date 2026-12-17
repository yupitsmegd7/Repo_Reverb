import type { Evidence, Target, Tour } from './types.ts'

export type Story = {
  id: string
  title: string
  excerpt: string
  file: string
  sections: { title: string; text: string; evidenceIds: string[]; stepId?: string }[]
}
type Section = Story['sections'][number]

// Identify the bundled fixture by path and source range. The analyzer may
// issue different evidence IDs when new checks run before the sample pass.
function sampleStories(tour: Tour, alt: boolean): Story[] {
  const roster = 'src/roster.js', cli = 'src/cli.js', test = 'test/roster.test.js'
  const csv = alt ? 'examples/distinct.csv' : 'examples/guests.csv'
  const ref = (path: string, start: number, end: number) =>
    tour.evidence.find(e => e.path === path && e.startLine === start && e.endLine === end)?.id
  const section = (title: string, text: string, stepId: string, ...ids: (string|undefined)[]): Section =>
    ({title, text, stepId, evidenceIds: ids.filter((id): id is string => !!id)})
  return [
    {
      id: 'matching', title: 'How RosterTrim spots a duplicate', file: roster,
      excerpt: alt
        ? 'Ava still appears twice on the guest list. Change one character in her second address, though, and RosterTrim keeps all three rows. What changed?'
        : 'Three registrations come in for a workshop. Why are there only two email addresses on the final list? Look closely at the first and last rows.',
      sections: [
        section('Read the last row twice', alt
          ? 'Compare the first and last addresses in `distinct.csv`. Both names say Ava, but the last address has a 2 before the @ sign. That tiny change matters because the program compares addresses.'
          : 'Ava signs up, then Lee, then Ava again. The first address starts with a capital A. The last one is lowercase, with a space at each end. Compare those two strings directly and they look different.',
          'read', ref(csv, 1, 4)),
        section('Give each address a comparison key',
          'For each row, `trim()` removes spaces from either end and `toLowerCase()` makes the capitalization consistent. The result goes into a separate variable called `key`. The original row still has exactly the spelling the guest typed.',
          'normalize', ref(roster, 12, 13)),
        section('Remember the first match',
          'The set called `seen` starts empty. When the first Ava arrives, `seen.has(key)` is `false`. The program adds her key to the set and puts the original row in `kept`. Lee gets the same treatment.',
          'decide', ref(roster, 8, 20), ref(roster, 18, 19)),
        alt ? section('One digit makes a new key',
          'The last key is `ava2@example.org`. The set contains `ava@example.org` and `lee@example.org`, so this address gets its own place. The test checks that the final list contains all three original rows.',
          'keep', ref(test, 16, 21))
          : section('Why the last row disappears',
          'By the time the loop reaches the second Ava, her key is already in the set. The code adds one to `duplicates`. Then `continue` jumps straight to the next iteration, skipping the line that would have saved the row. Two rows make it through.',
          'skip', ref(roster, 14, 17), ref(test, 8, 14))
      ]
    },
    {
      id: 'parsing', title: 'From a CSV file to a guest list', file: cli,
      excerpt: 'The command line hands RosterTrim a file path. Follow that path into the parser and see what a comma in someone’s name can do to the result.',
      sections: [
        section('Start with the file path',
          'The command supplies a filename in `process.argv[2]`. Reading the file as UTF-8 gives the program one long string. The next line passes that string to `parseRows` so the rest of the program can work with individual registrations.',
          'read', ref(cli, 4, 7)),
        section('Turn each line into a row',
          'The first `split()` handles both Windows and Unix line endings. The parser drops the header, removes empty lines and splits each remaining line at the commas. It takes the first two pieces as `name` and `email`.',
          'read', ref(roster, 1, 6), ref(csv, 1, 4)),
        section('What if a name contains a comma?',
          'Imagine a guest entering “Park, Ava” in the name field. Even if the name is wrapped in quotes, this parser still splits it in two. The second piece lands in the email field. For a guest list like that, use a CSV parser that understands quoted fields.',
          'read', ref('README.md', 22, 24), ref(roster, 1, 6))
      ]
    },
    {
      id: 'tests', title: 'What the two tests actually prove', file: test,
      excerpt: 'A correct total can hide a mistake. RosterTrim checks the rows that survive as well as the number it prints.',
      sections: [
        section('Which Ava did we keep?',
          'If the program discarded the first Ava and kept the second one, the count would still look right. The first test compares the actual rows with the first two entries in the input. That catches a change in spelling or order that a count alone would miss.',
          'summary', ref(test, 8, 14)),
        section('Change one address',
          'The other example gives the last guest a different inbox. This time the test expects the whole list back in its original order. A program that grouped guests by name would fail this check.',
          'summary', ref(test, 16, 21), ref('examples/distinct.csv', 1, 4)),
        section('Count inboxes carefully',
          'The summary uses `kept.length` for the number of distinct addresses. Two guests could share one inbox, and one guest could use two. If you need an attendance figure, you’ll need a separate way to record who showed up.',
          'summary', ref(roster, 21, 23), ref('README.md', 22, 24))
      ]
    }
  ]
}

const basename = (path: string) => path.split('/').at(-1) || path
const isTest = (path: string) => /(?:^|[./_])(?:test|spec)s?(?:[./_]|$)/i.test(path)
const simpleName = /^[\w@./:-]{1,80}$/
const listing = new Intl.ListFormat('en', {type:'conjunction'})

// Describe an operation only when the displayed source contains it. Keep
// arbitrary literals and comments in the code viewer, out of generated prose.
function focus(source: Evidence) {
  const lines = source.excerpt.split('\n')
  const head = lines[0].trim()
  const route = head.match(/^@?(?:app|router)\.(get|post|put|patch|delete)\(\s*["'](\/[\w:./-]{0,70})['"]/i)
  if (route) {
    const name = route[1].toUpperCase() + ' ' + route[2]
    return {name, text: 'The route pairs the ' + route[1].toUpperCase() + ' method with the path ' + route[2] + '. The handler decides what to send back. When comparing this with a request, check both the method and the path.'}
  }
  const signature = head.match(/^(?:(?:export|default|async|public|pub)\s+)*(?:(def|func|function|class|fn)\s+([\w$]+)|const\s+([\w$]+)\s*=\s*(?:async\s*)?\()/)
  const identifier = signature?.[2] || signature?.[3] || ''
  const name = identifier.length <= 48 && !/(?:secret|password|token|api_?key)/i.test(identifier) ? identifier : ''
  const file = basename(source.path)
  const intro = name
    ? file + ' defines ' + (signature?.[1] === 'class' ? 'the class ' : 'the function ') + name + '. '
    : 'Start at line ' + source.startLine + ' of ' + file + '. '
  const code = lines.map(line => line.replace(/(["'\x60])(?:\\.|(?!\1).)*\1/g,'').split(/\/\/|#/)[0]).join('\n')
  const patterns: [RegExp,string][] = [
    [/\.replaceAll\(/, 'Look at the two arguments to `replaceAll()`. The first says what to match and the second supplies the replacement for each match.'],
    [/\.filter\(/, 'The callback passed to `filter()` decides which entries survive. Try tracking a value that passes that check and one that fails it.'],
    [/\.map\(/, 'Follow one item through the callback passed to `map()`. Its return value tells you what takes that item’s place in the result.'],
    [/\.split\(/, 'The argument to `split()` tells you where one piece of text ends and the next begins. Look for the next line that uses those pieces.'],
    [/\b(?:process|sys)\.argv\b/, 'Look for the index or slice on `argv`. That expression selects which command-line arguments the program reads.'],
    [/\b(?:console\.log|print|println!)\(/, 'Look at the expression inside the print call. It tells you which value the program sends to the console.'],
    [/\breturn\b/, 'Find the `return` statement. When execution reaches it, the function hands control back to the caller. Trace any value it returns to where that value came from.']
  ]
  const detail = patterns.find(([pattern]) => pattern.test(code))?.[1]
  return {name:name || file, text:intro + (detail || 'Identify a name the code uses and look for its definition or import. That line tells you where to continue reading.')}
}

export function stories(tour: Tour, target: Target, alt: boolean): Story[] {
  if (tour.sample && target.id === 'rostertrim') {
    const bundled = sampleStories(tour, alt)
    if (bundled.every(s => s.sections.every(section => section.evidenceIds.length))) return bundled
  }
  const refs = new Map(tour.evidence.map(e => [e.id,e]))
  const evidence = (ids: string[]) => ids.flatMap(id => refs.get(id) || [])
  const overview = target.overview || []
  const action = target.steps.find(s => s.id === 'action')
  const entry = evidence(action?.evidenceIds || []).find(e => target.entries.includes(e.path))
  const example = overview.find(block => block.title === 'Inputs and outputs')
  const documented = example && evidence(example.evidenceIds).some(e => /(?:^|\/)readme(?:\.|$)|\.(?:mdx?|rst)$/i.test(e.path))
  const pair = documented && /^The README shows .+ turning “.+” into “.+”\.$/.test(example.text)
  const sections: Section[] = []
  const more: Story[] = []
  const add = (part: Section) => {
    if (!part.evidenceIds.length || sections.some(s => s.text === part.text)) return
    // Short scripts often cite the same few lines for more than one finding.
    // Keep those paragraphs together with a single copy of the snippet.
    const earlier = sections.find(s => s.evidenceIds[0] === part.evidenceIds[0])
    if (earlier) {
      earlier.text += '\n\n' + part.text
      earlier.evidenceIds = [...new Set([...earlier.evidenceIds, ...part.evidenceIds])]
      earlier.stepId ??= part.stepId
    } else sections.push({...part})
  }
  if (pair) add({...example, title:'Try the example on paper', text:example.text + ' Compare the input and the expected result. Which characters changed, and which stayed the same?'})
  const subject = entry && focus(entry)
  if (entry && subject) add({title:'Read the implementation', text:subject.text, evidenceIds:[entry.id], stepId:action?.id})
  if (example && !pair && !example.evidenceIds.every(id => id === entry?.id)) add(example)
  const inScope = (path: string) => (target.cwd === '.' || path.startsWith(target.cwd + '/')) &&
    !tour.targets.some(t => t.cwd !== '.' && t.id !== target.id &&
      (target.cwd === '.' || t.cwd.startsWith(target.cwd + '/')) && path.startsWith(t.cwd + '/'))
  const deps = target.dependencies.filter(d => d.from === entry?.path && simpleName.test(d.to) &&
    (!tour.evidence.some(e => e.path === d.to) || inScope(d.to)))
  const imports = deps.slice(0, 3).map((d, index) => {
    const local = tour.evidence.find(e => e.path === d.to)
    const refs = local ? [...new Set([...d.evidenceIds,local.id])] : d.evidenceIds
    const detail = local
      ? 'Open ' + d.to + ' beside this line. Match each imported name to the code that defines it. An alias can give it a different name in each file.'
      : d.to.startsWith('node:')
        ? 'The `node:` prefix identifies a module that ships with Node.js. Look for the imported names farther down the file to see which operations the program asks Node to handle.'
        : [
          'This line names the module ' + d.to + '. Check the spelling used at the call site, especially if the import gives the module a shorter name.',
          'When you see ' + d.to + ' here, look at what comes into scope. Is it a single function, a class or the whole module?',
          'To understand the role of ' + d.to + ', look up the first place that uses its imported names. Check which arguments come from this file and which values come back.'
        ][index]
    return {title:basename(d.to), text:detail, evidenceIds:refs}
  })
  if (imports.length >= 2 && entry) {
    more.push({id:'imports', title:'What ' + basename(entry.path) + ' imports', file:entry.path,
      excerpt:'Start with ' + listing.format(imports.map(i => i.title)) + '. The import lines show which names the file brings into scope.', sections:imports})
  } else if (imports.length) add({...imports[0], title:'Follow the import'})

  const check = target.steps.find(s => s.id === 'summary')
  const proof = evidence(check?.evidenceIds || [])[0]
  if (proof && isTest(proof.path)) {
    add({title:'Read the test', stepId:check?.id, text:'Find the expected value in ' + basename(proof.path) + ' and compare it with the value the code produces. A test describes a check. You still need to run it to know whether it passes.', evidenceIds:[proof.id]})
  } else if (check && proof && !example) {
    add({title:'Check the documented result',stepId:check.id,text:'The project gives an example of the output here. Compare it with the same input on your machine before relying on it.',evidenceIds:[proof.id]})
  }
  const docs = overview.filter(block => !['Inputs and outputs','Code structure','What remains unclear'].includes(block.title))
  const purpose = target.claims[0]
  if (!entry && purpose && !sections.some(s => s.text === purpose.text)) {
    add({title:'What the files tell us', text:purpose.text, evidenceIds:purpose.evidenceIds})
  }
  if (docs.length >= 2 && sections.length >= 2) {
    more.push({id:'design', title:'A closer look at ' + target.name, file:evidence(docs[0].evidenceIds)[0]?.path || '',
      excerpt:'Read the project’s own account of ' + listing.format(docs.map(b => b.title.toLowerCase())) + '.',sections:docs})
  } else docs.forEach(add)
  const uncertainty = overview.find(block => block.title === 'What remains unclear')
  if (uncertainty && sections.length < 3) add(uncertainty)
  if (!sections.length) {
    add({title:'Start with the project files', text:target.description, evidenceIds:target.steps[0]?.evidenceIds || []})
  }
  const file = entry?.path || evidence(sections[0]?.evidenceIds || [])[0]?.path || target.cwd
  const title = subject ? 'Inside ' + subject.name : 'Reading ' + basename(file)
  const excerpt = subject
    ? pair ? 'Take the example in the README and compare it with the code in ' + basename(file) + '. Where does the result come from?'
      : 'Open ' + file + ' at line ' + entry?.startLine + ' and follow the code, one expression at a time.'
    : 'See what the available files explain about ' + target.name + ' and which questions are still open.'
  return [{id:'walkthrough', title, file, excerpt, sections}, ...more]
}
