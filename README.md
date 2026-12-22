# How2NLaser
Ne:Laserは、NyankoAddonの開発者によって開発された、NyankoAddonの後継プロジェクトです。
Re:Laserの全てをScratchVM無しで!ついでにスマホで!ついでに低スペでも!

## 機能（2026-12-21 時点）

- Re:LASER の全譜面のプレイ（WASM プレイフィールド、タイミングバー、Just%、Canvas 一時停止 UI）
- SKIP INTRO / PRACTICE FC・AJ（直接シーク再生＋4秒プリロール、失敗時フェード再開。詳細: `docs/p1-skip-intro-practice.md`）
- 公式スタジオ（Scratch）からの譜面インポート、`.rlmap` / `.rmpack` / SB3 / project.json の読み書き
- エディタ（Re:013 / Ne:013 / NODENOTE スタイルと板ノート、全機能 Edit（リンク編集・イベント・試聴・上書き/コピー保存・モバイル縦スワイプ）、Undo/Redo、選択・コピー/貼付、保存・書き出し、編集譜面の layout hash 記録分離）
- 譜面ローカル Mod（Sprite3 / TSMod TypeScript / 専用 API TypeScript）の登録・原本保存と安全な限定ランタイム
- Nyaitter アカウント連携の 設定内の Canvas Account タブ（タイトル・選曲にショートカットなし。未構成でもローカルプレイはそのまま。詳細: `docs/nyaitter-account-link.md`）

## 安全な Mod ランタイム（P2）

詳細な仕様・対応/非対応の全リスト・上限値は `docs/mod-runtime.md` を参照。

- **登録時**: TypeScript は自前の字句/構文解析とホワイトリスト検証のみを行い、`eval` / `new Function` /
  動的 import は一切使いません。危険なホスト機能（DOM・ネットワーク・ストレージ・プロトタイプ）や
  未対応構文・未知 API は明示エラーで拒否し、行は追加されません。既存アーカイブ（`.rlmap`）を
  開くときは原本バイトを保持したまま `runtime:'rejected'` として扱います。
- **Sprite3**: ブロックのサブセット（イベント・制御・変数/リスト・演算子・プロシージャ・動き・
  見た目・調べる・音・ペン・クローン・`easyRenderer.line/rect/line3D` 拡張）を有界サンドボックスで
  実行します。未対応 opcode・別スプライトのプロシージャ・`easyRenderer.text/image/add` は
  コンパイル時に拒否します。
- **TSMod TypeScript**: `Project` / `tsmod/blocks` の対応サブセットを静的変換して Scratch 形
  スプライトを作り、同じブロックサンドボックスで実行します。`tsmod/assets`（IMAGES）・
  `defineProcedure` 等は未対応として拒否します。
- **専用 API TypeScript（`rustlaser`）**: `onStart` / `onSignal` / `onFrame` / `stop` と
  `draw`（line / rect / line3D）、`audio`、`input`、`host`（beat / camera / keys）を有界
  インタープリタで実行します。`draw.text` / `draw.image` は未対応として拒否します。
- **sandbox 権限**: `draw` / `audio` / `input` / `clone` / `motion` / `looks` / `host`。既定は
  すべて拒否で、権限外の呼び出しは `ModSandboxError` になります。
- **性能ガード**: tick あたりステップ上限、累計ステップ上限、ループ反復上限、再帰深さ上限、
  クローン数・リスト長・文字列長・描画行数・ブロック数上限。無限ループや高負荷でもページを
  固まらせず `ModBudgetError` を返します。
- **検証済み項目**: ブロック、変数/リスト、描画（20 セル行と `decodeModDrawCommands`）、
  音声（許可リスト）、入力（キー・マウス・タイマー・キーハットの一回発火）、クローン
  （ローカル複製・開始スクリプト・削除・上限）、拡張 API、sandbox 権限、イベント順序
  （グリーンフラッグ → ブロードキャスト大小文字無視・andWait）、性能ガードを、単体テストと
  Chromium テストで確認しています。
- **エクスポート**: `.rlmap` は 3 言語とも原本バイトをそのまま往復保存します。Scratch 書き出しは
  Mod 付き譜面を明示的に拒否します。TSMod は `buildScratchModCandidate` で Scratch 形ブロックへの
  変換まで検証します（画像・音声の素材バイトは TSMod ソースに無いため、SB3 コンテナ化には
  ホスト側の素材が別途必要）。`rustlaser-ts` は Scratch 等価物なし（`unsupported-language`）。
