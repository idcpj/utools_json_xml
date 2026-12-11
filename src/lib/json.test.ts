import { describe, it, expect } from "vitest"
import { detect, format, minify, validate, deriveTitle } from "./formatters"

/**
 * 专项 JSON 测试：覆盖常见的真实世界 JSON 形态
 */
describe("JSON 检测", () => {
  it("识别真实配置文件（如 tsconfig）", () => {
    const tsconfig = `{"compilerOptions":{"target":"ES2020","lib":["ES2020","DOM"]},"include":["src"]}`
    expect(detect(tsconfig)).toBe("json")
  })

  it("识别 API 响应结构", () => {
    const apiResponse = `{"code":0,"message":"ok","data":{"list":[{"id":1,"name":"a"}],"total":100}}`
    expect(detect(apiResponse)).toBe("json")
  })

  it("识别带前导/后缀空白的 JSON", () => {
    expect(detect('  \n  {"a":1}  \n  ')).toBe("json")
  })

  it("识别 Unicode 字符串", () => {
    expect(detect('{"name":"张三","city":"杭州"}')).toBe("json")
  })

  it("识别转义字符字符串", () => {
    expect(detect('{"text":"hello \\"world\\"\\nnext line"}')).toBe("json")
  })
})

describe("JSON 格式化 — 2 空格缩进", () => {
  it("格式化嵌套对象和数组", () => {
    const input = '{"a":1,"b":[1,2,{"c":3}]}'
    const r = format(input, "json", 2)
    expect(r.error).toBeNull()
    expect(r.output).toBe(
      '{\n  "a": 1,\n  "b": [\n    1,\n    2,\n    {\n      "c": 3\n    }\n  ]\n}'
    )
  })

  it("格式化深层嵌套", () => {
    const input = '{"l1":{"l2":{"l3":{"l4":"deep"}}}}'
    const r = format(input, "json", 2)
    expect(r.error).toBeNull()
    expect(r.depth).toBe(5)
    expect(r.nodes).toBe(5) // l1 obj + l2 obj + l3 obj + l4 obj + "deep" value
  })

  it("格式化空对象和空数组", () => {
    expect(format("{}", "json", 2).output).toBe("{}")
    expect(format("[]", "json", 2).output).toBe("[]")
  })

  it("格式化各种数字类型", () => {
    const input = '{"int":42,"neg":-7,"float":3.14,"exp":1e3,"big":9007199254740991}'
    const r = format(input, "json", 2)
    expect(r.error).toBeNull()
    // 数字原样保留
    expect(r.output).toContain('"int": 42')
    expect(r.output).toContain('"neg": -7')
    expect(r.output).toContain('"float": 3.14')
  })

  it("格式化布尔值和 null", () => {
    const input = '{"active":true,"deleted":false,"meta":null}'
    const r = format(input, "json", 2)
    expect(r.output).toContain('"active": true')
    expect(r.output).toContain('"deleted": false')
    expect(r.output).toContain('"meta": null')
  })

  it("格式化 Unicode 字符不转义", () => {
    const r = format('{"name":"张三"}', "json", 2)
    expect(r.output).toBe('{\n  "name": "张三"\n}')
  })
})

describe("JSON 格式化 — 4 空格缩进", () => {
  it("使用 4 空格缩进输出", () => {
    const r = format('{"a":{"b":1}}', "json", 4)
    expect(r.output).toBe('{\n    "a": {\n        "b": 1\n    }\n}')
  })
})

describe("JSON 压缩", () => {
  it("将美化后的 JSON 压缩为单行", () => {
    const pretty = '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}'
    const r = minify(pretty, "json")
    expect(r.error).toBeNull()
    expect(r.output).toBe('{"a":1,"b":[1,2]}')
    expect(r.output.indexOf("\n")).toBe(-1)
  })
})

describe("JSON 校验", () => {
  it("通过标准 JSON", () => {
    expect(validate('{"a":[1,true,null],"b":"text"}', "json").ok).toBe(true)
  })

  it("捕获常见语法错误", () => {
    const cases = [
      "{",                    // 未闭合
      '{"a":}',               // 缺值
      "{'a':1}",              // 单引号
      '{"a":1}',              // 有效 — sanity check
      "[1,2,3,]",             // 尾逗号
    ]
    expect(validate(cases[0], "json").ok).toBe(false)
    expect(validate(cases[1], "json").ok).toBe(false)
    expect(validate(cases[2], "json").ok).toBe(false)
    expect(validate(cases[3], "json").ok).toBe(true)
    expect(validate(cases[4], "json").ok).toBe(false)
  })

  it("错误信息非空", () => {
    const r = validate("{oops", "json")
    expect(r.ok).toBe(false)
    expect(r.error).toBeTruthy()
  })
})

describe("JSON 往返一致性（format → minify → parse）", () => {
  it("格式化再压缩后与原始语义一致", () => {
    const original = '{"b":2,"a":1,"list":[{"id":1},{"id":2}]}'
    const formatted = format(original, "json", 2)
    const minified = minify(formatted.output, "json")
    // 重新解析后对象深等
    expect(JSON.parse(minified.output)).toEqual(JSON.parse(original))
  })

  it("深层嵌套结构往返一致", () => {
    const original = '{"users":[{"name":"a","tags":["x","y"]},{"name":"b","tags":[]}]}'
    const formatted = format(original, "json", 4)
    const reparsed = JSON.parse(formatted.output)
    expect(reparsed).toEqual(JSON.parse(original))
  })
})

describe("JSON 标题推导", () => {
  it("使用第一个顶层 key 作为标题", () => {
    expect(deriveTitle('{"compilerOptions":{"target":"ES2020"}}')).toBe("compilerOptions")
    expect(deriveTitle('{"code":0,"data":{}}')).toBe("code")
  })

  it("数组显示长度", () => {
    expect(deriveTitle("[1,2,3]")).toBe("Array[3]")
    expect(deriveTitle("[]")).toBe("Array[0]")
  })

  it("空对象显示 JSON", () => {
    expect(deriveTitle("{}")).toBe("JSON")
  })
})
