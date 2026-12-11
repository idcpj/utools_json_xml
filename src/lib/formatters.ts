import { XMLParser, XMLBuilder, XMLValidator } from "fast-xml-parser"

export type Lang = "json" | "xml" | "unknown"

export interface FormatResult {
  output: string
  error: string | null
  errorLine?: number | null
  errorCol?: number | null
  nodes: number
  depth: number
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  commentPropName: "#comment",
  parseAttributeValue: false,
  parseTagValue: false,
})

interface DetailedError {
  message: string
  line: number | null
  col: number | null
}

function offsetToLineCol(text: string, offset: number): { line: number; col: number } {
  const clamped = Math.max(0, Math.min(offset, text.length))
  let line = 1
  let col = 1
  for (let i = 0; i < clamped; i++) {
    if (text[i] === "\n") {
      line++
      col = 1
    } else {
      col++
    }
  }
  return { line, col }
}

function lineColToOffset(text: string, line: number, col: number): number {
  let curLine = 1
  let curCol = 1
  for (let i = 0; i < text.length; i++) {
    if (curLine === line && curCol === col) return i
    if (text[i] === "\n") {
      curLine++
      curCol = 1
    } else {
      curCol++
    }
  }
  return text.length
}

function hasTrailingCommaBefore(text: string, offset: number): boolean {
  const cur = text[offset]
  if (cur !== "}" && cur !== "]") return false
  for (let i = offset - 1; i >= 0; i--) {
    const ch = text[i]
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") continue
    return ch === ","
  }
  return false
}

/**
 * Lightweight recursive-descent JSON locator used only on parse failure
 * to pinpoint the exact (line, col) and human-readable reason regardless of JS engine.
 */
function locateJsonError(input: string): DetailedError | null {
  let pos = 0
  const len = input.length

  const skipWs = () => {
    while (pos < len) {
      const ch = input[pos]
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") pos++
      else break
    }
  }

  const fail = (reason: string, at = pos): never => {
    const { line, col } = offsetToLineCol(input, at)
    throw { __jsonLoc: true, message: `第 ${line} 行，第 ${col} 列：${reason}`, line, col } satisfies DetailedError & { __jsonLoc: true }
  }

  const parseString = () => {
    const start = pos
    pos++ // skip opening "
    while (pos < len) {
      const ch = input[pos]
      if (ch === '"') {
        pos++
        return
      }
      if (ch === "\\") {
        pos++
        if (pos >= len) fail("字符串未正常闭合", start)
        const esc = input[pos]
        if (esc === "u") {
          const hex = input.slice(pos + 1, pos + 5)
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("无效的 Unicode 转义序列", pos - 1)
          pos += 5
        } else if ('"\\/bfnrt'.includes(esc)) {
          pos++
        } else {
          fail(`无效的转义字符 '\\${esc}'`, pos - 1)
        }
        continue
      }
      if (ch.charCodeAt(0) < 0x20) {
        fail("字符串中包含未转义的控制字符（如换行或制表符）")
      }
      pos++
    }
    fail("字符串缺少闭合双引号 '\"'", start)
  }

  const parseNumber = () => {
    const start = pos
    if (input[pos] === "-") pos++
    if (pos >= len || input[pos] < "0" || input[pos] > "9") fail("数字格式无效", start)
    if (input[pos] === "0") {
      pos++
    } else {
      while (pos < len && input[pos] >= "0" && input[pos] <= "9") pos++
    }
    if (input[pos] === ".") {
      pos++
      if (pos >= len || input[pos] < "0" || input[pos] > "9") fail("小数点后缺少数字", pos)
      while (pos < len && input[pos] >= "0" && input[pos] <= "9") pos++
    }
    if (input[pos] === "e" || input[pos] === "E") {
      pos++
      if (input[pos] === "+" || input[pos] === "-") pos++
      if (pos >= len || input[pos] < "0" || input[pos] > "9") fail("指数部分缺少数字", pos)
      while (pos < len && input[pos] >= "0" && input[pos] <= "9") pos++
    }
  }

  const parseObject = () => {
    pos++ // skip {
    skipWs()
    if (input[pos] === "}") {
      pos++
      return
    }
    let afterComma = false
    while (pos < len) {
      skipWs()
      if (pos >= len) fail("对象未正常闭合（缺少 '}'）")
      if (input[pos] === "}") {
        if (afterComma) fail("存在多余的尾随逗号 ','")
        pos++
        return
      }
      if (input[pos] !== '"') {
        fail("属性名缺少双引号")
      }
      parseString()
      skipWs()
      if (input[pos] !== ":") {
        fail("属性名后缺少冒号 ':'")
      }
      pos++
      parseValue()
      skipWs()
      if (input[pos] === ",") {
        afterComma = true
        pos++
        continue
      }
      if (input[pos] === "}") {
        pos++
        return
      }
      fail("对象属性间缺少逗号 ',' 或缺少闭合 '}'")
    }
    fail("对象未正常闭合（缺少 '}'）")
  }

  const parseArray = () => {
    pos++ // skip [
    skipWs()
    if (input[pos] === "]") {
      pos++
      return
    }
    let afterComma = false
    while (pos < len) {
      skipWs()
      if (pos >= len) fail("数组未正常闭合（缺少 ']'）")
      if (input[pos] === "]") {
        if (afterComma) fail("存在多余的尾随逗号 ','")
        pos++
        return
      }
      parseValue()
      skipWs()
      if (input[pos] === ",") {
        afterComma = true
        pos++
        continue
      }
      if (input[pos] === "]") {
        pos++
        return
      }
      fail("数组元素间缺少逗号 ',' 或缺少闭合 ']'")
    }
    fail("数组未正常闭合（缺少 ']'）")
  }

  const parseValue = () => {
    skipWs()
    if (pos >= len) fail("JSON 未正常闭合（缺少值）")
    const ch = input[pos]
    if (ch === "{") return parseObject()
    if (ch === "[") return parseArray()
    if (ch === '"') return parseString()
    if (ch === "-" || (ch >= "0" && ch <= "9")) return parseNumber()
    if (input.startsWith("true", pos)) {
      pos += 4
      return
    }
    if (input.startsWith("false", pos)) {
      pos += 5
      return
    }
    if (input.startsWith("null", pos)) {
      pos += 4
      return
    }
    fail(`存在意外字符 '${ch}'`)
  }

  try {
    parseValue()
    skipWs()
    if (pos < len) {
      fail(`存在多余的尾部内容 '${input[pos]}'`)
    }
    return null
  } catch (err: unknown) {
    if (err && typeof err === "object" && "__jsonLoc" in err) {
      const e = err as unknown as DetailedError
      return { message: e.message, line: e.line, col: e.col }
    }
    return null
  }
}

