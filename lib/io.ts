import { randomBytes } from "crypto"
import { promises as fs } from "fs"
import path from "path"

let chain: Promise<unknown> = Promise.resolve()

export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  let raw: string
  try {
    raw = await fs.readFile(file, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback
    throw error
  }
  try {
    return JSON.parse(raw) as T
  } catch (error) {
    const backup = `${file}.corrupt-${Date.now()}`
    await fs.rename(file, backup)
    throw new Error(`数据文件 ${path.basename(file)} 损坏，已备份为 ${path.basename(backup)}，请修复或删除后重启。`, { cause: error })
  }
}

const LOCK_RETRY_CODES = new Set(["EPERM", "EACCES", "EBUSY"])
const LOCK_RETRY_DELAYS = [50, 150, 400]

function isLockError(error: unknown) {
  return LOCK_RETRY_CODES.has((error as NodeJS.ErrnoException).code ?? "")
}

export async function writeJson(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8")
  // Windows 上杀毒软件或索引器会瞬时占用目标文件导致 rename 失败：先按 50/150/400ms 重试三次，仍失败则回退为拷贝。
  for (const delay of [0, ...LOCK_RETRY_DELAYS]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    try {
      await fs.rename(tmp, file)
      return
    } catch (error) {
      if (!isLockError(error)) throw error
    }
  }
  await fs.copyFile(tmp, file)
  await fs.rm(tmp, { force: true })
}

export async function appendLine(file: string, line: string) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.appendFile(file, `${line}\n`, "utf8")
}

export async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true })
}
