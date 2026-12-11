/**
 * Regex/state-machine based syntax highlighter for JSON and XML.
 *
 * INVARIANT: concatenating `token.text` for every token in order reproduces
 * the original input character-for-character. Whitespace is always emitted as
 * `{ type: "text" }` tokens (never skipped) because `marks` offsets passed to
 * `renderToHtml` refer to positions in the original plain text.
 */

export type TokenType =
  | "key"
  | "string"
  | "number"
  | "boolean"
  | "null"
  | "punctuation"
  | "tag"
  | "attr-name"
  | "attr-value"
  | "text"
  | "comment"

export interface Token {
  text: string
  type: TokenType
}

/* ------------------------------------------------------------------ */
/* JSON                                                                */
/* ------------------------------------------------------------------ */

// Named capture groups are avoided so the shape stays easy to destructure
// by index: [1]=string, [2]=number, [3]=keyword, [4]=punctuation.
const JSON_RE =
  /("(?:[^"\\]|\\.)*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(true|false|null)|([{}[\],:])/g

export function tokenizeJson(code: string): Token[] {
  const tokens: Token[] = []
  JSON_RE.lastIndex = 0
  let lastIndex = 0
  let m: RegExpExecArray | null

  while ((m = JSON_RE.exec(code))) {
    // Anything between the previous match and this one is "other" content
    // (whitespace, or garbage in invalid input) -> text token.
    if (m.index > lastIndex) {
      tokens.push({ text: code.slice(lastIndex, m.index), type: "text" })
    }

    if (m[1] !== undefined) {
      // A string immediately followed (after optional whitespace) by ':' is
      // an object key; otherwise it is an ordinary string value.
      const rest = code.slice(JSON_RE.lastIndex)
      const isKey = /^[ \t\n\r]*:/.test(rest)
      tokens.push({ text: m[1], type: isKey ? "key" : "string" })
    } else if (m[2] !== undefined) {
      tokens.push({ text: m[2], type: "number" })
    } else if (m[3] !== undefined) {
      tokens.push({ text: m[3], type: m[3] === "null" ? "null" : "boolean" })
    } else {
      tokens.push({ text: m[4], type: "punctuation" })
    }

    lastIndex = JSON_RE.lastIndex
  }

  if (lastIndex < code.length) {
    tokens.push({ text: code.slice(lastIndex), type: "text" })
  }

  return tokens
}

/* ------------------------------------------------------------------ */
/* XML                                                                 */
/* ------------------------------------------------------------------ */

/** Match an XML/HTML name starting at `i`; returns "" when not a name start. */
function matchName(code: string, i: number): string {
  const ch = code[i]
  if (ch === undefined || !/[a-zA-Z_:]/.test(ch)) return ""
  let j = i + 1
  while (j < code.length && /[\w:.-]/.test(code[j])) j++
  return code.slice(i, j)
}

/**
 * Parse the region inside a tag (after `<` / `</`) up to and including the
 * closing bracket (`>` or, for processing instructions, `?>`). Returns the
 * index just past the closing bracket.
 */
function parseTagInside(
  code: string,
  i: number,
  tokens: Token[],
  pi: boolean
): number {
  const n = code.length

  while (i < n) {
    if (pi && code.startsWith("?>", i)) {
      tokens.push({ text: "?>", type: "punctuation" })
      return i + 2
    }
    if (code[i] === "/" && code[i + 1] === ">") {
      tokens.push({ text: "/>", type: "punctuation" })
      return i + 2
    }
    if (code[i] === ">") {
      tokens.push({ text: ">", type: "punctuation" })
      return i + 1
    }

    // Whitespace inside the tag (between attributes) -> text.
    if (/\s/.test(code[i])) {
      let j = i
      while (j < n && /\s/.test(code[j])) j++
      tokens.push({ text: code.slice(i, j), type: "text" })
      i = j
      continue
    }

    // Quoted attribute value (single or double quotes), escapes tolerated.
    if (code[i] === '"' || code[i] === "'") {
      const q = code[i]
      let j = i + 1
      while (j < n && code[j] !== q) {
        if (code[j] === "\\") j++
        j++
      }
      if (j < n) j++ // include the closing quote
      tokens.push({ text: code.slice(i, j), type: "attr-value" })
      i = j
      continue
    }

    // Attribute name (consumes `xml` in <?xml ...?> as well).
    const name = matchName(code, i)
    if (name) {
      tokens.push({ text: name, type: "attr-name" })
      i += name.length
      continue
    }

    // '=' joins name/value; anything unexpected falls back to text.
    tokens.push({ text: code[i], type: code[i] === "=" ? "punctuation" : "text" })
    i++
  }

  return i
}

