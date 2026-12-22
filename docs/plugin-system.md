# Plugin system — contract (WS8, design only)

Status: **design contract, not implemented.** Branch `muse/remediation-1222`.
No plugin ships enabled by default. This document is the contract that the
implementation in `remediation-plan.md` WS8 must follow; where it and the plan
disagree, the plan's WS8 section and the decided R1 (2026-12-22 22:57 JST)
win, and the disagreement is listed in §11 instead of being silently
resolved.

Sources: `remediation-plan.md` (WS8, R1, B5), `understanding-mod-sprite3.md`
§2–§3, `docs/mod-runtime.md`, `docs/original-mod-contract.md`,
`AGENTS.md`.

## 1. What a Plugin is

A Plugin is additional JavaScript code whose **target is Ne:Laser itself**.
Through the API it can interfere with almost anything in Ne:Laser: add a
button to any screen, add a custom screen, or override a screen's drawing
and change it. Nyaitter account and cloud-related access is strictly
limited (see §4 and §6).

### 1.1 The movement model (decided R1, corrected 2026-12-22 22:57 JST)

- **TARGET**: Ne:Laser itself. A Plugin can interfere with almost
  everything in the app.
- **EXECUTION**: direct execution inside the box (the Sandbox), with **no
  conversion**, fairly freely.

### 1.2 Mod vs Plugin — similar in one way, totally different in another

Both run inside a box. That is the similarity. Everything else differs:

| | Mod (WS5) | Plugin (WS8, this document) |
|---|---|---|
| Target | Only inside the Map box. A Mod can interfere with the Map, nothing outside it. | Ne:Laser itself. Can interfere with almost anything in the app. |
| How it executes | Converted, then executed inside the box: Scratch code / TS code → JS → executed inside the Map box. | Direct execution inside the box, with **no conversion**. |
| Languages | Sprite3, TSMod written with only Scratch-reproducible APIs (converted to run on the Sprite3 Runner; at export time, Sprite3-ified for Sb3 compatibility — the two faces of a TSMod, WS5). | JavaScript, event-based, written directly. |
| Entry points | Green flag / broadcasts (`MOD`, `how2play`, `stopPlayer`), per-tick feed. | Events (§3): `onPhase`, `onTick`, `onInput`, `onJudgment`, `onSongStart`/`onSongEnd`, `onDraw`. |
| State access | Variable API only (decided B5). Score mutation is never exposed through a general host binding. | The Plugin API (§4), permission-gated per call. Score and the Rust clock are never touched directly — only through the play API. |

Do not confuse the two anywhere: not in code, not in UI copy, not in
error messages. A Plugin is **not** a Mod with a wider scope, and a Mod is
**not** a Plugin restricted to a chart. The conversion step is the dividing
line: a Mod is converted and then executed inside the Map box; a Plugin
executes directly inside the box without conversion.

The earlier wording "Plugin runs deep inside the whole app" is corrected
and must not be used: the **target** is the whole app, the **execution**
is direct execution inside the box.

## 2. Execution model

- **Event-based JavaScript in a sandbox.** A plugin never runs arbitrary
  host code. It only receives events (§3) and calls the API (§4). It has
  no access to the host's objects, the DOM, the network, storage, timers,
  or the Rust/WASM exports — except through the API surface listed here,
  and only where the permission for that call is granted.
- **One sandbox per plugin.** Plugins do not share state with each other
  or with Mods. A plugin's module-scope state is its own; it is created
  at enable time and discarded at disable time.
- **No `eval`, no `new Function`, no dynamic import** — anywhere, in the
  plugin or in the host code that runs it. This is the same rule as the
  Mod sandbox (§7).
- **Failure is contained.** A plugin that throws, exceeds a budget, or
  violates a permission is stopped (or that single call is rejected) and
  the failure is surfaced to the user; it never freezes the page and
  never takes play down with it. See §5.

## 3. Events (plugin entry points)

