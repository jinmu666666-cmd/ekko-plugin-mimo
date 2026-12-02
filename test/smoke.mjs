// Opt-in paid test; PLUGIN_ROOT verifies the installed snapshot rather than source.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
const { createDefinition } = await import(process.env.PLUGIN_ROOT ? pathToFileURL(join(process.env.PLUGIN_ROOT, 'lib/definition.mjs')).href : '../lib/definition.mjs')
const workspace = mkdtempSync(join(tmpdir(), 'mimo-live-'))
const def = createDefinition()
const ctx = {
  mode: 'global', permissionMode: 'full_access', model: process.env.SMOKE_MODEL ? { model: process.env.SMOKE_MODEL } : {},
  paths: { runtimeDir: workspace, workspaceDir: workspace },
  identity: { agentId: 'plugin:mimo-agent/mimo', userId: 1, profile: 'default', sessionId: 'live-verification' },
  signal: new AbortController().signal, attachments: { resolve: async () => null },
}
const evidence = { checkedAt: new Date().toISOString(), installedRoot: process.env.PLUGIN_ROOT || null }
evidence.status = await def.getStatus(ctx)
assert.equal(evidence.status.installed, true)
evidence.account = await def.management.getAccount(ctx)
evidence.quota = await def.management.getQuota(ctx)
const catalog = await def.modes.global.listModels({ ...ctx, refresh: true })
evidence.models = { status: catalog.status, count: catalog.models.length, default: catalog.models.find(m => m.isDefault)?.id }
assert.equal(evidence.models.default, 'apikey/gpt-6.2-sol')
const marker = `MIMO_${randomBytes(6).toString('hex')}`
async function turn(session, text) {
  const events = []
  const result = await session.run({ input: [{ type: 'text', text }], history: [], instructions: [] }, {
    ...ctx, deadlineAt: Date.now() + 180000, output: { emit: async event => { events.push(event) } },
  })
  assert.ok(events.some(e => e.type === 'text.delta'))
  return { result, eventTypes: events.map(e => e.type) }
}
let session = await def.runtime.createSession(ctx)
try {
  evidence.first = await turn(session, `Remember this exact marker for my next message: ${marker}. Reply with the marker only. Do not use tools.`)
  assert.ok(evidence.first.result.content[0].text.includes(marker))
  const checkpoint = await session.checkpoint()
  assert.ok(checkpoint.data.sessionId)
  await session.dispose()
  session = await def.runtime.createSession({ ...ctx, resumeState: checkpoint })
  evidence.second = await turn(session, 'What exact marker did I ask you to remember? Reply with the marker only. Do not use tools.')
  assert.ok(evidence.second.result.content[0].text.includes(marker), 'must recall marker without history replay')
  assert.equal(evidence.second.result.checkpoint.data.sessionId, checkpoint.data.sessionId)
  evidence.ok = true
} finally {
  await session.dispose()
  if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify(evidence, null, 2))
}
