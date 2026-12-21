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
- [x] Undo/Redo と履歴境界（Save/Discard/新規 draft）、選択/範囲選択、複数ノート、コピー/貼付の回収と検証。リンク・イベントの参照を壊さない。既存ノーツの順序と安定IDを維持。
  - 2026-12-21: 履歴は1編集1件でノーツ・リンク・Mod・選択を復元し、Saveで履歴をクリア、新規draftは履歴なし。Ctrl+Z/Ctrl+Y/Ctrl+Shift+Z、元に戻す/やり直すボタン、選択モードのクリック/矩形ドラッグ、Ctrl+A、Delete/Backspace、Ctrl+C/Ctrl+V（ローカルクリップボードとシステムクリップボードのJSON検証、衝突時は選択末尾+1拍へフォールバック）を実装。コピー/貼付は選択内のリンク参照を新しい安定IDへ張り替え、元のリンク・ID・並び順を不変に保ち、保護されたリンク中ノーツの変更拒否は維持。`tools/editor-history.test.mjs`（10テスト：履歴境界・選択/矩形・コピペのリンク参照/安定ID/順序・不正クリップボード拒否・一括移動・リンク作成）と`tools/editor-styles-undo-browser.test.mjs`（Ctrl+Z/Y/Shift+Z、ボタン、矩形選択、Ctrl+C/V、Delete/undo、リンク作成、.rlmap書き出しでID/リンク/順序/小数レーン確認、2回保存、リロード後の復元）が通過。
- [ ] 基本EDITループを通しで再検証: EDIT ON→選択Map→編集→Save/Discard/Cancel→再開→EDIT OFFで再生→reload後もIndexedDBに残る。原本不変、dirty保持、連続保存、失敗時・別Map切替の挙動。
- [ ] Add Song/Level、空のdraft（現状parseRowsは空譜面を除外）、Map名/難易度名/レベル/BPM/初期offset、並べ替え・コピー・削除・全削除などのメタデータ操作。Package管理のリネームと混同しない。
- [ ] ノート編集拡張: 幅/高さ、inspect/属性・flags、リンク作成・編集・分岐・削除、guide line編集。現行の基本EDITではリンク中ノートの変更を拒否するため、壊さず機能拡張する。
- [ ] BPM・speed（停止/逆走/ジャンプを含む）・camera・colorイベントの編集、既存イベントの保存/書き出し。読み込み済みイベント対応と編集機能を区別する。
- [ ] 編集位置/先頭からの試聴・再生、編集への復帰、音源追加/変更と保存/exportの通し検証。
- [ ] Export: rlmap/Scratch形式、合法的なテンプレート素材条件、Mod付き/非対応形式、別名保存、キャンセル、エラー、タッチメニュー、短い画面でのパネル到達性。ネイティブ/互換フォーマットのデータ損失を防ぐ。
- [ ] EDIT OFF/ONの遷移、Song/ALL/難易度ソート、戻る位置、表示・ID・選択、保存後の更新を再確認。監査(1)は通常BackでEDIT OFFと確認（古い監査は異なる記述）。

## P1 — Map / Package / 楽曲・素材

- [ ] v22の名称統一（Map/Package、Ne:Laser）、ALLピッカー、独立Map/Package、管理UI・Studioカード/検索/ページングを実機で回帰。古いBeatMap/Pack用語の内部ID/互換フォーマットを不用意に改名しない。
- [ ] .rlmap / .rmpack / legacy chart+audio ZIP / SB3 / project.json のimport/export往復、ローカル音源、Shift_JIS、重複名、壊れたファイル・上限、削除、更新、キャッシュ保持、別Package同名Map、フォント・Modを検証。
- [ ] Boot時に必要な譜面/録音を準備する方式、選択曲の音声デコード、遅延読込、キャンセル、曲変更、キャッシュ、通信失敗、オフライン、ストレージquotaを実機で再検証。全楽曲を無差別に取得しない。
- [ ] 高スコア/順位/プレイ回数（ローカルブラウザストレージ）: 低スコア上書き禁止、別Map・別revisionの混同防止、削除範囲、自然終了のみカウント。リーダーボード/アカウントは独立した追加機能。
  - 2026-12-21 回帰確認: `tools/play-records.test.mjs` 3件（低スコアでbest/rank不変・plays加算、pack/song/difficulty/revision分離、Just%独立4要素目と旧3要素互換）、`tools/play-records-browser.test.mjs`（結果で1回だけ保存・難易度分離・再起動後復元）、`tools/pause-browser.test.mjs`（pause/retry/exitの未完了プレイは記録を変えない）、`tools/skip-intro-practice-browser.test.mjs`（PRACTICEで再スタートした部分走は記録しない、自然完走のSKIP INTROはフル譜面分母スコア666667/Fで1回記録）。削除範囲のブラウザテスト `manage-beatmap-browser` は未変更mainでも失敗（環境依存）のため未チェックのまま。Edit譜面のノート配置ハッシュ記録分離は別ブランチ要件。
