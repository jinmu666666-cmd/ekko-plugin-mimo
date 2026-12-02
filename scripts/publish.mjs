// Explicit release commands only. Credentials come from git's helper, never arguments/logs.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const owner = 'jinmu666666-cmd', name = 'ekko-plugin-mimo'
const repository = `https://github.com/${owner}/${name}`
const version = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url))).version
const mode = process.argv[2] || 'inspect'
if (!['inspect', 'create', 'release', 'ekko'].includes(mode)) throw new Error('Expected inspect/create/release/ekko')
fs.mkdirSync(new URL('../evidence/', import.meta.url), { recursive: true })
const save = (name, value) => fs.writeFileSync(new URL(`../evidence/${name}.json`, import.meta.url), JSON.stringify(value, null, 2))
const git = args => {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } })
  if (r.status !== 0) throw new Error(`git ${args[0]} failed`)
  return r.stdout.trim()
}
async function publicRequest(url, options) {
  const r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) })
  return { status: r.status, body: await r.json() }
}
if (mode === 'ekko') {
  const publicRepo = await publicRequest(`https://api.github.com/repos/${owner}/${name}`)
  if (publicRepo.status !== 200 || publicRepo.body.private !== false) throw new Error('Public repository not verified')
  const base = 'https://api.ekkostudio.xyz/api/studio/plugins'
  const catalog = await publicRequest(base + '?' + new URLSearchParams({ repository, pageSize: '5' }))
  save('ekko-catalog-before', catalog)
  if (catalog.status !== 200) throw new Error('Catalog lookup failed; do not submit blindly')
  if (catalog.body?.data?.list?.length) throw new Error('Already listed; inspect catalog and supported update path first')
  const receipt = new URL('../evidence/ekko-submission.json', import.meta.url)
  const attempt = new URL('../evidence/ekko-submission-attempt.json', import.meta.url)
  if (fs.existsSync(receipt) || fs.existsSync(attempt)) throw new Error('Prior submission/attempt exists; inspect receipt, never blindly repeat')
  // Reverified Studio 0.8.34 public UI contract: exactly repository/name/description.
  const body = {
    repository, name: 'MIMO Code',
    description: `Independent Ekko Studio Agent plugin v${version}. Ekko platform https://ekkostudio.xyz ; official upstream https://github.com/XiaomiMiMo/MiMo-Code ; official ecosystem https://github.com/XiaomiMiMo/awesome-mimo-agent . SDK v1, native CLI models, JSON streaming and checkpoint resume. Icon and version in plugin.json. Default apikey/gpt-6.2-sol verified locally after MiMo routes failed 402/401/free-service-ended; users need their own provider. Only full_access: no Studio approval bridge. Local 30-day usage, NOT provider balance/quota. Global installation shares OS-user CLI credentials; trusted users only. External CLI not installed/modified. Integration MIT; upstream and SDK notices retained; Xiaomi branding identification only. Windows x64 / CLI 0.1.14 / Studio 0.8.34 tested; no official endorsement.`,
  }
  save('ekko-submission-attempt', { at: new Date().toISOString(), body })
  const result = await publicRequest(base + '/submissions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
  })
  save('ekko-submission', result)
  console.log(JSON.stringify(result, null, 2))
  save('ekko-catalog-after', await publicRequest(base + '?' + new URLSearchParams({ repository, pageSize: '5' })))
  if (result.status !== 201 || result.body?.data?.status !== 'pending') throw new Error('Submission did not return expected HTTP 201 pending; inspect receipt')
} else {
  const credential = spawnSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  })
  const values = Object.fromEntries(credential.stdout.trim().split('\n').map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
  if (!values.password) throw new Error('Existing GitHub credential unavailable')
  const headers = { Authorization: `Bearer ${values.password}`, 'User-Agent': 'ekko-mimo-release', Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }
  async function request(path, method = 'GET', body) {
    const r = await publicRequest('https://api.github.com' + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) })
    if (r.status >= 300) throw Object.assign(new Error(`${method} ${path}: HTTP ${r.status}`), { status: r.status })
    return r.body
  }
  const user = await request('/user')
  if (user.login !== owner) throw new Error('Wrong GitHub account')
  let repo
  try { repo = await request(`/repos/${owner}/${name}`) } catch (e) { if (e.status !== 404) throw e }
  if (mode === 'create' && !repo) repo = await request('/user/repos', 'POST', {
    name, private: false, description: 'Independent Ekko Studio Agent integration for XiaomiMiMo/MiMo-Code: native models, streaming and resume. MIT; trusted local CLI access.',
    homepage: 'https://github.com/XiaomiMiMo/MiMo-Code', auto_init: false,
  })
  if (repo && mode !== 'inspect') {
    if (repo.private || !repo.permissions?.push) throw new Error('Repository must be public and writable')
    await request(`/repos/${owner}/${name}/topics`, 'PUT', { names: ['ekko', 'ekko-studio', 'mimo', 'mimocode', 'xiaomi', 'coding-agent', 'plugin'] })
  }
  if (mode === 'release') {
    if (!repo) throw new Error('Create and push the repository first')
    const sha = git(['rev-parse', 'HEAD'])
    if (git(['status', '--porcelain'])) throw new Error('Working tree is not clean')
    if (git(['rev-parse', `v${version}^{commit}`]) !== sha) throw new Error('Release tag does not match HEAD')
    const releases = await request(`/repos/${owner}/${name}/releases`)
    let release = releases.find(r => r.tag_name === `v${version}`)
    if (!release) release = await request(`/repos/${owner}/${name}/releases`, 'POST', {
      tag_name: `v${version}`, target_commitish: sha, name: `MIMO Code for Ekko Studio ${version}`,
      body: fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), draft: false, prerelease: false,
    })
    const asset = `${name}-${version}.tgz`
    if (!release.assets.some(a => a.name === asset)) {
      const r = await fetch(release.upload_url.replace(/\{.*$/, '') + '?name=' + asset, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/gzip' },
        body: fs.readFileSync(new URL('../' + asset, import.meta.url)), signal: AbortSignal.timeout(60000),
      })
      const data = await r.json()
      save('github-asset', { status: r.status, name: data.name, size: data.size, url: data.browser_download_url })
      if (r.status !== 201) throw new Error('Release asset upload failed; inspect receipt')
    }
    const result = { repository, release: release.html_url, tag: release.tag_name, commit: sha, draft: release.draft }
    save('github-release', result)
    console.log(JSON.stringify(result, null, 2))
  }
  const result = { user: user.login, exists: !!repo, url: repo?.html_url, private: repo?.private, pushPermission: repo?.permissions?.push }
  save('github-inspect', result)
  console.log(JSON.stringify(result, null, 2))
}
