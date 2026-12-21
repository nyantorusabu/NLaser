# Ne:Laser 残タスク

最終ユーザー要求確認: 2026-12-21 03:17 JST（それ以降はDotsのレート制限応答のみと本人確認済み）。
基準: Sites v22 / f3956f7469a926e945f5ca114eb4669d9778fada + 回収版 eda2c27。
このリストは会話の取得可能範囲、保存済み監査・パッチ、現在のソースから整理したもの。Dots側の未コミット内容は未回収であり、状態を断定しない。
記号: [ ] = 未完了または未検証。各項目の「再検証」は実装済みの部分を新規に作り直す指示ではない。

## P0 — 作業の回収・品質

- [ ] Dotsの制限解除後に最終作業ツリー/コミット履歴と本リポジトリを照合。差分を保全してマージする。現在の回収版を完全な最新版として扱わない。
- [x] recovery/rustlaser-editor-canvas-export-source-zoom.patch の元コミット 17a2fff0 / 05fbdc4b に先行する欠損ベースを回収（style-preferences、各Edit Style、Undo/Redo、範囲選択、コピー/貼付）。回収済み変更は再実装で上書きしない。
  - 2026-12-21: `web/style-preferences.mjs`（`createStylePreferences`/`setEdit`/`edit`、`rustlaser-edit-style`永続化、値検証）を追加。`web/editor-model.mjs`に`canUndo`/`canRedo`・undo/redo・保存境界、選択/矩形選択、`copyNotes`/`pasteNotes`（ローカル＋システムクリップボード、JSON検証、リンク参照・安定ID・順序保全）、一括移動、NODENOTEノードのリンク作成を追加。`web/editor-stage.mjs`/`index.html`/`style.css`にEdit Style 3種（Re:013クラシックドック、Ne:013モダン、NODENOTEグラフ紙調）と選択/コピー/貼付/Undo/Redo/Link UI・ショートカットを実装。回収済みExport UI・Zoom 10..1000・1..16分割は維持し、既存テスト`editor-viewport`/`editor-browser`/`editor-mod-browser`/`editor-mobile-browser`/`editor-export-mobile-browser`（Chromium、WPEは環境未設定でSKIP）が通過。単体`tools/editor-history.test.mjs`とChromium `tools/editor-styles-undo-browser.test.mjs`を追加して通過。詳細: `docs/native-editor-core.md`。
- [ ] 復元されたExport UI、Zoom、1〜16分割の実機・ブラウザ検証。ChromiumとWebKitで入力、見た目、エクスポートを通し、端末の回転、狭い画面、キーボード、タッチ、フォーカス、スクロール、ダウンロードを確認。WASMビルドを実施する。
- [ ] READMEの古い未対応/実装済み記載を最新のテスト結果に同期。全体回帰で失敗とskipを記録し、フル合格と混同しない。
- [x] ユーザー指摘（12/21 03:04〜03:12 JST）: EditのUI・操作の細かい作り込みが甘い。各画面で細部を実際に操作して検証し、不自然な位置/余白/表示/操作や未機能のUIを直す。使いやすさを優先し、説明過多・AI Slop・表面的な完成扱いを避ける。
  - 2026-12-21: Re:013/Ne:013/NODENOTEの3スタイルを1280x800・412x915・915x412で実機スクリーンショット確認（`/workspace/work/shots/{desk,mobile,land,scratch}-{re013,ne013,nodenote}.png`）。ネイティブ横向きでExportトリガーがタイトルに重なる重なりを解消、Re:013を狭い画面ではリフロー（大型ネイティブのみ480x360クラシック固定）、NODENOTEの表示距離を3.5拍以上見えるよう調整、見出し/難易度の行間調整、保存状態表示の重なり解消、モーダルに日本語ラベル追加、ピッカー一覧の下部をトーストで塞がないよう`pointer-events:none`と下部余白を追加、編集画面の表示開始に短いフェード（`prefers-reduced-motion`で無効）を追加。未機能ボタンなし。スクリーンショットは`/workspace/work/shots/state-*.png`も参照。

## P0 — 最終明示要求（12/21 03:13〜03:17 JST）

