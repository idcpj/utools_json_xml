import { create } from "zustand"
import { detect, format, minify, convert, deriveTitle, unescapeInput, type Lang } from "@/lib/formatters"
import type { EnterPayload } from "@/types/global"

/** 固定使用 4 空格缩进 */
const INDENT = 4

export interface Tab {
  id: string
  title: string
  input: string
  output: string
  lang: Lang
  error: string | null
  errorLine?: number | null
  errorCol?: number | null
  nodes: number
  depth: number
  /** output 当前是美化态还是压缩态；进入时默认美化 */
  mode: "pretty" | "min"
  createdAt: number
  updatedAt: number
}

interface PersistedState {
  tabs: Tab[]
  activeTabId: string | null
}

interface TabsState extends PersistedState {
  newTab: (payload?: EnterPayload) => void
  closeTab: (id: string) => void
  setActive: (id: string) => void
  updateActive: (partial: Partial<Tab>) => void
  forceFormat: () => void
  minifyActive: () => void
  convertActive: () => void
}

function createTab(input: string): Tab {
  const normalized = unescapeInput(input)
  const lang = detect(normalized)
  const result = format(normalized, lang, INDENT)
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    title: deriveTitle(normalized),
    input: normalized,
    output: result.output,
    lang,
    error: result.error,
    errorLine: result.errorLine ?? null,
    errorCol: result.errorCol ?? null,
    nodes: result.nodes,
    depth: result.depth,
    mode: "pretty",
    createdAt: now,
    updatedAt: now,
  }
}

function formatInput(input: string) {
  const lang = detect(input)
  const result = format(input, lang, INDENT)
  return { lang, ...result }
}

const STORAGE_KEY = "json-xml-formatter-state"

function loadPersisted(): PersistedState | null {
  try {
    const doc = window.utools?.db.get("json-xml/state") as { data?: PersistedState } | undefined
    if (doc?.data) return doc.data
  } catch {
    // ignore
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    // ignore
  }
  return null
}

function savePersisted(state: PersistedState) {
  try {
    window.utools?.db.put({ _id: "json-xml/state", data: state })
    return
  } catch {
    // fall through to localStorage
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore
  }
}

const persisted = loadPersisted()

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: persisted?.tabs ?? [],
  activeTabId: persisted?.activeTabId ?? null,

  newTab: (payload) => {
    const raw = payload?.payload?.trim() ?? ""
    const text = raw ? unescapeInput(raw) : ""
    const { tabs, activeTabId } = get()

    // Dedupe: existing tab with identical input
    if (text) {
      const existing = tabs.find((t) => t.input.trim() === text)
      if (existing) {
        set({ activeTabId: existing.id })
        return
      }
    }

    // Active tab is pristine/empty -> fill it
    const activeTab = tabs.find((t) => t.id === activeTabId)
    if (activeTab && !activeTab.input.trim() && text) {
      const formatted = formatInput(text)
      set({
        tabs: tabs.map((t) =>
          t.id === activeTabId
            ? {
                ...t,
                input: text,
                output: formatted.output,
                lang: formatted.lang,
                error: formatted.error,
                errorLine: formatted.errorLine ?? null,
                errorCol: formatted.errorCol ?? null,
                nodes: formatted.nodes,
                depth: formatted.depth,
                mode: "pretty",
                title: deriveTitle(text),
                updatedAt: Date.now(),
              }
            : t
        ),
      })
      return
    }

    // Create new tab
    const tab = createTab(text)
    const capped = [...tabs, tab].slice(-50)
    set({ tabs: capped, activeTabId: tab.id })
  },

  closeTab: (id) => {
    const { tabs, activeTabId } = get()
    const idx = tabs.findIndex((t) => t.id === id)
    const newTabs = tabs.filter((t) => t.id !== id)
    let newActive = activeTabId

    if (activeTabId === id) {
      newActive = newTabs.length > 0
        ? newTabs[Math.min(idx, newTabs.length - 1)].id
        : null
    }

    // If no tabs left, create a blank one
    if (newTabs.length === 0) {
      const tab = createTab("")
      set({ tabs: [tab], activeTabId: tab.id })
    } else {
      set({ tabs: newTabs, activeTabId: newActive })
    }
  },

  setActive: (id) => set({ activeTabId: id }),

  updateActive: (partial) => {
    const { activeTabId, tabs } = get()
    if (!activeTabId) return
    set({
      tabs: tabs.map((t) =>
        t.id === activeTabId ? { ...t, ...partial, updatedAt: Date.now() } : t
      ),
    })
  },

  forceFormat: () => {
    const { activeTabId, tabs } = get()
    if (!activeTabId) return
    const activeTab = tabs.find((t) => t.id === activeTabId)
    if (!activeTab || !activeTab.input.trim()) return
    const normalized = unescapeInput(activeTab.input)
    const formatted = formatInput(normalized)
    set({
      tabs: tabs.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              input: normalized,
              title: deriveTitle(normalized),
              output: formatted.output,
              lang: formatted.lang,
              error: formatted.error,
              errorLine: formatted.errorLine ?? null,
              errorCol: formatted.errorCol ?? null,
              nodes: formatted.nodes,
              depth: formatted.depth,
              mode: "pretty",
              updatedAt: Date.now(),
            }
          : t
      ),
    })
  },

  minifyActive: () => {
    const { activeTabId, tabs } = get()
    if (!activeTabId) return
    const activeTab = tabs.find((t) => t.id === activeTabId)
    if (!activeTab || !activeTab.input.trim()) return
    const result = minify(activeTab.input, activeTab.lang)
    set({
      tabs: tabs.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              output: result.error ? t.output : result.output,
              error: result.error ?? null,
              // 压缩失败时保持原 output 与 mode，避免按钮状态与内容错位
              mode: result.error ? t.mode : "min",
              updatedAt: Date.now(),
            }
          : t
      ),
    })
  },

  convertActive: () => {
    const { activeTabId, tabs } = get()
    const activeTab = tabs.find((t) => t.id === activeTabId)
    if (!activeTab || !activeTab.input.trim()) return
    if (activeTab.lang === "unknown" || activeTab.error) return

    const result = convert(activeTab.input, activeTab.lang, INDENT)
    if (result.error || !result.output.trim()) {
      // 转换失败：在当前标签上显示错误条
      get().updateActive({ error: result.error ?? "转换失败" })
      return
    }
    // 转换结果作为新标签的输入（目标语言自动识别 + 美化），复用 newTab 的去重 / 填充 / 上限逻辑
    get().newTab({ code: "convert", type: "convert", payload: result.output })
  },
}))

// Persist on change (debounced)
let saveTimer: ReturnType<typeof setTimeout> | null = null
useTabsStore.subscribe((state) => {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    savePersisted({
      tabs: state.tabs,
      activeTabId: state.activeTabId,
    })
  }, 500)
})

// If no tabs on load, create one
if (useTabsStore.getState().tabs.length === 0) {
  const tab = createTab("")
  useTabsStore.setState({ tabs: [tab], activeTabId: tab.id })
}
