# Ne:013 / Ne:Laser の開発引き継ぎ

2026年12月22日 JST ・ [3リポジトリの組み合わせ](https://github.com/nyantorusabu/NHub/blob/dev/HANDOFF.md) ・ [Ne:Server](https://github.com/nyantorusabu/NServer/blob/dev/HANDOFF.md)

開発は `dev` から再開する。復元した[ソース 8e81891](https://github.com/nyantorusabu/NLaser/commit/8e818919613802f85e0c102ef3a621e301a11f0b) は GitHub の `main`（`e3b5dba`）と `integration/ne-next-ranked`（`a7b3f92`）を親に持つ。旧サイトの書き出しページも残した。今回の作業範囲は GitHub への保存と再開手順の整理まで。

## まず確認すること

1. 開発版で報告された「1譜面しか出ない」「タイトルBGMが鳴らない」を、NHub の固定先から作った版で再確認する。カタログの収録数、画面で選べる数、実際に音声を取得して遊べる数を分けて記録する。今回の静的検査では19曲分の29譜面を読めた。音声の配信状況は未確認。
2. 選曲左側の操作エリアのアニメーション、Pack 選択がまだ先に出る導線、白地で読めない設定タブを確認する。統合済みの当たり判定とカードの修正だけでこれらの報告を完了扱いにしない。NHub の既存の `playtest/` とこのソースからの組み立てを区別する。
3. 初期値オフの「設定 → 表示 → 開始前4カウント」をオンにする。最初の有効ノートの4拍前から上部中央に 4・3・2・1 を表示し、各拍に1音。初ノート、再開、録画に余計な1音が出ないか、変拍、SKIP、Retry、練習と併せて確認する。
4. 旧取得経路を仮定しているテスト4件を、下記の再現方法で確認する。音声とスタジオの取得先は [scratch-relay.mjs](web/scratch-relay.mjs) と [Ne:Server の仕様](https://github.com/nyantorusabu/NServer/blob/dev/docs/scratch-relay-discovery.md) を照合する。

## 回収した範囲

Dot の作業ディレクトリには直接アクセスできなかった。保存済み Git bundle、メール形式のパッチ、差分ファイルを基に復元した。保存されていない編集や未追跡ファイルは照合できない。表の短い識別子は元の作業版を指し、GitHub で直接チェックアウトできるとは限らない。

| 元の作業版 | 取り込んだ内容 |
| --- | --- |
| `9d6d3c2` → `7e37889` → `814cbf26` | Note 入力、記録、Edit、投稿、順位、検索、移行、WebKit のタイトル描画、設定ボタン、音源時計と再開音 |
| `677d8495` | `56c3a64` の初回カウント、`fc1a867` の旧譜面イベントとリンク可視性、`92a893f` の静的資産参照、16・17項目の設定互換 |
| `bc2eb16` → `fb00edc` → `b5c2dc6` → `5f3f7cb` → `a88791b` | 選曲の調整幅と左列、NODENOTE カード、タイトルのバージョン表示とテスト |
| `bd0db88a` | リプレイの WebM 出力、エンコーダー待機、縦横サイズの丸め、実出力を調べるテスト |
| `087984a` → `7f791488` | 旧 `/migration/` の設定書き出しと17項目のスキーマ |

重複した差分は1回だけ取り込んだ。選曲の競合ではスタイル別の描画と入力矩形を揃えた版を採用し、設定同期テストと各作業の記録を残した。旧版と現行版で共通の設定スキーマ、Ne:Server と共通の設定通信処理および譜面パーサーはファイル単位で一致した。

## 再現方法

Node.js 24、Rust 1.93.0、`wasm32-unknown-unknown` を使う。原典の JSON を手元で用意できる場合は `NE_RELASER_REFERENCE_FILE` に絶対パスを設定する。未設定時は取得スクリプトが Ne:Server のリレーを使う。出力先には新規のパスを渡す。

```sh
ref_dir=$(mktemp -d)
sh tools/fetch-original.sh "$ref_dir/project.json"
cargo test --locked
RELASER_REFERENCE="$ref_dir/project.json" sh build.sh
node tools/package.mjs
node --test --test-concurrency=4 tools/*.test.mjs
node --test tools/core.test.mjs tools/original-audio.test.mjs
```

テストの既定経路はルート。サブパス用の梱包は `node tools/package.mjs --game-mount` で別途生成する。Hub と組み合わせる静的ファイルは `web-dist/` を使う。各ブラウザーテストで必要な `RELASER_BROWSER_DEPS`、`RELASER_CHROMIUM_PATH`、`RELASER_WEBKIT_PATH`、原典ファイルは実行環境に合わせる。

## 今回の検証と残件

- Node.js 24.24.0 で起動用の梱包を作成し、ルート用のテスト493件中276件成功、4件失敗、213件スキップ。比較用の `9d6d3c2` でも同名4件の失敗を再現した。
- `tools/core.test.mjs` の2件は Trampoline を介した取得とページ分割を想定している。現実装が受け取るのはリレーからのページ情報付きオブジェクト。 `tools/original-audio.test.mjs` の2件は旧ホストと旧引数を想定している。現在の `loadScratchAudio` は先頭引数にプロジェクトIDを取る。
- 本環境では Rust の再コンパイルと原典からの再抽出を実施できなかった。保存済みテスト用 WASM と別保存のゲーム内 WASM の一致、Rust ソースの一致を確認し、保存済みの譜面データを使った。生成物はコミットしていない。
- Chromium 実行ファイルがなく、ブラウザー試験は起動前に停止した。WebKit、実機、実音源、実サービスのログイン、配信状態も今回の検証には含まない。過去の個別候補での結果は [Tasks.md](Tasks.md) に残している。