- [x] 楽曲開始: Scratchの処理制約に由来する早送りは不要。普通に曲を流し始める。**開始時は本家Re:LASERと同じ余裕を持った時間（4秒プリロール、`RELASER_PREROLL_SECONDS = 4`）**を使う。**4 Beatsは一時停止解除（Resume）時のみ**。録音は早送りせず `musicStart` から再生し、offsetが準備時間を兼ねる場合は最大200ms。SFX cue・入力時計と整合させ、実時間を測定する。
  - 2026-12-21: ユーザー実機指摘（06:24「4Beatsは一時停止解除のときであって開始時は違うよ!開始時は本家と同じ余裕持った時間だよ!」）を受け、`web/playback-clock.mjs` の開始リードインを4 Beatsから4秒プリロールへ戻した（BPM非依存、`musicStart = epoch + max(0.2, 4 - offset/1000)`、練習は+0.2s）。4拍の計算は Resume 用 `resumeLeadInMs(bpm,tempo,beat,beats=4,{min:1000,max:8000})` に分離（`bpmAtBeat`/`tempoBeatSpanMs`、不正BPMは120=2000ms）。WASM `beat_time` を使い全29原曲で JS 積分と `beat_time(0)-beat_time(-4)` の一致、beat0到達、SFX cue時刻を `tools/playback-clock.test.mjs` で検証。開始4秒・Resume4拍に合わせて Chromium ブラウザテスト一式（lead-in/初回フレーム/結果/記録/スライド/ヒット同期/ペース/ビューポート等）の時刻を更新。WPE WebKitは `RELASER_WEBKIT_PATH` 未設定でSKIP、実機の実時間聴感測定は未実施。詳細: `docs/p0-play-timing-pause-just.md`。
- [x] 一時停止機能を追加/回収。音源、WASM時間、判定、入力、SFX、描画を同期して停止/復帰。再開の挙動とバックグラウンド/フォーカス喪失、リセット、終了/リトライ時の扱いを検証。終了していないプレイを記録に混ぜない。
  - 2026-12-21: ユーザー指摘「HTMLは許さん」を受け、汎用HTMLの `#pause` ボタンと `#pause-menu` モーダルを完全廃止し、`web/pause-stage.mjs`（`drawPauseButton`/`drawPauseStage`/`drawResumeCountIn`、`stageViewport`＋`drawStageText`ピクセルフォント＋既存パレット #6666ff/#aaccff/#ffffff/#aaaaaa）で **Canvas 内に一時停止ボタン（右上HUD 46-unitガター、44 CSS pxヒット領域）と PAUSED メニュー（RESUME/RETRY/EXIT、選択はピッカー同様の青シフト、ホバー/タップ/↑↓/W S/Enter/Space/Esc）** を描画。スクリーンリーダー用は `.sr-only` の `#pause-status`（role=status, aria-live=polite）のみ。blur/visibilitychange でも pause、押下時に音源・SFX cue停止、入力クリア、rAF停止、WASM時刻凍結。Resume は停止位置の `wasm.chart_beat(t+inputOffset)` とテンポマップから4拍準備時間（120BPM=2000ms、60BPM=4000ms、1000〜8000msクランプ）を計算し、Canvasに READY/残り拍ピップ/RESUME IN n を表示して `musicStart = resumeAt - (t+inputOffset)/1000` で同期再開。二重再開ガード、カウントイン中のEsc/hiddenキャンセル、未来cueのみ再予約、Retryは同一曲を新しい4秒プリロールで初期化、Exitはピッカーへ。未完了プレイは記録を変えない。`tools/pause-browser.test.mjs`（Chromium: Canvas描画ピクセル・各操作・2000msカウントイン・記録非汚染）と `tools/pause-stage.test.mjs` で検証、WPEはSKIP。実サイズスクショで目視確認済み（`/workspace/work/nlaser_screenshots/pause-canvas.png`, `play-hud-timingbar.png`, `resume-countin.png`）。実機タッチ操作の目視確認・実機聴感は未実施。
