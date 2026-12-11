import { describe, it, expect } from "vitest"
import { detect, format, minify, validate, formatBytes, deriveTitle } from "./formatters"

describe("detect", () => {
  it("returns unknown for empty or whitespace-only input", () => {
    expect(detect("")).toBe("unknown")
    expect(detect("   \n\t  ")).toBe("unknown")
  })

  it("detects JSON objects and arrays", () => {
    expect(detect('{"name":"demo","id":1}')).toBe("json")
    expect(detect("[1,2,3]")).toBe("json")
    expect(detect('{"a":{"b":[true,null]}}')).toBe("json")
  })

  it("detects JSON scalars", () => {
    expect(detect('"hello"')).toBe("json")
    expect(detect("42")).toBe("json")
    expect(detect("true")).toBe("json")
    expect(detect("null")).toBe("json")
  })

  it("detects XML with declaration", () => {
    expect(detect('<?xml version="1.0" encoding="UTF-8"?><root/>')).toBe("xml")
  })

  it("detects XML without declaration", () => {
    expect(detect("<root><item>text</item></root>")).toBe("xml")
    expect(detect("  <users><user id=\"1\">Alice</user></users>  ")).toBe("xml")
  })

  it("returns unknown for plain text", () => {
    expect(detect("hello world, just some text")).toBe("unknown")
  })

  it("returns unknown for malformed JSON", () => {
    expect(detect("{oops not valid")).toBe("unknown")
    expect(detect('{"a":}')).toBe("unknown")
  })

  it("classifies JSON embedded in XML-looking content as XML", () => {
    // Whole string starts with '<' and fails JSON.parse -> XML
    expect(detect('<body>{"a":1}</body>')).toBe("xml")
  })
})

describe("format", () => {
  it("formats JSON with 2-space indent", () => {
    const r = format('{"a":1,"b":[1,2]}', "json", 2)
    expect(r.error).toBeNull()
    expect(r.output).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}')
  })

  it("formats JSON with 4-space indent", () => {
    const r = format('{"a":1}', "json", 4)
    expect(r.output).toBe('{\n    "a": 1\n}')
  })

  it("formats XML with line breaks and indentation", () => {
    const r = format("<root><item>text</item></root>", "xml", 2)
    expect(r.error).toBeNull()
    expect(r.output).toContain("\n")
    expect(r.output).toContain("<root>")
    expect(r.output).toContain("<item>text</item>")
  })

  it("counts nodes and depth for nested JSON", () => {
    const r = format('{"a":{"b":[1,2]}}', "json", 2)
    expect(r.nodes).toBe(5) // root obj + a + b array + 1 + 2
    expect(r.depth).toBe(4)
  })

  it("returns empty result with no error for empty input", () => {
    const r = format("   ", "json", 2)
    expect(r.output).toBe("")
    expect(r.error).toBeNull()
    expect(r.nodes).toBe(0)
  })

  it("returns error for malformed JSON", () => {
    const r = format("{broken", "json", 2)
    expect(r.output).toBe("")
    expect(r.error).toBeTruthy()
  })

  it("returns error for malformed XML", () => {
    const r = format("<root><unclosed></root>", "xml", 2)
    expect(r.output).toBe("")
    expect(r.error).toBeTruthy()
  })

  it("returns error for unknown language", () => {
    const r = format("plain text", "unknown", 2)
    expect(r.output).toBe("")
    expect(r.error).toBe("无法识别输入格式")
  })
})

describe("minify", () => {
  it("minifies JSON to a single line", () => {
    const r = minify('{\n  "a": 1,\n  "b": [1, 2]\n}', "json")
    expect(r.error).toBeNull()
    expect(r.output).toBe('{"a":1,"b":[1,2]}')
    expect(r.output).not.toContain("\n")
  })

  it("minifies XML without pretty printing", () => {
    const r = minify("<root>\n  <item>text</item>\n</root>", "xml")
    expect(r.error).toBeNull()
    expect(r.output).not.toContain("\n  ")
    expect(r.output).toContain("<root>")
  })

  it("returns error for malformed input", () => {
    expect(minify("{oops", "json").error).toBeTruthy()
    expect(minify("<broken", "xml").error).toBeTruthy()
  })
})

describe("validate", () => {
  it("passes valid JSON", () => {
    expect(validate('{"a":[1,true,null]}', "json")).toEqual({ ok: true, error: null })
  })

  it("fails invalid JSON with error message", () => {
    const r = validate("{nope", "json")
    expect(r.ok).toBe(false)
    expect(r.error).toBeTruthy()
  })

  it("passes valid XML", () => {
    expect(validate("<?xml version=\"1.0\"?><root/>", "xml").ok).toBe(true)
  })

  it("fails invalid XML", () => {
    expect(validate("<root><x></root>", "xml").ok).toBe(false)
  })

  it("fails empty input", () => {
    expect(validate("", "json")).toEqual({ ok: false, error: "输入为空" })
  })

  it("fails unknown language", () => {
    expect(validate("hello", "unknown").ok).toBe(false)
  })
})

describe("formatBytes", () => {
  it("formats bytes", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(512)).toBe("512 B")
  })

  it("formats kilobytes", () => {
    expect(formatBytes(1024)).toBe("1.0 KB")
    expect(formatBytes(2048)).toBe("2.0 KB")
  })

  it("formats megabytes", () => {
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB")
  })
})

describe("deriveTitle", () => {
  it("returns default title for empty input", () => {
    expect(deriveTitle("")).toBe("新标签页")
    expect(deriveTitle("  \n ")).toBe("新标签页")
  })

  it("uses the XML root tag name", () => {
    expect(deriveTitle("<users><user/></users>")).toBe("users")
    expect(deriveTitle('<?xml version="1.0"?><root/>')).toBe("root")
  })

  it("truncates long plain-text first lines", () => {
    const long = "x".repeat(30)
    expect(deriveTitle(long)).toBe("x".repeat(18) + "…")
  })
})
