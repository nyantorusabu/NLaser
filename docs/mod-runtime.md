# 安全な chart-local Mod ランタイム（P2）

2026-12-21 時点の実装。対象は Edit → Mod で譜面ごとに登録するローカル Mod
（`sprite3` / `tsmod` / `rustlaser-ts`）。

## P2 着手時の現状

- 描画: `web/mod-renderer.mjs` が `easyRenderer` の 20 セル行（line / line3D / rect）を検証して
  Canvas に描く。`web/play-mod-layer.mjs` は事前計算済みスナップショットだけを重ねる。
- ホスト状態: `web/mod-host-state.mjs` は `CHART.haku` / `3D.camera` / `PLAYER.keys.config` の
  深い凍結スナップショットを返すが、どの実行系にも配線されていない。
- 登録: `web/mod-sources.mjs` は原本バイトの保存と UTF-8 / 簡易ブロック検査のみで、
  TypeScript は一切解析・実行していなかった（`runtime:'not-enabled'`）。
- 実行: なし。実プレイへの Mod 接続もなし（`docs/original-mod-contract.md` のゲートは未達）。

## 構成

```
mod-sources.mjs  検証の入口（検査・コンパイル・.rlmap / Scratch 互換）
  ├─ mod-ts.mjs            TypeScript サブセットの字句/構文解析・ホワイトリスト検証
  ├─ mod-interpreter.mjs   有界 AST インタープリタ（eval / new Function は不使用）
  ├─ mod-tsmod.mjs       TSMod DSL サブセット → Scratch 形スプライトへの静的変換
  ├─ mod-scratch-runtime.mjs  ブロック実行サンドボックス（Sprite3 / TSMod 共通）
  └─ mod-api.mjs           専用API（rustlaser-ts）実行サンドボックス
mod-runtime.mjs  上記を言語名で呼び分けるファサード createModSandbox()
mod-errors.mjs   ModSyntaxError / ModUnsupportedError / ModSecurityError /
                 ModSandboxError / ModBudgetError
```

すべてブラウザでも Node でも動く純 ESM。任意コード実行・`eval`・`new Function`・動的 import は
ソース中にも実行系にも存在しない。TypeScript は自前のパーサで AST にし、自前のインタープリタで
評価する。型注釈・`as` キャストは静的に消去する。

## TypeScript サブセット（両言語共通）

- `import { ... } from 'tsmod' | 'tsmod/blocks' | 'rustlaser'` のみ。
- `const` / `let`、`function` 宣言、アロー関数、`return`、`if`/`else`、`while`、`for(;;)`、
  `break`/`continue`、式文、`export default`、`export` 付き宣言。
- 式: 数値/文字列/真偽/null/undefined、配列・オブジェクトリテラル、テンプレート文字列、
  単項 `! + -`、`++`/`--`、算術・比較・`===`/`!==`/`==`/`!=`、`&&`/`||`、`?:`、`.`/`[]`、
  呼び出し、`new Project()`、代入（`= += -= *= /= %=`）。
- 禁止（`ModSecurityError`）: `eval` / `Function` / `globalThis` / `window` / `document` /
  `self` / `top` / `parent` / `fetch` / `XMLHttpRequest` / `WebSocket` / `require` / `process` /
  `module` / `exports` / タイマー / `Promise` / `Proxy` / `Reflect` / `Symbol` / `constructor` /
  `prototype` / `__proto__` / ストレージ / `navigator` / `location` / `Worker` / `Audio` /
  `Image` / `Blob` / `File` / `URL` / `crypto` / `Date` / `JSON` / `Object` / `Array` / `String` /
  `Number` / `console` / `arguments` など。メンバー名 `constructor`/`prototype`/`__proto__`/
  `call`/`apply`/`bind`/`caller`/`callee` も禁止。
