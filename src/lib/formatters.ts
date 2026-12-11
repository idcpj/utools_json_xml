import { XMLParser, XMLBuilder, XMLValidator } from "fast-xml-parser"

export type Lang = "json" | "xml" | "unknown"

export interface FormatResult {
  output: string
  error: string | null
  nodes: number
  depth: number
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  parseAttributeValue: false,
  parseTagValue: false,
})

/** Strict check: verifies tags are matched/closed (the lenient parser alone is not enough). */
function validateXml(input: string): string | null {
  const result = XMLValidator.validate(input)
  return result === true ? null : result.err?.msg ?? "XML 格式无效"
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
  if (!trim) return { output: "", error: null, nodes: 0, depth: 0 }

  if (lang === "json") {
    try {
      const parsed = JSON.parse(trim)
      const output = JSON.stringify(parsed, null, indent)
      const { nodes, depth } = countNodesAndDepth(parsed)
      return { output, error: null, nodes, depth }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message, nodes: 0, depth: 0 }
    }
  }

  if (lang === "xml") {
    const xmlError = validateXml(trim)
    if (xmlError) {
      return { output: "", error: xmlError, nodes: 0, depth: 0 }
    }
    try {
      const parsed = xmlParser.parse(trim)
      const builder = new XMLBuilder({
        format: true,
        indentBy: " ".repeat(indent),
        ignoreAttributes: false,
        suppressEmptyNode: true,
      })
      const output = builder.build(parsed) as string
      const { nodes, depth } = countNodesAndDepth(parsed)
      return { output, error: null, nodes, depth }
    } catch (e: unknown) {
      return { output: "", error: (e as Error).message, nodes: 0, depth: 0 }
    }
  }

  return { output: "", error: "无法识别输入格式", nodes: 0, depth: 0 }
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
      })
      return { output: builder.build(parsed) as string, error: null }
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

  // XML: use the root tag name
  const rootMatch = trim.match(/^(<\?xml[^?]*\?>)?\s*<([\w-]+)/)
  if (rootMatch) return rootMatch[2]

  // Fallback: first line, truncated
  const firstLine = trim.split("\n")[0].trim()
  if (firstLine.length <= 18) return firstLine
  return firstLine.slice(0, 18) + "…"
}
