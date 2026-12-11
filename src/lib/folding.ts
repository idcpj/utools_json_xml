import type { Lang } from "./formatters"

export interface FoldInfo {
  endLine: number
  childCount: number
}

/**
 * Compute foldable line ranges (0-based `startLine -> FoldInfo`)
 * for formatted JSON or XML text. Only multi-line blocks (`endLine > startLine`)
 * are included.
 */
export function computeFoldRanges(text: string, lang: Lang | undefined): Map<number, FoldInfo> {
  const ranges = new Map<number, FoldInfo>()
  if (!text || !lang || lang === "unknown") return ranges

  if (lang === "json") {
    return computeJsonFoldRanges(text)
  }
  if (lang === "xml") {
    return computeXmlFoldRanges(text)
  }
  return ranges
}

function computeJsonFoldRanges(text: string): Map<number, FoldInfo> {
  const ranges = new Map<number, FoldInfo>()
  const stack: Array<{ ch: "{" | "["; line: number; commas: number; hasContent: boolean }> = []
  let line = 0
  let inString = false
  let escaped = false

  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "\n") {
      line++
      continue
    }
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (c === "\\") {
        escaped = true
      } else if (c === '"') {
        inString = false
      }
      continue
    }
    if (c === '"') {
      if (stack.length > 0) stack[stack.length - 1].hasContent = true
      inString = true
      continue
    }
    if (c === "{" || c === "[") {
      if (stack.length > 0) stack[stack.length - 1].hasContent = true
      stack.push({ ch: c, line, commas: 0, hasContent: false })
    } else if (c === "}" || c === "]") {
      const expected = c === "}" ? "{" : "["
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].ch === expected) {
          const open = stack.splice(k, 1)[0]
          const childCount = open.hasContent ? open.commas + 1 : 0
          if (line > open.line && !ranges.has(open.line)) {
            ranges.set(open.line, { endLine: line, childCount })
          }
          break
        }
      }
    } else if (c === ",") {
      if (stack.length > 0) {
        stack[stack.length - 1].commas++
      }
    } else if (!/\s/.test(c)) {
      if (stack.length > 0) stack[stack.length - 1].hasContent = true
    }
  }

  return ranges
}

function computeXmlFoldRanges(text: string): Map<number, FoldInfo> {
  const ranges = new Map<number, FoldInfo>()
  const stack: Array<{ name: string; line: number; childCount: number }> = []
  const n = text.length
  let line = 0
  let i = 0

  const countNewlines = (from: number, to: number) => {
    for (let k = from; k < to; k++) {
      if (text[k] === "\n") line++
    }
  }

  while (i < n) {
    if (text[i] === "\n") {
      line++
      i++
      continue
    }

    // Comment <!-- ... -->
    if (text.startsWith("<!--", i)) {
      const startLine = line
      const end = text.indexOf("-->", i + 4)
      const stop = end === -1 ? n : end + 3
      countNewlines(i, stop)
      if (line > startLine && !ranges.has(startLine)) {
        ranges.set(startLine, { endLine: line, childCount: 0 })
      }
      i = stop
      continue
    }

    // Processing instruction or declaration <?...?> / <!...>
    if (text.startsWith("<?", i) || text.startsWith("<!", i)) {
      const end = text.indexOf(">", i + 2)
      const stop = end === -1 ? n : end + 1
      countNewlines(i, stop)
      i = stop
      continue
    }

    if (text[i] === "<") {
      const startLine = line
      const isClosing = text[i + 1] === "/"
      let j = i + (isClosing ? 2 : 1)
      const nameStart = j
      while (j < n && /[\w:.-]/.test(text[j])) j++
      const name = text.slice(nameStart, j)

      // Scan to closing '>' while respecting quoted attributes
      let quote: string | null = null
      let selfClosing = false
      while (j < n) {
        const ch = text[j]
        if (ch === "\n") line++
        if (quote) {
          if (ch === quote) quote = null
        } else {
          if (ch === '"' || ch === "'") {
            quote = ch
          } else if (ch === ">") {
            if (!isClosing && text[j - 1] === "/") {
              selfClosing = true
            }
            j++
            break
          }
        }
        j++
      }

      if (name) {
        if (isClosing) {
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k].name === name) {
              const open = stack.splice(k, 1)[0]
              if (line > open.line && !ranges.has(open.line)) {
                ranges.set(open.line, { endLine: line, childCount: open.childCount })
              }
              break
            }
          }
        } else {
          if (stack.length > 0) {
            stack[stack.length - 1].childCount++
          }
          if (!selfClosing) {
            stack.push({ name, line: startLine, childCount: 0 })
          }
        }
      }

      i = j
      continue
    }

    i++
  }

  return ranges
}

/**
 * Split rendered highlight HTML into per-line HTML strings while keeping
 * open `<span>` / `<mark>` tags balanced across line boundaries.
 */
export function splitHtmlByLines(html: string): string[] {
  if (!html) return [""]

  const lines: string[] = []
  const openTags: Array<{ open: string; close: string }> = []
  let current = ""
  let i = 0

  while (i < html.length) {
    if (html[i] === "\n") {
      // Close all open tags at end of this line
      for (let k = openTags.length - 1; k >= 0; k--) {
        current += openTags[k].close
      }
      lines.push(current)
      // Re-open them at start of next line
      current = openTags.map((t) => t.open).join("")
      i++
      continue
    }

    if (html[i] === "<") {
      const closeIdx = html.indexOf(">", i)
      if (closeIdx !== -1) {
        const tag = html.slice(i, closeIdx + 1)
        if (tag.startsWith("</")) {
          openTags.pop()
        } else if (!tag.endsWith("/>")) {
          const tagName = tag.slice(1, -1).split(/\s+/)[0]
          openTags.push({ open: tag, close: `</${tagName}>` })
        }
        current += tag
        i = closeIdx + 1
        continue
      }
    }

    current += html[i]
    i++
  }

  lines.push(current)
  return lines
}