The host delivers events; the plugin registers handlers. No handler is
required; a plugin registers only the events it needs.

| Event | When it fires | Payload (read-only unless noted) |
|---|---|---|
| `onPhase` | The app phase changes | `title` / `songs` / `difficulty` / `playing` / `paused` / `ended` / `editor` / `settings`, plus the previous phase |
| `onTick` | Every frame | Frame number, chart ms (the same ms the Rust chart clock uses — never the wall clock) |
| `onInput` | Lane keys / pointer input | Lane keys and pointer state, read-only, unless `input.inject` is granted (which only allows *injecting* synthetic input, never rewriting host input state) |
| `onJudgment` | A judgment happens | `JUST` / `FAR` / `MISS` events, read-only |
| `onSongStart` / `onSongEnd` | A song starts / ends | Song identity, chart identity |
| `onDraw` | Pre/post draw hooks, per screen | Screen identity, pre/post stage, draw state (see `draw.read` / `draw.override`) |

Rules:

- Event payloads are frozen snapshots / copies, never live host objects.
  A plugin cannot mutate host state by mutating an event payload.
- `onDraw` pre/post hooks run per screen, in layer order (§4,
  `draw.override`). A draw hook that exceeds its budget is skipped for
  that frame, not retried inside the frame.
- `onTick` handlers run inside the per-tick step budget (§5). A plugin
  that needs work across frames must keep its own state and yield; the
  host does not run a plugin's long task to completion inside one frame.
- A plugin never calls host functions directly. If a capability is not in
  §4, it does not exist for plugins.

## 4. Permission table

All permissions default to **DENY**. A plugin gets only what it
explicitly declares in its manifest and the user approves at install /
enable time. Declaring a permission does not grant it; approval does.
Revoking a permission at any time takes effect on the next API call —
permissions are checked on every call, not just at load (§5).

