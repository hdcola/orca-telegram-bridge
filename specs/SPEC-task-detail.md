# SPEC: /tasks level 3 — task detail (title, status, question, activity)

**Date:** 2026-12-15
**Status:** DESIGN ONLY, for owner review. Not implemented. Builds on SPEC-tasks.md (branch feat/tasks-command, head e84caa0, merged in hd-test).
**Owner decision (overrides the earlier plan):** a Member MAY see the item's `question` text and the comments in `events`, because Members interact with the bot and these are that interaction. Everything else stays hidden from Member.

## What it does
In the level 2 list (a category page), each task title becomes a button. Tapping it edits the same message into **level 3**, the detail of that task, with `‹ Back` returning to the same category page it came from. No new command, no new permission: `tasks` covers all three levels.

- **Level 3 (detail):** header `#<number> <title>`, status line, (Full only: done-means, wait/close note, links), the open `question` with its options, then the latest activity (events) as one line each, newest last, in a paged window.
- Buttons: `‹ older` / `newer ›` (only where there is more), `‹ Back` (to the category page the user came from).
- Same rules as /tasks: no cache, no server-side state, edit the same message (`editMessageText` with `replyMarkup`), "message is not modified" counts as success, permission `tasks` checked on every callback, bot name taken from the bridge (never from the callback).

## Level 2 change: how tasks become buttons
Today level 2 is text (`• #28 title`). Level 3 needs one button per task. Telegram allows ~100 buttons per message and 64 bytes of callback data; a 10-item page = 10 title buttons (one per row, label `#<n> <title clipped to ~40 chars>`, redacted) + the `‹ ›` row + Back. The text body above the keyboard keeps the page line (`page 2/3`) and, for Full access, the Needs-you `question` snippet as today. Title lines in the text are dropped (the button is the line) to avoid duplication and to stay well under 4096 chars. A button label never carries more than the redacted, clipped title.

## Data (verified against real `orca bot item show <n> --json`)
Sampled items #14–#23, #27, #28 of bot `orca插件助手` (12 items, 130+ events). Result shape: `{ item, events }`. `--after <eventId>` returns the same shape with only the events after that id (checked: `show 27 --after e312` returned `e313`, `e314`); the item is always returned whole.

### Item fields (what exists, and what we do with it)
| Field | Seen | Member | Full |
|---|---|---|---|
| `number`, `title`, `status` | always | shown | shown |
| `question` `{eventId, text, gist, decisions:[{question, replies:[{label, recommended}]}]}` | on needs_you; null otherwise | shown: `gist`/`text` clipped + decisions' prompts and option labels | same |
| `doneMeans` | string | hidden | shown (clipped) |
| `wait`, `closeNote` | null in every sample (shape not seen) | hidden | shown if it is a string; if it is an object only a string `text`/`note` field is read, else skipped |
| `links[]` `{kind, ref, title, state, agent, pr, report…}` | `dispatch` links, `state` `working`/`completed` | hidden | `title` (clipped, redacted) + `state` + `agent` only, max 5 |
| `links[].report.body`/`subject`, `reason`, `host`, `latest`, `pr` | long worker reports | **never, for anyone** | **never** |
| `description` | null in all samples | hidden | hidden (not listed → never read) |
| `uid`, `owner`, `assignee`, `chat`, `madeBy`, `version`, `lastEventId`, `othersLastEventId`, timestamps, `snoozedUntil` | present | never | never (timestamps of events are used, see below) |

The whitelist is the contract: the parser constructs a fresh `TaskDetail` from named fields only. It never copies the CLI object and never "removes bad fields from the full object", so a field added by a future Orca cannot leak. Unknown shapes (wrong types) yield the field's empty value, not an error.

