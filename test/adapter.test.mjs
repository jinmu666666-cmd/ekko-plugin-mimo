import assert from 'node:assert/strict'
import { test, mock } from 'node:test'
import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { createDefinition } from '../lib/definition.mjs'
import { DEFAULT_MODEL, parseCredentialCount, parseModelLines, parseStats, parseWhoami, safeError } from '../lib/mimo.mjs'

test('CLI parsers, default and credential-safe diagnostics', () => {
  assert.equal(DEFAULT_MODEL, 'apikey/gpt-6.2-sol')
  assert.deepEqual(parseModelLines('a/b — window 1.05M\na/b duplicate\nnoise').map(m => [m.id, m.contextWindow]), [['a/b', 1050000]])
  assert.equal(parseCredentialCount('4 credentials'), 4)
  assert.equal(parseWhoami('Not logged in').signedIn, false)
  assert.equal(parseWhoami('user@example.invalid').label, 'user@example.invalid')
  assert.equal(parseStats('│Total Cost $1.20│\n│Input 2M│\n│  Input 999M│').input, '2M')
  assert.equal(parseStats('no data'), null)
  assert.ok(!safeError('Authorization: Bearer sk-abcdefghijk').includes('abcdefghijk'))
  assert.ok(!safeError('api_key=secret-value').includes('secret-value'))
})

function context(overrides = {}) {
  return {
    mode: 'global', permissionMode: 'full_access', model: {},
    paths: { workspaceDir: process.cwd(), runtimeDir: process.cwd() },
    signal: new AbortController().signal, deadlineAt: Date.now() + 2000,
    output: { emit: async () => {} },
    attachments: { resolve: async () => ({ localPath: '' }) }, ...overrides,
  }
}
const input = text => ({ input: [{ type: 'text', text }], history: [], instructions: [] })

test('CLI credential readiness is distinct from native sign-in and provider quota', async () => {
  const stub = mock.method(cp, 'execFile', (_bin, args, _options, callback) => {
    callback(null, args[0] === 'stats' ? '│Total Cost $1.20│\n│Input 2M│\n│Output 1K│' : args[1] === 'whoami' ? 'Not logged in' : '5 credentials', '')
    return { stdin: { end() {} } }
  })
  syncBuiltinESMExports()
  try {
    const d = createDefinition()
    const account = await d.management.getAccount({})
    assert.equal(account.signedIn, true)
    assert.match(account.label, /5 configured credentials/)
    assert.match(account.label, /MiMo account not signed in/)
    assert.match(account.source, /not validity\/funding/)
    const usage = await d.management.getQuota({})
    assert.deepEqual(usage.windows, [])
    assert.match(usage.balanceText, /Local usage.*NOT balance\/quota/)
  } finally {
    stub.mock.restore()
    syncBuiltinESMExports()
  }
})

test('refuses unsupported permissions, scoped mode, invalid workspace, attachment and checkpoint; honours pre-cancel', async () => {
  const d = createDefinition()
  assert.deepEqual(d.features.permissionModes, ['full_access'])
  assert.throws(() => d.runtime.createSession({ resumeState: { schemaVersion: 2 } }), /checkpoint/)
  const s = d.runtime.createSession({})
  await assert.rejects(s.run(input('x'), context({ permissionMode: 'ask' })), /full_access/)
  await assert.rejects(s.run(input('x'), context({ mode: 'scoped' })), /global/)
  await assert.rejects(s.run(input('x'), context({ paths: { workspaceDir: 'does-not-exist' } })), /Workspace/)
  await assert.rejects(s.run({ input: [{ type: 'file', assetId: 'missing' }] }, context()), /attachment/)
  const controller = new AbortController(); controller.abort()
  await assert.rejects(s.run(input('x'), context({ signal: controller.signal })), { name: 'AbortError' })
  await assert.rejects(s.run(input('x'), context({ deadlineAt: 0 })), /deadline/)
})

test('stdin long prompts, native resume, ordered output and failures after partial text', async () => {
  const keepAlive = setInterval(() => {}, 1000)
  const calls = []
  let scenario = 'ok'
  const stub = mock.method(cp, 'spawn', (_bin, args, options) => {
    const p = new EventEmitter()
    Object.assign(p, { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), killed: false, exitCode: null })
    p.kill = () => { p.killed = true; p.exitCode = 1; p.stdout.end(); p.emit('close', 1); return true }
    let prompt = ''
    p.stdin.on('data', chunk => { prompt += chunk })
    p.stdin.on('finish', () => {
      calls.push({ args, options, prompt })
      setImmediate(() => {
        const event = (type, extra) => p.stdout.write(JSON.stringify({ type, sessionID: 'ses_fixture', ...extra }) + '\n')
        event('text', { part: { id: 'p1', text: 'p' } })
        event('text', { part: { id: 'p1', text: 'pong' } })
        if (scenario === 'error') event('error', { error: { data: { statusCode: 402, message: 'Insufficient account balance' } } })
        if (scenario === 'hang') return
        p.stdout.end(); p.exitCode = scenario === 'exit' ? 7 : 0; p.emit('close', p.exitCode)
      })
    })
    return p
  })
  syncBuiltinESMExports()
  try {
    const d = createDefinition(), s = d.runtime.createSession({})
    const events = []
    const result = await s.run(input('x'.repeat(40000)), context({ output: { emit: async e => { await new Promise(r => setTimeout(r, 2)); events.push(e) } } }))
    assert.equal(result.content[0].text, 'pong')
    assert.equal(events.filter(e => e.type === 'text.delta').map(e => e.text).join(''), 'pong')
    assert.equal(calls[0].prompt.length, 40000)
    assert.ok(!calls[0].args.includes(calls[0].prompt))
    assert.ok(calls[0].args.includes(DEFAULT_MODEL))
    assert.equal(calls[0].options.cwd, process.cwd())
    const restored = d.runtime.createSession({ resumeState: await s.checkpoint() })
    await restored.run(input('remember'), context({ model: { reasoningEffort: 'high' } }))
    assert.ok(calls[1].args.includes('ses_fixture'))
    assert.ok(calls[1].args.includes('--variant'))
    scenario = 'error'
    await assert.rejects(s.run(input('x'), context()), /HTTP 402/)
    scenario = 'exit'
    await assert.rejects(s.run(input('x'), context()), /code 7/)
    scenario = 'ok'
    await assert.rejects(s.run(input('x'), context({ output: { emit: async e => { if (e.type === 'text.delta') throw new Error('output sink failed') } } })), /output sink failed/)
    scenario = 'hang'
    await assert.rejects(s.run(input('x'), context({ deadlineAt: Date.now() + 30 })), /deadline/)
    const controller = new AbortController()
    const pending = s.run(input('x'), context({ signal: controller.signal }))
    setTimeout(() => controller.abort(), 30)
    await assert.rejects(pending, { name: 'AbortError' })
  } finally {
    clearInterval(keepAlive)
    stub.mock.restore()
    syncBuiltinESMExports()
  }
})
