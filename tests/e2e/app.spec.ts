import fs from "node:fs"
import path from "node:path"
import { test, expect, type Page } from "@playwright/test"

const MOCK_DIR = path.resolve(process.cwd(), "tests/mock")

function readMock(filename: string): string {
  return fs.readFileSync(path.join(MOCK_DIR, filename), "utf8")
}

async function pasteText(page: Page, text: string) {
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

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await page.evaluate(() => localStorage.clear())
  await page.reload()
})

test("空状态展示与按钮禁用状态", async ({ page }) => {
  await expect(page.getByText("新标签页")).toBeVisible()
  await expect(page.getByRole("button", { name: "美化" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "压缩" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "复制" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "下载" })).toBeDisabled()
})

test("粘贴大文件 JSON：自动格式化并展示统计信息", async ({ page }) => {
  const largeJson = readMock("large.json")
  await pasteText(page, largeJson)

  await expect(page.getByText("JSON", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.getByRole("button", { name: "复制" })).toBeEnabled()
  await expect(page.locator("body")).toContainText('"total": 800')
})

test("粘贴无外层引号的转义 JSON：无感知自动去转义并格式化", async ({ page }) => {
  const escapedJson = readMock("escaped-json.txt")
  await pasteText(page, escapedJson)

  await expect(page.getByText("JSON", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.locator("body")).toContainText('"service": "order-api"')
  await expect(page.locator("body")).toContainText('"orderId": 9527')
})

test("粘贴带外层引号与多层转义的 JSON：无感知自动去转义并格式化", async ({ page }) => {
  const quotedEscaped = readMock("escaped-quoted-json.txt")
  await pasteText(page, quotedEscaped)

  await expect(page.getByText("JSON", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.locator("body")).toContainText('"env": "prod"')
  await expect(page.locator("body")).toContainText('"healthy": true')
})

test("粘贴大文件 XML：自动识别并格式化", async ({ page }) => {
  const largeXml = readMock("large.xml")
  await pasteText(page, largeXml)

  await expect(page.getByText("XML", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.locator("body")).toContainText("<catalog")
  await expect(page.locator("body")).toContainText("<item")
})

test("粘贴转义 XML：无感知自动去转义并格式化", async ({ page }) => {
  const escapedXml = readMock("escaped-xml.txt")
  await pasteText(page, escapedXml)

  await expect(page.getByText("XML", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.locator("body")).toContainText('<config env="production"')
  await expect(page.locator("body")).toContainText("auto-unescape")
})

test("粘贴带注释的 XML：保留注释并正确格式化与提取标题", async ({ page }) => {
  const commentedXml = readMock("commented.xml")
  await pasteText(page, commentedXml)

  await expect(page.getByText("XML", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.locator("body")).toContainText("<!-- 应用服务配置（含单行与多行注释） -->")
  await expect(page.locator("body")).toContainText("<!-- 数据库连接池 -->")
  await expect(page.getByText("service", { exact: true }).first()).toBeVisible()
})

test("粘贴语法错误 XML：展示错误条、精确行列定位与高亮并隐藏操作按钮", async ({ page }) => {
  const invalidXml = readMock("invalid.xml")
  await pasteText(page, invalidXml)

  await expect(page.getByText("语法错误")).toBeVisible()
  await expect(page.getByText(/第 4 行，第 \d+ 列/)).toBeVisible()
  await expect(page.getByText(/期望 <\/user>/)).toBeVisible()
  await expect(page.locator(".error-line")).toBeVisible()
  await expect(page.getByRole("button", { name: "美化" })).toHaveCount(0)
})

test("粘贴带注释的 JSON (JSONC)：自动兼容去注释并格式化", async ({ page }) => {
  const commentedJson = readMock("commented.json")
  await pasteText(page, commentedJson)

  await expect(page.getByText("JSON", { exact: true })).toBeVisible()
  await expect(page.getByText(/有效 · \d+ 节点 · 深度 \d+/)).toBeVisible()
  await expect(page.locator("body")).toContainText('"homepage": "https://example.com/docs//guide"')
  await expect(page.locator("body")).toContainText('keep /* literal */')
})

test("粘贴语法错误 JSON：展示错误条、精确行列定位与高亮并隐藏操作按钮", async ({ page }) => {
  const invalidJson = readMock("invalid.json")
  await pasteText(page, invalidJson)

  await expect(page.getByText("语法错误")).toBeVisible()
  await expect(page.getByText(/第 3 行，第 \d+ 列/)).toBeVisible()
  await expect(page.locator(".error-line")).toBeVisible()
  await expect(page.getByRole("button", { name: "美化" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "压缩" })).toHaveCount(0)
  await expect(page.locator("body")).toContainText('"broken-sample"')
})

test("交互流程：压缩、美化、Ctrl+F 搜索与多标签切换关闭", async ({ page }) => {
  await pasteText(page, readMock("escaped-json.txt"))
  await expect(page.getByText(/有效 ·/)).toBeVisible()

  // 压缩为单行
  await page.getByRole("button", { name: "压缩" }).click()
  await expect(page.locator("body")).toContainText('{"service":"order-api"')

  // 重新美化
  await page.getByRole("button", { name: "美化" }).click()
  await expect(page.locator("body")).toContainText('"service": "order-api"')

  // Ctrl+F 打开搜索并检索
  await page.keyboard.press("Control+f")
  const searchInput = page.getByPlaceholder("搜索")
  await expect(searchInput).toBeVisible()
  await searchInput.fill("order")
  await expect(page.getByText(/1\/\d+/)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(searchInput).toHaveCount(0)

  // 再粘贴一个 XML 创建第二个标签
  await pasteText(page, readMock("escaped-xml.txt"))
  await expect(page.getByText("XML", { exact: true })).toBeVisible()

  // 关闭当前 XML 标签，回到第一个 JSON 标签
  const closeButtons = page.getByTitle("关闭标签")
  await expect(closeButtons).toHaveCount(2)
  await closeButtons.nth(1).click()
  await expect(page.getByText("JSON", { exact: true })).toBeVisible()
})