- [x] タイミングバーを実装/回収。既存の曲進行バーと判定マーク（web/playfield.mjs）を新しいタイミング誤差バーと混同しない。早い/遅い/中心が分かり、実際の入力タイミングに一致することを確認する。
  - 2026-12-21: 下部中央バー `drawTimingErrorBar` を実装。**既定OFF**で、設定「表示」タブの `#option-timing-bar`（タイミングバー：オフ/オン、`rustlaser-timing-bar-display`='1'/'0'、aria-pressed）でONのときだけ Canvas に描画。割合は既存どおり EARLY左/LATE右/0ms中心/±133ms=MISS境界。**色は JUST=#4ade80（緑）、EARLY/LATE=#facc15（黄）、MISS=#ff5566（赤）**、帯は JUST |err|≤66ms 緑、EARLY/LATE 66<|err|≤100ms 黄、MISS 100<|err|≤133ms 両端赤。`addTimingTick` で入力履歴を縦線ティックとして最大64件・**2000ms線形フェードで残像表示**、最新ティックに色付きマーカー(r=4.5)と誤差ms/MISSのピクセルフォント表示、EARLY/LATEラベルもピクセルフォント。WASM `judgment_source(i)` を追加し、**手動押下（タップ・リンク先頭）source=1と独立ノートの時間切れ/遠押しMiss source=4のみ記録**、**Long完走(2)・リンク破断/ターゲットMiss(3)は対象外**、空打ちは判定イベントなしで対象外。Just%はLong完走も従来通り加算。`tools/timing-just-browser.test.mjs`（既定OFF→設定ON、緑/黄/赤マーカーとティック、残像フェード、2000ms失効、MISS赤線、Long除外、Just%連動、設定永続化）と `tools/playfield.test.mjs`/`tools/settings-stage-browser.test.mjs` で検証。WPEはSKIP。
- [x] 判定表示文字（JUST/EARLY/LATE/MISS）を本家 Re:LASER 準拠に修正。
  - 2026-12-21: 本家 `project.json` 照合: JUST/EARLY/LATE は `PLAYER.hanteiText.add`/`addeffect.far` から小文字文字列 `"just"`/`"early"`/`"late"` を `easyRenderer.text`（フォント "CC"）へ渡し、HUDと同じ実衣装の6x6ピクセルグリフ（小文字/大文字は同一md5ext）で描画。MISS は `":miss:"` で名前付き衣装 `miss`（16x16 先細りX、`7b10185740b0d1bf16a64d5ed7ddb554.png`、bitmapResolution 2、回転中心8,8）を描画。旧描画は自作3x5ビットマップ文字と自作数式Xで形状が本家と不一致だったため、`drawFeedbackGlyph` を `drawStageText`（サイズ=p.advance=9*scale→グリフ6/16・トラッキング4/3が本家比率）と本家 `miss.png`（`web/original-art/miss.png` 追加・NOTICE更新、`drawOriginalArt` で着色フェード、未ロード/単体テスト用に実衣装どおりの16x16 `MISS_COSTUME_ROWS` マスクへフォールバック）に置換。`tools/playfield.test.mjs` 更新・通過。
- [x] タイミングバー表示と Just% 表示の HUD 共存: `drawPlayHud` の右46-unitガター予約でタイトル/難易度/`Just% xx.xx%` が Canvas 内 Pause ボタンと重ならない。Just% の定義・記録・結果画面・設定（`rustlaser-just-percent-display`、既定OFF）は維持。`#result-just-row` は sr-only のみで Canvas `result-stage.mjs` と二重描画なしを確認。
- [x] Just% を設定から表示可能にする。ユーザー定義: 0msを100、Missになるmsを0、全体の割合。リーダーボード用の超精密判定。判定ウィンドウの既存閾値を勝手に変えず、絶対誤差、境界、リンク、未入力/空打ち、集計分母、丸め/表示桁、同点の規則を仕様化・検証する。式の線形補間や集計対象の判断をユーザー決定済みとしない。
  - 2026-12-21: `web/just-percent.mjs` に純粋関数を実装。判定ごとに `max(0,1-|errorMs|/133)*100`（JUST/EARLY/LATE）、MISS/未判定=0、空打ち・判定イベントなしは分母外、ホールド完走リンクはWASM誤差0=100%、破断/ミスは0%、表示は2桁half-up（half-up 1e-9補正）、判定なしは `--`。既存の判定閾値は不変。WASM `judgment_error_ms`/`miss_window_ms` を追加し、Rust/Node単体テストと `tools/timing-just-browser.test.mjs` で設定タブ「表示」のON/OFF永続化（`rustlaser-just-percent-display`、既定OFF）、HUD/リザルト/難易度行/ローカル記録反映を検証。WPEはSKIP。