export function tokenizeXml(code: string): Token[] {
  const tokens: Token[] = []
  const n = code.length
  let i = 0

  while (i < n) {
    // Comment: <!-- ... -->
    if (code.startsWith("<!--", i)) {
      const end = code.indexOf("-->", i + 4)
      const stop = end === -1 ? n : end + 3
      tokens.push({ text: code.slice(i, stop), type: "comment" })
      i = stop
      continue
    }

    // Processing instruction / XML declaration: <?xml ... ?>
    if (code.startsWith("<?", i)) {
      tokens.push({ text: "<?", type: "punctuation" })
      i = parseTagInside(code, i + 2, tokens, true)
      continue
    }

    // Markup declaration, e.g. <!DOCTYPE ...> -> opaque punctuation block.
    if (code.startsWith("<!", i)) {
      const end = code.indexOf(">", i + 2)
      const stop = end === -1 ? n : end + 1
      tokens.push({ text: code.slice(i, stop), type: "punctuation" })
      i = stop
      continue
    }

    // Opening or closing tag.
    if (code[i] === "<") {
      tokens.push({ text: "<", type: "punctuation" })
      i++
      if (code[i] === "/") {
        tokens.push({ text: "/", type: "punctuation" })
        i++
      }
      const name = matchName(code, i)
      if (name) {
        tokens.push({ text: name, type: "tag" })
        i += name.length
      }
      i = parseTagInside(code, i, tokens, false)
      continue
    }

    // Text content between tags: consume up to the next '<'.
    let j = code.indexOf("<", i)
    if (j === -1) j = n
    tokens.push({ text: code.slice(i, j), type: "text" })
    i = j
  }

  return tokens
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

const CLASS_MAP: Record<TokenType, string> = {
  key: "tok-key",
  string: "tok-string",
  number: "tok-number",
  boolean: "tok-boolean",
  null: "tok-null",
  punctuation: "tok-punct",
  tag: "tok-tag",
  "attr-name": "tok-attr",
  "attr-value": "tok-attr-value",
  text: "tok-text",
  comment: "tok-comment",
}

/**
 * Render tokens to escaped HTML. Each styled token becomes
 * `<span class="tok-...">escaped</span>`; plain text tokens are emitted
 * unwrapped (whitespace must not introduce layout-affecting spans).
 *
 * `marks` are half-open [start, end) ranges into the concatenated plain
 * text. The first mark is wrapped in `<mark class="mark-active">`, others
 * in `<mark>`. Marks may split inside a token; spans are emitted before and
 * after the split so output HTML stays balanced.
 */
export function renderToHtml(
  tokens: Token[],
  marks: Array<{ start: number; end: number }> = []
): string {
  // Cumulative offsets of each token in the concatenated plain text.
  const offsets: Array<{ start: number; end: number; token: Token }> = []
  let pos = 0
  for (const token of tokens) {
    offsets.push({ start: pos, end: pos + token.text.length, token })
    pos += token.text.length
  }
  const total = pos

  // Every mark boundary becomes a region edge so coverage never changes
  // inside an emitted piece.
  const boundarySet = new Set<number>([0, total])
  for (const m of marks) {
    boundarySet.add(Math.max(0, Math.min(total, m.start)))
    boundarySet.add(Math.max(0, Math.min(total, m.end)))
  }
  const pts = [...boundarySet].sort((a, b) => a - b)

  let html = ""
  let tokenIdx = 0

  for (let k = 0; k < pts.length - 1; k++) {
    const lo = pts[k]
    const hi = pts[k + 1]
    if (hi <= lo) continue

    // Which mark (if any) fully covers this region?
    let activeMark = -1
    marks.forEach((m, idx) => {
      if (m.start <= lo && hi <= m.end) activeMark = idx
    })

    while (tokenIdx < offsets.length && offsets[tokenIdx].end <= lo) tokenIdx++

    let p = lo
    while (p < hi) {
      if (tokenIdx >= offsets.length) break
      const seg = offsets[tokenIdx]
      const from = Math.max(p, seg.start)
      const to = Math.min(hi, seg.end)
      if (to > from) {
        const text = seg.token.text.slice(from - seg.start, to - seg.start)
        const escaped = escapeHtml(text)
        let piece =
          seg.token.type === "text"
            ? escaped
            : `<span class="${CLASS_MAP[seg.token.type]}">${escaped}</span>`
        if (activeMark === 0) {
          piece = `<mark class="mark-active">${piece}</mark>`
        } else if (activeMark > 0) {
          piece = `<mark>${piece}</mark>`
        }
        html += piece
      }
      p = to
      if (p >= seg.end && tokenIdx < offsets.length - 1) tokenIdx++
    }
  }

  return html
}