- [ ] SKIP INTRO/PRACTICE の部分走記録とオンラインリーダーボードの扱い（Just%分母・スキップ済みノーツの扱い）はリーダーボード仕様とあわせて未確定。
- [ ] 原作由来の音源・素材の配布権限を確認。権限不明の音源/原作プロジェクトは同梱しない。

## P1 — プレイ/音声/画面の精度

- [x] 4キー・マルチタッチ・同時押し・複数リンク/分岐、スライド、誤タップ、フォーカス喪失、低FPS、変速・停止・逆走、入力時刻の境界を回帰。端末と比較できる数値根拠を残す。
  - 2026-12-21: `tools/p1-play-regression.test.mjs` 6件を追加して通過。入力境界は WASM 直接検証で 866ms 判定なし / 867(−133)・899(−101) kind4 / 900(−100)・933(−67) EARLY2 / 934(−66)・1066(+66) JUST1 / 1067(+67)・1100(+100) LATE3 / 1101(+101)・1134(時間切れ) kind4、空打ち・誤レーンは判定0。4キー同時押し=4 JUST/1,000,000/AJ rank、片押しは残り3 MISS、2本指equalマスク 1|8 が lane1/4 を同時ヒット。60fps(10ms,281frame)/5fps(200ms,15frame)/600ms空白の3走でイベント列 `[JUST×3, link完走JUST, MISS]`・stats `[4,0,1,0]`・score 800000 が一致し空白は1回だけMISS。120→240BPM変速・speed 0停止・−1逆走で作者note時刻2385/2635msと判定JUST不変、position差0/−250ms。複数リンク/分岐は `tools/link-topology.test.mjs` 8件（合流・親MISS・joint回復・同時刻チェーン・逆走リンク・全29原曲）、スライド/保持は `tools/frame-input.test.mjs` 3件・Rust `linking_across_lanes_and_lost_contact`・`held-laser` 2件、フォーカス喪失/バックグラウンドは `tools/pause-browser.test.mjs`（blur→pause、count-in中hiddenキャンセル）、タッチ区画/rearmは `tools/mobile-entry.test.mjs` 1〜3件が通過。`nyankotouch-slide-browser`・`mobile-entry`#4（タッチ通し）のChromiumブラウザテストは未変更main(eca9e4d)でも同一失敗（環境依存）のため実機タッチ通しは未証明。詳細: `docs/p1-skip-intro-practice.md`。
- [x] スコア/判定、結果、JUST/EARLY/LATE/MISS集計とタイミングフィードバック、結果OFFSET提案、SFX OFFSETの独立性、設定永続化を回帰。履歴(2501f66)では推薦offsetのNative 18/18・browser 3/3、閾値自体は未変更。
  - 2026-12-21: `tools/p1-play-regression.test.mjs` で JUST+25/+25/LATE+80ms→推薦OFFSET delta +43、MISSは平均に入らず43不変、score 625000/rank F、JUST/EARLY/LATE/MISS集計を確認。既存 `tools/score.test.mjs`・`tools/playfield.test.mjs` 14件・`tools/playback-judgment-browser.test.mjs`・`tools/result-stage-browser.test.mjs` 3件（結果画面・推薦OFFSETは自動適用しない line150）・`tools/timing-just-browser.test.mjs`（Just%/タイミングバー/設定永続化）・`tools/settings-stage-browser.test.mjs` が通過。SFX OFFSET は `tools/settings-sfx-offset-browser.test.mjs` の単体1件（10msグリッド・`rustlaser-sfx-offset`のみ書込・判定OFFSETと独立）が通過（同ファイルのChromium UIテストは未変更mainでも失敗）。設定永続化は pause/timing-just/settings-stage と `tools/skip-intro-practice-browser.test.mjs`（SKIP INTRO/PRACTICEの保存値・再読込シード）で確認。