- [ ] リーダーボード向けのJust%の保存、安定したMap/難易度/リビジョンID、設定表示、結果への反映、早/遅符号、スコアとの独立性、リプレイ/再計算の再現性を設計。既存のローカルスコアとプレイ回数は破壊しない。オンライン順位・同期・不正対策の仕様は未確定。
  - 2026-12-21 部分対応: ローカル記録の既存キー形式/ `[best,rank,plays]` を保ったまま任意の4要素目に最高Just%を保存（スコアと独立、既存記録は無変更で読める）、結果画面・難易度行・HUD表示まで反映済み（`tools/just-percent.test.mjs`, `tools/play-records.test.mjs`, `tools/timing-just-browser.test.mjs`）。安定ID/リビジョン設計の刷新、リプレイ再計算の再現性、オンライン順位・同期・不正対策は未設計のため未チェックのまま。

## P0 — EDIT/各Style

- [x] Re:013 / Ne:013 / NODENOTE の編集スタイルを回収し、それぞれの用途・UI・操作方法を検証。設定永続化/切替時の編集状態維持、入力モード/描画/ヒット領域の統一。最後のパッチはこれらを前提としていたが、v22のコードには未収録。
  - 2026-12-21: `style-preferences`永続化と切替（切替時もdraft/選択/スクロール/分割を維持）、Re:013/Ne:013/NODENOTEの専用ドック・パレット・描画を実装。NODENOTEはグラフ紙背景・丸ノード・リンク線・配置/移動/リンクのゴースト予告・距離倍率・X/Y軸別グリッド分割（既定4はレーン1..4、細分割は1..4内の小数レーンへ安全に変換）・ノードリンク作成に対応し、既存の整数レーン・リンク・順序を維持。ユニット`tools/editor-history.test.mjs`のスタイル/ビューポート/グラフ座標/設定永続化テストとChromium `tools/editor-styles-undo-browser.test.mjs`（3スタイル切替、X grid 8の小数レーン配置、リンク作成、リロード後の設定と保存内容の維持）が通過。WPE WebKitは`RELASER_WEBKIT_PATH`未設定でSKIP、実機タッチ操作の目視は未実施。
  - 2026-12-21 追記（実機フィードバック 12:53〜12:58）: NODENOTEを`/workspace/work/nodenote_1_0_2`の実物ソースに合わせ、暗色キャンバス`#262626`・`#f7f9fa`ウィンドウ・`#333333`/`#555555`グリッド・`#ff4d55`ハイライト・`#88ddff`アクセント・白縁取り・`START`・下部シークバーへ更新し、**ノートは板（横長バー）で描画**（丸ノード廃止）。X/Y分割グリッド、リンク線、ガイドダイヤ/リンク、ドラッグ配線、幅プリセット（0.5/1/1.5/2/3）、数値インスペクタを実装。機能差は付けず、全スタイルで全機能（メタ情報・属性/リンク・イベント・試聴・Export・保存選択）に同一到達性。ネイティブ横向きは全ツールをグリッド上部のツールバー行へ、スライダー/履歴は左パネルへ再配置して重なりを解消（`editor-viewport.test.mjs`/`editor-history.test.mjs`/`editor-mobile-browser.test.mjs`通過）。スクショ: `/workspace/work/nlaser_screenshots/p0full-{mobile,desk}-{ne013,re013,nodenote}.png`、`p0full-*-nodenote-{events,inspect}.png`、`p0full-mobile-meta.png`。
- [x] Undo/Redo と履歴境界（Save/Discard/新規 draft）、選択/範囲選択、複数ノート、コピー/貼付の回収と検証。リンク・イベントの参照を壊さない。既存ノーツの順序と安定IDを維持。
  - 2026-12-21: 履歴は1編集1件でノーツ・リンク・Mod・選択を復元し、Saveで履歴をクリア、新規draftは履歴なし。Ctrl+Z/Ctrl+Y/Ctrl+Shift+Z、元に戻す/やり直すボタン、選択モードのクリック/矩形ドラッグ、Ctrl+A、Delete/Backspace、Ctrl+C/Ctrl+V（ローカルクリップボードとシステムクリップボードのJSON検証、衝突時は選択末尾+1拍へフォールバック）を実装。コピー/貼付は選択内のリンク参照を新しい安定IDへ張り替え、元のリンク・ID・並び順を不変に保ち、保護されたリンク中ノーツの変更拒否は維持。`tools/editor-history.test.mjs`（10テスト：履歴境界・選択/矩形・コピペのリンク参照/安定ID/順序・不正クリップボード拒否・一括移動・リンク作成）と`tools/editor-styles-undo-browser.test.mjs`（Ctrl+Z/Y/Shift+Z、ボタン、矩形選択、Ctrl+C/V、Delete/undo、リンク作成、.rlmap書き出しでID/リンク/順序/小数レーン確認、2回保存、リロード後の復元）が通過。
  - 2026-12-21 追記: ユーザー指示（12:50「リンク中のノーツはこのエディターでは変更できません（なんだこのks制限）」）によりリンク中ノーツの変更拒否を撤廃。履歴スナップショットにメタ情報・全イベントも含め、`editor-model.test.mjs`/`editor-history.test.mjs`の旧「拒否」期待を新仕様（リンク中ノーツも編集可能＋リンク整合＋undo復元）へ更新。
