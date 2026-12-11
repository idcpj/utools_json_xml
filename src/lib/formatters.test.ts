import { describe, it, expect } from "vitest"
import { detect, format, minify, convert, validate, formatBytes, deriveTitle, unescapeInput } from "./formatters"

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

  it("preserves XML comments when formatting", () => {
    const xml = '<?xml version="1.0"?><!-- top --><root><!-- inner --><item>1</item></root>'
    const r = format(xml, "xml", 2)
    expect(r.error).toBeNull()
    expect(r.output).toContain("<!-- top -->")
    expect(r.output).toContain("<!-- inner -->")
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

  it("reports exact line, column, and clear reason for trailing comma in JSON", () => {
    const broken = '{\n  "a": 1,\n  "items": [1, 2,]\n}'
    const r = format(broken, "unknown", 2)
    expect(r.errorLine).toBe(3)
    expect(r.errorCol).toBe(18)
    expect(r.error).toContain("第 3 行，第 18 列")
    expect(r.error).toContain("尾随逗号")
  })

  it("reports exact line, column, and clear reason for mismatched XML tag", () => {
    const broken = "<root>\n  <item>text</root>\n</root>"
    const r = format(broken, "unknown", 2)
    expect(r.errorLine).toBe(2)
    expect(r.errorCol).toBe(13)
    expect(r.error).toContain("第 2 行，第 13 列")
    expect(r.error).toContain("</item>")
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

describe("convert", () => {
  it("JSON object -> XML wrapped in <root>, arrays become repeated tags", () => {
    const r = convert('{"name":"demo","id":1,"tags":["a","b"]}', "json", 4)
    expect(r.error).toBeNull()
    expect(r.output).toBe(
      '<root>\n' +
        '    <name>demo</name>\n' +
        '    <id>1</id>\n' +
        '    <tags>a</tags>\n' +
        '    <tags>b</tags>\n' +
        '</root>\n'
    )
    // 产出可被同一管线识别为合法 XML
    expect(detect(r.output)).toBe("xml")
  })

  it("JSON top-level array -> <root><item>…</item></root> to avoid multiple roots", () => {
    const r = convert("[1,2,3]", "json", 4)
    expect(r.error).toBeNull()
    expect(r.output).toBe(
      '<root>\n    <item>1</item>\n    <item>2</item>\n    <item>3</item>\n</root>\n'
    )
    expect(detect(r.output)).toBe("xml")
  })

  it("JSON scalar -> <root>value</root>", () => {
    expect(convert('"hello"', "json", 4).output).toBe("<root>hello</root>\n")
    expect(convert("42", "json", 4).output).toBe("<root>42</root>\n")
  })

  it("XML -> JSON preserves root key, attributes as @_, text as #text", () => {
    const r = convert('<users><user id="1">Alice</user><user id="2">Bob</user></users>', "xml", 4)
    expect(r.error).toBeNull()
    expect(JSON.parse(r.output)).toEqual({
      users: {
        user: [
          { "#text": "Alice", "@_id": "1" },
          { "#text": "Bob", "@_id": "2" },
        ],
      },
    })
    expect(detect(r.output)).toBe("json")
  })

  it("round-trips JSON -> XML -> JSON structurally", () => {
    const json = '{"a":1,"b":["x","y"]}'
    const xml = convert(json, "json", 4).output
    const back = JSON.parse(convert(xml, "xml", 4).output)
    // XML 文本一律按字符串保留（parseTagValue: false），故 a 回读为 "1"
    expect(back).toEqual({ root: { a: "1", b: ["x", "y"] } })
  })

  it("returns error for empty input and unknown language", () => {
    expect(convert("", "json", 4).error).toBe("输入为空")
    expect(convert("plain text", "unknown", 4).error).toBe("无法识别输入格式")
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
    expect(deriveTitle('<?xml version="1.0"?><!-- comment --><service/>')).toBe("service")
  })

  it("truncates long plain-text first lines", () => {
    const long = "x".repeat(30)
    expect(deriveTitle(long)).toBe("x".repeat(18) + "…")
  })
})

describe("unescapeInput", () => {
  it("leaves already valid JSON objects/arrays and XML untouched", () => {
    expect(unescapeInput('{"a": 1}')).toBe('{"a": 1}')
    expect(unescapeInput('[1, 2, 3]')).toBe('[1, 2, 3]')
    expect(unescapeInput('<root><a id="1"/></root>')).toBe('<root><a id="1"/></root>')
  })

  it("leaves JSON scalar strings untouched when inner text is not JSON/XML", () => {
    expect(unescapeInput('"hello"')).toBe('"hello"')
    expect(unescapeInput('"42"')).toBe('"42"')
  })

  it("unescapes quoted JSON string literals (single and multi-layer)", () => {
    expect(unescapeInput('"{\\"a\\":1,\\"b\\":\\"hi\\"}"')).toBe('{"a":1,"b":"hi"}')
    expect(unescapeInput('"[1,2,3]"')).toBe("[1,2,3]")
    expect(unescapeInput('"\\"{\\\\\\"a\\\\\\":1}\\""')).toBe('{"a":1}')
  })

  it("unescapes unquoted escaped JSON from logs/curl", () => {
    expect(unescapeInput('{\\"a\\":1,\\"b\\":\\"hi\\"}')).toBe('{"a":1,"b":"hi"}')
    expect(unescapeInput('{\\\\\\"a\\\\\\":1}')).toBe('{"a":1}')
  })

  it("preserves escaped newlines inside JSON string values while unescaping structure", () => {
    const input = '{\\n  \\"a\\": 1,\\n  \\"b\\": \\"line1\\\\nline2\\"\\n}'
    const result = unescapeInput(input)
    expect(JSON.parse(result)).toEqual({ a: 1, b: "line1\nline2" })
  })

  it("unescapes multiline escaped JSON with actual newlines and single-quoted wrappers", () => {
    const multiline = '{\n  \\"a\\": 1,\n  \\"b\\": true\n}'
    expect(JSON.parse(unescapeInput(multiline))).toEqual({ a: 1, b: true })

    expect(unescapeInput("'{\\\"a\\\":1}'")).toBe('{"a":1}')
  })

  it("unescapes quoted, unquoted, and entity-encoded XML", () => {
    expect(unescapeInput('"<root attr=\\"1\\">hi</root>"')).toBe('<root attr="1">hi</root>')
    expect(unescapeInput('<root attr=\\"1\\">hi</root>')).toBe('<root attr="1">hi</root>')
    expect(unescapeInput('&lt;root attr=&quot;1&quot;&gt;hi&lt;/root&gt;')).toBe(
      '<root attr="1">hi</root>'
    )
  })

  it("returns original input if unescaping still does not yield valid JSON/XML", () => {
    expect(unescapeInput('{\\"a\\":}')).toBe('{\\"a\\":}')
    expect(unescapeInput("plain text")).toBe("plain text")
  })

  it("strips single-line and block comments in JSON while preserving strings", () => {
    const jsonc = `// header comment
{
  "url": "https://example.com/a//b", // inline comment
  /* block
     comment */
  "note": "keep /* literal */ and \\"// quoted\\""
}`
    const parsed = JSON.parse(unescapeInput(jsonc))
    expect(parsed).toEqual({
      url: "https://example.com/a//b",
      note: 'keep /* literal */ and "// quoted"',
    })
  })
})
