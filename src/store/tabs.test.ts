import { describe, it, expect, beforeEach, vi } from "vitest"

/**
 * The store touches utools.db / localStorage at import time,
 * so we stub browser globals first and re-import the module per test
 * with vi.resetModules() to get a fresh store.
 */
async function freshStore() {
  const storage = new Map<string, string>()
  vi.stubGlobal("window", { utools: undefined })
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  })
  vi.resetModules()
  return await import("./tabs")
}

beforeEach(() => {
  vi.useRealTimers()
})

describe("tabs store — initialization", () => {
  it("starts with a single blank tab when nothing is persisted", async () => {
    const { useTabsStore } = await freshStore()
    const { tabs, activeTabId } = useTabsStore.getState()
    expect(tabs.length).toBe(1)
    expect(tabs[0].input).toBe("")
    expect(tabs[0].lang).toBe("unknown")
    expect(activeTabId).toBe(tabs[0].id)
  })
})

describe("tabs store — newTab", () => {
  it("fills the pristine active tab instead of creating a duplicate", async () => {
    const { useTabsStore } = await freshStore()
    const blankId = useTabsStore.getState().activeTabId!

    useTabsStore.getState().newTab({ code: "format", type: "over", payload: '{"a":1}' })

    const { tabs, activeTabId } = useTabsStore.getState()
    expect(tabs.length).toBe(1) // still the same tab, now filled
    expect(activeTabId).toBe(blankId)
    expect(tabs[0].lang).toBe("json")
    expect(tabs[0].output).toContain('"a": 1')
  })

  it("creates a new tab when the active one already has content", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: '{"a":1}' })
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: "<root/>" })

    const { tabs, activeTabId } = useTabsStore.getState()
    expect(tabs.length).toBe(2)
    const active = tabs.find((t) => t.id === activeTabId)!
    expect(active.lang).toBe("xml")
  })

  it("dedupes: an existing tab with identical input gets activated", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: '{"a":1}' })
    const firstTabId = useTabsStore.getState().activeTabId!
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: "<root/>" })

    // Re-dispatch the first payload -> should switch back, not add a tab
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: '{"a":1}' })

    expect(useTabsStore.getState().tabs.length).toBe(2)
    expect(useTabsStore.getState().activeTabId).toBe(firstTabId)
  })

  it("creates a blank tab when payload is empty", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore.getState().newTab()
    expect(useTabsStore.getState().tabs.length).toBe(2)
    const active = useTabsStore.getState().tabs.find(
      (t) => t.id === useTabsStore.getState().activeTabId
    )!
    expect(active.input).toBe("")
  })
})

describe("tabs store — closeTab", () => {
  it("removes a tab and activates its neighbor", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: '{"a":1}' })
    useTabsStore.getState().newTab({ code: "format", type: "over", payload: "<root/>" })
    const tabs = useTabsStore.getState().tabs
    const secondId = tabs[1].id

    useTabsStore.getState().closeTab(secondId)

    const next = useTabsStore.getState()
    expect(next.tabs.length).toBe(1)
    expect(next.activeTabId).toBe(tabs[0].id)
  })

  it("creates a fresh blank tab when the last tab is closed", async () => {
    const { useTabsStore } = await freshStore()
    const onlyId = useTabsStore.getState().activeTabId!

    useTabsStore.getState().closeTab(onlyId)

    const { tabs, activeTabId } = useTabsStore.getState()
    expect(tabs.length).toBe(1)
    expect(activeTabId).toBe(tabs[0].id)
    expect(tabs[0].input).toBe("")
  })
})

describe("tabs store — updateActive", () => {
  it("直接更新活动标签的输出/错误等字段", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore.getState().updateActive({ output: "test output", error: null })

    const tab = useTabsStore.getState().tabs[0]
    expect(tab.output).toBe("test output")
  })
})

describe("tabs store — 语法错误时的面板提醒", () => {
  it("JSON 语法错误：tab 携带错误信息且输出为空", async () => {
    const { useTabsStore } = await freshStore()
    // 缺右引号 + 尾逗号等常见错误
    useTabsStore
      .getState()
      .newTab({ code: "format", type: "over", payload: '{"name": "oops",}' })

    const tab = useTabsStore.getState().tabs[0]
    expect(tab.error).toBeTruthy()
    expect(tab.output).toBe("")
    expect(tab.input).toBe('{"name": "oops",}')
  })

  it("XML 标签未闭合：tab 携带错误信息且输出为空", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore
      .getState()
      .newTab({ code: "format", type: "over", payload: "<root><item>text</root>" })

    const tab = useTabsStore.getState().tabs[0]
    expect(tab.error).toBeTruthy()
    expect(tab.output).toBe("")
  })

  it("错误修复后重新进入：自动恢复有效状态", async () => {
    const { useTabsStore } = await freshStore()
    useTabsStore
      .getState()
      .newTab({ code: "format", type: "over", payload: "{broken" })
    expect(useTabsStore.getState().tabs[0].error).toBeTruthy()

    // 有效 JSON 进入新标签
    useTabsStore
      .getState()
      .newTab({ code: "format", type: "over", payload: '{"ok": true}' })
    const tabs = useTabsStore.getState().tabs
    const fixed = tabs.find((t) => t.input === '{"ok": true}')!
    expect(fixed.error).toBeNull()
    expect(fixed.output).toBe('{\n    "ok": true\n}')
  })
})