function formatJsonError(input: string, rawMsg: string): DetailedError {
  const located = locateJsonError(input)
  if (located) return located

  let line: number | null = null
  let col: number | null = null
  let offset: number | null = null

  const lineColMatch = rawMsg.match(/\(line (\d+) column (\d+)\)/i)
  if (lineColMatch) {
    line = parseInt(lineColMatch[1], 10)
    col = parseInt(lineColMatch[2], 10)
  }

  const posMatch = rawMsg.match(/at position (\d+)/i)
  if (posMatch) {
    offset = parseInt(posMatch[1], 10)
    if (line === null || col === null) {
      const lc = offsetToLineCol(input, offset)
      line = lc.line
      col = lc.col
    }
  } else if (line !== null && col !== null) {
    offset = lineColToOffset(input, line, col)
  }

  if (line === null && /unexpected end of json input/i.test(rawMsg)) {
    const lc = offsetToLineCol(input, input.trimEnd().length)
    line = lc.line
    col = lc.col
  }

  let reason = rawMsg
    .replace(/\s+in JSON at position \d+(\s*\(line \d+ column \d+\))?/i, "")
    .trim()

  if (offset !== null && hasTrailingCommaBefore(input, offset)) {
    reason = "存在多余的尾随逗号 ','"
  } else if (/expected double-quoted property name/i.test(rawMsg)) {
    reason = "属性名缺少双引号，或存在多余逗号"
  } else if (/expected ',' or '}'/i.test(rawMsg)) {
    reason = "对象属性间缺少逗号 ',' 或缺少闭合 '}'"
  } else if (/expected ',' or ']'/i.test(rawMsg)) {
    reason = "数组元素间缺少逗号 ',' 或缺少闭合 ']'"
  } else if (/expected ':' after property name/i.test(rawMsg)) {
    reason = "属性名后缺少冒号 ':'"
  } else if (/unterminated string/i.test(rawMsg)) {
    reason = "字符串缺少闭合双引号 '\"'"
  } else if (/unexpected end of json input/i.test(rawMsg)) {
    reason = "JSON 未正常闭合（可能缺少 '}' 或 ']'）"
  } else if (/bad control character/i.test(rawMsg)) {
    reason = "字符串中包含未转义的控制字符（如换行或制表符）"
  } else if (/unexpected token/i.test(rawMsg)) {
    reason = "存在意外字符或语法错误"
  }

  const message =
    line !== null && col !== null ? `第 ${line} 行，第 ${col} 列：${reason}` : reason
  return { message, line, col }
}

