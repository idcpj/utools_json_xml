import { describe, it, expect } from "vitest"
import { computeFoldRanges, splitHtmlByLines } from "./folding"

describe("computeFoldRanges — JSON", () => {
  it("detects nested object and array ranges", () => {
    const json = [
      "{",
      '    "name": "app",',
      '    "platform": [',
      '        "win32",',
      '        "darwin"',
      "    ],",
      '    "empty": {}',
      "}",
    ].join("\n")

    const ranges = computeFoldRanges(json, "json")
    expect(ranges.get(0)).toEqual({ endLine: 7, childCount: 3 })
    expect(ranges.get(2)).toEqual({ endLine: 5, childCount: 2 })
    // single-line {} should not be foldable
    expect(ranges.has(6)).toBe(false)
  })

  it("ignores braces inside string literals", () => {
    const json = [
      "{",
      '    "pattern": "{ [ ] }",',
      '    "ok": true',
      "}",
    ].join("\n")

    const ranges = computeFoldRanges(json, "json")
    expect(ranges.size).toBe(1)
    expect(ranges.get(0)).toEqual({ endLine: 3, childCount: 2 })
  })
})

describe("computeFoldRanges — XML", () => {
  it("detects nested XML elements and ignores single-line or self-closing tags", () => {
    const xml = [
      "<root>",
      '    <item id="1">hello</item>',
      '    <empty />',
      "    <group>",
      "        <a>1</a>",
      "    </group>",
      "</root>",
    ].join("\n")

    const ranges = computeFoldRanges(xml, "xml")
    expect(ranges.get(0)).toEqual({ endLine: 6, childCount: 3 })
    expect(ranges.get(3)).toEqual({ endLine: 5, childCount: 1 })
    expect(ranges.has(1)).toBe(false)
    expect(ranges.has(2)).toBe(false)
  })
})

describe("splitHtmlByLines", () => {
  it("balances multi-line span and mark tags across lines", () => {
    const html = '<span class="tok-comment">&lt;!-- line 1\nline 2 --&gt;</span>'
    const lines = splitHtmlByLines(html)
    expect(lines).toEqual([
      '<span class="tok-comment">&lt;!-- line 1</span>',
      '<span class="tok-comment">line 2 --&gt;</span>',
    ])
  })
})