- [x] 基本EDITループを通しで再検証: EDIT ON→選択Map→編集→Save/Discard/Cancel→再開→EDIT OFFで再生→reload後もIndexedDBに残る。原本不変、dirty保持、連続保存、失敗時・別Map切替の挙動。
  - 2026-12-21: `tools/editor-browser.test.mjs`（EDIT ON→編集→破棄確認→保存→戻る（EDIT OFF）→再読込→編集コピー再生、原本packのnotes/edges不変、音源sidecar、再起動後のIndexedDBと再生を確認）と`tools/editor-full-browser.test.mjs`（412×915タッチ：メタデータ・イベント・ノーツ属性/リンク・試聴・上書き/コピー保存・追加レベルの連続保存、再読込後のIndexedDB保持、原本不変）が通過。Save失敗時は`working.saved()`を呼ばないためdirty保持（コード確認、`save`のcatchでstatusのみ変更）。別Map切替はfull-browserでパック/難易度/ALL間の遷移＋保存で確認。
- [x] Add Song/Level、空のdraft（現状parseRowsは空譜面を除外）、Map名/難易度名/レベル/BPM/初期offset、並べ替え・コピー・削除・全削除などのメタデータ操作。Package管理のリネームと混同しない。
  - 2026-12-21: `parseRows(...,{includeEmpty:true})`で空譜面を保持し、`openChartEdit`はnotes 0件を許可、`native-map` v2とScratch行変換も0ノーツを許容（`tools/editor-model.test.mjs` / `native-map.test.mjs` / `rlmap.test.mjs`）。ピッカーEDIT ONで「+ 新しい曲」（曲一覧/ALL）「+ 難易度を追加」（パッケージ曲→難易度一覧）を追加し、空draftから保存すると独立したローカルMapになる（`editor-full-browser`）。Map情報シートでMap名・難易度名・レベル・BPM・初期offsetを編集（`updateMeta`、sortTitle/sortDifficulty更新）、全ノーツ削除（`removeAllNotes`）、コピー保存（`<Map名> - cpy`、衝突時 ` - cpy 2`…）、上書き保存、draft複製を実装。パッケージ内の曲行の手動並べ替えは未実装（ピッカーのSong/ALL/難易度ソートで代替）。Package管理のリネームとは別操作（`updateMeta`はドラフトのみ）。
- [x] ノート編集拡張: 幅/高さ、inspect/属性・flags、リンク作成・編集・分岐・削除、guide line編集。現行の基本EDITではリンク中ノートの変更を拒否するため、壊さず機能拡張する。
  - 2026-12-21: ユーザー実機指摘（12:50）を受けリンク中ノーツの変更拒否を撤廃。`move`/`toggle`/`toggleNote`/`removeSelected`/`updateNote`/`moveMany`がリンク中ノーツも編集でき、削除時は接続エッジと残るノーツの`links`参照を整合的に除去、undoで復元（`editor-model.test.mjs` / `editor-history.test.mjs` / `editor-styles-undo-browser.test.mjs`）。属性シートで拍/レーン/幅/高さ編集、リンク元/先のflags表示、リンク追加（1本のリンク元から複数リンク先への分岐可）・解除・`setLinks`全解除、複数選択への幅/高さ一括適用、NODENOTEの幅プリセット(0.5/1/1.5/2/3)。ガイドラインはイベント編集のGuideタブから追加/更新/削除でき、NODENOTEではダイヤとリンク線で可視化。`editor-full-browser`が412×915で幅/高さ変更・リンク追加・書き出し保持を確認。
