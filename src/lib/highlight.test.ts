import { describe, it, expect } from "vitest"
import { tokenizeJson, tokenizeXml, escapeHtml, renderToHtml } from "./highlight"

describe("tokenizeJson", () => {
  it("emits the exact token type sequence and round-trips", () => {
    const code = `{"name": "demo", "ids": [1, true, null]}`
    const tokens = tokenizeJson(code)

    expect(tokens.map((t) => t.type)).toEqual([
      "punctuation", // {
      "key", // "name"
      "punctuation", // :
      "text", // (space)
      "string", // "demo"
      "punctuation", // ,
      "text", // (space)
      "key", // "ids"
      "punctuation", // :
      "text", // (space)
      "punctuation", // [
      "number", // 1
      "punctuation", // ,
      "text", // (space)
      "boolean", // true
      "punctuation", // ,
      "text", // (space)
      "null", // null
      "punctuation", // ]
      "punctuation", // }
    ])

    expect(tokens.map((t) => t.text).join("")).toBe(code)
    expect(tokens[1].text).toBe('"name"')
    expect(tokens[4].text).toBe('"demo"')
    expect(tokens[14].text).toBe("true")
  })

  it("treats strings followed by ':' as keys and array strings as strings", () => {
    const tokens = tokenizeJson(`{"a": "x", "b": ["y"]}`)
    const shaped = tokens.map((t) => `${t.type}:${t.text}`)

    expect(shaped).toContain('key:"a"')
    expect(shaped).toContain('key:"b"')
    expect(shaped).toContain('string:"x"')
    expect(shaped).toContain('string:"y"')
    expect(tokens.map((t) => t.text).join("")).toBe(`{"a": "x", "b": ["y"]}`)
  })

  it("preserves whitespace as text tokens", () => {
    const code = '{\n  "a": 1\n}'
    const tokens = tokenizeJson(code)

    expect(tokens.map((t) => t.text).join("")).toBe(code)
    const texts = tokens.filter((t) => t.type === "text").map((t) => t.text)
    expect(texts).toContain("\n  ")
    expect(texts).toContain("\n")
    expect(texts).toContain(" ")
  })
})

describe("escapeHtml", () => {
  it("escapes &, <, >, quotes and does not leave raw tags", () => {
    const out = escapeHtml('<a href="x">&</a>')

    expect(out).toContain("&lt;")
    expect(out).toContain("&gt;")
    expect(out).toContain("&quot;")
    expect(out).toContain("&amp;")
    expect(out).not.toContain("<a")
  })
})

describe("renderToHtml", () => {
  it("wraps the first mark in mark-active and keeps token spans", () => {
    const tokens = tokenizeJson(`{"a":1}`)
    const html = renderToHtml(tokens, [{ start: 1, end: 4 }])

    expect(html).toContain('<mark class="mark-active">')
    expect(html).toContain('<span class="tok-key">')
    // The key text must survive escaping inside the mark.
    expect(html).toContain("&quot;a&quot;")
  })
})

describe("tokenizeXml", () => {
  it("tokenizes tags, attributes and text content", () => {
    const code = `<root class="x">hi</root>`
    const tokens = tokenizeXml(code)

    expect(tokens.map((t) => t.text).join("")).toBe(code)

    const types = tokens.map((t) => t.type)
    expect(types).toContain("tag")
    expect(types).toContain("punctuation")
    expect(types).toContain("attr-name")
    expect(types).toContain("attr-value")
    expect(types).toContain("text")
    expect(types).not.toContain("comment")

    const tagNames = tokens.filter((t) => t.type === "tag").map((t) => t.text)
    expect(tagNames).toEqual(["root", "root"])
    const attrNames = tokens.filter((t) => t.type === "attr-name").map((t) => t.text)
    expect(attrNames).toEqual(["class"])
    const values = tokens.filter((t) => t.type === "attr-value").map((t) => t.text)
    expect(values).toEqual(['"x"'])
  })

  it("emits a single comment token", () => {
    const tokens = tokenizeXml("<!-- c -->")

    expect(tokens.length).toBe(1)
    expect(tokens[0].type).toBe("comment")
    expect(tokens[0].text).toBe("<!-- c -->")
  })
})
