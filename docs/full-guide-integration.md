# D01 × D05 · offline integration candidate

**Scope:** picker / shared Settings, two independent UI styles, three Edit styles, Full Editor and Guide MOVE. Not a public release, not a claim of complete original fidelity. Never publish on the strength of these fixture tests.

## Rebuild and check

1. In a separate checkout at D05 `00cf86879dc30f964c42c5a6587be5cbde17f91e`, apply the accompanying ordered patch or fetch the private incremental bundle. `git apply --check D01-D05-from-00cf868.patch` must succeed before applying it. Do not overwrite a Pickle worktree.
2. Use a local Rust toolchain supporting wasm32-unknown-unknown, Node, the Re:LASER reference JSON at SHA-256 `7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68` (2.17, NOT the 2.15.1 mobile distribution). Set RELASER_REFERENCE to that file; run `sh build.sh && node tools/package.mjs`.
3. Set RELASER_BROWSER_DEPS (directory containing playwright-core and @sparticuz/chromium), RELASER_WEBKIT_PATH (WPE MiniBrowser binary), RELASER_CHROMIUM_PATH (Chrome executable). For Scratch export, RELASER_SCRATCH_TEMPLATE must reference a local authorized .sb3 **whose project.json matches the exact reference digest**, not any NYADDON archive. It is not included.
4. Run the commands below sequentially if a shared runner is slow. CI “skip” for missing browsers/assets is not acceptance. Screenshots and comparison HTML stay local; they are not shipped game assets.

```sh
node --test tools/editor-viewport.test.mjs tools/editor-guide-links.test.mjs tools/chart-guides.test.mjs tools/ui-style-preferences.test.mjs tools/picker-stage.test.mjs tools/title-stage.test.mjs tools/options-source.test.mjs
for screen in native scratch; do
  mkdir -p "checks/$screen"
  RELASER_SCREEN_MODE="$screen" RELASER_GUIDE_EVIDENCE="checks/$screen" node --test tools/editor-guide-move-browser.test.mjs || exit 1
done
mkdir -p checks/screens
RELASER_SCREENSHOTS=checks/screens node --test --test-concurrency=1 tools/editor-mobile-browser.test.mjs tools/full-picker-design-browser.test.mjs tools/ui-style-browser.test.mjs tools/nyaitter-account-browser.test.mjs tools/screen-mode-browser.test.mjs
```

## Evidence and limitations

- Picker: Accounts are in shared Settings only; no title/song shortcut. Sort face stays inside its panel. The unselected EDIT shows exactly one authored label; tipping is hover, not toggle state. Upper-right menu edge curves. In Settings both mode row and eight-tab row share a right margin of 11 logical units without stretching a glyph, D/F/J/K or a round marker. Accounts and Resources remain present. UI preference and Edit preference use separate existing keys.
- Editor: actual aspect is independent of resolution. At 393×851 → 786×1702 and 640×360 → 1280×720 logical target coordinates are unchanged (all CSS lengths double). A 1px difference from 4:3 cannot replace the toolbar. The non-classic workspace changes layout only once a new column of two lanes or a whole beat fits. In Ne:013 at 844×390, the editable area is x=238, width 554; at 412×915 it is x≈35.92, width≈321.15, height≈634. Real portrait-to-landscape pointer, keyboard and save tests are unchanged from the failing base.
- **Re:013 limitation, not solved by making the canvas bigger:** at 844×390, a centred 4:3 editor and Full both expose 216.67 CSS px of lanes. The first lane boundary moves from x=422 to x=584. The space between the full left-hand toolbar and staff is roughly 341 px. The move tool to first-lane centre distance increases from ≈168 to ≈492 px. This is a real usability gap rather than “more usable width.” Do not stretch notes/fonts or add ornament to conceal it. In portrait, there *is* functional gain: at 412×915 Full the entire 915 px is editable vertically instead of 309 px, with unchanged beat spacing (77.25 px).
- At 480×360 compare original picked Guide and candidate picked Guide at 1:1. Selected centres (321,120) and (390,105) are both pure red in both images; edges are not pixel-identical and the original's outlined note, ruler, and tool palette differ. The local comparison HTML includes whole images and pixel-preserving detail views. Original animation timing, all event flows, and physical phone playability were **not** certified. Store failed-before evidence separately from corrected final passes.
- Screenshot inspection uncovered an additional defect: the beginning of “SFX OFFSET” overlaid the SFX track. Its caption now sits to the left of its own spur. A browser assertion also found a nominal 44-unit Account action measured only 37.77 CSS px at 412px width. Coarse-pointer option rows now use 66 logical units. Mocked account linking/return/unlink is not a live account action.
