import { codeNotes } from './analysis/codeNotes.mjs'
import type { Evidence, Target, Tour } from './types.ts'

export type Story = {
  id: string
  title: string
  excerpt: string
  file: string
  sections: { title: string; text: string; detail?: string; evidenceIds: string[]; stepId?: string }[]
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
  const summary=alt?'3 rows, 3 unique emails, 0 duplicates':'3 rows, 2 unique emails, 1 duplicate'
  const posts:Story[] = [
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
  const details = [
    [
      'A name would be a poor way to identify a registration. Two different people might both be called Ava, and one person might type their name two different ways. This tool answers a narrower question. Has the same inbox appeared before?',
      'Read `row.email.trim().toLowerCase()` from left to right. The first operation removes whitespace at the ends. The second changes the case of letters. Each produces a new string, so the program can compare the cleaned version while keeping the address exactly as it was entered.'+
        (alt?' The digit in `ava2@example.org` survives both steps.':' That’s why the first Ava keeps her capital A.'),
      'After two rows, `seen` contains `ava@example.org` and `lee@example.org`. A set stores each distinct value once. Checking the set saves the program from scanning all the earlier rows for each new arrival.\n\nWhy keep a second collection? The set remembers only the cleaned keys. The list called `kept` preserves the names, spelling and order of the original registrations.',
      (alt?'The last lookup returns `false`. The loop reaches `seen.add(key)` and `kept.push(row)` again. Both Avas survive because their email addresses differ.':
        'The last lookup returns `true`. The instruction `continue` skips the two lines that would save the third row. The loop would still process a fourth signup. This rule also drops later corrections to a name if the address stays the same.')+
        '\n\nThe terminal prints `'+summary+'`.'
    ],
    [
      'Try `node src/cli.js '+csv+'` from the sample folder. The first two entries in `process.argv` identify Node and the script. Index 2 holds the first argument you supplied, which is the path to the guest list. The command `npm run demo` always chooses the original list.',
      'Four nonempty lines become three registrations. The first line labels the columns, so `slice(1)` drops it. Then `filter(Boolean)` removes empty strings and `map()` turns each remaining line into a pair of fields. A file without a header would silently lose its first guest.',
      'Take the line `"Park, Ava",ava@example.org`. Splitting at every comma yields three pieces. The first two are `"Park` and ` Ava"`. The real email is in the third piece, which the code never reads. Matching addresses later cannot fix a column the parser already lost.',
      'The return value contains more than the printed line. A caller could use `result.kept` to save a cleaned list, or `result.duplicates` to count repeated entries. The current command reads only `result.summary`. It never writes a replacement CSV.'
    ],
    [
      'The first check also confirms that the spaces are present before matching. Otherwise the fixture could accidentally stop testing whitespace. The final comparison checks the order and contents of the surviving rows. To catch changes made directly to those rows, keep an independent copy of the input before calling the function.',
      'A shortcut that drops every repeated name would appear to work on the original file. It would fail on `distinct.csv`, where Ava appears twice but uses two inboxes. Varying just this one field helps isolate which comparison drives the result.',
      'Try predicting a fourth signup that repeats the first address. Starting with the original guest list, the expected summary would be `4 rows, 2 unique emails, 2 duplicates`. Each row takes exactly one branch, so `kept.length + duplicates` should always equal `rows.length` for a completed run.'
    ]
  ]
  posts[1].sections.push(section('What gets printed?', 'The rows go into `trimRoster`. It returns the rows it kept, a count of repeated emails and a short message. The command prints just that message. For this file, it reads `'+summary+'`.', 'summary', ref(roster,21,23),ref(cli,4,7)))
  for(const [i,post] of posts.entries())post.sections.forEach((part,j)=>{part.detail=details[i][j]})
  return posts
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
  const route = head.match(/^@?(?:app|router)\.(get|post|put|patch|delete)\(\s*["'](\/[\w:./{}-]{0,70})['"]/i)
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
  const notes = codeNotes(source)
  const key = notes.find(note=>/whitespace|convert|split|replace|keep only|new list|Append|Print |JSON|network|already in|file path|number of items/.test(note.text))
  if (key) return {name:name || file, text:(key.text.startsWith('Inside ')?'':intro)+key.text}
  if(notes.length) return {name:name || file,text:(notes[0].text.startsWith('Inside ')?'':intro)+notes[0].text}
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
      if(part.detail)earlier.detail=[earlier.detail,part.detail].filter(Boolean).join('\n\n')
    } else sections.push({...part})
  }
  if (pair) {
    const values=example.text.match(/turning “(.+)” into “(.+)”\.$/)
    let detail='The first quoted value is the input. The second is the result the author expects. Compare both before relying on this behavior.'
    if(values){
      const [,input,output]=values
      let start=0,end=0
      while(start<Math.min(input.length,output.length) && input[start]===output[start])start++
      while(end<Math.min(input.length,output.length)-start && input.at(-end-1)===output.at(-end-1))end++
      const show=(s:string)=>s===' '?'a space':s?'“'+s+'”':'nothing'
      if(input!==output)detail='Compare the two values from left to right. The first difference is at character '+(start+1)+'. The changed portion goes from '+show(input.slice(start,input.length-end))+' to '+show(output.slice(start,output.length-end))+'. One example tells us what to expect for this input. It cannot establish the rule for every input.'
    }
    add({...example,title:'Start with a concrete example',detail})
  }
  const subject = entry && focus(entry)
  if (entry && subject) {
    const notes = codeNotes(entry)
    const result = notes.slice().reverse().find(n=>/^(?:Return |Send |Print |Write |The function ends|Read the length)|back to the caller/.test(n.text))
    const branch = notes.find(n=>n.text.startsWith('If '))
    const extra = [branch,result].filter((n,i,all)=>n && all.indexOf(n)===i && !subject.text.includes(n.text))
      .map(n=>'On line '+n!.line+', '+n!.text.replace(/^[A-Z]/,c=>c.toLowerCase())).join(' ')
    add({title:'What happens in '+subject.name+'?', text:subject.text,
      detail: extra || (pair?'The expected value comes from the README. The source below shows the operation to check against it. Repo Reverb reads this code without running it.':undefined),
      evidenceIds:[entry.id], stepId:action?.id})
  }
  if (example && !pair && !example.evidenceIds.every(id => id === entry?.id)) add(example)
  const inScope = (path: string) => (target.cwd === '.' || path.startsWith(target.cwd + '/')) &&
    !tour.targets.some(t => t.cwd !== '.' && t.id !== target.id &&
      (target.cwd === '.' || t.cwd.startsWith(target.cwd + '/')) && path.startsWith(t.cwd + '/'))
  const deps = target.dependencies.filter(d => d.from === entry?.path && simpleName.test(d.to) &&
    (!tour.evidence.some(e => e.path === d.to) || inScope(d.to)))
  const imports = deps.slice(0, 3).map((d, index) => {
    const local = tour.evidence.find(e => e.path === d.to)
    const refs = local ? [...new Set([...d.evidenceIds,local.id])] : d.evidenceIds
    const link=target.connections?.find(c=>c.evidenceIds[2]===d.evidenceIds[0])
    if(link)return {title:basename(d.to),text:link.text,detail:link.detail,evidenceIds:link.evidenceIds}
    const detail = local
      ? 'Open ' + d.to + ' beside this line. Match each imported name to the code that defines it. An alias can give it a different name in each file.'
      : d.to.startsWith('node:')
        ? 'The `node:` prefix identifies a module that ships with Node.js. Look for the imported names farther down the file to see which operations the program asks Node to handle.'
        : [
          'This line names the module ' + d.to + '. Check the spelling used at the call site, especially if the import gives the module a shorter name.',
          'When you see ' + d.to + ' here, look at what comes into scope. Is it a single function, a class or the whole module?',
          'To understand the role of ' + d.to + ', look up the first place that uses its imported names. Check which arguments come from this file and which values come back.'
        ][index]
    const name=basename(d.to)
    const roles:Record<string,string>={
      'node:fs':'This file imports Node’s file system module. It gives JavaScript access to files and folders on the machine running the program.',
      'node:path':'This module helps the program build and interpret file paths across operating systems.',
      'react':'React lets this file describe a screen as components. A component can render a different view when its inputs or state change.',
      'express':'Express maps HTTP requests to functions. The path and method determine which handler receives a request.',
      'pandas':'Pandas represents data in tables. Each column can be selected or transformed separately.',
      'numpy':'NumPy lets a calculation operate on many values in an array at once.',
      'fastapi':'FastAPI connects a web request to a Python function. The route identifies the address and the function handles the request.',
      'torch':'PyTorch represents data as tensors, arrays that can hold inputs, model weights and predictions.'
    }
    const role=Object.hasOwn(roles,d.to)?roles[d.to]:undefined
    return {title:name, text:role||detail, detail:role?detail:undefined, evidenceIds:refs}
  })
  if (imports.length >= 2 && entry) {
    more.push({id:'imports', title:'What ' + basename(entry.path) + ' imports', file:entry.path,
      excerpt:'Start with ' + listing.format(imports.map(i => i.title)) + '. The import lines show which names the file brings into scope.', sections:imports})
  } else if (imports.length) add({...imports[0], title:'Follow the import'})

  const check = target.steps.find(s => s.id === 'summary')
  const proof = evidence(check?.evidenceIds || [])[0]
  if (proof && isTest(proof.path)) {
    add({title:'Read the test', stepId:check?.id, text:'The file ' + basename(proof.path) + ' contains a test. Its checks describe the behavior the author expects. Run the test to see whether this version passes.',detail:'Start with the input passed to the code. Predict the result before you read the assertion, the line that checks the answer. Then change one input at a time. If the result changes unexpectedly, the first differing step is a useful place to investigate.', evidenceIds:[proof.id]})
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
      : 'Follow ' + subject.name + ' in ' + file + '. Start with the main idea and trace the values through the code.'
    : 'See what the available files explain about ' + target.name + ' and which questions are still open.'
  return [{id:'walkthrough', title, file, excerpt, sections}, ...more]
}
