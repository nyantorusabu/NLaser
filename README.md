# Ne:Laser

ZVA6（こむぎ湖）の [Re:LASER](https://scratch.mit.edu/projects/388537072/) をもとにしたブラウザ向け音楽ゲーム。原作の操作と判定を引き継ぎ、譜面編集・書き出しなどを独自に拡張する。ScratchVMは依存に含まない。時間・変速・判定はRust / WebAssembly、CanvasとWeb Audioの接続は小さなJS層で処理する。

- **受け入れ基準:** 入力・判定・スコア、表示と画面遷移、譜面エディター、Mod/スプライト/拡張機能を原作と比較してから互換とする。タップ・外部インポートは互換確認とは別の追加機能。練習譜面は実装検証用で、設計の基準は原作。
- D/F/J/K、または画面全体を使う4レーンのマルチタッチ。
- 公式スタジオの直近24作品、または端末内のSB3 / project.jsonから譜面データを取り込む。曲を選んでから、原作／公式スタジオ由来の音源をScratchから直接取得。ローカルSB3の収録音源と手動指定にも対応。楽曲ファイルは同梱しない。
- BPM / 停止・逆走の変速と、4キーのタップ・基本的なリンクノーツの試作。複数分岐、ガイド線、原作カメラ／色演出、譜面エディター、スコア完全一致は未対応。4キー以外に改造された本体は再現できない。
- 独自の外部テーマはJSON `{"version":1,"kind":"rustlaser-theme","accent":"#98f9ed","field":"#0b0d18"}`。旧NyankoAddonのJSはまだ非互換。
- 外部Scratch Modは検出するだけで動かさない。将来的にはSprite3 (sprite.jsonとリソース)、ランタイムのブロック命令・並行スクリプト、拡張機能のABI、スプライト・クローン・ペン・音声・入力と描画順序を別モジュールにして、Modのある作品を選んだときのみロードする。ネットワーク等の権限がある拡張は、ランタイム内の拡張ABIと隔離した権限モデルを通す。すべての任意JSを無条件実行する方式にはしない。

```sh
rustup target add wasm32-unknown-unknown
cargo test
./build.sh
node --test tools/*.test.mjs
node tools/package.mjs
npm run dev
```

## 判定の照合

原作の公開プロジェクト 388537072 の `PLAYER.updateNotesList`、`PLAYER.updateNotes`、`@PLAYER.judge.notes`、`@PLAYER.judge.linkHead`、`@CALC.range.isOver` を判定の参照にする。`tools/oracle.test.mjs` は独立したタップ・リンク先頭の境界値を、ブラウザと同じWASMのエクスポートに入力して照合する。原作本体でのリプレイ再生、多重入力・分岐リンク・連鎖ミスの比較は別に必要。

### Camera event compatibility (development)

The source-aligned camera track is connected to the browser projection through
`web/camera-events.mjs`. It imports chart `cam/start/duration/…` rows, including
relative moves, absolute targets and default-relative resets. The camera uses
the BPM clock independently of note scroll. Playback resets the track before a
new run.

The optional `RELASER_REFERENCE` test reads a locally obtained original
`project.json` and compares all camera rows with an independent transcription
of Scratch's camera procedure. The original project and assets are not
included, and this is not a live rendering or timing comparison.

### Camera playback verification

The canvas consumes the camera track at the audio-derived BPM beat, independent
of the scroll-distance clock. Stop/Play resets the chart camera; a backwards
audio timestamp correction does not reapply a movement. The drawing camera uses
the original stage shape, camera matrix order, lane geometry, note outlines and
near-plane clipping. Imported chart color rows drive the original background sweep and lane/note
color transitions on that same BPM clock. Authored guide lines and exact
scoring/HUD effects remain unimplemented.

To reproduce the checks with the 2026-10-25 original project JSON kept locally
and excluded from the repository:

```sh
sh build.sh
node tools/package.mjs
RELASER_REFERENCE=/path/to/project.json npm test
```

Besides block-derived reference checks, the test suite exercises the packaged
JS/WASM playback entry point with an instrumented canvas and audio clock. These
tests are not a side-by-side browser playthrough.

### Authored guide geometry

The `line` rows use one-based references into the guide list, with comma
separation for branches. Linked endpoints follow the same beat-to-scroll
clock as the notes. The renderer substitutes authored rails for the standard
lanes only when there are compiled guides, clips both ends to the lane window,
and takes the highest guide crossing the judgment plane for the raised line.
Import preserves guide ordinals on malformed input; invalid points or links
do not make phantom geometry. The guide index prunes off-screen spans while
retaining source order.

The optional original-project fixture compares 2,403 guide rows and 2,203
links, plus clipped geometry in normal and mirrored coordinates. It tests
numbers and the playback entry point, not a side-by-side browser session.

### Mod compatibility inspection (not execution)

`node tools/mod-inspect.mjs example.sprite3` inspects `sprite.json`, and also
accepts a Scratch `.sb3` or extracted JSON. It lists events, custom procedures,
block families (by opcode), referenced costumes/sounds, and variables or lists
that need a host. For SB3 it also reports each authored `mod/…` row, the
associated song/difficulty, and matching broadcast listeners. `legacyExact`
indicates whether the original add-on importer also finds an exact-case match.
It does not run scripts, load extensions, download assets,
or add ScratchVM to Ne:Laser. Sprite3 stores the sprite and its assets; the host
game's clock, broadcast timing, render queues, and stage state are separate.

The public NekoImage@Re:LASER project (1317765940) contains a copy of the game
and an additional `MOD-NekoImage` sprite. The observed sprite has the `n` key event,
a `MOD` broadcast entry, and an `easyRenderer` stage list; a manifest extracted
alone no longer declares that list. For a real-source regression without
bundling anyone's original project or assets, point `RELASER_NEKOIMAGE_REFERENCE`
at the locally obtained project JSON. This inspection does not imply that
importing or running an original Mod in the player already works.

### Mod renderer experiment (rectangles and uniform-width lines)

`web/mod-renderer.mjs` is a deliberately disconnected Canvas adapter. It decodes
the original 20-cell easyRenderer header and rows and preserves producer order
across rectangle (type 4) and uniform-width line (type 1) records. A blank end
coordinate makes a pen dot; a different end width selects a taper and is
deliberately not rendered yet. Color support is limited to literal six-digit
RGB. The game filters out sizes below 0.1 before the
[Scratch Pen diameter clamp](https://github.com/scratchfoundation/scratch-vm/blob/develop/src/extensions/scratch3_pen/index.js).
The player does not import or run Mods through this adapter.

With `RELASER_REFERENCE` set to the pinned original JSON, tests trace seven
MOD-HOW2 rectangles and two MOD-playtutorial lines, preserving the stored value
of the line's variable for that comparison. With `RELASER_NEKOIMAGE_REFERENCE`,
the NekoImage producer emits a type 0 3D line and the adapter correctly leaves
it undrawn. The optional Chromium test (`RELASER_BROWSER_DEPS` points to
a node_modules folder containing playwright-core and @sparticuz/chromium)
samples actual Canvas pixels for stage clipping, width and draw order. These
are not comparisons against pixels in the original Scratch player.

## 操作と譜面パック
最初に原作譜面パックを読み込み、曲と難易度を選択します。取り込んだ譜面は別パックとして切り替えられます。原作と公開スタジオから取り込んだ曲の音源は、難易度を選んだときにScratchの公開アセットから直接読み込みます。タイトル・パック・曲一覧では取得しません。ローカルSB3は、その中の対応する音源を使用します。楽曲ファイルは配布物に含めず、作者と音源の詳細は各Scratch作品のクレジットを参照してください。難易度選択の「音源」から、手元の音源を曲ごとに登録して上書きもできます。読み込んだSB3と音源は端末内に保存し、サーバーには送りません。タッチ操作は判定ラインで分けた4つの領域で、同時押し・長押しに対応します。「設定」で Scratch、ネイティブフル、フルを切り替えられます。判定調整、スクロール速度、4レーンのキー割り当ても端末ごとに設定できます。

メニューには、Press Start 2P Project Authors による [Press Start 2P](https://github.com/google/fonts/tree/main/ofl/pressstart2p) の配布用 Web フォントを使っています。ライセンスは [SIL Open Font License 1.1](web/menu-pixel-OFL.txt) です。

日本語ラベルには、DotGothic16 Project Authors による [DotGothic16](https://github.com/fontworks-fonts/DotGothic16) の配布用 Web フォントを使っています。ライセンスは [SIL Open Font License 1.1](web/menu-jp-OFL.txt) です。

### Selection rendering and fonts

Song, pack and difficulty selection are Canvas scenes, with transparent
semantic controls for keyboard, touch and browser scroll. The geometry ports
Scratch project 388537072 (`MENU.draw.sub`, `MENU.draw.senkyokuBar`,
`MENU.draw.nanidoBar`, `MENU.draw.topBar`): 50-unit strokes, 60-unit
pitch, x=-100 left anchor and the difficulty divider at x+64. Desktop and
phone rendering use that coordinate system. Pack and local audio selectors
are Ne:Laser additions. The entry movement ports the source's first
0.6 seconds: quadratic 1000-unit motion for rows, 400 for side rails, and
600 upward for the difficulty header, with the common rail retained between
adjacent menus. Reduced-motion jumps to the final frame. Outgoing transitions,
the editor, title and results still need separate fidelity work.

Settings use the Canvas translation of `OPTION.draw` and `OPTION.bar`:
left back rail, 230-unit offset/speed tracks, and four key positions on the
source 480×360 stage. Ne:Laser-only pack/audio controls and screen modes
use the same Canvas presentation; native file dialogs and semantic controls
remain accessible. The original AUTO/mirror/score/audio mixer options are
not presented as if implemented.

Japanese glyphs use the upstream [Misaki Gothic (2021-05-05)](https://littlelimit.net/misaki.htm)
as WOFF2, the full original character map with no subsetting. See
`web/misaki-license.txt`. The Latin Press Start 2P font remains a fallback
for the separate original custom glyph set; the custom costumes are not
bundled or claimed to be reproduced exactly here.

### Pinned original catalogue

Run `sh tools/fetch-original.sh /absolute/path/project.json` to fetch the
public project metadata through [TurboWarp Trampoline](https://docs.turbowarp.org/unshared-projects),
then the public project data using its project token. Build with
`RELASER_REFERENCE=/absolute/path/project.json sh build.sh`; the pack generator
checks the revision hash and emits only approved chart data. Keep original
project archives outside the checkout and do not deploy them. Future revision
updates require comparison and an explicit pin update.

The compiled catalogue module contains only song and difficulty names and
metadata. Start and song selection never request chart bodies or a remote
Scratch endpoint. A difficulty selection requests its one same-origin score.
Studio listing and project metadata go directly from the browser to
Trampoline's public API, because deployed Sites Workers cannot reliably
reach the upstream. Results are scoped to the first 24 entries per offset.
Only the chosen project is downloaded from Scratch with its public project
token and parsed as chart data, without account credentials or Mod execution.

Original font priority is built-in Scratch glyph bitmap, then the imported
Studio pack's PNG glyph, then Misaki Gothic, then system Noto if available.
Editor-TIM conversion follows the Re-013 extension: only numeric note heights
are doubled. The old main sprite songsdata list is accepted.

Optional original track: [シャイニングスター / 魔王魂](https://maou.audio/14_shining_star/)
(game-use terms: <https://maou.audio/rule/>). Ne:Laser requests the track only
once its original chart is chosen and does not package or host the audio.
A local per-song audio assignment always takes precedence.