- [x] BPM・speed（停止/逆走/ジャンプを含む）・camera・colorイベントの編集、既存イベントの保存/書き出し。読み込み済みイベント対応と編集機能を区別する。
  - 2026-12-21: Map情報シートのイベント編集タブでtempo/speed/camera/colors/guidesを追加・更新・削除（`addEvent`/`updateEvent`/`removeEvent`、拍順に安定ソート、拍と値の検証：BPM 0<v≤1000、速度 0=停止/負=逆走/99999・999999=ジャンプを許容する±1e100、他はスラッシュ・改行禁止）。イベントもundo/redoスナップショットに含む。既存イベントは読み込み・保存・`.rlmap`書き出しで保持（`editor-full-browser`でBPM 190、speed [2,0][3,-1][5,99999]、camera/color/guide各1件がexportに一致）。`native-map`の速度上限を1e100へ緩和（ジャンプ値の書き出し対応）。読み込み済みイベントの再生時対応（既存のWASM/Canvas消費）は本変更で変えていない。
- [x] 編集位置/先頭からの試聴・再生、編集への復帰、音源追加/変更と保存/exportの通し検証。
  - 2026-12-21: エディタードックに「この位置から試聴」「先頭から試聴」を追加。`app.mjs`の`preview`が音源（選択音源/編集コピー/元音源/Package/内蔵）を解決し、`tempoBeatSpanMs`とchart.offsetから拍位置の音源秒を求め、`AudioBufferSourceNode`で再生、再押下で停止して編集へ復帰、終了時は`onEnd`で状態解除（音源なし/位置が音源外はステータス表示）。`editor-full-browser`で音源追加→この位置/先頭の試聴→停止→保存・exportの通しを確認。
- [x] Export: rlmap/Scratch形式、合法的なテンプレート素材条件、Mod付き/非対応形式、別名保存、キャンセル、エラー、タッチメニュー、短い画面でのパネル到達性。ネイティブ/互換フォーマットのデータ損失を防ぐ。
  - 2026-12-21: `editor-full-browser`（412×915タッチ）で書き出しメニューをタップし`.rlmap`をダウンロード、メタデータ・全イベント・幅2/高さ10/リンク付きノーツ・6ノーツ/1エッジが欠落なく一致。短い画面（412×560）でも`.rlmap`ボタンが画面内に到達可能。`editor-export-mobile-browser`（Chromium、縦画面）でrlmap/Scratch形式・Mod付き譜面のScratch拒否メッセージを検証。既存の`editor-browser`はScratch書き出しラウンドトリップ（テンプレート環境変数がある場合）・`.rlmap`再読込・音源一致を確認。
- [x] EDIT OFF/ONの遷移、Song/ALL/難易度ソート、戻る位置、表示・ID・選択、保存後の更新を再確認。監査(1)は通常BackでEDIT OFFと確認（古い監査は異なる記述）。
  - 2026-12-21: EDITトグルは一覧を再描画して追加ボタンを出し、エディター終了でEDIT OFF（`editor-browser` / `editor-full-browser`）。ソートは既存`tools/original-picker-sort.test.mjs`と`editor-full-browser`のALL→パック→曲→難易度遷移・保存後の一覧更新で確認。指定タイミングでの戻る位置復元は既存の`showSongs/showDifficulties`復元ロジックを維持。

## P0 — 実機フィードバック（2026-12-21 12:50〜13:01 JST）

- [x] リンク中ノーツの変更拒否を撤廃し、移動・削除・コピペ・幅/高さ・属性・リンク編集/分岐/削除を可能に（リンク参照の整合性維持）。
  - 2026-12-21: `editor-model.mjs`から`locked()`拒否を撤廃、`detachNotes`が削除ノーツの接続エッジと残ノーツの`links`を整合的に除去、リンク中ノーツの削除も実行可能。`tools/editor-model.test.mjs` / `editor-history.test.mjs` / `editor-styles-undo-browser.test.mjs`を新仕様へ更新して通過。
- [x] モバイル実機相当（412×915タッチ）で縦スワイプによるタイムラインスクロール。
  - 2026-12-21: `web/editor-stage.mjs`のタッチ/ペンpointerを追加し、縦方向8px超のドラッグをタイムラインのパン（`base`連続更新＋慣性＋離指時スナップ）として処理、タップは従来どおり配置/選択、move中のノーツドラッグ・selectの矩形選択は維持。`tools/editor-mobile-scroll-browser.test.mjs`（CDPタッチスワイプで`data-scroll-beat`が進む→戻る、スワイプで履歴が増えない、タップ配置は可能、3スタイルすべてで新ツールが44px以上で画面内）が通過。