### Event kinds seen
| `kind` | `data` shape (seen) | Shown? | Rendered line |
|---|---|---|---|
| `made` | `{title, status, doneMeans, description?}` | yes (first event only) | `🆕 created` |
| `linked` | `{links: ["dispatch:ctx_…"]}` | Full only | `🔗 worker started` (no ref, no id) |
| `status` | `{from, to, cause?, note?, actsFor?}` (`cause` seen: `answer`; `note` seen on →waiting; `actsFor` seen `[{kind:"owner"}]` on →done) | yes | `🔄 in progress → waiting`; Full also gets the `note`, clipped |
| `commented` | `{text}` from bot; from owner `{text, requestId, answers:<eventId>}` | yes (the point of the owner decision) | `💬 bot: <text>` / `💬 owner: <text>` / `💬 you: …` |
| `commented` with `ask` | `{text, ask:{context, questions:[{prompt, options:[{label}], recommended}]}}` | yes | the `text` already contains the rendered question and options; show `text` only, never read `ask` (avoids showing it twice) |
| `edited` | `{fields:{title|doneMeans|…:{from,to}}}` | yes, title only; Full also doneMeans | `✏️ title changed` (no from/to text for Member; Full: `✏️ title → <new>`) |
| any other / future kind | any | **skipped** | – (counted in "+n other events") |

Status is normalized as in SPEC-tasks (`needs_you` → `🔴 Needs you` and so on). Event kinds are matched on an allowed list; unknown kinds are never rendered.