function validateXmlDetailed(input: string): DetailedError | null {
  const result = XMLValidator.validate(input)
  if (result === true) return null

  const line = result.err?.line ?? null
  const col = result.err?.col ?? null
  const rawMsg = result.err?.msg ?? "XML 格式无效"

  let reason = rawMsg
  const mismatchWithOpen = rawMsg.match(
    /Expected closing tag '([^']+)' \(opened in line (\d+), col (\d+)\) instead of closing tag '([^']+)'/i
  )
  const mismatch = rawMsg.match(/Closing tag '([^']+)' is expected inplace of '([^']+)'/i)
  if (mismatchWithOpen) {
    reason = `标签未正确闭合：期望 </${mismatchWithOpen[1]}>（打开于第 ${mismatchWithOpen[2]} 行，第 ${mismatchWithOpen[3]} 列），实际遇到 </${mismatchWithOpen[4]}>`
  } else if (mismatch) {
    reason = `标签未正确闭合：期望 </${mismatch[1]}>，实际遇到 </${mismatch[2]}>`
  } else {
    const unclosed = rawMsg.match(/Unclosed tag '([^']+)'/i)
    if (unclosed) {
      reason = `标签 <${unclosed[1]}> 未闭合`
    }
  }

  const message =
    line !== null && col !== null ? `第 ${line} 行，第 ${col} 列：${reason}` : reason
  return { message, line, col }
}

/** Strict check: verifies tags are matched/closed (the lenient parser alone is not enough). */
function validateXml(input: string): string | null {
  return validateXmlDetailed(input)?.message ?? null
}

const MAX_UNESCAPE_DEPTH = 5

function isStructuredValid(input: string): boolean {
  const trim = input.trim()
  if (!trim) return false

  if (trim.startsWith("{") || trim.startsWith("[")) {
    try {
      JSON.parse(trim)
      return true
    } catch {
      // not valid JSON
    }
  }

  return /^\s*(<\?xml[\s\S]*?\?>)?\s*</.test(trim) && validateXml(trim) === null
}