- 明示的に未対応（`ModUnsupportedError`）: `class` / `interface` / `type` / `enum` /
  `try`/`catch` / `switch` / `async`/`await` / `??` / `?.` / ビット演算 / スプレッド / 分割代入 /
  `for...of` / 残余引数 / 既定値 / 正規表現リテラル / BigInt / 数値の `_` 区切り / `import()`
  / `eval` 以外の動的コード生成。
- 許可グローバルは `Math`（`floor ceil round abs min max sqrt sin cos pow PI` のみ）と
  `undefined` だけ。`Math` 以外のプロトタイプは見えない。
- 上限: ソース 512 KiB、トークン 120,000、AST 要素 80,000、入れ子 64、引数 8。
- 配列は `length` と `push/pop/join/indexOf/includes/slice` のみ。オブジェクトは
  `Object.create(null)` の own プロパティのみ。文字列は `length` のみ。

## TSMod TypeScript（`tsmod`）

`import { Project } from 'tsmod'` と `import { ... } from 'tsmod/blocks'` のみ。
`tsmod/assets`（IMAGES）・`tsmod/vite` は明示エラーで拒否する。

対応する構築 API:

- `new Project()` → `project.createSprite(name)`（1 スプライトのみ。複数は明示エラー）。
- `sprite.createVariable(name, init)` → ハンドル。`.set(v)` / `.get()` と
  `getVariable` / `setVariableTo` / `changeVariableBy` / `showVariable` / `hideVariable`。
- `sprite.createList(name, items)` → ハンドル。`addToList` / `deleteOfList` /
  `deleteAllOfList` / `insertAtList` / `replaceItemOfList` / `getItemOfList` /
  `getItemNumOfList` / `lengthOfList` / `listContainsItem` / `showList` / `hideList`。
- `sprite.addCostume(md)` / `sprite.addSound(md)` はメタデータだけ保持（画像バイトは持たない）。
- `sprite.run(() => { ... })` の中でハットを登録する。

対応ブロック（`TSMOD_BLOCKS`）: `whenFlagClicked` / `whenKeyPressed` /
`whenBroadcastReceived` / `broadcast` / `broadcastAndWait`、`repeat` / `repeatUntil` /
`forever` / `wait` / `waitUntil` / `ifThen` / `ifElse` / `stop` / `createClone`
（`CREATE_CLONE_MYSELF = '_myself_'`）/ `deleteThisClone` / `controlStartAsClone`、
演算子 `add subtract multiply divide lt equals gt and or not random join letterOf length
contains mod round mathop`、動き `moveSteps gotoXY changeXBy changeYBy setX setY goTo
turnRight turnLeft pointInDirection`、見た目 `say sayForSecs think thinkForSecs show hide
switchCostumeTo nextCostume changeSizeBy setSizeTo getSize`、調べる `getMouseX getMouseY
getTimer resetTimer getMouseDown getKeyPressed`、音 `playSound playSoundUntilDone
stopAllSounds setVolumeTo changeVolumeBy`、ペン `eraseAll stamp penDown penUp
setPenColorTo changePenSizeBy setPenSizeTo`。

変換結果は通常の Scratch 形スプライト（`blocks` マップ、`procedures_definition` なし、
`topLevel` ハット付き）で、そのままブロックサンドボックスの検証を通る。`easyRenderer.*` への
直接呼び出しや `defineProcedure` 等は TSMod 側では未対応として明示拒否する。

## 専用API TypeScript（`rustlaser-ts`）

`import { ... } from 'rustlaser'` のみ。公開 API:

| import | シグネチャ | 権限 |
|---|---|---|
| `onStart(fn)` | モジュール初期化後に 1 回（登録順） | — |
| `onSignal(name, fn)` | ブロードキャスト（大小文字無視）で登録順 | — |
| `onFrame(fn)` | `fn(timeMs)` を毎 tick | — |
| `stop()` | 停止要求。以後のコールバックは走らない | — |
| `draw.line(x1,y1,x2,y2,width,color[,layer=0])` | type=1 行を easyRenderer へ | `draw` |
| `draw.rect(x,y,w,h,color[,layer=0])` | type=4 行 | `draw` |
| `draw.line3D(x1,y1,z1,x2,y2,z2,weight,color[,layer=0])` | type=0 行 | `draw` |
| `audio.play(name)` / `audio.stopAll()` | 許可音リストのみ | `audio` |
| `input.isDown(key)` / `mouseX()` / `mouseY()` / `mouseDown()` | tick 入力 | `input` |
| `host.beat()` / `host.camera(0..5)` / `host.keys()` | ホスト状態のコピー | `host` |