### Actor, without ids
`actor.kind` = `bot` → `bot`; `owner` → `owner`; anything else → `someone`. `botId`, `chatId`, `device` are never read. **"you"** is NOT derivable: events carry no Telegram identity (the owner's `device` is an Orca device id, not a Telegram user). The mapping is therefore `bot` / `owner` only; the "you" label is dropped unless the owner wants "owner" shown as "you" for Full access in private chat (open question 3).

### Time
`at` is epoch ms. Rendered `MM-DD HH:mm` in the bridge machine's local time (`YYYY-MM-DD` only if older than the current year). No relative times (message text would go stale).

## Layout and limits
Order, top to bottom:
1. `#28 <title>` (bold via HTML if the existing formatter allows it, else plain) and `🟡 In progress`.
2. Full only: `🎯 <doneMeans>` (≤200 chars), `⏳ <wait>` / `📝 <closeNote>` (≤200), `🔗 <title> — <state>` up to 5 (title ≤60).
3. Open question (Needs you only): `❓ <question text>` (≤600 chars) and `   • option` lines (≤6 options, ≤40 chars each), `⭐` on `recommended`. **Plain "answer it in Orca" hint** (the bridge does not answer; see Non-goals).
4. `Activity (event 5–14 of 36)` then events, **oldest of the window first, newest last**.

Budget (Telegram text limit 4096 chars, counted in UTF-16 code units; stay under **3800** for safety):
- Each event line: `<time> <icon> <actor>: <text>`, text clipped to **300 chars** (Member and Full), newlines collapsed to one space (so a comment cannot fake structure).
- Window size: up to **10 events**. The renderer adds events newest-first until 3800 chars total would be exceeded, then drops the rest; the paging anchors use the events actually shown, so no event is silently unreachable (older navigation continues exactly where the window stopped).
- If the header sections alone exceed 3800 (extreme question text), the question is clipped harder (to 300) and then Full's extras are dropped, in that order. A final hard clip (`…`) at 4000 chars guarantees the edit never fails with "message is too long".
- Redaction before clipping and again after (so a secret cannot be split by the clip): `this.redact` (tokens, paths) applied to titles, question, comments, notes. See Risks.

## Stateless callbacks
`callback_data` ≤ 64 bytes, ASCII. Group codes are the existing ones (`needs_you`, `in_progress`, `waiting`, `planned`, `closed`, `other`); worst case `in_progress` is 11 chars.
- `t:i:<number>:<group>:<page>` — open detail (latest events). Level 2 → 3, and the "newest" target. Worst case `t:i:999999:in_progress:99` = 25 bytes.
- `t:e:<number>:<group>:<page>:<eventId>` — detail whose **newest shown event is `<eventId>`** (an older window). `t:e:999999:in_progress:99:e999999` = 33 bytes.
- Back = existing `t:s:<group>:<page>` (level 2). Nothing new.
- `‹ older` = `t:e:…:<id of the event just before the oldest one shown>`. `newer ›` = `t:e:…:<id of the newest event of the next window>`, or `t:i:…` when that window is the latest one.
- Every tap re-runs `orca bot item show <number> --json` (whole item + all events, ~11 KB for 36 events), finds the anchor by id in the returned list, slices the window. An anchor that is not found falls back to the latest window. Events are immutable and appended, so paging by id is stable (unlike pages by index in level 2, which can shift).
- `--after <eventId>` is **not used**: older windows need the full list, and the full response is small. It could later serve a "refresh" optimisation (open question 5).
- `<number>` is validated as digits (≤9) and passed as a single argv element (no shell, as for existing CLI calls). Never a free-form string in the callback.
- `permissionForCallback('t:i:…' | 't:e:…')` = `tasks`, checked before any CLI call (already true for every `t:` prefix; a test pins it).
- A task that no longer exists, or exists for another bot (the CLI shows by number; the response `item.owner.botId` is compared with the bridge's bot id, mismatch → treated as not found): the message becomes "That task is not available anymore." with `‹ Back`.

### Cross-bot safety
`orca bot item show <number>` is not scoped to the bridge's bot by itself. The bridge must reject an item whose `owner.botId` differs from its own Orca bot (compare in the parser, the only place `owner.botId` is read; it is **not** displayed). Without this check a tapped/forged `t:i:<other number>` would expose another bot's tasks. Callback data can be forged by anyone who can send Telegram callbacks, but only reaches the bridge for messages the bot sent, to chats that have `tasks`.

## Who sees what (summary)
- **Member** (any role with `tasks` that is not the built-in Full): number, title, status, open question text + decision prompts and option labels, event lines for `made`, `status` (from → to only), `commented` (bot and owner comments and answers), `edited` (title changed, no values).
- **Full access** (built-in role, as in SPEC-tasks): the above plus `doneMeans`, `wait`, `closeNote`, worker/PR link titles + states, `status` notes, `linked` events, `edited` before/after values.
- **Nobody:** `uid`, owner/assignee ids, `chat`, `madeBy`, ids in `actor`, `requestId`, `answers`, `links[].report.*`, `links[].ref/latest/host/reason/pr` fields, `description`, anything not in the table.
- **Stranger:** never has `tasks`.

## Errors and empty states
Same as SPEC-tasks: CLI failure → `appendLog('warn','orca-cli',…)`, `emitState()`; role with `errorDetails` in a private chat gets the redacted, truncated detail, everyone else (and anyone in a group) one plain line; on a button tap it is shown as an alert and the screen stays. Not found / other bot's item: message above. Invalid or oversize JSON (parse failure): same as CLI failure. No events (impossible in practice, `made` always exists): show the header and "No activity yet.". "message is not modified" = success.

## i18n and README
New keys in `src/i18n.ts` (en, pt-BR, es, zh-CN): `tasksDetailActivity` (`Activity`, with range `{from}–{to} of {total}`), `tasksOlder`, `tasksNewer`, `tasksTaskGone`, `tasksQuestionHint` (answer it in Orca), `tasksMoreEvents` (`+{n} other events`), `tasksActorBot`, `tasksActorOwner`, `tasksDoneMeans`, `tasksWait`, `tasksCloseNote`, status-change line template, `created`, `title changed`, `worker started`. No panel key is needed (no new permission). The four READMEs: extend the `/tasks` line and the permission note: "tap a task to see its detail; Members also see the task's question and comments". Keep `npm run doc-check` green.

## Files
`src/orca-bridge.ts` (`showBotItem(number)`, whitelist parser `parseTaskDetail`, owner check), `src/tasks-format.ts` (detail text, window/anchor logic, buttons, callbacks `t:i`/`t:e`, level 2 now with title buttons), `src/worker.ts` (callback routing; no new command), `src/i18n.ts`, `src/telegram-api.ts` (unchanged: `replyMarkup` exists), 4 READMEs, this spec's status line.

## Tests (planned, pure where possible)
1. Parser: only whitelisted fields survive (fixture with extra `uid`, `owner`, `madeBy`, `links[].report.body`, unknown `kind`, unknown top-level field → none appears in the output object, `JSON.stringify` of the result contains no id strings); wrong types tolerated.
2. Cross-bot: `owner.botId` mismatch → not available.
3. Render per role: Member vs Full (table above, field by field); `doneMeans`, link titles, notes absent for Member.
4. Event kinds: each seen kind renders as specified; unknown kind skipped and counted; `ask` comments render `text` only; actor mapping with no ids.
5. Limits: a 20 000-char comment, 40 events, a question with 30 options → output ≤ 4096 and ≤ 3800 in the normal path; newlines collapsed; redaction applied to titles/comments/question and a secret straddling the clip boundary is still masked.
6. Window/anchor: latest window, older/newer anchors are inverse of each other, missing anchor falls back to latest, 1 event, exactly one window (no buttons), `t:i` used when the next window is the latest.
7. Callbacks: parse/serialize round-trip, max byte length ≤ 64 for worst-case numbers/groups/ids, garbage rejected.
8. Worker: `tasks` permission checked before any CLI call on `t:i` and `t:e`; role without it is refused; CLI error paths (Member plain line, group plain line, `errorDetails` private detail); "not modified" is success; Back returns the same group/page.
9. Level 2: 10 titled buttons + `‹ ›` + Back, callbacks ≤ 64 bytes, labels clipped and redacted.
10. `npm run typecheck`, full suite, `doc-check`.

## Risks
- **Group exposure.** Comments and questions are the most sensitive text so far (they can hold decisions, paths, internal names). In a group, everyone sees the message. A Member role assigned to a group id now exposes comments to the whole group; SPEC-tasks already allowed titles. Mitigations: the owner can uncheck `/tasks`; open question 1 proposes hiding the comment/question block in group chats (detail shows title + status only) or a separate `tasks` split.
- **Secrets in comments.** Bots paste logs, tokens, URLs with keys. Redaction uses the bridge's masker (known token shapes and paths); it is best-effort, not a guarantee. Clip after redact, and redact again after clipping. Hidden `ask`/`links.report` bodies are not read, shrinking the surface.
- **Long comments / Telegram limit.** Mitigated by per-line 300-char clip, 10-event window, 3800 budget and a final hard clip; paging never loses events.
- **Event formatting injection.** A comment cannot add lines/markup: newlines collapsed, and if HTML parse mode is used every dynamic piece is escaped (use plain text if the existing /tasks messages are plain).
- **Forged callbacks / other bots' items.** Owner check on `owner.botId`, numeric validation, permission check first.
- **Cost.** One `orca bot item show` per tap; item with hundreds of events (~300 B each) stays well below 100 KB; the CLI call keeps the existing timeout.
- **Stale buttons.** A button on an old message after the item changed: the id anchor stays valid; the item may be gone → "not available" message.
- **Level 2 rewrite.** Moving titles into buttons changes the visible level 2 and its tests; not secret-related but a regression risk.

## Non-goals
Answering a question or commenting from Telegram (read-only, like /tasks); changing status; links to Orca; showing worker reports; a cache; any bridge-side state; a "refresh" button (tapping the same button or Back/open again re-fetches).

## Open questions for the owner
1. **Groups:** in a group chat, show only title + status (no question, no comments), even for Members? Or keep the same as private? (Recommended: hide question and comments in groups unless the role is Full.)
2. **Member and `status` notes / `edited`:** OK that Member sees status changes (`in progress → waiting`) but not the `note` text (Full only)? And title-change lines without values?
3. **"you":** events carry no Telegram identity, so "owner" cannot be mapped to the person tapping. Use `owner` everywhere, or show "you" for Full access in a private chat?
4. **Level 2 as buttons:** one button per task replaces the text lines of level 2 (10 per page). Confirm, or keep text lines and add a second row of numbered buttons `1..10`.
5. **Window size:** 10 events and 300 chars per line OK? Show newest last (chat style, proposed) or newest first? Add `--after` incremental fetch or a Refresh button?
6. **Full-only extras:** is `doneMeans` + link titles/states + notes the right list? Should Full also see the first line of a worker's `report.subject` (title-like, short) or is it never?
7. **Question text:** show the whole `text` (it already contains the options rendered as text) or only `gist` + options from `decisions`? (Proposed: `text` clipped, plus no duplicate options when `decisions` is present.)
8. **Other kinds:** future kinds (e.g. snooze, link removal) are skipped silently and counted as "+n other events". Acceptable?