function unescapeOnce(s: string): string {
  return s.replace(/\\(["'\\/bfnrt]|u[0-9a-fA-F]{4})/g, (_, esc: string) => {
    switch (esc) {
      case '"':
        return '"'
      case "'":
        return "'"
      case "\\":
        return "\\"
      case "/":
        return "/"
      case "b":
        return "\b"
      case "f":
        return "\f"
      case "n":
        return "\n"
      case "r":
        return "\r"
      case "t":
        return "\t"
      default:
        if (esc.startsWith("u")) {
          return String.fromCharCode(parseInt(esc.slice(1), 16))
        }
        return esc
    }
  })
}

function stripOuterQuotes(s: string): string {
  if (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
  ) {
    return s.slice(1, -1)
  }
  return s
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

function stripJsonComments(input: string): string {
  let out = ""
  let i = 0
  const len = input.length

  while (i < len) {
    const ch = input[i]

    if (ch === '"') {
      out += ch
      i++
      while (i < len) {
        const sc = input[i]
        out += sc
        i++
        if (sc === "\\") {
          if (i < len) {
            out += input[i]
            i++
          }
        } else if (sc === '"') {
          break
        }
      }
      continue
    }

    if (ch === "/" && input[i + 1] === "/") {
      i += 2
      while (i < len && input[i] !== "\n") {
        i++
      }
      continue
    }

    if (ch === "/" && input[i + 1] === "*") {
      i += 2
      while (i < len) {
        if (input[i] === "*" && input[i + 1] === "/") {
          i += 2
          break
        }
        if (input[i] === "\n") {
          out += "\n"
        }
        i++
      }
      continue
    }

    out += ch
    i++
  }

  return out
}

/**
 * Automatically unescapes escaped JSON/XML strings (e.g. from logs, curl, chat)
 * and strips JSONC comments so pasted content formats seamlessly. Returns original
 * input if normalization does not produce valid JSON (object/array) or XML.
 */
export function unescapeInput(input: string): string {
  const trim = input.trim()
  if (!trim || isStructuredValid(trim)) return input

  // 0. Strip JSONC comments (// and /* ... */) when input is otherwise valid JSON
  const uncommented = stripJsonComments(trim).trim()
  if (uncommented !== trim && isStructuredValid(uncommented)) {
    return uncommented
  }

  // 1. Try unwrapping quoted JSON string literals (supports multi-layer escaping)
  let current = trim
  for (let i = 0; i < MAX_UNESCAPE_DEPTH; i++) {
    if (isStructuredValid(current)) return current
    if (current.startsWith('"') && current.endsWith('"')) {
      try {
        const parsed = JSON.parse(current)
        if (typeof parsed === "string") {
          current = parsed.trim()
          continue
        }
      } catch {
        // fall through to general unescape
      }
    }
    break
  }
  if (isStructuredValid(current)) return current

  // 2. Try general unescaping (handles unquoted \", multiline, single-quoted wrappers)
  current = trim
  for (let i = 0; i < MAX_UNESCAPE_DEPTH; i++) {
    if (isStructuredValid(current)) return current

    let next = current
    if (next.startsWith('"') && next.endsWith('"')) {
      try {
        const parsed = JSON.parse(next)
        if (typeof parsed === "string") {
          next = parsed.trim()
        }
      } catch {
        next = unescapeOnce(stripOuterQuotes(next)).trim()
      }
    } else {
      next = unescapeOnce(stripOuterQuotes(next)).trim()
    }

    if (next === current) break
    current = next
  }
  if (isStructuredValid(current)) return current

  // 3. Fallback for HTML/XML entity-encoded XML (e.g. &lt;root/&gt;)
  for (const candidate of [trim, current]) {
    if (candidate.includes("&lt;") && candidate.includes("&gt;")) {
      const decoded = decodeXmlEntities(candidate).trim()
      if (isStructuredValid(decoded)) return decoded
    }
  }

  return input
}

export function detect(input: string): Lang {
  const trim = input.trim()
  if (!trim) return "unknown"

  // Try JSON first
  try {
    JSON.parse(trim)
    return "json"
  } catch {
    // not JSON
  }

  // Check XML pattern + strict validity
  if (/^\s*(<\?xml[\s\S]*?\?>)?\s*</.test(trim) && validateXml(trim) === null) {
    return "xml"
  }

  return "unknown"
}

function countNodesAndDepth(obj: unknown, depth = 1): { nodes: number; depth: number } {
  if (obj === null || typeof obj !== "object") {
    return { nodes: 1, depth }
  }
  if (Array.isArray(obj)) {
    let nodes = 1
    let maxDepth = depth
    for (const item of obj) {
      const r = countNodesAndDepth(item, depth + 1)
      nodes += r.nodes
      maxDepth = Math.max(maxDepth, r.depth)
    }
    return { nodes, depth: maxDepth }
  }
  const record = obj as Record<string, unknown>
  let nodes = 1
  let maxDepth = depth
  for (const key of Object.keys(record)) {
    const r = countNodesAndDepth(record[key], depth + 1)
    nodes += r.nodes
    maxDepth = Math.max(maxDepth, r.depth)
  }
  return { nodes, depth: maxDepth }
}

export function format(input: string, lang: Lang, indent: 2 | 4): FormatResult {
  const trim = input.trim()
  if (!trim) return { output: "", error: null, errorLine: null, errorCol: null, nodes: 0, depth: 0 }

  if (lang === "json") {
    try {
      const parsed = JSON.parse(input)
      const output = JSON.stringify(parsed, null, indent)
      const { nodes, depth } = countNodesAndDepth(parsed)
      return { output, error: null, errorLine: null, errorCol: null, nodes, depth }
    } catch (e: unknown) {
      const detail = formatJsonError(input, (e as Error).message)
      return {
        output: "",
        error: detail.message,
        errorLine: detail.line,
        errorCol: detail.col,
        nodes: 0,
        depth: 0,
      }
    }
  }

  if (lang === "xml") {
    const xmlError = validateXmlDetailed(input)
    if (xmlError) {
      return {
        output: "",
        error: xmlError.message,
        errorLine: xmlError.line,
        errorCol: xmlError.col,
        nodes: 0,
        depth: 0,
      }
    }
    try {
      const parsed = xmlParser.parse(trim)
      const builder = new XMLBuilder({
        format: true,
        indentBy: " ".repeat(indent),
        ignoreAttributes: false,
        suppressEmptyNode: true,
        commentPropName: "#comment",
      })
      const output = builder.build(parsed) as string
      const { nodes, depth } = countNodesAndDepth(parsed)
      return { output, error: null, errorLine: null, errorCol: null, nodes, depth }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message, errorLine: null, errorCol: null, nodes: 0, depth: 0 }
    }
  }

  // Fallback for unknown: if it looks like JSON (or JSONC) or XML, surface precise syntax error
  const jsonCandidate = trim.startsWith("//") || trim.startsWith("/*") ? stripJsonComments(input) : input
  const jsonCandidateTrim = jsonCandidate.trim()
  if (jsonCandidateTrim.startsWith("{") || jsonCandidateTrim.startsWith("[")) {
    try {
      JSON.parse(jsonCandidate)
    } catch (e: unknown) {
      const detail = formatJsonError(jsonCandidate, (e as Error).message)
      return {
        output: "",
        error: detail.message,
        errorLine: detail.line,
        errorCol: detail.col,
        nodes: 0,
        depth: 0,
      }
    }
  }

  if (/^\s*(<\?xml[\s\S]*?\?>)?\s*</.test(input)) {
    const xmlError = validateXmlDetailed(input)
    if (xmlError) {
      return {
        output: "",
        error: xmlError.message,
        errorLine: xmlError.line,
        errorCol: xmlError.col,
        nodes: 0,
        depth: 0,
      }
    }
  }

  return { output: "", error: "无法识别输入格式", errorLine: null, errorCol: null, nodes: 0, depth: 0 }
}

export function minify(input: string, lang: Lang): { output: string; error: string | null } {
  const trim = input.trim()
  if (!trim) return { output: "", error: null }

  if (lang === "json") {
    try {
      const parsed = JSON.parse(trim)
      return { output: JSON.stringify(parsed), error: null }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message }
    }
  }

  if (lang === "xml") {
    const xmlError = validateXml(trim)
    if (xmlError) {
      return { output: "", error: xmlError }
    }
    try {
      const parsed = xmlParser.parse(trim)
      const builder = new XMLBuilder({
        format: false,
        ignoreAttributes: false,
        suppressEmptyNode: true,
        commentPropName: "#comment",
      })
      return { output: builder.build(parsed) as string, error: null }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message }
    }
  }

  return { output: "", error: "无法识别输入格式" }
}