- [x] 保存時の「上書き保存」vs「コピーを保存（`<楽曲名> - cpy`、衝突時連番）」。
  - 2026-12-21: 保存ボタンで保存シートを開き、「上書き保存」（現在の編集コピーを更新、元のソース譜面は不変）と「コピーを保存」（新規idの独立ローカルMap、タイトル`<Map名> - cpy`、同名があれば ` - cpy 2`…）を選択可能。`editor-full-browser`で2回のコピー保存（`Mobile Song - cpy`, `Mobile Song - cpy 2`）と上書きでパック数・ID不変を確認、既存ブラウザテストは「上書き保存」選択へ更新して通過。
- [x] Edited譜面をノート配置ハッシュでソース譜面と別評価（記録分離）。
  - 2026-12-21: `play-records.mjs`に`noteLayoutHash(chart)`（拍/レーン/幅/高さ/リンク先位置のみを正規化するFNV-1a 2×32bit・16桁hex。BPM/offset/tempo/speed/camera/color/guide/メタ情報は除外、行順・id非依存）を追加。`playRecordKey(...,{edited:true})`は`[packId,songId,chartId,title,difficulty,'edited',layoutHash]`、未編集/原本は従来の鍵式を維持し、既存記録はレガシー鍵フォールバックで読込・統合（旧エントリは書き換えない）。`tools/play-records.test.mjs`（ハッシュ決定性・イベント非依存・幅/高さ/位置/リンク変更で変化・編集鍵分離・レガシーフォールバック）と`tools/editor-record-separation-browser.test.mjs`（Chromium：編集コピーを完走→layout hash入り記録のみ作成、ソース譜面はレガシー鍵で別記録、再編集後に新ハッシュ鍵が追加され旧記録・ソース記録が残る）が通過。
- [x] NODENOTEは実物`nodenote_1_0_2`準拠（暗色キャンバス・板ノート・X/Yグリッド・リンク/ガイド）。機能差なし。
  - 2026-12-21: 上記「P0 — EDIT/各Style」追記のとおり。スクショで板ノート・暗色テーマ・タイトル表示を確認。

## P1 — Map / Package / 楽曲・素材

- [ ] v22の名称統一（Map/Package、Ne:Laser）、ALLピッカー、独立Map/Package、管理UI・Studioカード/検索/ページングを実機で回帰。古いBeatMap/Pack用語の内部ID/互換フォーマットを不用意に改名しない。
- [ ] .rlmap / .rmpack / legacy chart+audio ZIP / SB3 / project.json のimport/export往復、ローカル音源、Shift_JIS、重複名、壊れたファイル・上限、削除、更新、キャッシュ保持、別Package同名Map、フォント・Modを検証。
- [ ] Boot時に必要な譜面/録音を準備する方式、選択曲の音声デコード、遅延読込、キャンセル、曲変更、キャッシュ、通信失敗、オフライン、ストレージquotaを実機で再検証。全楽曲を無差別に取得しない。
- [ ] 高スコア/順位/プレイ回数（ローカルブラウザストレージ）: 低スコア上書き禁止、別Map・別revisionの混同防止、削除範囲、自然終了のみカウント。リーダーボード/アカウントは独立した追加機能。
- [ ] 原作由来の音源・素材の配布権限を確認。権限不明の音源/原作プロジェクトは同梱しない。

## P1 — プレイ/音声/画面の精度

- [ ] 4キー・マルチタッチ・同時押し・複数リンク/分岐、スライド、誤タップ、フォーカス喪失、低FPS、変速・停止・逆走、入力時刻の境界を回帰。端末と比較できる数値根拠を残す。
- [ ] スコア/判定、結果、JUST/EARLY/LATE/MISS集計とタイミングフィードバック、結果OFFSET提案、SFX OFFSETの独立性、設定永続化を回帰。履歴(2501f66)では推薦offsetのNative 18/18・browser 3/3、閾値自体は未変更。
- [ ] SKIP INTRO と PRACTICE FC/AJ の設計/実装。docs/original-practice.md は参照トレースで実装ではない。Scratch特有の早送りをそのまま移植しない。ユーザーの「直接流す・準備時間」最新要望を優先し、開始時計/失敗時リスタート仕様を確定する。
- [ ] Title/START/Boot、曲選択、画面遷移、メニュープレビュー、結果・設定、画面比/Native/Full/Scratch、アニメーション、タッチ・キーボードを各実機で回帰。履歴にChromium/WPEの一部テスト合格あり、Safari/実機まで証明するものではない。
- [ ] 楽曲/SFX/メニュープレビュー音の同期、ゲイン・クロスフェード・設定反映・停止、再入場や連続再生、再開で二重再生しないことを確認する。タイトルBGMとPause UIなどの現行到達点を検証。

