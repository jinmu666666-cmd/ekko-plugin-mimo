// Studio AgentDefinition for MIMO Code. Runtime = `mimo run --format json`.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, statSync } from 'node:fs'
import {
  DEFAULT_MODEL, parseCredentialCount, parseModelLines, parseStats, parseVersion, parseWhoami, resolveMimoBin, runMimoCli, safeError,
} from './mimo.mjs'

const TOOL_EVENT_TYPES = new Set(['tool_use', 'tool'])

function jsonSafe(value, fallback = {}) {
  try {
    const text = JSON.stringify(value ?? fallback)
    if (text === undefined) return fallback
    return JSON.parse(text)
  } catch {
    return fallback
  }
}

function pickModel(ctx) {
  if (ctx.mode === 'global') {
    const chosen = ctx.model && typeof ctx.model.model === 'string' ? ctx.model.model.trim() : ''
    return chosen || DEFAULT_MODEL
  }
  throw new Error('MIMO Code supports global CLI models only; scoped proxy mode is not implemented.')
}

function transcript(history) {
  if (!Array.isArray(history) || !history.length) return ''
  const lines = []
  for (const message of history.slice(-12)) {
    const text = (message.content || [])
      .filter(part => part && part.type === 'text' && typeof part.text === 'string')
      .map(part => part.text)
      .join('\n')
      .trim()
    if (!text) continue
    const role = message.role === 'assistant' ? 'Assistant' : message.role === 'system' ? 'System' : 'User'
    lines.push(`${role}: ${text.slice(0, 4000)}`)
  }
  return lines.length ? `Earlier conversation (already completed, for context only):\n${lines.join('\n\n')}` : ''
}

function instructionBlock(instructions) {
  if (!Array.isArray(instructions)) return ''
  const parts = instructions
    .filter(item => item && typeof item.text === 'string' && item.text.trim())
    .map(item => `[${item.kind}] ${item.text.trim()}`)
  return parts.length ? `<studio_instructions>\n${parts.join('\n\n')}\n</studio_instructions>` : ''
}

function workspaceDirOf(ctx) {
  const dir = ctx?.paths?.workspaceDir
  if (!dir || typeof dir !== 'string') throw new Error('An existing workspace directory is required.')
  try {
    if (statSync(dir).isDirectory()) return dir
  } catch {
    // Report invalid input rather than silently running in the host directory.
  }
  throw new Error('Workspace directory does not exist or is not a directory.')
}