- [x] SKIP INTRO と PRACTICE FC/AJ の設計/実装。docs/original-practice.md は参照トレースで実装ではない。Scratch特有の早送りをそのまま移植しない。ユーザーの「直接流す・準備時間」最新要望を優先し、開始時計/失敗時リスタート仕様を確定する。
  - 2026-12-21: Scratchのpitch早送りは移植せず「直接シーク再生＋4秒プリロール（0.2sスケジュール先行）」で実装。`web/playback-clock.mjs` に `skipIntroStart`（skipはbeat0後のchart ms、targetAudio=offset+skip、startAt=epoch+max(0.2,4−target/1000)、audioStartMs=max(0,target−3800)、audioOrigin=startAt−audioStartMs/1000、目標は常に開始4秒後、録音長超過/非import/練習メーターは通常開始へフォールバック）。WASM `skip_before(timeMs)` を追加し、しきい値前ノーツは状態5・判定/スコア/コンボ/OFFSETサンプルなしで通過、跨ぐリンクはDone＋対象を通常ノーツへdetach、`chart_combo`は不変（6中4JUST=666667/Fでスキップによるスコア膨張なし）、`reset()`で復元。`web/sfx.mjs` の cue startに `fromMs` を追加しスキップ済みcueを予約しない。`web/practice-mode.mjs` を追加（`rustlaser-skip-intro-ms` 0..9999秒Scratch-round、`rustlaser-practice-mode` off/fc/aj、cycle `-→FC→AJ→-`、FC=MISS・AJ=非JUSTで失敗、rewind=max(判定ノーツchart位置−1500,0)、fade 500ms・alpha=fade/0.75 clamp・fade>1で再開）。picker左レールにCanvas描画＋ネイティブ入力層でSKIP INTRO欄とPRACTICE切替を追加。PRACTICE失敗時は音源/cue停止・入力クリア・記録破棄（部分走は記録しない）、0.5s白フェード後 `wasm.reset()`＋HUD/Just%/ティック初期化し同じ `skipIntroStart`/`skip_before` で4秒準備つき再開。Pause/Resumeは `audioOrigin` で整合し4拍カウントイン維持。テスト: Rust 26 passed（`skip_before`新規）、`tools/playback-clock.test.mjs` 4件（全29原曲のskip不変条件含む）、`tools/practice-mode.test.mjs` 5件、`tools/skip-intro-practice-browser.test.mjs` Chromium 2件通過（WPEは未設定で2 SKIP）— 具体数値（offset140/skip5000→when0.2/offset1.34、cue4件、4JUST/666667/F/記録[666667,'F',1,100]、FC EARLY許容→MISSでfade0.5/1.0→+550ms再開、AJ EARLY/MISS即再開・rewind1000→when+0.2/offset0.2・5JUST/833333/C・記録空）は `docs/p1-skip-intro-practice.md`。`web/play-records.mjs` は未変更（既存キー形式・4要素目Just%互換を維持）。スクリーンショット: `/workspace/work/nlaser_screenshots/p1_picker_skip_practice.png`, `p1_skip_intro_playing.png`, `p1_practice_fade.png`, `p1_practice_restart.png`。
- [ ] Title/START/Boot、曲選択、画面遷移、メニュープレビュー、結果・設定、画面比/Native/Full/Scratch、アニメーション、タッチ・キーボードを各実機で回帰。履歴にChromium/WPEの一部テスト合格あり、Safari/実機まで証明するものではない。
  - 2026-12-21 部分: Chromiumで `boot-browser`・`title-sequence-browser`・`title-menu-landing-browser`・`title-audio-browser`・`picker-motion-browser`・`screen-mode-browser`・`play-first-frame-browser`・`result-stage-browser`・`settings-stage-browser` が通過。`menu-preview-browser`・`options-extras-browser`・`settings-focus-browser`・`official-start-browser`・`picker-all-maps-browser`・`play-entry-browser`#2 は未変更mainでも同一失敗。WPE/実機/Safari 未検証のため未チェック。
- [x] 楽曲/SFX/メニュープレビュー音の同期、ゲイン・クロスフェード・設定反映・停止、再入場や連続再生、再開で二重再生しないことを確認する。タイトルBGMとPause UIなどの現行到達点を検証。
  - 2026-12-21: 決定論的テストで音声同期と単一再生を確認 — `tools/p1-play-regression.test.mjs` のメニュープレビュー検証（選択曲ごとにsource 1本、同一曲の再wake/再requestで増えない、曲切替で旧sourceを1回stopし新規1本、stop二重呼び出しは冪等）と `tools/sfx-browser.test.mjs` 5件（バンク・ミキサー1回・cueのdedupe/遅延破棄/取消・先行予約）・`tools/hit-sync-browser.test.mjs`（フレーム無しでも音楽時計にcue予約）・`tools/lead-in.test.mjs` 3件・`tools/title-music.test.mjs` 2件（タイトルBGMの単一起動・フェード・decode前退出）・`tools/title-audio-browser.test.mjs` 2件・`tools/pause-browser.test.mjs`（pauseで音源/cue停止、resumeで未来cueのみ再予約・二重再開ガード）・`tools/skip-intro-practice-browser.test.mjs`（skip cue時刻一致・skip済みcueなし・PRACTICE fade/restartで旧source/cue停止し新source 1本のみ）。`song-audio-browser`・`menu-preview-browser` のChromium実音声テストは未変更main(eca9e4d)でも同一失敗（環境依存）のため、実音源のメニュープレビュー・端末保存は未証明。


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