`draw.text` / `draw.image` は未対応として明示拒否。配列・オブジェクト・関数の状態は
モジュールスコープ（トップレベル `let`/`const`）に保持される。色は `#rrggbb` 必須。
`draw.*` が書いた行は `decodeModDrawCommands` を通して tick 結果の `drawRows` に返る。

## ブロックサンドボックス（Sprite3 / TSMod）

`compileScratchTarget(target, {limits})` が `blocks` マップを正規化 IR に変換し、未対応
オペコード・未解決プロシージャ・未対応拡張 API を**コンパイル時に**明示エラーで拒否する。

対応オペコードは `RUNTIME_OPCODES`:

- コア（権限不要）: イベント / 制御（`control_wait` `repeat` `forever` `if` `if_else`
  `wait_until` `repeat_until` `stop`）/ データ（変数・リスト一式、`data_variable`）/
  演算子一式（`operator_random` は注入可能な `host.rng`）/ プロシージャ（定義・呼び出し・
  引数レポーター、`mutation.argumentids` / `argumentnames`）。
- 動き（`motion`）: `movesteps turnright turnleft gotoxy goto _mouse_/_random_
  pointindirection changexby setx changeyby sety ifonedgebounce setrotationstyle xposition
  yposition direction`。
- 見た目（`looks`）: `say/sayforsecs/think/thinkforsecs/show/hide/switchcostumeto/
  nextcostume/changesizeby/setsizeto/size/costumenumbername`。
- 調べる（`input`）: `sensing_keypressed/mousedown/mousex/mousey/timer/resettimer`。
- 音（`audio`）: `sound_play/playuntildone/stopallsounds/setvolumeto/changevolumeby/volume`。
  音名は `host.allowedSounds` の許可リストになければ `ModSandboxError`。`playuntildone` は
  `host.soundDurationMs(name)` だけ待つ。
- ペン（`draw`）: `pen_clear/stamp/pen_penDown/pen_penUp/setPenColorToColor/
  changePenSizeBy/setPenSizeTo`。`effects.pen` と `effects.strokes` に記録。
- クローン（`clone`）: `create_clone_of`（`_myself_` またはスプライト名、`maxClones` 上限）/
  `start_as_clone` / `delete_this_clone`。クローンはローカル変数・ローカルリストを複製し、
  ステージ（グローバル）の変数・リストは共有する。
- 拡張 API（`draw`）: `procedures_call` の `proccode` が `easyRenderer.line` /
  `easyRenderer.rect` / `easyRenderer.line3D` のものは、20 セル行を easyRenderer リストへ
  追記する。`easyRenderer.text` / `image` / `add` はコンパイル時に明示拒否。

`easyRenderer` はグローバルリスト（id は何でも、名前が `easyRenderer` のもの）として
用意され、無ければ 20 セルのヘッダで自動作成する。描画行数は `maxDrawRows`（既定 512）で
打ち切る。tick 結果 `drawRows` は `decodeModDrawCommands` で検証済みのコマンド配列。

### イベント順序

1. `start()` はグリーンフラッグ（`event_whenflagclicked`）スレッドを script 順に投入する。
2. 1 tick ごとにスレッドをスナップショット順で 1 スライスずつ進める。ループ
   （`repeat` / `forever` / `repeat_until` / `wait_until`）は各反復で必ず待機（yield）する。