## P1 — Nyaitterアカウント連携（未統合の保存済みチェックポイント）

- [ ] recovery/nelaser-1a8ca07-nyaitter-account-link.patch をレビューし現行baseと統合。1a8ca07 / Server契約bdd50cd向けの独立パッチ。初期実装は unconfigured Worker API、browser interface、6契約テスト。未公開・未登録・未実連携。
- [ ] Account画面のCanvas UIとナビゲーションを独立して実装/検証。生産用host actor resolver、原子的ストレージadapter、専用registered app credential、正確なHTTPS callback設定が残る。
- [ ] PKCE S256、one-use state、same-origin/actor、期限、リプレイ/別actor/不正scope拒否、unlinkとin-flight callbackを再検証。profile:read最小権限、アクセストークンを保存しない、連携をhost認証と混同しない。鍵やcredentialをコミットしない。
- [ ] 上記確立後にオンラインスコア/Just% leaderboard の要件をユーザーと確認。連携未構成の既存ローカルプレイを壊さない。

## P2 — Mod と互換性の残課題

- [ ] chart-local Sprite3 / Hikkaku TypeScript / 専用API TypeScript 登録・エクスポートの互換性検証。TypeScript実行/静的変換は現在未対応、任意コード実行は不可。安全で限定されたランタイムを設計し、互換性を満たせない場合は明示して拒否。
- [ ] Modホストのブロック・変数リスト・描画・音声・入力・clone・拡張API・sandbox権限、イベント順序とパフォーマンスを個別に確認。登録できたことを再生互換と同義にしない。
- [ ] ブラウザ/端末マトリクス、低性能Android、iOS Safari、Chromium、WebKit、デスクトップ入力の通しQAと性能測定。テスト用fixtureと実譜面・実機の区別を維持。

## 根拠と最終状態

- 12/21 03:04〜03:12 JST: Edit UIの作り込み不足、各Styleの作り込み、未指示の機能も揃えるよう要求。03:07 Codex解禁/Astra-6.3指定（使用可否は環境次第。利用していないモデルを利用したと主張しない）。
- 03:13: Scratch由来の早送り不要、直接再生＋準備時間「4Beatsくらい?」。03:14: 一時停止。03:17: タイミングバー、設定でJust%表示、リーダーボード向け0ms=100・Miss境界=0の精密判定。本人はこれが最後の有効な要求と確認。
- 06:24 JST 実機フィードバック（スクショ付き）: 「HTMLは許さん」→ Pause UI を完全 Canvas 化。「あと4Beatsは一時停止解除のときであって開始時は違うよ!開始時は本家と同じ余裕持った時間だよ!」→ 開始時は本家準拠の4秒プリロール、4 Beats は Resume のカウントインに限定。06:29: タイミングバー色（JUST緑/EARLY・LATE黄/MISS赤）、叩いた位置の残像履歴（1.5〜2.5秒フェード）、Long完了/破断をタイミングバー対象外に。06:30: タイミングバーは既定OFF、設定「表示」タブでON（Just%と同列）。06:31: Miss判定表示文字が本家と違う→本家 project.json/衣装（just/early/lateグリフ、:miss: X衣装）と照合して修正。06:57: レート制限対策で Dev ブランチ（fix/pause-canvas-and-leadin）へ小単位コミット＆プッシュ。
- 保存済みの編集監査: RustLaser-original-EDIT-audit.md、RustLaser-original-EDIT-audit(1).md、コード内 docs/native-editor-core.md。後者の監査を優先。
- アカウント連携: NeLaser-Nyaitter-account-link-evidence.zip（READMEとパッチをrecoveryに保持）。旧base suite 124 pass/126 skip/3 fail。3失敗は未変更baseでも再現（Studio paging shape、packed player phase、rlmap oversized fixture）。現行版でも再測定する。
- 回収後の限定テスト: 21 pass, 2 skip（mobile export browser）。Rust/WASMビルド、全Suite、実機、サイト再公開は未実施。公開版v22のGitソースと回収された差分は別途保全済み。
- これは取得できたログと証拠に基づく引継ぎ。未取得のDots内部ログ/ファイルが戻ったら項目を追加・修正する。最新の実装状況ではなく、確認できた最後の要求までを網羅することが目標。
