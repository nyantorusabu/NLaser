# AGENTS.md — Ne:Laser / NLaser

## 目的・引き継ぎ

- プロジェクト名称は **Ne:Laser**。リポジトリ: nyantorusabu/NLaser。従来の内部名 rustlaser とフォーマット識別子・ストレージIDは既存互換性のため残す。
- Web向け4レーン音楽ゲーム。Rust/WASMが判定・時刻・変速等の中核、JS/Canvas/Web Audioが表示・入力・音声・保存等を担当。既存のユーザー所有コードを引き継ぎ、機能互換を検証しつつ独自の使いやすいUXを作る。第三者のゲーム・素材・譜面を無断で複製/同梱しない。
- **Tasks.md** が残作業台帳。引き継ぎ以降も本人指示、比較対象の版、検証結果と残件を追記する。GitHubの現行mainを基点とし、旧Dots差分は根拠がある不足分のみ移植する。
- 回収基準はSites公開v22の f3956f7469a926e945f5ca114eb4669d9778fada + ローカル復元 eda2c27。Git履歴が新規移行先で異なってもソース基準はこれ。recovery/README.md 参照。完全な最新Dots作業領域ではない。
- recovery/ は原本パッチと根拠。未統合パッチをそのまま最新ソースと呼ばない。ユーザーが明示した優先度、最新要求、完了条件をTaskで更新する。

## 開発者の行動指針

- 所有者からの具体的指示と既存実装を最優先し、判断可能な範囲で自律的に進める。軽率な完成宣言をしない。UIの細かい作り込みを重視し、実操作で問題を探して一つずつ解消。
- 互換性とUXの質を両立する。新機能は使える状態で実装し、見た目だけのボタンや機能説明ばかりの画面、過剰なパネル・汎用UIを増やさない。既存の各Styleや画面構成との整合を守る。
- できる限り既存のコンポーネント、Canvas描画、入力時計、既存の保存とバリデーションを再利用する。独立した責務とテスト可能な関数を優先。不要な並行実装、重複、根拠のないリファクタリングを避ける。
- WebKit/iOSとAndroidを重視。画面比、ピクセル比、タッチ領域とCanvas座標、キーボード、ポインタ、低FPSを確認する。アニメーションや表示タイミングは入力/音源と独立に測定。
- 楽曲・譜面・音源の原本を破壊しない。編集はlocal working copyで、安定ID、リンク/イベント、metadata、Mod bytes、音源と保存トランザクションを維持。失敗時dirtyを消さない。
- 表示/判定/スコア/Just%を混同しない。AudioContext epoch、BPM、notesの時刻、判定OFFSET・SFX OFFSETを別責務のまま扱う。最新要求は曲開始は直接再生・原作に合わせた4秒プリロール。PauseからのResumeだけ4 Beats、タイミングバー、設定からJust%表示（0ms=100、Miss境界=0）。未定義の数式・集計分母は明文化してテストする。
- アカウント連携は独立機能で未構成状態でもプレイ可能に。秘密鍵/トークン/credential、個人データをリポジトリに保存しない。PKCE/state、actor binding、scope、unlinkなどをテスト。ユーザーの明示許可なしに公開範囲を変更しない。
- 本番を変更/公開する場合は意図・対象・成功した検証を確認する。現在のSitesは本人限定であり、勝手に一般公開しない。
- 指定のCodex/Astra-6.3等が利用可能なら尊重し、利用不可の場合はその旨を明記。架空のモデル利用・検証結果を報告しない。

## 構成

- `src/`: Rust core（score、リンク・判定、camera、title、motionなど）。
- `web/`: `app.mjs` UI orchestration、`playfield.mjs` 描画/判定表示、`playback-clock.mjs` 音源時計、`editor-model.mjs` / `editor-stage.mjs` / `editor-export-ui.mjs` 編集、`pack-library.mjs` / `native-map.mjs` / `package-formats.mjs` / `package-zip.mjs` / `play-records.mjs` 保存・形式・記録、各Stage modules。
- `worker/server.mjs`: packaged Worker / delivery。アカウント連携パッチは recovery 下、未統合。
- `tools/`: fixture、テスト、build/package関連。 `docs/`: 実装詳細と出典・監査。 `recovery/`: 回収証跡・未統合パッチ。
- `build.sh` → Rust WASM + web-dist、`node tools/package.mjs` → deployable dist。生成物・依存・キャッシュはGitにコミットしない。
- `.openai/hosting.json`: 既存Site IDのホスティング設定。サイトの再作成や別サイトへのデプロイを勝手に行わない。

## テスト/完了基準

1. `rustup target add wasm32-unknown-unknown`（必要時）、`cargo test --locked`、`sh build.sh`、`node tools/package.mjs`。
2. `node --test tools/*.test.mjs`。限定テストを先に行い、全体回帰を行う。browser fixtures は環境 `RELASER_BROWSER_DEPS`、必要に応じ `RELASER_WEBKIT_PATH` / `RELASER_SCRATCH_TEMPLATE` が必要。skipは合格ではない。
3. ネイティブ入力/タッチ、Chrome・WebKit、実機/画面サイズ、連続プレイ、リロード、音源の失敗・キャンセルを要件ごとに確認。UI機能は実際に操作する。テストの原本/fixture/version、結果、未検証点を記録。
4. `git diff --check`、差分レビュー、再現テスト、Task更新。作業単位ごとの意味のあるコミットをGitHubに保存する。ユーザーへの引継ぎをレート制限直前まで遅らせない。
5. 既存エラーと今回導入エラーを区別し、未完了・未確認を隠さない。Taskを完了にするには該当のテスト根拠を残す。仕様確認が必要な場合は質問し、他の作業は継続する。

## 永続化・作業ルール

- GitHubを今後の正本にする。変更を一時環境やDots固有ディレクトリに閉じ込めない。作業中でも適宜checkpoint、コミット、pushして回収可能にする。
- 既存repoを破壊的にforce pushしない。並行作業のbaseを記録し、競合は差分を保全して解決。未検証のパッチはrecovery/に置き、統合時にテストする。
- パッチを保存しただけで統合/公開済みとは言わない。ソース、テスト結果、残Task、必要な設定手順を同じリポジトリに残す。
