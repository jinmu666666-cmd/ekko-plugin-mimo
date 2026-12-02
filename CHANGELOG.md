# Changelog

## 1.2.0 — 2026-12-02

Independent integration linking both Ekko Studio (https://ekkostudio.xyz) and official MiMo Code (https://github.com/XiaomiMiMo/MiMo-Code). Official ecosystem submission target: https://github.com/XiaomiMiMo/awesome-mimo-agent (PR is not acceptance).

- Replace the unfunded default with locally verified `apikey/gpt-6.2-sol` after testing every installed MiMo route; no claim that this local alias exists on other machines.
- Advertise/accept full_access only; do not misrepresent unsupported Studio approval cards.
- Mark credential count as configured, not authenticated/funded. Label local 30-day usage explicitly NOT balance/quota.
- Fail on partial-output errors, deadlines, cancellation, missing workspace or unresolved attachments; drain ordered output events.
- Send prompts on stdin; restore native session checkpoints across recreated instances, and forward reasoning variants.
- Add source metadata, self/upstream/SDK licenses, documented limits, SDK contract/build checks, offline regression tests, opt-in two-turn live verification and release scripts.
- Windows x64, MiMo Code 0.1.14 and Studio 0.8.34 tested. No CLI installation or other-agent configuration changes. Global installation shares the OS user's CLI credentials: trusted users only.

## 1.1.1

Original local integration: model catalog, JSON event adapter, native resume, application icon and local account/usage rows. Default MiMo route had insufficient balance; superseded by 1.2.0.