- **配線状況（2026-12-23、WS5）**: 再生ループへの接続は `web/mod-play.mjs` で済み、
  チュートリアル Mod（`MOD-playtutorial`、`start!` 譜面）は実プレイで有効
  （`app.mjs` の `MOD_PLAY_ENABLED=true`）。HOW2（`MOD-HOW2`、`modをつくる` 譜面）は
  スコア・色・キー状態の変数 API 経由で配線済みだが有効化は off
  （`MOD_HOW2_ENABLED=false`）。STG（`MOD-STG`）は `sensing_of` でコンパイル時に
  明示拒否されたままで、スコア書き込みは変数 API では対応しない（B5）。
  エディタの Mod プレビューは引き続き「再生未対応」表示のまま。
  `mod-renderer` は type 2（text）/ type 3（image）描画に対応済み。
  テスト用 fixture と実譜面・実機の区別は維持しています。

## 統合状態（2026-12-21）

`feat/p1-nyaitter-account`・`feat/p1-skip-practice-play`・`feat/p0-edit-full`・`feat/p2-mod-ts-runtime` を
`--no-ff` で `main` に統合済み。統合後に Rust/WASM ビルド、単体テスト
（playback-clock / practice-mode / pause-stage / just-percent / playfield / play-records / editor-model /
editor-viewport / editor-history / nyaitter-account-link / mod-ts / mod-ts-runtime / mod-block-runtime /
mod-sources / native-map / package-formats）と Chromium 回帰テスト（pause / timing-just / settings-stage /
result-stage / nyaitter-account / skip-intro-practice / p1-play-regression / editor-browser / editor-mod /
editor-mobile / editor-export-mobile / editor-styles-undo / editor-mobile-scroll / editor-full /
editor-record-separation / mod-runtime）がすべて通過。

## テスト結果（2026-12-21、`feat/p2-mod-ts-runtime` 作業時）

環境: Node v20.18.0、`RELASER_REFERENCE=./local-evidence/nlaser_ref/project.json`、
`RELASER_BROWSER_DEPS`（playwright-core + @sparticuz/chromium）、Chromium ヘッドレス。
WPE WebKit は `RELASER_WEBKIT_PATH` 未設定のため全 SKIP、`RELASER_NEKOIMAGE_REFERENCE` 未設定の
該当テストも SKIP。テストは `tools/*.test.mjs` を 1 ファイルずつ `node --test` で実行（95 ファイル）。

- **合計: 231 pass / 20 fail / 55 skip**（失敗・タイムアウトは 21 ファイル）。
- **今回の P2 作業で追加・更新した Mod テストはすべて通過**:
  - `mod-ts.test.mjs` 5 pass、`mod-ts-runtime.test.mjs` 5 pass、`mod-block-runtime.test.mjs` 8 pass、
    `mod-sources.test.mjs` 5 pass、`mod-runtime-browser.test.mjs` 1 pass（Chromium）
  - 既存の関連テスト: `editor-mod-browser.test.mjs` 1 pass / 1 skip（WPE）、
    `editor-export-mobile-browser.test.mjs` 1 pass / 1 skip（WPE）、`editor-history.test.mjs` 10 pass、
    `editor-model.test.mjs` 3 pass、`mod-host-state.test.mjs` 4 pass、`mod-inspect.test.mjs` 4 pass / 1 skip、
    `mod-renderer.test.mjs` 9 pass / 2 skip、`native-map.test.mjs` 8 pass、`package-formats.test.mjs` 3 pass。
  - `mod-renderer-browser.test.mjs` は失敗（`/playfield.mjs` の動的 import 失敗）。base の `main` でも
    同じ失敗を再現し、今回の変更とは無関係。
- **失敗 20 件はすべて base の `main` でも同じ失敗を再現**（今回の変更前から存在）:
  - 単体: `chart-guides`（数値差 1 件）、`core`（studio pagination 1 件）、
    `mobile-entry`（1 件）、`rlmap`（fixture の `file.slice` 1 件）
  - Chromium ブラウザ: `difficulty-prefetch-browser`、`download-cache-browser`、
    `manage-beatmap-browser`、`menu-preview-browser`、`nyankotouch-slide-browser`、
    `official-start-browser`、`options-extras-browser`、`picker-all-maps-browser`、
    `picker-exit-browser`（タイムアウト）、`play-back-browser`、`play-entry-browser`、
    `remote-audio-browser`、`settings-focus-browser`、`settings-sfx-offset-browser`、
    `settings-speed-browser`、`song-audio-browser`。
  - WPE WebKit の結果は今回も取得できていません（SKIP を合格として扱わない）。
- 実機（低性能 Android、iOS Safari、実機タッチ・聴感）での Mod ランタイム検証は未実施です。

## 旧 013 の保存データを書き出す

旧サイトを普段使っていたブラウザーで `https://013.nyaitter.jp/migration/` を開きます。旧ゲームの設定・対応するパッケージや譜面・割当音源・成績をファイルとして保存します。サーバーへ送信したり、旧サイトのデータを変更したりはしません。新サイトでは対応するパッケージを先に取り込み、その後に設定・成績を取り込みます。原本のない編集コピーなど、一部の作品は対象外です。