3. `broadcast` は `event_whenbroadcastreceived` を**大小文字無視**で照合し、既存スレッドの
   後に新しいスレッドを積む（クローン含む全インスタンス）。`broadcastAndWait` は待機側を
   全リスナースレッド完了まで止める。
4. キーハット（`event_whenkeypressed`）はキーが新たに押された tick で一度だけ発火する。
5. `control_stop`: `all` / `this script` / `other scripts in sprite`。

### 権限（sandbox）

`createScratchSandbox(target, {permissions})` / `createApiRuntime(...,{permissions})` の
`permissions` に無い機能は呼び出し時点で `ModSandboxError`（例:
`sandbox権限がありません: audio (sound_play)`）になる。既定は `[]`（すべて拒否）。
許可名は `draw` / `audio` / `input` / `clone` / `motion` / `looks` / `host`。
不明な権限名は作成時に拒否。コア演算・制御・データは権限不要。

### 上限・高負荷ガード（既定値）

| 上限 | 既定 | 挙動 |
|---|---|---|
| `stepsPerTick` | 5,000 | 1 tick で複数スレッドを回すときの合計ステップ上限。超えたらその tick の残りスレッドを次 tick へ持ち越す（UI を止めない） |
| `maxTotalSteps` | 2,000,000 | 累計超過で `ModBudgetError`（暴走ループの最終ガード） |
| `maxThreads` | 64 | 同時スレッド上限 |
| `maxClones` | 32 | クローン上限 |
| `maxListLength` / 配列 | 4,000 | 超過で `ModBudgetError` |
| `maxStringLength` | 20,000 | 超過で `ModBudgetError` |
| `maxCallDepth` | 32 | プロシージャ/関数の再帰上限 |
| `maxBlocks` | 4,000 | コンパイル時のブロック数上限 |
| `maxDrawRows` | 512 | easyRenderer 行上限 |
| `maxWaitMs` | 3,600,000 | `wait` / `say for secs` の上限 |
| `maxLoopIterations` | 2,000 | TS インタープリタの `while`/`for` 1 実行あたり反復上限 |
| `maxObjectKeys` | 256 | オブジェクトのプロパティ数上限 |

無限ループは次で止まる: TS の `while(true)` は `stepsPerTick` または `maxLoopIterations` で
`ModBudgetError`、ブロックの `forever` は毎反復 yield して 1 tick の仕事を `stepsPerTick` に
抑え、`maxTotalSteps` で最終的に `ModBudgetError`。どのエラーもページを固まらせずに返る。

## エクスポート互換

- `.rlmap`（v2）: 3 言語とも原本バイトをそのまま保存・復元する。既存アーカイブを開くときは
  `readModSource(..., {rejectUnsupported:false})` で検査結果を `runtime:'rejected'` として
  添えるだけで、保存済みバイトを失わない。
- 新規登録（エディタの Mod 追加）: 既定 `rejectUnsupported:true`。危険・未対応・構文エラーの
  TypeScript は追加されず、ステータス領域に明示エラーが出る。
- Scratch 書き出し: `exportScratchChart` は Mod ソースがある譜面を明示エラーで拒否（従来通り）。
  `buildScratchModCandidate(source)`:
  - `sprite3`: 従来通り（`candidate` / `unsupported-blocks` / `missing-asset`）。
  - `tsmod`: 変換に成功し、全オペコードが Scratch コア/pen ホワイトリスト内なら
    `{status:'sprite3', target, opcodes, extensions, assets:[]}`。**素材バイトは TSMod ソースに
    含まれない**ため、SB3 コンテナ化にはホスト側のコスチューム素材が別途必要。
    拒否時は `{status:'rejected', message}`。
  - `rustlaser-ts`: Scratch 等価物が無いため `{status:'unsupported-language'}`。
- `inspectModSource` の結果: `runtime` は `limited-sandbox` / `unsupported-blocks` /
  `rejected`。`scratchExport` は `sprite3` / `unsupported-language` /
  `check-assets` / `unsupported-blocks`。

## まだ配線していない / 未検証

