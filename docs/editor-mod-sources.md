# Edit: chart-local Mod sources

Edit → Mod adds a local Sprite3, Hikkaku TypeScript or dedicated-API TypeScript source to the
selected chart draft. Save includes the exact original bytes in that difficulty's
`chart.modSources` (without a shared library, a reference to another chart or an enable
switch). Edits to built-in or imported maps still make a local copy. Removing a row edits
only this draft; discarding or closing before save does not touch the previous copy.

The TypeScript choice is explicit because the two formats both use `.ts`. UTF-8 is checked only
to reject unreadable sources. Registering either type does not evaluate, transpile or import
the TypeScript; all registered rows report that game playback is not available yet. The
[upstream Hikkaku example](https://github.com/pnsk-lab/hikkaku#basic-usage) builds a
`Project` by executing code before `Project#toScratch()`; it is not itself an untrusted-source
compiler. Browser support will require a bounded static lowering of known syntax/APIs,
or an explicit validated Scratch artifact, and a compatible runtime distinct from the main page.

Scratch export is separate from game execution. `buildScratchModCandidate` recognizes
an explicit set of built-in Scratch and pen opcodes, checks every declared costume/sound is
available in its own Sprite3, and returns bounded inert members and a target to the SB3
composer. The composer must still validate the destination chart/broadcast and global
variable/list IDs, names and member collisions before including a target. TypeScript remains
ineligible for .sb3 until statically compiled; it is not inserted as JS, source or an extension
expecting browser capabilities. Native map export should package the active chart's sources
only. No loader executes imported code, external extensions, DOM, network or storage access
from this interface.
