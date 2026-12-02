# 1.2.0 audit — 2026-12-02

Audited against the installed Ekko Studio 0.8.34 SDK v1, OpenAPI and actual CLI 0.1.14 output, not assumed native-Agent parity.

| Discovery | Resolution / verified boundary |
| --- | --- |
| Manifest id/name/version/apiVersion/permissions/icon/server were present; author and publishing URLs absent | Added author, repository, Ekko homepage, documentation/issues/changelog links and dual-product keywords. Host generates origin; server is the supported entry field. Existing 12 locales are complete. |
| Default xiaomi/mimo-v2.6-pro returned 402 | Tested all six local MiMo routes: three xiaomi 402; two token-plan 401; mimo-auto free service ended. Use locally verified apikey/gpt-6.2-sol; never claim every user has this provider alias. Catalog is configured, not a health guarantee. |
| Status/model refresh needed parity checks | Status/availability/install version, model catalog, source and optional manual install guide checked. CLI version is separate from plugin version. |
| Account credential count was described as API keys and set signedIn even without MiMo sign-in | Report configured credentials as unverified and explicitly state native account sign-in separately in the label. Host only calls getQuota if account.signedIn is true, so this field denotes local CLI auth configured (login OR credentials), not verified credentials/native login; source and README explain the platform constraint. Current host reports five configured credentials, not the earlier four. |
| Local stats could look like a balance | Label Local usage (30d; NOT balance/quota), empty quota windows. No upstream balance API was found in CLI help, exposed upstream routes or SDK; no fictitious balances/percentages/reset times. Host supported:true indicates the method, not a balance endpoint. |
| Host assumed both permission modes but adapter always used yolo | Explicit full_access only; ask rejected. JSON CLI auto-rejects non-yolo interactive requests and does not expose an approval bridge. Do not imply parity with native approval cards. |
| API error after partial text or nonzero exit could appear successful | Always reject explicit error/nonzero exit; test partial-error, code-zero API error and output-sink error. |
| Abort/deadline and output draining incomplete | Pre-cancel and deadline checks, process cancellation and ordered event draining; regression tests. Existing tool actions cannot be rolled back. |
| Invalid workspace/attachment silently ignored | Fail explicitly; resolve only authorized attachment ids. |
| Prompt argument hit Windows length limit | CLI reads stdin; send prompt via stdin. Other flags/files still have OS argument limits. reasoningEffort maps to --variant. |
| Resume smoke test did not assert recalled content | Random-marker two-turn test, recreate runtime from checkpoint, pass no history, assert same native session id and recalled marker. Hosted API also tested twice in the same Studio session. |
| LICENSE claimed MIT without full texts | Add integration MIT, original MiMo/Xiaomi/opencode MIT notice, SDK's own MIT LICENSE/NOTICE and branding caveat. External CLI not redistributed. |
| Build/tests/release/changelog missing | Add SDK contract checks, syntax/icon/metadata build, offline assertions, opt-in live test, packaging and guarded GitHub/Ekko release commands, changelog. |
| Native settings/scoped proxy/managed MCP/engine upgrade-removal not implemented | Keep absent and explain rather than fake endpoints or alter user installations. Global credential/session sharing is not a multi-tenant boundary. |
| Cross-platform support untested | Windows x64 only verified; Unix locator code is not certification. Group/workflow UI not separately tested. |
| Auto-update false callback rejected by host | Actual installation returned HTTP 400 PLUGIN_INVALID because declaring the callback requires upgrade/checkUpdate even when it returns false. Omit it; host defaults to false. Corrected install returned HTTP 200. |
| Multi-repository association assumed possible | Actual Studio public submission has only repository, name, description. No product/tool/tag/related-repositories fields were exposed. Use distribution repository as the single source URL; link both products in description/README/Release, plus GitHub topics/homepage. |
| MIMO-side publication unknown | MiMo-Code's own README links XiaomiMiMo/awesome-mimo-agent and invites PRs. Its contribution guide requires bilingual docs and two README table entries. Submit through that path; PR acceptance remains upstream's decision. |

Evidence is intentionally local/ignored (`evidence/`): HTTP responses, live sessions, hashes and backup metadata may contain installation paths or other installed-plugin metadata. Never commit `_backup` or private host responses. The release does not contain credentials.
