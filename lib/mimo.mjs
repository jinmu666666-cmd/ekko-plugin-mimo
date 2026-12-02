// MIMO Code CLI adapter: locate the binary, read status/models, and run the engine.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// MiMo routes failed billing/auth probes on 2026-12-02; this configured route passed.
export const DEFAULT_MODEL = 'apikey/gpt-6.2-sol'

export function safeError(value) {
  return stripAnsi(String(value ?? ''))
    .replace(/\b(?:sk-|gh[pousr]_)[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/((?:authorization|api[-_ ]?key|token|password)\s*[:=]\s*)(?:Bearer\s+)?[^\s,;"']+/gi, '$1[REDACTED]')
    .slice(-2000)
}

const isWin = process.platform === 'win32'
const fallbackBin = join(homedir(), '.mimocode', 'bin', isWin ? 'mimo.exe' : 'mimo')

let cachedBin = null
let cachedAt = 0
const BIN_TTL_MS = 30_000

export function resolveMimoBin({ refresh = false } = {}) {
  const now = Date.now()
  if (!refresh && cachedBin && existsSync(cachedBin) && now - cachedAt < BIN_TTL_MS) return cachedBin

  const envBin = process.env.MIMO_BIN
  if (envBin) {
    if (existsSync(envBin)) return remember(envBin)
    return null
  }

  try {
    if (isWin) {
      const out = execFileSync('where.exe', ['mimo'], {
        encoding: 'utf8', timeout: 5_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      })
      const first = out.split(/\r?\n/).map(line => line.trim()).find(Boolean)
      if (first && existsSync(first)) return remember(first)
    } else {
      const out = execFileSync('sh', ['-lc', 'command -v mimo'], {
        encoding: 'utf8', timeout: 5_000, stdio: ['ignore', 'pipe', 'ignore'],
      })
      const first = out.split(/\r?\n/).map(line => line.trim()).find(Boolean)
      if (first && existsSync(first)) return remember(first)
    }
  } catch {
    // fall through to the default install location
  }

  if (existsSync(fallbackBin)) return remember(fallbackBin)

  cachedBin = null
  cachedAt = 0
  return null
}

function remember(bin) {
  cachedBin = bin
  cachedAt = Date.now()
  return bin
}

export function stripAnsi(input) {
  return String(input ?? '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
}

export function runMimoCli(args, { timeout = 30_000, cwd } = {}) {
  const bin = resolveMimoBin()
  if (!bin) return Promise.reject(new Error('MIMO Code CLI (mimo) was not found on PATH'))
  return new Promise(resolve => {
    const child = execFile(bin, args, {
      timeout, cwd, windowsHide: true, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error?.code ?? 0,
        timedOut: Boolean(error?.killed) || error?.signal === 'SIGTERM',
        stdout: String(stdout ?? ''),
        stderr: String(stderr ?? ''),
        error,
      })
    })
    child.stdin?.end()
  })
}

export function parseVersion(text) {
  const match = String(text ?? '').match(/(\d+\.\d+\.\d+(?:-[\w.]+)?)/)
  return match ? match[1] : ''
}

export function parseWindow(text) {
  const match = String(text ?? '').match(/window\s+([\d.]+)\s*([KM])/i)
  if (!match) return undefined
  const value = Number.parseFloat(match[1])
  if (!Number.isFinite(value)) return undefined
  const scale = match[2].toUpperCase() === 'M' ? 1_000_000 : 1_000
  return Math.round(value * scale)
}

export function parseModelLines(stdout) {
  const models = []
  const seen = new Set()
  for (const raw of stripAnsi(stdout).split(/\r?\n/)) {
    const line = raw.trim()
    const match = line.match(/^([A-Za-z0-9_.@-]+\/[^\s]+)\s+(.*)$/)
    if (!match) continue
    const id = match[1]
    if (seen.has(id)) continue
    seen.add(id)
    const provider = id.slice(0, id.indexOf('/'))
    const resolvedModel = id.slice(id.indexOf('/') + 1)
    const contextWindow = parseWindow(match[2])
    models.push({ id, name: id, provider, resolvedModel, ...(contextWindow ? { contextWindow } : {}) })
  }
  return models
}

export function parseCredentialCount(stdout) {
  const clean = stripAnsi(stdout)
  const match = clean.match(/(\d+)\s+credentials?/i)
  if (match) return Number.parseInt(match[1], 10)
  return clean.split(/\r?\n/).filter(line => /^\s*[•\-]\s+\S/.test(line)).length
}
export function parseWhoami(stdout) {
  const clean = stripAnsi(String(stdout ?? ''))
  const lines = clean.split(/\r?\n/).map(line => line.replace(/^[│|x•\-\s]+/, '').trim()).filter(Boolean)
  const notLoggedIn = lines.some(line => /not logged in/i.test(line))
  if (notLoggedIn) return { signedIn: false, label: '' }
  const email = lines.map(line => line.match(/[\w.+-]+@[\w.-]+\.\w+/)).find(Boolean)
  if (email) return { signedIn: true, label: email[0] }
  const named = lines.find(line => /^(?:user|account|email|name)\s*[:：]\s*\S+/i.test(line))
  if (named) return { signedIn: true, label: named.replace(/\s*[:：]\s*/, ': ') }
  return { signedIn: false, label: '' }
}

export function parseStats(stdout) {
  const clean = stripAnsi(String(stdout ?? ''))
  const fields = {}
  for (const raw of clean.split(/\r?\n/)) {
    const afterBar = raw.replace(/^[│|]/, '')
    if (/^\s{2,}\S/.test(afterBar)) continue // nested per-model blocks
    const line = raw.replace(/^[│|\s]+/, '').replace(/[│|\s]+$/, '')
    const match = line.match(/^(Sessions|Messages|Days|Total Cost|Avg Cost\/Day|Input|Output|Cache Read|Cache Write)\s+(.+)$/)
    if (!match || match[1] in fields) continue
    fields[match[1]] = match[2].trim()
  }
  if (!fields['Total Cost'] && !fields.Input && !fields.Output) return null
  return {
    sessions: fields.Sessions || '',
    messages: fields.Messages || '',
    days: fields.Days || '',
    cost: fields['Total Cost'] || '',
    avgCostPerDay: fields['Avg Cost/Day'] || '',
    input: fields.Input || '',
    output: fields.Output || '',
    cacheRead: fields['Cache Read'] || '',
    cacheWrite: fields['Cache Write'] || '',
  }
}
