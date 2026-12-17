import { execFile } from "child_process"
import { mkdtemp, readdir, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import path from "path"

const PAGE_CAP = 10

function fail(command: string, error: unknown): never {
  const err = error as NodeJS.ErrnoException & { stderr?: Buffer | string; killed?: boolean }
  if (err.code === "ENOENT") {
    if (command === "tesseract") {
      throw new Error("本机还没有安装 tesseract。扫描件和照片需要它在本机识别文字，不会上传到外部识别服务。")
    }
    throw new Error("本机还没有安装 pdftoppm（poppler）。扫描版 PDF 需要它先拆成图片，再在本机识别。")
  }
  const stderr = String(err.stderr ?? "")
  if (/chi_sim|Failed loading language/i.test(stderr)) {
    throw new Error("缺少中文识别语言包 chi_sim。安装 tesseract-ocr-chi-sim 后再导入扫描件。")
  }
  if (err.killed) throw new Error("这一页识别超时。请减少页数，或换更清晰的文件。")
  throw new Error("文字识别没有完成。请换更清晰的扫描件或照片后再试。")
}

function run(command: string, args: string[], timeout: number) {
  return new Promise<string>((resolve, reject) => {
    execFile(command, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const wrapped = error as NodeJS.ErrnoException & { stderr?: Buffer | string; killed?: boolean }
        wrapped.stderr = stderr
        reject(wrapped)
        return
      }
      resolve(stdout)
    })
  })
}

async function readPage(file: string) {
  try {
    return await run("tesseract", [file, "stdout", "-l", "chi_sim+eng", "--psm", "6"], 45000)
  } catch (error) {
    fail("tesseract", error)
  }
}

export async function ocrImage(buffer: Buffer, ext: string) {
  const dir = await mkdtemp(path.join(tmpdir(), "campus-ocr-"))
  try {
    const safe = ["jpg", "jpeg", "png", "tif", "tiff", "bmp"].includes(ext) ? ext : "png"
    const file = path.join(dir, `page.${safe}`)
    await writeFile(file, buffer)
    return await readPage(file)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function ocrPdf(buffer: Buffer) {
  const dir = await mkdtemp(path.join(tmpdir(), "campus-ocr-"))
  try {
    const pdf = path.join(dir, "input.pdf")
    await writeFile(pdf, buffer)
    try {
      await run("pdftoppm", ["-png", "-r", "200", "-f", "1", "-l", String(PAGE_CAP), pdf, path.join(dir, "page")], 60000)
    } catch (error) {
      fail("pdftoppm", error)
    }
    const files = (await readdir(dir)).filter((name) => name.endsWith(".png")).sort()
    if (!files.length) throw new Error("没有从扫描版 PDF 中得到可识别的页面。")
    let total = files.length
    try {
      const info = await run("pdfinfo", [pdf], 10000)
      const match = info.match(/Pages:\s+(\d+)/)
      if (match) total = Number(match[1])
    } catch {
      total = files.length
    }
    const parts: string[] = []
    for (const [index, name] of files.entries()) {
      const text = await readPage(path.join(dir, name))
      parts.push(`[[PAGE:${index + 1}]]\n${text}`)
    }
    const note = total > PAGE_CAP ? `\n（这份扫描件共 ${total} 页，只识别了前 ${PAGE_CAP} 页）` : ""
    return parts.join("\n") + note
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
