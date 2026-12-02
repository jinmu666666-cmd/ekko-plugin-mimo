# MIMO Code for Ekko Studio

Independent Ekko plugin that runs the existing **MiMo Code CLI** as a native Agent. This is not an official Xiaomi or Ekko release.

- Platform: [Ekko Studio](https://ekkostudio.xyz)
- Official upstream: [XiaomiMiMo/MiMo-Code](https://github.com/XiaomiMiMo/MiMo-Code)
- Official integration-guide collection: [XiaomiMiMo/awesome-mimo-agent](https://github.com/XiaomiMiMo/awesome-mimo-agent)
- Integration source/releases: [jinmu666666-cmd/ekko-plugin-mimo](https://github.com/jinmu666666-cmd/ekko-plugin-mimo)

## Install / update

Requires Node.js 22+, an existing `mimo` CLI on PATH and your own configured provider. This plugin does **not** install, upgrade or change MiMo Code or its configuration. Windows x64 + MiMo Code 0.1.14 + Ekko Studio 0.8.34 were tested on 2026-12-02. Other operating systems have locator code but have **not** been tested.

Use Studio's plugin center as a super administrator, trust this executable plugin and install its source directory. For GitHub installation pin the full Release commit: `github:jinmu666666-cmd/ekko-plugin-mimo#<40-character-commit>`. Installation and enablement are **global**, not Profile-local.

The documented HTTP install/update request is:

```http
POST /api/studio/plugins/install
{"source":"<absolute compiled plugin directory>","revision":<current global revision>,"trusted":true,"pluginId":"mimo-agent","expectedVersion":"1.2.0"}
```

`expectedVersion` checks the **incoming** manifest. Read `/api/studio/plugins` immediately before updating; do not reuse a stale revision. Enable with `PATCH /api/studio/plugins/mimo-agent`, `{ "revision": <current>, "enabled": true }`. Uninstall only the plugin through that same endpoint with `action:"uninstall"`; CLI and native sessions remain.

## Agent / model selection

- Plugin id/version: `mimo-agent` / `1.2.0`; full Agent id `plugin:mimo-agent/mimo`; display name **MIMO Code**.
- SDK `apiVersion:1`, Agent `agentApiVersion:1`, permission `agents`; backend entry is `server.mjs`. The host generates `origin:"plugin"`; `entry` and `origin` are not manifest fields.
- Uses `mimo run --format json --pure --yolo`, native session checkpoints and `-s` resume.
- **Default: `apikey/gpt-6.2-sol`**. It returned a real reply locally on 2026-12-02. This id is a local provider alias, not a bundled account or a claim about its underlying model. Users must configure their own provider with that id or explicitly select another model.
- Preference for a working MiMo model was tested first: three `xiaomi/mimo-v2.6-*` routes returned HTTP 402, both `xiaomi-token-plan-cn` routes returned HTTP 401, and `mimo/mimo-auto` reported the free service ended. No successful MiMo route was available in this installation. Those routes remain selectable; they are **not** defaults.
- `mimo models` is read dynamically (22 entries on the test host); a configured model is **not** a health, billing or credential validity check. No silent paid fallback/retry is performed.
- Optional `MIMO_BIN` specifies the executable. An invalid explicit path fails rather than selecting an unrelated binary. `reasoningEffort` maps to the CLI's `--variant`; availability depends on the selected provider.

## Permissions and limitations — read before enabling

1. **Only `full_access` is supported.** MiMo's JSON run mode does not expose interactive permission requests as Studio approval cards. The plugin advertises only full access and rejects `ask`; `--yolo` auto-approves tools not explicitly denied by the CLI. Enable only for trusted users/workspaces.
2. **No Studio-account isolation of CLI credentials.** Installation is global. The CLI uses the operating-system user's own provider credentials and native sessions, so this is not safe as a multi-tenant credential boundary.
3. **Global CLI mode only**; Studio scoped proxy credentials and managed MCP injection are not implemented. MiMo uses its existing local MCP configuration. `--pure` disables its external plugins, not its configured MCP. No other coding-agent configuration is touched.
4. Text is streamed in message segments, not token-by-token. Text, reasoning and tool events are translated; output is drained before finishing. Partial output followed by a CLI/API error is reported as a failure, never a successful final reply. Cancellation/deadline stop the process but do not roll back tool actions already executed.
5. Prompt text goes through stdin, avoiding the Windows prompt argument limit. Attachment paths and other flags still have the operating-system command-line limit. Missing authorized attachments/workspace fail explicitly. File attachment delivery is supported, but individual providers may not understand every media type.
6. Native `sessionId` is saved in checkpoint schema v1; recreated plugin sessions resume the same native conversation. Without a checkpoint, only the last 12 bounded history messages are supplied as context. A deleted/invalid native session fails without a hidden retry.
7. Status version (`0.1.14` here) is the **CLI** version; plugin version (`1.2.0`) is separate. Installed/available means the engine can run, not that every provider has credit.
8. Chat, group-chat, workflow and API are declared surfaces. Runtime and hosted chat/API were tested; group/workflow UI flows and non-Windows systems are not independently certified. There is intentionally no engine upgrade/removal implementation, to avoid changing your existing installation.

## Account and local usage — not quota

`mimo providers whoami` and `providers list` report sign-in state and **configured credentials**, not valid API keys or a funded balance. No raw credentials are returned. Studio 0.8.34 only calls the local-usage method when `account.signedIn` is true. For this API-key CLI that field therefore means **local CLI authentication configured** (native login OR configured credentials), not a verified MiMo login. The label separately states `MiMo account not signed in` and marks credentials `unverified`; neither it nor the boolean proves provider validity/funding.

`mimo stats --days 30 --tools 1 --models 1` supplies **local 30-day usage only**. The row is explicitly labeled `Local usage (30d; NOT balance/quota)`. It may aggregate local models and costs may be provider metadata estimates. It is not provider billing, remaining quota or remaining balance. `windows:[]` is intentional. Host telemetry's `quota.supported:true` only means a reporting method exists; no provider quota endpoint is claimed.

## Build / tests / release

No third-party runtime dependencies. JavaScript is already the runnable build artifact; build validates syntax, manifest, SDK contracts and the 256x256 icon.

```sh
npm run build
npm run harness:check
npm test
npm pack
# Opt-in: real provider calls, may incur charges; requires existing CLI credentials
npm run test:live
# Existing GitHub credential helper; never paste tokens into source or arguments
npm run release:check
```

`test:live` checks status/models/account/usage and a real two-turn native session, reconstructing the plugin session between turns with no history replay. Set `PLUGIN_ROOT` to test the installed snapshot and `EVIDENCE_FILE` to save local-only results. Unit tests cover long stdin input, error-after-partial-output, deadline/cancel, resume, ordered output, attachment failures and permissions.

Release procedure: review the tracked files; build/test/pack; push source and tag `v1.2.0`; run `node scripts/publish.mjs release`, then `node scripts/publish.mjs ekko`. The release script never changes CLI settings. Ekko submissions are **pending review**, not listed, until independently verified in the catalog. Submission receipts stay in ignored `evidence/`; do not repeat an uncertain submission.

## Licenses / branding

Integration: MIT, [LICENSE](./LICENSE). External upstream MiMo Code: MIT; original Xiaomi/opencode notices are preserved in [THIRD_PARTY_LICENSES/MiMo-Code-MIT.txt](./THIRD_PARTY_LICENSES/MiMo-Code-MIT.txt). The CLI is not redistributed. Bundled unmodified Ekko SDK: its own `sdk/LICENSE` and `sdk/NOTICE`.

`icon.png` is the existing 256x256 icon extracted from the installed Xiaomi MiMo.exe, retained for product identification. Xiaomi trademarks/artwork are not relicensed by this project's MIT license; no official endorsement is implied. See [NOTICE](./NOTICE), [contracts/boundaries](./docs/CONTRACTS.md) and [CHANGELOG](./CHANGELOG.md).