| Permission | What it allows | Default |
|---|---|---|
| `ui.addButton` | Add a button to a named screen / toolbar | deny |
| `ui.customScreen` | Register a custom screen (own phase + draw + input) | deny |
| `draw.override` | Override / replace a screen's drawing (with layer-order rules, §4.1) | deny |
| `draw.read` | Read draw state (palette, camera, layout) | deny |
| `play.read` | Read chart / judgment / score / progress state | deny |
| `play.control` | Start / pause / retry / exit play, seek — **never touch the Rust clock or score directly; only through the play API** | deny |
| `input.read` | Read lane keys / pointer state | deny |
| `input.inject` | Inject synthetic input. Guarded: **never during a ranked / submitted run** | deny |
| `audio.read` | Read music / SFX levels and timing | deny |
| `settings.read` | Read Ne:Laser settings (scoped keys only, §4.2) | deny |
| `settings.write` | Change Ne:Laser settings (scoped keys only, §4.2) | deny |
| `editor.read` | Read the open chart in the editor (through `editor-model`) | deny |
| `editor.write` | Edit the open chart in the editor (through `editor-model`, with undo — every write is an undoable edit) | deny |
| `storage.local` | Plugin-scoped local storage only (never the app's stores) | deny |
| `network` | No network at all from a plugin | **DENY, not grantable** |
| `nyaitter.account` | Any Nyaitter account access (identity, tokens, friends, DMs) | DENY by default; only via an explicit, separate user approval per plugin, brokered by the host (§6) |
| `cloud.*` | Any cloud record / ranking / sync access | DENY by default; same separate-approval + broker rule as account. A plugin must never submit scores or touch cloud records on its own. |

### 4.1 Draw override — layer-order rules

- The host draws first; a `draw.override` plugin draws after, in
  registration order, unless it explicitly replaces a layer.
- A plugin may replace a screen's drawing only for the screens it
  declares, and only in the layers it declares. It cannot silently
  replace another plugin's layer or the host's judgment / timing display
  during play.
- Draw output is bounded rows / draw calls (§5). A draw hook that
  exceeds its row budget is cut off for that frame; the host's own
  drawing is unaffected.
- Draw overrides never change game state. Drawing is visual only: no
  input, no score, no clock, no chart mutation from a draw hook.

### 4.2 Settings — scoped keys only

`settings.read` / `settings.write` apply to a declared allow-list of
setting keys (for example display and audio preferences), never to
account credentials, tokens, linked-account state, or cloud sync
settings. A key outside the scope is rejected the same way an ungranted
permission is: the call fails, nothing is read or written.

### 4.3 Permissions that do not exist

- There is no permission that grants direct access to the Rust clock,
  the score, the WASM memory, the DOM, the network, the app's storage,
  credentials, tokens, or sessions. `network` is DENY and not grantable,
  full stop.
- `nyaitter.account` and `cloud.*` never grant direct access even when
  approved: they grant brokered calls only (§6). No credential, token,
  or session ever reaches plugin code.

## 5. Enforcement rules

- **Checked on every API call, not just at load.** The permission gate
  sits in front of every API function. A permission granted at install
  and revoked later stops working on the next call. A permission never
  declared is never granted by any other route.
- **Unknown API names are rejected.** Calling an API name that is not in
  §4 fails with a named error; there is no fallback, no dynamic lookup,
  and no way to reach a host function by guessing its name.
- **No escalation.** A plugin cannot grant itself a permission, read
  another plugin's storage, or reach the host through an event payload,
  a return value, or an error object. Return values from the API are
  frozen copies / plain data, never live host objects.
- **Budgets cap a runaway plugin without freezing the page.** Starting
  values are the Mod sandbox's (`MOD_SANDBOX_LIMITS` in
  `web/mod-scratch-runtime.mjs` — see §7); the Plugin implementation
  confirms or adjusts them and records the final numbers in tests:
  - steps per tick, total steps over the plugin's lifetime;
  - draw rows per frame;
  - storage size for `storage.local`;
  - (per-call) argument sizes — a single call cannot smuggle an
    unbounded list or string past the gate.
  - When a budget is exceeded, the plugin is stopped (total-step cap)
    or its remaining work is deferred to the next tick (per-tick cap),
    exactly as the Mod sandbox does: the page keeps running.
- **`input.inject` guard.** Synthetic input is refused outright during
  a ranked / submitted run. The guard is checked by the host at call
  time against the run's actual ranked state, not against a flag the
  plugin can set.
- **Ranked-run integrity.** Nothing in this contract lets a plugin
  change a score, a judgment, or a replay that is submitted or
  submittable. `play.control` goes through the same play API the UI
  uses; it cannot write a score value, and it cannot run during a
  ranked/submitted run in any way that would alter the run's outcome
  beyond what the player could do through the UI (pause / retry / exit).

## 6. Account and cloud — brokered, separately approved, last

- `nyaitter.account` and `cloud.*` are **DENY by default** and are never
  part of the ordinary install approval. Each is approved **separately,
  per plugin**, at enable time, and the approval screen shows exactly
  what the plugin wants and why.
- **Brokered calls.** The host performs the account / cloud operation;
  the plugin only receives the result. The plugin's code never sees a
  credential, token, or session, and never calls the account / cloud
  APIs directly. A plugin must never submit scores or touch cloud
  records on its own — any such operation goes through the broker, and
  the broker refuses score submission from plugins outright (score
  submission is a host decision, not a plugin capability).
- A plugin that asks for `nyaitter.account` or `cloud.*` must show
  exactly what it wants and why at enable time. If the user declines,
  the plugin still installs and runs with those permissions denied; the
  plugin must handle the denial (its account/cloud calls fail with a
  named permission error) rather than failing to load.
- This is implemented **LAST** (step (6) in §8), only after the rest is
  verified, with the separate-approval flow built as part of it — not
  bolted on afterwards.

## 7. Sandbox reuse — what is reused, what is new

