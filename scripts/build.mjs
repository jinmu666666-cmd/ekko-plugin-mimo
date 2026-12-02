import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { checkProject } from '../sdk/harness/project.mjs'
import { createDefinition } from '../lib/definition.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
await checkProject(root)
const manifest = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'))
for (const field of ['id', 'name', 'version', 'description', 'author', 'icon', 'server', 'repository', 'homepage', 'license', 'keywords']) assert.ok(manifest[field], field)
assert.deepEqual(manifest.permissions, ['agents'])
assert.equal(manifest.server, './server.mjs')
assert.equal(manifest.id, 'mimo-agent')
assert.ok(!('origin' in manifest) && !('entry' in manifest), 'origin is host-generated; entry is named server')
const png = readFileSync(join(root, 'icon.png'))
assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
assert.equal(png.readUInt32BE(16), 256)
assert.equal(png.readUInt32BE(20), 256)
assert.ok(png.length <= 256 * 1024)
assert.deepEqual(createDefinition().features.permissionModes, ['full_access'])
for (const directory of ['lib', 'test', 'scripts']) {
  for (const file of readdirSync(join(root, directory)).filter(name => name.endsWith('.mjs'))) {
    const result = spawnSync(process.execPath, ['--check', join(root, directory, file)], { encoding: 'utf8', windowsHide: true })
    if (result.status !== 0) throw new Error(result.stderr || `Syntax check failed: ${file}`)
  }
}
console.log(`BUILD OK: ${manifest.id}@${manifest.version}, SDK v1, icon 256x256, source modules need no compilation.`)
