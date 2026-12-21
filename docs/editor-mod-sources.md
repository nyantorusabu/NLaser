# Edit: chart-local Mod sources

Edit → Mod adds a local Sprite3, Hikkaku TypeScript or dedicated-API TypeScript source to the
selected chart draft. Save includes the exact original bytes in that difficulty's
`chart.modSources` (without a shared library, a reference to another chart or an enable
switch). Edits to built-in or imported maps still make a local copy. Removing a row edits
only this draft; discarding or closing before save does not touch the previous copy.

The TypeScript choice is explicit because the two formats both use `.ts`. UTF-8 is checked only
to reject unreadable sources. On import from the editor, both TypeScript formats are now
parsed and statically validated (`web/mod-ts.mjs`) before the row is added: dangerous host
identifiers/operations (`eval`, `globalThis`, `window`, DOM, network, storage, prototypes),
unsupported syntax, unknown modules and unknown API members are rejected with an explicit
error in the status area, and nothing is executed. Hikkaku sources are additionally lowered
statically to a Scratch-shaped sprite (`web/mod-hikkaku.mjs`); dedicated-API sources are
checked against the `'rustlaser'` whitelist. Supported scripts report
`runtime:'limited-sandbox'` from `inspectModSource`; rejected ones report
`runtime:'rejected'` together with the message. Opening an existing archive (`.rlmap` or an
installed package) uses `readModSource(..., {rejectUnsupported:false})` so stored bytes are
kept and remain inspectable even when outside the supported subset; the editor row still
shows the playback-unavailable state because the runtime is not wired into gameplay yet.
The bounded sandbox itself lives in `web/mod-scratch-runtime.mjs`, `web/mod-api.mjs` and
`web/mod-runtime.mjs`; see `docs/mod-runtime.md` for the full contract, permissions, limits
and the explicit list of unsupported constructs.

Scratch export is separate from game execution. `buildScratchModCandidate` recognizes an
explicit set of built-in Scratch and pen opcodes, checks every declared costume/sound is
available in its own Sprite3, and returns bounded inert members and a target to the SB3
composer. The composer must still validate the destination chart/broadcast and global
variable/list IDs, names and member collisions before including a target. For `hikkaku-ts`,
a successfully lowered sprite whose opcodes all stay inside the Scratch core/pen whitelist
returns `{status:'compiled', target, opcodes, extensions, assets:[]}`; Hikkaku source does not
carry image/sound asset bytes, so SB3 packaging still needs host costume assets. Rejected
Hikkaku sources return `{status:'rejected', message}`. `rustlaser-ts` has no Scratch
equivalent and returns `{status:'unsupported-language'}`; no TypeScript is ever inserted as
JS, source or an extension expecting browser capabilities. `exportScratchChart` keeps refusing
any chart that carries Mod sources. Native map export packages the active chart's sources
only. No loader executes imported code, external extensions, DOM, network or storage access
from this interface.
