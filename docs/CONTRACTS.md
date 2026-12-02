# Agent contracts and boundaries

SDK v1, tested host 0.8.34. server.mjs exports apply(ctx) registering local id mimo; the host generates origin plugin and full id plugin:mimo-agent/mimo. There is no manifest entry/origin field.

Global CLI models only, configured catalog rather than health check. Only full_access is advertised and accepted: JSON CLI cannot bridge Studio permission cards. --yolo auto-approves tool requests; explicit upstream denials remain enforced. Native CLI configuration/MCP is used; Studio managed MCP and scoped model proxy are not implemented. Surfaces chat/group-chat/workflow/api are declared; only direct runtime and API/chat round trips are tested, not each UI surface.

Text/attachments are passed through stdin / authorized local files. Missing workspace/attachment, errors including those after partial output, aborted runs and deadlines reject. Output events are ordered and drained before completion, but the CLI emits message segments rather than token deltas. Checkpoint schemaVersion 1 data.sessionId enables native resume, including after plugin session recreation. If no checkpoint is provided, the last 12 history messages are bounded context, not native resume. An invalid native session fails; no silent retry that might duplicate a paid request.

getAccount reports configured credential count, not validity or solvency. Host gates getQuota on account.signedIn; here this boolean denotes native login OR configured CLI credentials, not a verified native MiMo sign-in. The label explicitly states native sign-in and unverified credentials. getQuota uses only local mimo stats --days 30, windows empty, balanceText explicitly NOT balance/quota. Host telemetry may wrap this as supported:true, meaning the method exists, not that a provider balance API exists.

Installation is global and CLI credentials/sessions belong to the operating-system user, not isolated per Studio account. Use only with trusted Studio users. No promise of a per-account security boundary.
