/**
 * 生成 uTools 商店主图 / 副图截图。
 *
 * 用法（dev server 已在 5199 端口运行，或由本脚本自动拉起）：
 *   node tests/screenshots.mjs
 *
 * 输出：tests/shots/cover.png（主图）、search.png（副图 1）、error.png（副图 2）
 *
 * uTools 商店主图建议尺寸 1280×800，副图 1280×720，本脚本按 1280×800 出图。
 */
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { chromium } from "playwright"

const ROOT = path.resolve(import.meta.dirname, "..")
const OUT_DIR = path.join(ROOT, "tests", "shots")
const MOCK_DIR = path.join(ROOT, "tests", "mock")
const BASE = "http://127.0.0.1:5199"

const VIEWPORT = { width: 1280, height: 800, deviceScaleFactor: 2 }

const SAMPLE_JSON = JSON.stringify({
  service: "order-api",
  version: "2.4.1",
  port: 8080,
  healthy: true,
  dependencies: [
    { name: "mysql", version: "8.0", pool: { min: 5, max: 32, timeout: 3000 } },
    { name: "redis", version: "7.2", pool: { min: 2, max: 8 } },
  ],
  endpoints: ["/health", "/v1/orders", "/v1/orders/:id", "/v1/orders/:id/cancel"],
  logs: { level: "info", retention: "7d", json: true },
}, null, 4)

const BROKEN_JSON = '{\n  "service": "order-api",\n  "version": "2.4.1"\n  "healthy": true,\n  "dep": [\n    { "name": "mysql", "version": "8.0" }\n  ]'

async function ensureServer() {
  try {
    const res = await fetch(BASE)
    if (res.ok) return null
  } catch {
    // not up
  }
  const child = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5199", "--strictPort"], {
    cwd: ROOT,
    stdio: "ignore",
    shell: process.platform === "win32",
  })
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500))
    try {
      const res = await fetch(BASE)
      if (res.ok) return child
    } catch {
      // wait more
    }
  }
  throw new Error("dev server 启动超时")
}

async function pasteText(page, text) {
  await page.evaluate((payload) => {
    const dt = new DataTransfer()
    dt.setData("text/plain", payload)
    const event = new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    })
    window.dispatchEvent(event)
  }, text)
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`) })
  console.log(`✓ ${name}.png`)
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const server = await ensureServer()

  const browser = await chromium.launch({ channel: "chrome" })
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  await page.goto(BASE)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.waitForTimeout(400)

  // 主图：美化后的 JSON（语法高亮 + 状态栏徽章 + 体积对比）
  await pasteText(page, SAMPLE_JSON)
  await page.waitForTimeout(500)
  await shot(page, "cover")

  // 副图 1：Ctrl+F 搜索命中高亮
  await page.keyboard.press("Control+f")
  await page.getByPlaceholder("搜索").fill("pool")
  await page.waitForTimeout(400)
  await shot(page, "search")
  await page.keyboard.press("Escape")

  // 副图 2：语法错误（错误条 + 行列定位）
  await pasteText(page, BROKEN_JSON)
  await page.waitForTimeout(500)
  await shot(page, "error")

  await browser.close()
  if (server) server.kill()
  console.log("完成，输出在 tests/shots/")
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