- 実プレイへの Mod 接続は配線済み（`web/mod-play.mjs`、再生ループの tick /
  draw / 停止）。チュートリアルは有効化済み（`app.mjs` の
  `MOD_PLAY_ENABLED=true`、2026-12-23 にユーザーが /go で有効化。Node と
  Chromium のフレーム一致ゲートが通った段階）。HOW2 は別フラグ
  （`MOD_HOW2_ENABLED=false`）で off のまま。編集 UI の「再生未対応」表示は
  エディタの Mod プレビューについてのもので、そのまま。
- 固定原本 `MOD-playtutorial` / `MOD-HOW2` はサンドボックスでコンパイルできる
  （`// %s` は no-op、ローカルプロシージャ優先、warp 対応）。`MOD-STG` は未対応ブロック
  `sensing_of` で明示拒否される。Node のチュートリアルゲート
  （`tools/mod-tutorial-gate.test.mjs`）が原本の行とレンズを独立オラクルと
  haku 0 / 50 / 183.09 / 400 でセル単位に比較して通る。ブラウザの画素ゲート
  （`tools/mod-tutorial-gate-browser.test.mjs`）も Chromium で通る。
- `mod-renderer` の type 2（text）/ type 3（image）描画を実装済み。原文書の型番号は
  逆だったので `docs/original-mod-contract.md` とともに修正した。
- モニタ表示は実装済み（`drawModMonitors`、原本の `monitors` 配列の位置に
  テキストのみで描画）。HOW2 のモニタ値もローダーから供給済み
  （`captureHow2State`、変数 API 経由の読み取り専用）：スコアはホストの
  `score_points` を整数文字列で、色はサンプル済みパレット文字列で、キー状態は
  今フレーム／前フレームの押下レーンを `true`/`false` で、拍差は
  `CHART.hakuΔ`、未判定ノーツの ID は `notes.ID`（HOW2 は長さだけ読む）。
  HOW2 のモニタは `draw` 内の haku 窓でのみ表示される（色は haku 130 前後、
  拍は 145–155 前後、スコアとキーは 165–175 前後）。HOW2 セッション自体は
  `tools/mod-how2.test.mjs` で Node 検証済みだが、実プレイでの有効化はまだ
  （`MOD_HOW2_ENABLED=false`）。実機でのモニタ表示の見え方は未確認。
- STG 互換（変数 API のみ、決定 B5）：読み取り専用で供給できるチャネルは
  `MOD_STG_COMPATIBILITY.feedable`（`captureStgReadState` で実装・テスト済み：
  `CHART.ms`/`CHART.haku`/`CHART.hakuΔ`、`TIME.delta`/`TIME.deltaMs`、
  `PLAYER.option.*`、`PLAYER.fixedSfxOffset`、`PLAYER.skipMs`、色 3 件、
  `%3D.bigger`/`%3D.screenDist`）。できないことは
  `MOD_STG_COMPATIBILITY.blocked` に理由付きで記録：`sensing_of`（volume
  取得、コンパイル拒否のため STG 自体が動かない）、スコア 4 件の書き込み
  （B5 で禁止、STG のダメージ／回復の仕組みそのもの）、`PLAYER.log.notesHit`
  への追加、`stack`／`_console` の共有書き込み（サンドボックス内に留まる）、
  `3D.camMatrix`・`CHART.Z`・`PLAYER.event.BPM`／`speed` テーブル（未配線）、
  音 `013chan-damage2`／`slash`（許可音リスト未配線）。STG にローダーはない。
- WPE WebKit / iOS Safari / 低性能 Android 実機での確認は未実施。Chromium のみ実行。
  デスクトップ環境の実時間聴感・実機タッチも未確認。実プレイでチュートリアル
  Mod を有効化した後の実機プレイ感（AUTO・手動・ポーズ／再開・結果画面）も
  未確認で、ブラウザでの実プレイ確認が残っている。
- テスト結果は `README.md` を参照。
