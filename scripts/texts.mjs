import { parse } from 'svelte/compiler'

/**
 * Finds everything people read, so that it can be in their language. The source stays as it is, in plain English, and
 * the English text is its own name in `src/lang/*.json`. A sentence with something put in reads `{0} of {1}`.
 */

/** Read by machines, written for tests, or about understanding English. */
const LEFT = /src\/(core\/(nomie|gate|going|spoken|sort|words|stops|samples|demo|markdown|ics|text|crypto|zipfile|bundle|migrate|worth|qr|hash|id|patterns|source|plain|geo|push|types)\.ts|models\/|lang\/|lab\/|screens\/Lab|platform\/(sandbox|boot|hosts|speech|rtc|relay|db|zip)|sw\.js|state\/log)/
export const wanted = (file) => /src\/.*\.(svelte|ts)$/.test(file) && !LEFT.test(file)

/** Attributes that people read or hear. Of a component, all are looked at, and what is not text is not in the lists. */
const READ = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label', 'name', 'about', 'say', 'text', 'empty', 'hint', 'what', 'aria-roledescription', 'aria-description', 'aria-valuetext', 'again', 'done', 'no', 'yes', 'unit', 'heading'])
/** What is given to these is looked for or stored, and not shown. */
const PLAIN = new Set(['load', 'save', 'includes', 'startsWith', 'endsWith', 'split', 'replace', 'replaceAll', 'match', 'indexOf', 'querySelector', 'querySelectorAll', 'closest', 'addEventListener', 'removeEventListener', 'getItem', 'setAttribute', 'getAttribute', 'createElement', 'RegExp', 'URL', 'fetch', 'test', 'dispatchEvent', 'CustomEvent', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'DateTimeFormat', 'addTag', 'Worker', 'contains', 'matches', 'matchMedia', 'postMessage', 'importKey', 'deriveBits', 'encode', 'require'])
const letters = (s) => /\p{L}{2}/u.test(s)
const sentence = (s) => letters(s) && !/^(https?:|#\/|\.\/|[MmLl][\d .-])/.test(s) && !/^[#+@]\w+$/.test(s.trim()) && (/\p{Lu}/u.test(s.trim()[0] ?? '') ? /\p{Ll}/u.test(s) : /^[^\p{L}]*\p{L}[\p{L}’'-]*[,.:]? .*\p{L}/u.test(s) || /^\d+ \p{L}{2}|[\p{L}] \{\d|\{\d+\} \p{L}/u.test(s))

/** Understood by machines, or the same everywhere. */
const SAME = /^(\.title, .*|WAVEfmt|\d+ \d+px .*|import \{0\}|Bearer \{0\}|npm run \w+|tailscale serve.*|bakul-.*|n6\.1.*|https:\/\/.*|Time It|Markdown|JSON|Ctrl|Enter|Tab|Arrow\w+|fl oz|\{0\} (min|h|MB|km|ft|mi|ms)|\{0\} h \{1\} min|\{0\} min \{1\} s|min|kg, km.*|lb, mi.*|AM|PM|\+\{0\}\(.*|@\w+|\[ \] .*|#\w+( @\w+)?|\{value\}|12oz|350 ml|© OpenStreetMap|Linux PC|Windows PC|Mac|PIN|Lab|2 slices|25 min|More → My Data → Backup Now|This is an excerpt.*|You help someone.*|, hours a day|, \{0\} to \{1\}|\{0\} \{1\} to \{2\}: \{3\}|row wrap|own chip|time num|MB)$/
/** Here the same word can be read by people and by the app. They call `t` by hand. */
const BY_HAND = /src\/core\/(singles|contexts)\.ts$/

/** All places in a file: `{ from, to, key, parts, kind }`, where `parts` are the expressions that go into the key. */
export function texts(code, file) {
  const script = !file.endsWith('.svelte')
  const head = '<script lang="ts">'
  const ast = parse(script ? `${head}${code}</script>` : code, { modern: true, filename: file })
  const shift = script ? head.length : 0
  const src = script ? `${head}${code}</script>` : code
  const found = []
  const hand = BY_HAND.test(file)
  const add = (node, key, parts, kind) => !SAME.test(key.trim()) && !(/contexts\.ts$/.test(file) && hand && !/^\p{Lu}/u.test(key)) && found.push({ from: node.start - shift, to: node.end - shift, key, parts: parts.map((p) => [p.start - shift, p.end - shift]), kind: kind === 'js' && hand ? 'hand' : kind })

  /** `loose`: a single small word counts as well, as in `{n} {n === 1 ? 'day' : 'days'}`. */
  function js(x, loose) {
    if (!x || typeof x !== 'object') return
    if (Array.isArray(x)) return x.forEach((y) => js(y, loose))
    switch (x.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'ImportExpression':
        return
      case 'Literal':
        if (typeof x.value === 'string' && (sentence(x.value) || (loose && letters(x.value)))) add(x, x.value, [], 'js')
        return
      case 'TemplateLiteral': {
        const key = x.quasis.map((q, i) => q.value.cooked + (i < x.expressions.length ? `{${i}}` : '')).join('')
        const plain = x.quasis.map((q) => q.value.cooked).join('')
        if (letters(plain) && (sentence(key) || / \p{Ll}{2}|^\p{Ll}+ /u.test(key)) && !/^[<{]?[a-z-]+[:=]|[;=]/.test(key)) add(x, key, x.expressions, 'js')
        return js(x.expressions, / /.test(plain) || found.some((f) => f.from === x.start - shift))
      }
      case 'TaggedTemplateExpression':
        return js(x.quasi.expressions, loose)
      case 'BinaryExpression':
        if (['===', '!==', '==', '!=', 'in', '<', '>'].includes(x.operator)) {
          for (const s of [x.left, x.right]) if (s.type !== 'Literal') js(s, false)
          return
        }
        return js([x.left, x.right], loose)
      case 'SwitchCase':
        return js(x.consequent, false)
      case 'ConditionalExpression':
        js(x.test, false)
        return js([x.consequent, x.alternate], loose)
      case 'LogicalExpression':
        return js([x.left, x.right], loose)
      case 'Property':
      case 'PropertyDefinition':
        if (x.computed) js(x.key, false)
        // What is looked for, and what belongs to the looks.
        if ([...(/state\/(parts|commands)/.test(file) ? [] : ['words']), 'icon', 'class', 'd', 'id', 'kind', 'raw'].includes(x.key?.name)) return
        return js(x.value, x.key?.name === 'picks')
      case 'MemberExpression':
        js(x.object, false)
        return x.computed ? js(x.property, false) : undefined
      case 'CallExpression':
      case 'NewExpression': {
        const name = x.callee.property?.name ?? x.callee.name
        js(x.callee, false)
        if (name === 't') {
          const [a] = x.arguments
          if (a?.type === 'Literal') add(a, a.value, [], 'hand')
          return
        }
        if (name === 'join') return js(x.arguments, true)
        return js(PLAIN.has(name) ? x.arguments.filter((a) => a.type !== 'Literal' && a.type !== 'TemplateLiteral') : x.arguments, false)
      }
    }
    if (x.type?.startsWith('TS')) return js(x.expression, loose)
    for (const k in x) if (!['type', 'start', 'end', 'loc', 'typeAnnotation', 'returnType', 'typeParameters', 'typeArguments', 'leadingComments', 'trailingComments', 'parent', 'metadata'].includes(k)) js(x[k], loose && !/Function/.test(x.type))
  }

  /** Text and what stands between it, up to the next element, is one sentence. */
  function run(nodes) {
    let group = []
    const close = () => {
      while (group.length && ((group[0].type === 'Text' && !group[0].data.trim()) || (group[0].type !== 'Text' && !group.some((n) => n.type === 'Text' && letters(n.data))))) js(group.shift().expression, true)
      while (group.length && group.at(-1).type === 'Text' && !group.at(-1).data.trim()) group.pop()
      if (group.length) {
        const parts = []
        const key = group.map((n) => (n.type === 'Text' ? n.data.replace(/\s+/g, ' ') : `{${parts.push(n.expression) - 1}}`)).join('')
        const [a, z] = [group[0], group.at(-1)]
        // Spaces around it belong to the layout, and stay outside.
        if (letters(key)) add({ start: a.start + (a.type === 'Text' ? a.raw.length - a.raw.trimStart().length : 0), end: z.end - (z.type === 'Text' ? z.raw.length - z.raw.trimEnd().length : 0) }, key.trim(), parts, 'text')
        js(parts, true)
      }
      group = []
    }
    for (const n of nodes) {
      if (n.type === 'Text' || n.type === 'ExpressionTag') group.push(n)
      else if (n.type === 'Comment') continue
      else {
        close()
        markup(n)
      }
    }
    close()
  }
  function markup(x) {
    if (!x || typeof x !== 'object') return
    if (x.type === 'Fragment') return run(x.nodes)
    if (x.attributes) {
      const own = x.type === 'Component'
      for (const a of x.attributes) {
        if (['class', 'style', 'icon', 'id', 'kind', 'of'].includes(a.name) || (a.name === 'name' && x.name === 'Icon')) continue
        if (a.type !== 'Attribute') js(a.expression ?? a.value, false)
        else if (Array.isArray(a.value)) {
          const key = []
          const parts = []
          for (const v of a.value) key.push(v.type === 'Text' ? v.data : `{${parts.push(v.expression) - 1}}`)
          if ((own || READ.has(a.name)) && a.name !== 'class' && a.value.some((v) => v.type === 'Text' && letters(v.data)) && (!own || READ.has(a.name) || sentence(key.join('')))) add({ start: a.value[0].start, end: a.value.at(-1).end }, key.join(''), parts, src[a.value[0].start - 1] === '"' || src[a.value[0].start - 1] === "'" ? 'quoted' : 'bare')
          js(parts, READ.has(a.name))
        } else if (a.value !== true) js(a.value.expression, READ.has(a.name))
      }
    }
    for (const k of ['expression', 'test', 'key', 'declaration', 'argument']) if (x[k]) js(x[k], false)
    for (const k of ['fragment', 'consequent', 'alternate', 'body', 'fallback', 'pending', 'then', 'catch']) if (x[k]) markup(x[k])
  }
  js(ast.module?.content, false)
  js(ast.instance?.content, false)
  if (!script) markup(ast.fragment)
  return found
}

/** Puts a lookup around everything that is in the lists. */
export function wrap(code, file, known, from) {
  const all = texts(code, file).filter((t) => t.kind !== 'hand' && known.has(t.key.trim()))
  if (!all.length) return null
  const inner = (a, b) => {
    // Sentences within sentences: `{n === 1 ? 'day' : 'days'}` inside `{0} {1} ago`.
    let out = ''
    let at = a
    for (const t of all.filter((t) => t.from >= a && t.to <= b).sort((x, y) => x.from - y.from || y.to - x.to)) {
      if (t.from < at) continue
      out += code.slice(at, t.from) + put(t)
      at = t.to
    }
    return out + code.slice(at, b)
  }
  const inside = (t) => t.parts.map(([a, b]) => `, ${inner(a, b)}`).join('')
  const put = (t) => {
    const call = `__t(${JSON.stringify(t.key)}${inside(t)})`
    return t.kind === 'js' ? call : `{${call}}`
  }
  const body = inner(0, code.length)
  const line = `import { t as __t } from '${from}';`
  return file.endsWith('.svelte') ? (/<script lang="ts">/.test(body) ? body.replace('<script lang="ts">', `<script lang="ts">${line}`) : `<script lang="ts">${line}</script>${body}`) : line + body
}