export function createDefinition() {
  return {
    id: 'mimo',
    name: 'MIMO Code',
    vendor: 'Xiaomi',
    description: 'Xiaomi MIMO Code CLI as a Studio agent engine.',
    agentApiVersion: 1,

    async getStatus() {
      const bin = resolveMimoBin({ refresh: true })
      if (!bin) {
        return {
          installed: false,
          version: '',
          source: 'not-installed',
          error: 'MIMO Code CLI (mimo) was not found. Install MIMO Code or put mimo.exe on PATH.',
        }
      }
      const result = await runMimoCli(['--version'], { timeout: 10_000 })
      const version = parseVersion(result.stdout) || parseVersion(result.stderr)
      if (!result.ok || !version) {
        return {
          installed: false,
          version: '',
          source: 'not-installed',
          path: bin,
          error: safeError(result.stderr || result.stdout).trim() || 'mimo --version failed',
        }
      }
      return { installed: true, version, source: 'user-cli', path: bin }
    },

    management: {
      installGuideUrl: 'https://github.com/XiaomiMiMo/MiMo-Code#installation',
      async getAccount() {
        const checkedAt = new Date().toISOString()
        const bin = resolveMimoBin()
        if (!bin) return { signedIn: false, source: 'mimo providers whoami', checkedAt }
        const [whoami, providers] = await Promise.all([
          runMimoCli(['providers', 'whoami'], { timeout: 20_000 }),
          runMimoCli(['providers', 'list'], { timeout: 20_000 }),
        ])
        const credentials = parseCredentialCount(providers.stdout || providers.stderr)
        const user = parseWhoami(whoami.stdout || whoami.stderr)
        if (!providers.ok) return { signedIn: false, label: 'Credential status unavailable', source: 'mimo providers list', checkedAt, error: safeError(providers.stderr) || 'mimo providers list failed' }
        const apiKeys = `${credentials} configured credential${credentials === 1 ? '' : 's'} (unverified)`
        return {
          // Host hides getQuota when false; for API-key CLIs this means auth configured, not native login.
          signedIn: user.signedIn || credentials > 0,
          label: user.signedIn ? `${user.label || 'Signed in'} · ${apiKeys}` : `${apiKeys} · ${whoami.ok || /not logged in/i.test(whoami.stdout + whoami.stderr) ? 'MiMo account not signed in' : 'MiMo sign-in status unknown'}`,
          source: 'Local CLI auth configuration: signedIn means MiMo login OR configured credentials, not validity/funding; native login is stated in label',
          checkedAt,
          canLogin: true,
          loginMode: 'terminal',
          terminalCommand: 'mimo providers login',
          terminalHint: 'MIMO Code account login runs in the terminal; configured API-key providers keep working without it.',
        }
      },

      async getQuota() {
        const checkedAt = new Date().toISOString()
        const bin = resolveMimoBin()
        if (!bin) return { windows: [], checkedAt, error: 'MIMO Code CLI not found' }
        const result = await runMimoCli(['stats', '--days', '30', '--tools', '1', '--models', '1'], { timeout: 60_000 })
        const stats = parseStats(result.stdout || result.stderr)
        if (!result.ok || !stats) return { windows: [], checkedAt, error: 'Local 30-day usage unavailable; no balance/quota API' }
        const parts = ['Local usage (30d; NOT balance/quota)']
        if (stats.cost) parts.push(stats.cost)
        if (stats.input || stats.output) parts.push(`${stats.input || '?'} in / ${stats.output || '?'} out`)
        return { windows: [], balanceText: parts.join(' · '), asOf: checkedAt, checkedAt }
      },
    },

    modes: {
      global: {
        async listModels(ctx, options = {}) {
          const bin = resolveMimoBin({ refresh: Boolean(ctx?.refresh || options?.refresh) })
          if (!bin) {
            return { status: 'not_installed', source: 'mimo models', scope: 'available', models: [], message: 'MIMO Code CLI (mimo) was not found.' }
          }
          const result = await runMimoCli(['models'], { timeout: 45_000 })
          const models = parseModelLines(result.stdout)
          if (!result.ok || !models.length) {
            const message = safeError(result.stderr || result.stdout).trim()
            return {
              status: result.timedOut ? 'timeout' : result.ok ? 'empty' : 'error',
              source: 'mimo models',
              scope: 'available',
              models: [],
              ...(message ? { message } : {}),
            }
          }
          return {
            status: 'ready',
            source: 'mimo models',
            scope: 'configured',
            models: models.map(model => ({ ...model, ...(model.id === DEFAULT_MODEL ? { isDefault: true } : {}) })),
            message: `Configured CLI catalog, not a billing/availability guarantee. Default: ${DEFAULT_MODEL} (verified locally on 2026-12-02; requires your configured provider).`,
          }
        },
      },
    },

    features: { surfaces: ['chat', 'group-chat', 'workflow', 'api'], streaming: true, resume: true, permissionModes: ['full_access'] },

    runtime: {
      createSession(sessionCtx) {
        if (sessionCtx?.resumeState && sessionCtx.resumeState.schemaVersion !== 1) throw new Error('Unsupported MIMO checkpoint version')
        const restored = sessionCtx?.resumeState?.data
        let sessionId = restored && typeof restored.sessionId === 'string' ? restored.sessionId : ''
        let child = null
        let stderrTail = ''

        async function run(input, ctx) {
          if (ctx.signal.aborted) throw Object.assign(new Error('MIMO Code run aborted'), { name: 'AbortError' })
          if (ctx.permissionMode !== 'full_access') throw new Error('MIMO JSON CLI cannot bridge Studio approvals. Select full_access explicitly.')
          if (ctx.deadlineAt <= Date.now()) throw new Error('MIMO Code run deadline exceeded')
          const bin = resolveMimoBin({ refresh: true })
          if (!bin) throw new Error('MIMO Code CLI (mimo) was not found. Install it or put mimo.exe on PATH.')

          const model = pickModel(ctx)
          const promptParts = []
          const instructionText = instructionBlock(input.instructions)
          if (instructionText) promptParts.push(instructionText)
          if (!sessionId) {
            const historyText = transcript(input.history)
            if (historyText) promptParts.push(historyText)
          }
          const text = (input.input || [])
            .filter(part => part && part.type === 'text' && typeof part.text === 'string')
            .map(part => part.text)
            .join('\n\n')
          if (text.trim()) promptParts.push(text)
          const files = []
          for (const part of input.input || []) {
            if (!part || (part.type !== 'image' && part.type !== 'file')) continue
            const resolved = await ctx.attachments.resolve(part.assetId)
            if (!resolved?.localPath || !existsSync(resolved.localPath)) throw new Error('An authorized attachment could not be resolved to a local file.')
            files.push(resolved.localPath)
          }
          if (!promptParts.length) promptParts.push(files.length ? 'Inspect the attached files.' : 'Continue.')
          const prompt = promptParts.join('\n\n')

          const args = ['run', '--format', 'json', '--pure', '--yolo', '-m', model]
          if (ctx.model?.reasoningEffort) args.push('--variant', ctx.model.reasoningEffort)
          if (sessionId) args.push('-s', sessionId)
          const cwd = workspaceDirOf(ctx)
          if (cwd) args.push('--dir', cwd)
          for (const file of files) args.push('-f', file)
          // CLI reads stdin when non-interactive; avoids Windows command-line length limits.

          await ctx.output.emit({ type: 'status', phase: 'working', message: `MIMO Code · ${model}` })

          const texts = new Map()
          const order = []
          const openTools = new Set()
          let lastInputTokens = null
          let outputTokens = 0
          let finishReason = 'stop'
          let failure = ''
          let deadlineExceeded = false
          let emitFailure = null
          let pendingEmits = Promise.resolve()
          const emit = event => {
            pendingEmits = pendingEmits.then(() => ctx.output.emit(event)).catch(error => { emitFailure ||= error; abort() })
          }

          const abort = () => {
            if (!child || child.killed) return
            const running = child
            running.kill('SIGTERM')
            setTimeout(() => running.exitCode === null && running.kill('SIGKILL'), 3_000).unref?.()
          }
          ctx.signal.addEventListener('abort', abort, { once: true })
          const deadlineTimer = typeof ctx.deadlineAt === 'number'
            ? setTimeout(() => { deadlineExceeded = true; abort() }, Math.max(0, Math.min(ctx.deadlineAt - Date.now(), 2_147_000_000)))
            : null
          deadlineTimer?.unref?.()

          try {
            await new Promise((resolve, reject) => {
              child = spawn(bin, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
              child.stdin.on('error', error => { if (error.code !== 'EPIPE') { failure = 'MIMO prompt input failed'; abort() } })
              child.stdin.end(prompt)
              if (ctx.signal.aborted) abort()
              stderrTail = ''
              child.stderr?.setEncoding('utf8')
              child.stderr?.on('data', chunk => { stderrTail = (stderrTail + chunk).slice(-8000) })

              const rl = createInterface({ input: child.stdout, crlfDelay: Infinity })
              rl.on('line', line => {
                const trimmed = line.trim()
                if (!trimmed.startsWith('{')) return
                let event
                try { event = JSON.parse(trimmed) } catch { return }
                if (typeof event.sessionID === 'string' && event.sessionID) sessionId = event.sessionID
                const part = event.part || {}

                if (event.type === 'text' && typeof part.text === 'string') {
                  const id = typeof part.id === 'string' ? part.id : `text-${order.length}`
                  const previous = texts.get(id) || ''
                  if (part.text.length > previous.length) {
                    const delta = part.text.slice(previous.length)
                    texts.set(id, part.text)
                    if (!order.includes(id)) order.push(id)
                    if (delta) {
                      emit({ type: 'text.delta', text: delta })
                    }
                  }
                  return
                }

                if (event.type === 'reasoning' && typeof part.text === 'string' && part.text) {
                  emit({ type: 'reasoning.summary.delta', text: part.text })
                  return
                }

                if (TOOL_EVENT_TYPES.has(event.type)) {
                  const callId = typeof part.callID === 'string' ? part.callID : ''
                  if (!callId) return
                  const toolName = typeof part.tool === 'string' && part.tool ? part.tool : 'tool'
                  const state = part.state || {}
                  if (!openTools.has(callId)) {
                    openTools.add(callId)
                    emit({
                      type: 'tool.started', callId, name: toolName, input: jsonSafe(state.input),
                    })
                  }
                  if (state.status === 'completed') {
                    openTools.delete(callId)
                    const result = typeof state.output === 'string' ? { output: state.output.slice(0, 20_000) } : jsonSafe(state.output, {})
                    emit({ type: 'tool.completed', callId, result })
                  } else if (state.status === 'error' || state.status === 'failed') {
                    openTools.delete(callId)
                    const message = typeof state.error === 'string' ? state.error : String(state.output ?? 'tool failed')
                    emit({ type: 'tool.failed', callId, error: safeError(message) })
                  }
                  return
                }

                if (event.type === 'step_finish') {
                  const tokens = part.tokens || {}
                  if (Number.isFinite(tokens.input)) lastInputTokens = tokens.input
                  if (Number.isFinite(tokens.output)) outputTokens += tokens.output
                  if (part.reason === 'length') finishReason = 'length'
                  return
                }

                if (event.type === 'error') {
                  const message = event.error?.data?.message || event.error?.name || 'MIMO Code returned an error'
                  const code = event.error?.data?.statusCode
                  failure = `${code ? `HTTP ${code}: ` : ''}${safeError(message)}`
                }
              })

              child.on('error', reject)
              child.on('close', code => {
                rl.close()
                for (const callId of openTools) {
                  emit({ type: 'tool.failed', callId, error: 'MIMO Code run ended before the tool completed' })
                }
                openTools.clear()
                if (ctx.signal.aborted) return reject(Object.assign(new Error('MIMO Code run aborted'), { name: 'AbortError' }))
                if (deadlineExceeded) return reject(new Error('MIMO Code run deadline exceeded'))
                if (failure) return reject(new Error(failure))
                if (code !== 0) {
                  return reject(new Error(`mimo run exited with code ${code}: ${safeError(stderrTail).trim() || 'no output'}`))
                }
                resolve()
              })
            })
            await pendingEmits
            if (emitFailure) throw emitFailure
          } finally {
            await pendingEmits
            ctx.signal.removeEventListener('abort', abort)
            if (deadlineTimer) clearTimeout(deadlineTimer)
            child = null
          }

          const finalText = order.map(id => texts.get(id) || '').join('\n\n').trim()
          if (!finalText) throw new Error(failure || 'MIMO Code produced no assistant text')
          return {
            content: [{ type: 'text', text: finalText }],
            finishReason,
            usage: { inputTokens: lastInputTokens, outputTokens: outputTokens || null, isEstimated: true },
            ...(sessionId ? { checkpoint: { schemaVersion: 1, data: { sessionId } } } : {}),
          }
        }

        return {
          run,
          async checkpoint() {
            return { schemaVersion: 1, data: sessionId ? { sessionId } : {} }
          },
          dispose() {
            if (child && !child.killed) child.kill('SIGTERM')
            child = null
          },
        }
      },
    },
  }
}

export function hasMimoBinary() {
  const bin = resolveMimoBin()
  return Boolean(bin && existsSync(bin))
}
