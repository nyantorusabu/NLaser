# Ne:Laser local source recovery

Base: published Site v22, commit f3956f7469a926e945f5ca114eb4669d9778fada.

Restored from the Library patch containing commits 17a2fff03f68dcfaae405c2c78e4100b14d808c6 and 05fbdc4b7668503e361b1624b501c634016abdc5:
- Canvas-rendered export trigger and action palette, export open/close and focus treatment.
- Beat-spacing zoom (10–1000 units), divisions 1–16, consistent drawing, pointer and keyboard mapping.
- Adapted these saved changes to v22's existing editor instead of replacing it with unverified code.

The original patch is included unchanged for future integration. Its preimage blobs 19f12e2, 66170bb, 1055cde, bc883ac are absent from the recovered repository. Its intermediate dependencies (style preferences and the style-specific layouts, undo/redo, selection and clipboard paths) were not recovered. This is not the exact original post-v22 commit or the complete Dots working directory. No change was deployed or pushed. Build outputs and untracked original assets are not included.

Verification: node --check on both edited editor modules; git diff --check; 21 passed and 2 skipped in the editor model, editor viewport, native map, package format, Mod sources, and mobile export test selection. Browser export and Rust/WASM build were not executed due to missing dependencies.