Design consistency with the Mod sandbox is a requirement: do not build a
second, incompatible sandbox. The Plugin sandbox is built on the same
permission / budget infrastructure, in separate files where possible,
and is coordinated with WS5 (which extends the same sandbox for Mods)
so the two do not diverge.

### 7.1 Reused as-is (existing P2 Mod sandbox infrastructure)

| Module | What the Plugin sandbox reuses from it |
|---|---|
| `web/mod-ts.mjs` | The hand-written parser pattern: source is parsed to an AST by hand-written code, never by `eval` / `new Function` / dynamic import. (See the open point in §7.3 — the Plugin parser is a JS parser, not this TS-subset parser.) |
| `web/mod-interpreter.mjs` | The bounded interpreter pattern: step counting, loop-iteration caps, call-depth caps, frozen-copy return values. |
| `web/mod-errors.mjs` | The named error taxonomy: `ModSyntaxError` / `ModUnsupportedError` / `ModSecurityError` / `ModSandboxError` / `ModBudgetError` (plugin errors use the same shapes, with plugin names). |
| `web/mod-scratch-runtime.mjs` | The permission model (`permissions = []` default-deny, unknown permission names rejected at creation) and the budget constants `MOD_SANDBOX_LIMITS` (`stepsPerTick` 5,000, `maxTotalSteps` 2,000,000, `maxThreads` 64, `maxClones` 32, `maxListLength` 4,000, `maxStringLength` 20,000, `maxCallDepth` 32, `maxBlocks` 4,000, `maxDrawRows` 512, `maxWaitMs` 3,600,000, `maxLoopIterations` 2,000, `maxObjectKeys` 256) as the starting values for §5. |
| `web/mod-api.mjs` | The dedicated-API runtime pattern: a declared API surface, per-call permission checks (`granted` set checked at call time), allow-listed audio, frozen host-state copies (`host.beat` / `host.camera` / `host.keys`). |
| `web/mod-runtime.mjs` | The facade pattern (`createModSandbox(language, …)` dispatching by language) — the Plugin loader is a sibling facade, not a second copy of the dispatch logic. |
| `web/mod-host-state.mjs` | The frozen-snapshot pattern for host state (`CHART.haku` from the Rust chart clock, `3D.camera` 6 axes + neutral lens, `PLAYER.keys.config`) — plugin `play.read` / `draw.read` / `input.read` return frozen snapshots built the same way, never live host objects. |
| `web/mod-renderer.mjs` / `web/play-mod-layer.mjs` | The validated-draw-rows pattern: draw commands are validated, clipped, and layer-ordered before they reach the canvas; `draw.override` rows go through the same validation. |

### 7.2 New for Plugins (separate files where possible)

- **Plugin loader + manifest**: reads a plugin's declared permissions
  and event registrations, rejects unknown permission / event / API
  names at load time, and refuses to load a plugin whose manifest asks
  for `network` (not grantable) or for account/cloud without going
  through the separate-approval flow (§6).
- **Plugin event bus**: delivers §3 events to enabled plugins, in
  registration order, inside the per-tick budget; isolates a throwing
  plugin so one plugin's error does not stop the others or the host.
- **Plugin API surface**: the §4 functions, each fronted by the
  per-call permission gate. UI APIs (`ui.addButton`,
  `ui.customScreen`), draw hooks, play / input / audio / settings /
  editor APIs, plugin-scoped storage, and (last) the account/cloud
  broker.
- **Approval UI**: install / enable screens showing the declared
  permissions and, separately, any account/cloud request with its
  stated reason; revocation UI. No modals except browser-required UI
  (standing rule); the approval flow is a screen, not a dialog.
- **Plugin-scoped storage**: a per-plugin key-value store, namespaced by
  plugin id, size-capped (§5), never the app's stores.

### 7.3 Open point — flagged, not silently resolved

