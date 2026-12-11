import { create } from "zustand"
import { detect, format, minify, deriveTitle, type Lang } from "@/lib/formatters"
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
  nodes: number
  depth: number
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
}

function createTab(input: string): Tab {
  const lang = detect(input)
  const result = format(input, lang, INDENT)
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    title: deriveTitle(input),
    input,
    output: result.output,
    lang,
    error: result.error,
    nodes: result.nodes,
    depth: result.depth,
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
    const text = payload?.payload?.trim() ?? ""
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
                nodes: formatted.nodes,
                depth: formatted.depth,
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
    const formatted = formatInput(activeTab.input)
    set({
      tabs: tabs.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              output: formatted.output,
              lang: formatted.lang,
              error: formatted.error,
              nodes: formatted.nodes,
              depth: formatted.depth,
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
              updatedAt: Date.now(),
            }
          : t
      ),
    })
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
