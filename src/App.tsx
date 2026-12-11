import { useEffect, useState } from "react"
import { TabBar } from "@/components/TabBar"
import { CodePane } from "@/components/CodePane"
import { BottomBar } from "@/components/BottomBar"
import { SearchOverlay } from "@/components/SearchOverlay"
import { useTabsStore } from "@/store/tabs"
import { findMatches } from "@/hooks/useFind"

export function App() {
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [hitIndex, setHitIndex] = useState(0)

  const { tabs, activeTabId } = useTabsStore()
  const activeTab = tabs.find((t) => t.id === activeTabId)
  const displayText = activeTab?.error ? activeTab.input : activeTab?.output ?? ""
  const matchCount = query && displayText ? findMatches(displayText, query).length : 0

  // Ctrl+F / Cmd+F 打开右上角搜索浮层
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // 直接监听粘贴事件：已在插件界面时 Ctrl+V 自动创建新标签处理
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      // 搜索框聚焦时不拦截粘贴（让用户在搜索框正常输入）
      const target = e.target as HTMLElement
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return

      const text = e.clipboardData?.getData("text")?.trim()
      if (!text) return
      e.preventDefault()
      useTabsStore.getState().newTab({ code: "paste", type: "paste", payload: text })
    }
    window.addEventListener("paste", onPaste)
    return () => window.removeEventListener("paste", onPaste)
  }, [])

  return (
    <div className="relative flex flex-col h-screen bg-paper text-ink">
      <TabBar />
      <CodePane query={query} hitIndex={hitIndex} />
      <BottomBar />
      {searchOpen && (
        <SearchOverlay
          query={query}
          setQuery={(q) => {
            setQuery(q)
            setHitIndex(0)
          }}
          hitIndex={hitIndex}
          setHitIndex={setHitIndex}
          matchCount={matchCount}
          onClose={() => setSearchOpen(false)}
        />
      )}
    </div>
  )
}