The Mod sandbox parses a **TypeScript subset** (`web/mod-ts.mjs`):
`class`, `try`/`catch`, `switch`, `async`/`await`, `??`, `?.`, spread,
and other constructs are `ModUnsupportedError`. A Plugin, by the decided
R1, executes **JavaScript directly, with no conversion, fairly freely**.
Those two do not line up as-is: routing plugin JS through the TS-subset
parser would silently restrict plugins to the TS subset, which
contradicts "direct execution … fairly freely"; building a full JS
parser/interpreter is new work that must be scoped in step (2).

This contract does **not** decide which way it goes. Step (2) must
decide explicitly, and record the decision, before building the Plugin
sandbox core:

- (a) plugins are written in the same TS subset the Mod sandbox already
  parses (narrower than "fairly freely" — needs the user's word, since
  it narrows the decided R1), or
- (b) a JS parser + bounded interpreter is built for plugins, reusing
  `mod-interpreter.mjs`'s budget machinery but with its own grammar
  (new work; the parser must still ban exactly the §7.1 list —
  `eval` / `Function` / `globalThis` / `window` / `document` / `fetch`
  / `XMLHttpRequest` / `WebSocket` / `require` / `process` /
  `Promise` / `Proxy` / `Reflect` / `Symbol` / `constructor` /
  `prototype` / `__proto__` / storage / `navigator` / `location` /
  `Worker` / `Audio` / `Image` / `Blob` / `File` / `URL` / `crypto` /
  `Date` / `JSON` / `Object` / `Array` / `String` / `Number` /
  `console` / `arguments` / timers — and dynamic `import()`).

Whichever is chosen, the banned-identifier list and the budget
machinery stay identical to the Mod sandbox. The choice is recorded in
the step-(2) implementation note, not assumed here.

## 8. Implementation order

From the plan (WS8), in this order:

1. **This contract** — `docs/plugin-system.md` (this file) + the
   permission table in the plan.
2. **Sandbox core + event bus + permission enforcement** — reusing the
   §7.1 infrastructure. Includes resolving the §7.3 open point.
3. **UI APIs** — `ui.addButton`, `ui.customScreen`.
4. **Draw override hooks** — `draw.override` / `draw.read`, layer-order
   rules (§4.1).
5. **Play / input / audio / settings / editor APIs** — `play.read` /
   `play.control`, `input.read` / `input.inject` (with the ranked-run
   guard), `audio.read`, `settings.read` / `settings.write` (scoped
   keys), `editor.read` / `editor.write` (through `editor-model`, with
   undo), `storage.local`.
6. **Account / cloud broker LAST** — with the separate-approval flow
   (§6), only after the rest is verified.

### Dependencies on WS5 (Mod / Sprite3 wiring)

WS5 has **not** landed at the time this contract is written (branch
HEAD `15b61ce` carries WS0/WS1/WS2; WS5 runs in parallel). The Plugin
work therefore depends on the **existing P2 sandbox infrastructure**
(§7.1, already in the tree) as its base — not on WS5 landing first —
and must coordinate with WS5 so the two do not diverge:

| Step | Depends on WS5? | Notes |
|---|---|---|
| (1) contract (this file) | No | Design only. |
| (2) sandbox core + event bus + permission enforcement | **Shared, coordinate** | Builds on the P2 infra (§7.1). If WS5 changes the shared permission / budget modules first, step (2) rebases onto WS5's version; it must not fork them. The §7.3 parser decision is a Plugin step-(2) decision, not a WS5 one. |
| (3) UI APIs | No — parallel-safe | Can run in parallel with WS3/WS7 if it touches different files. `ui.addButton` / `ui.customScreen` are new files; they must not re-implement screens as HTML dialogs (standing rule: Canvas, no modals except browser-required UI). |
| (4) draw override hooks | **Yes — after WS2/WS5 land** | Draw hooks touch the same draw path WS2 (transitions) and WS5 (Mod draw rows / `mod-renderer` type 2/3 work) are changing. Build after they land, to avoid conflicting with the transition and Mod wiring. |
| (5) play/input/audio/settings/editor APIs | **Partly — after WS5 lands for the play feed** | `play.read` / `input.read` need the same per-tick host feed WS5 wires for Mods (real chart ms, lane keys, mouse). Reuse that feed; do not build a second one. `editor.*` goes through `editor-model` (WS3's area) — coordinate with WS3 so editor writes stay undoable. |
| (6) account/cloud broker | **Yes — last, after (2)–(5) verified** | Also depends on the account-link surface in `docs/nyaitter-account-link.md` and `AGENTS.md` (account linking is a separate feature; plugins never touch its credentials). |

No step in this order changes Mod behaviour, Mod permissions, or the
Mod enablement gate (Mods stay off until the tutorial gate in
`docs/original-mod-contract.md` passes). Plugin work and Mod work share
infrastructure; they do not share scope.

## 9. Sample plugin (test fixture only, never enabled by default)

A single test-fixture plugin, used by the unit and browser tests in §10
and for nothing else. It is **not** shipped enabled, not listed as an
available plugin in the UI, and not loadable except by the tests.

```js
// sample-plugin.fixture.js — TEST FIXTURE ONLY. Never enabled by default.
// Manifest: permissions ["ui.addButton", "ui.customScreen", "draw.override"]
//   Declares no account / cloud permissions.

export const manifest = {
  id: "sample-plugin",
  name: "Sample Plugin",
  permissions: ["ui.addButton", "ui.customScreen", "draw.override"],
  events: ["onPhase", "onDraw"],
};

// Adds one button to the title screen. The button opens the custom screen.
export function onPhase({ phase }) {
  if (phase !== "title") return;
  api.ui.addButton({
    screen: "title",
    id: "sample-open",
    label: "Sample",
    onPress: () => api.ui.openScreen("sample"),
  });
}

// Registers a custom screen with its own draw + input.
api.ui.customScreen({
  id: "sample",
  draw(ctx) { /* draws the fixture's own content */ },
  onInput(input) { /* closes on back */ },
});

// Draw override: draws a marker on the title screen, after the host's
// own drawing, in its own layer. Replaces nothing.
export function onDraw({ screen, stage }) {
  if (screen !== "title" || stage !== "post") return;
  api.draw.rect({ x: 8, y: 8, w: 24, h: 24, color: "#88ddff" });
}
```

Approval-flow behaviour the tests must show for this fixture:

- Installing it shows exactly its three declared permissions and
  nothing else; approving installs it with only those three granted.
- With `draw.override` revoked after install, the `onDraw` marker
  disappears and the `api.draw.rect` call fails with a named
  permission error; the button and the custom screen keep working.
- With all permissions revoked, the plugin loads but does nothing: no
  button appears, no screen registers, no draw call succeeds.
- A variant of the fixture that additionally declares
  `nyaitter.account` must show the separate account-approval screen
  with its stated reason, and must run fully (button + screen + draw)
  when that separate approval is declined — with its account calls
  failing as permission errors.

## 10. Tests (from the plan)

- **Permission gate (unit):** every API denied by default; granted only
  when declared + approved; account/cloud never reachable without the
  separate approval; `network` never grantable; unknown API names
  rejected; revocation takes effect on the next call.
- **Budgets (unit):** an infinite loop cannot freeze the page
  (per-tick deferral + total-step cap); a huge draw list is cut off at
  the row budget; oversized storage writes are rejected.
- **Sample plugin (browser):** button + custom screen + draw override
  (§9), and the approval flow (§9), in a real browser fixture.
- **No plugin ships enabled by default** — asserted by a test that the
  default enabled set is empty, including the sample fixture.
- Verification per workstream (repo `AGENTS.md`): `cargo test --locked`,
  `sh build.sh`, `node tools/package.mjs`,
  `node --test tools/*.test.mjs` (relevant subset first, then full
  regression), browser fixtures where available, `git diff --check`.
  A fix is not done until its test evidence exists. Never claim a test
  passed that was not run.

## 11. Cross-checks performed and what remains unverified

Cross-checked while writing this document (2026-12-23):

- Re-read the plan's WS8 section (both copies), the R1 decision
  (22:55 JST, corrected 22:57 JST), and decided B5. The permission
  table in §4 reproduces the plan's table exactly, including
  `network` as DENY-not-grantable and the brokered account/cloud rule.
  The Mod/Plugin table in §1.2 follows the corrected R1 wording
  (target vs execution), not the superseded "runs deep inside the whole
  app" wording.
- Re-read `understanding-mod-sprite3.md` §2–§3 and
  `docs/mod-runtime.md`: the reused modules, permission defaults
  (`permissions = []`), budget constants, banned-identifier list, and
  the "no `eval` / `new Function` / dynamic import" rule in §7.1 are
  taken from those documents and from the code they describe
  (`web/mod-scratch-runtime.mjs` `MOD_SANDBOX_LIMITS`,
  `web/mod-api.mjs` per-call permission checks,
  `web/mod-runtime.mjs` facade, `web/mod-host-state.mjs` frozen
  snapshots). Verified in this checkout that those modules exist and
  that WS5 has not yet landed (branch HEAD `15b61ce`; no new sandbox
  files beyond the P2 set) — hence §8's dependency table says step (2)
  builds on the P2 infra and coordinates with WS5, rather than waiting
  for WS5.
- Re-read `docs/original-mod-contract.md`: nothing in this contract
  grants a plugin the score / Rust-camera / chart-clock mutation the
  Mod contract forbids, and the Mod enablement gate is untouched (§8).
- Re-read `AGENTS.md`: standing rules honoured — no modals except
  browser-required UI (approval flow is a screen, §7.2); account
  linking stays a separate feature and no credential/token/session
  reaches plugin code; no NODENOTE 1.0.2 code or art is involved.

Flagged, not silently resolved:

1. **§7.3 — the parser open point.** The Mod sandbox parses a TS
   subset that rejects `class` / `try` / `async` / `?.` / spread and
   more, while R1 says a Plugin executes JS directly, "fairly freely".
   Routing plugin JS through the TS-subset parser would narrow R1
   without anyone deciding it; a JS parser/interpreter is new work.
   Step (2) must decide (a) or (b) explicitly and record it. This
   contract does not decide it.
2. **Plan wording, step (2): "reuse WS5's sandbox infra".** At the time
   of writing WS5 has not landed, so there is no WS5 infra to reuse
   yet — only the P2 infra (§7.1). Read as "reuse the shared sandbox
   infra WS5 is also extending, and coordinate so the two do not
   diverge" (§8). If WS5 lands first and changes the shared modules,
   step (2) rebases onto that version.
3. **"TSMod" naming.** The plan records "TSMod はなかったことに
   する" (2026-12-22 22:59 JST) for the Mod side. This contract never
   uses the TSMod name for Plugin behaviour: plugins execute JS
   directly with no conversion, so no TSMod-named conversion path
   applies to them. The `web/mod-tsmod.mjs` file still exists in the
   tree; its handling is WS5's business, not WS8's.

Remains unverified (design document — no implementation or tests were
done in this step):

- No code was written or changed; no tests were run. The budget numbers
  in §5 are the Mod sandbox's starting values and are not yet confirmed
  for plugins.
- Live-browser behaviour of the event bus, draw hooks, and approval
  flow is unverified — browser fixtures in §10 are the place that gets
  checked, when the implementation exists.
- Whether the §7.3 decision (a) or (b) is acceptable to the user is
  unasked; it is a step-(2) decision, flagged here.
- The exact scoped-keys allow-list for `settings.read` /
  `settings.write` (§4.2) and the exact brokered call shapes for
  `nyaitter.account` / `cloud.*` (§6) are not specified here; they are
  defined when steps (5) and (6) are implemented, against the settings
  and account-link surfaces as they exist then.