/**
 * JSON ↔ XML 互转。复用现有 parser / builder 配置。
 * - JSON → XML：JSON 无单一根节点，统一包一层 <root>；顶层数组再用 <item> 包裹，避免多根
 * - XML → JSON：直接把解析对象序列化（属性以 @_ 前缀、文本以 #text 保留）
 */
export function convert(
  input: string,
  from: Lang,
  indent: 2 | 4,
): { output: string; error: string | null } {
  const trim = input.trim()
  if (!trim) return { output: "", error: "输入为空" }

  if (from === "json") {
    try {
      const parsed = JSON.parse(trim)
      const rootObj = Array.isArray(parsed) ? { root: { item: parsed } } : { root: parsed }
      const builder = new XMLBuilder({
        format: true,
        indentBy: " ".repeat(indent),
        ignoreAttributes: false,
        suppressEmptyNode: true,
        commentPropName: "#comment",
      })
      return { output: builder.build(rootObj) as string, error: null }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message }
    }
  }

  if (from === "xml") {
    const xmlError = validateXml(trim)
    if (xmlError) return { output: "", error: xmlError }
    try {
      const parsed = xmlParser.parse(trim)
      return { output: JSON.stringify(parsed, null, indent), error: null }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message }
    }
  }

  return { output: "", error: "无法识别输入格式" }
}

export function validate(input: string, lang: Lang): { ok: boolean; error: string | null } {
  const trim = input.trim()
  if (!trim) return { ok: false, error: "输入为空" }

  if (lang === "json") {
    try {
      JSON.parse(trim)
      return { ok: true, error: null }
    } catch (e: unknown) {
      return { ok: false, error: (e as Error).message }
    }
  }

  if (lang === "xml") {
    const xmlError = validateXml(trim)
    return xmlError ? { ok: false, error: xmlError } : { ok: true, error: null }
  }

  return { ok: false, error: "无法识别输入格式" }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function deriveTitle(input: string): string {
  const trim = input.trim()
  if (!trim) return "新标签页"

  // JSON: use the first top-level key (or array length)
  try {
    const parsed = JSON.parse(trim)
    if (Array.isArray(parsed)) return `Array[${parsed.length}]`
    if (parsed && typeof parsed === "object") {
      const keys = Object.keys(parsed)
      if (keys.length > 0) return keys[0]
    }
    return "JSON"
  } catch {
    // not JSON
  }

  // XML: use the root tag name (skip XML declaration and leading comments)
  const rootMatch = trim.match(/^(?:\s*(?:<\?xml[^?]*\?>|<!--[\s\S]*?-->))*\s*<([\w-]+)/)
  if (rootMatch) return rootMatch[1]

  // Fallback: first line, truncated
  const firstLine = trim.split("\n")[0].trim()
  if (firstLine.length <= 18) return firstLine
  return firstLine.slice(0, 18) + "…"
}
