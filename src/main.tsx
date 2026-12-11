import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { useTabsStore } from "./store/tabs"
import "./index.css"

// 传统内嵌模式：每次通过 uTools 主搜索框进入（含粘贴文本）都会触发
window.utools?.onPluginEnter(({ code, type, payload }) => {
  // 通过功能关键字（如 "json"、"xml"）进入时，type 为 "text"，payload 为触发词本身，不应作为内容新建标签
  if (type === "text") return
  useTabsStore.getState().newTab({ code, type, payload: payload as string | undefined })
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
