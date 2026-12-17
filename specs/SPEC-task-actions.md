# SPEC: item actions from Telegram (Done, Cancel) in /tasks

**Date:** 2026-12-16
**Status:** implemented on branch feat/task-actions (based on hd-test 64327c1). **Not live-verified:** the real `orca bot item done|cancel` and Telegram were never called by the tests. Builds on SPEC-task-detail.md (confirm flow of answers) and SPEC-rich-buttons.md.

## Scope
- **Done** and **Cancel** of an open item, each with a confirmation step. **Snooze is not provided for now** (owner decision: wait for an Orca CLI command; see below).
- Only **open** items (`planned`, `in_progress`, `waiting`, `needs_you`) get the actions; `done`/`canceled` (and unknown statuses) never.
- **Placement:** the **detail screen only**. The list is a two-column table (`#N` button | title); a third column with two more buttons per row would squeeze the title on a phone and cost five rows of buttons, so it is left out. The list stays unchanged; Back from the result refreshes it (the Back button re-reads the group).

## CLI facts (given, verified by the owner)
- `orca bot item done <n> [--note <text>] [--force --reason <text>] --json` — refuses while an open/draft PR, a live worker or an active wait is linked.
- `orca bot item cancel <n> --reason <text> [--force] --json` — reason required; fixed English text `Canceled from Telegram by the owner`.
- `done` and `cancel` have **no `--expected-version`** flag in `--help` (only `set` has it). So the bridge cannot pass a version: it re-reads the item right before writing (`item show`, same owner check as every other /tasks tap) and refuses unless the item is still open. A change between that read and the write is a race the CLI would have to guard; listed as an open question.
- No CLI command sets `snoozedUntil`.

## Snooze: not implemented
The item JSON has `snoozedUntil`, but no command writes it (`bot item` has only add/set/comment/done/cancel/link/reassign/list/show). Nothing is built against a guessed command. A possible stand-in the owner has **not approved**: `orca bot item set <n> --status waiting --note "Snoozed from Telegram"` (the Waiting status, without a wake-up time). Owner decision: not provided for now, wait for a CLI command that sets it.

## Permission
- New role permission **`taskActions`** (panel label `/tasks: close items (Done, Cancel)` in four languages). **Owner decision (2026-12-16): on by default for Full access and Member** (Members can use it too); **never for Stranger** (`STRANGER_FORBIDDEN`). The owner can still untick it per role in the panel.
- **Migration** (the pattern of the `tasks` permission): Full access always keeps every permission (`normalizeRoles`); a **Member saved before this version gets `taskActions` once** (storage flag `migration.taskActionsPermission`, set on a fresh install too, so a later untick by the owner stays); a fresh install already has it in the default Member role.
- `permissionForCallback`: `t:k:…`, `t:z:…`, `t:f:…` need `taskActions` (the generic `t:` still needs `tasks`). A role without it gets the normal refusal line and an audit `refused`, and the CLI is never called.
- The detail view shows the Done/Cancel buttons only to a role that has `taskActions` (and for open items).

## Callbacks (stateless, ≤ 64 bytes)
`t:<step>:<number>:<group>:<page>:<op>` with step `k` (ask: show the confirmation), `z` (confirm: write), `f` (force: write with `--force`), op `d` (done) or `c` (cancel). Longest: `t:z:999999999:in_progress:9999:d` = 32 bytes. No ids in text; the title in the confirmation is redacted then clipped.

## Flow
1. Detail (open item, role has the permission): a row **✅ Done** (`success` style) / **✖ Cancel item** (`danger`), `t:k:…`. Rich path: a `buttons` block at the end of the content; plain path: the same row at the bottom, above Refresh/Back.
2. `t:k` → re-read the item; if gone or no longer open: alert "This task is no longer open." and the detail is shown again; else the **confirmation** (text names the action and `#n <title>`) with **Confirm** (`t:z`) and **Back** (to the detail) in the content (rich) / bottom (plain), like the answer confirmation.
3. `t:z` → re-read the item again (never trust the first read), re-check it is open, then run the CLI: done `--note "Marked done from Telegram"`, cancel `--reason "Canceled from Telegram by the owner"`.
   - Success: toast, the message becomes `✅ Marked #n <title> as done.` / `🚫 Canceled #n <title>.` with **‹ Back** (re-reads the list group on tap). Audit `taskAction` done; one info log line.
   - Refused because open work is linked (CLI error text matches PR / worker / wait / linked): the message says so **plainly** ("#n has open work linked (an open PR, a live worker or an active wait), so it was not closed.") and offers **Done anyway** / **Cancel anyway** (`t:f`, `--force`; done adds `--reason "Marked done from Telegram by the owner with open work linked"`) and Back. The force tap is a separate, explicit tap after seeing that text; it also re-reads the item.
   - Any other CLI failure: the usual alert (redacted detail only for roles with error details in private chats) and the screen stays.
4. `t:f` has no confirmation of its own: the blocked screen is the confirmation.

## Rich and plain
Each new screen returns `text` + `keyboard` (plain: every action at the bottom) and `rich` (Confirm/Cancel in the content, no bottom keyboard except navigation), the same pattern as the answer confirmation. Button texts are plain, callbacks ≤ 64 bytes.

## i18n
New `tasks.detail` strings in English, Portuguese, Spanish, Chinese (the bridge's reply languages): button labels, confirmation, result, blocked, not-open alert. The CLI text (note/reason) stays English.

## Not verified / open questions
1. Exact wording of the CLI's refusal for linked open work (matched with a loose pattern; a missed match shows the generic failure alert, never closes anything).
2. No `--expected-version` for done/cancel: a change between the re-read and the write is not guarded.
3. Whether `done`/`cancel` need to run from the bot's chat context ("Run from a bot's chat" in `--help`); `show` and `list` already work from the bridge, these are assumed to as well.
4. Snooze: waits for an Orca CLI command (decided).
5. Callback-query shape for rich buttons and the rich-message questions of SPEC-rich-buttons.md still apply.

## Tests
`tasks-format.test.ts`: callback parse/format and byte limit, buttons only for open items and only with the flag, confirm/blocked/result views (rich + plain, redaction, clip). `roles.test.ts`: the permission (Full and Member yes, Stranger never, callback mapping). `worker.test.ts`: the flow end to end with a fake CLI (ask, confirm, force path, closed item, gone item, CLI failure, permission refusal, audit).
