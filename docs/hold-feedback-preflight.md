# 長押しの評価文字・保持したままの復帰

基点: 最新ローカル統合 `integration/ne-next-ranked-source` の `ebcf7d1`。公開や限定環境は変更しない。本人の「ロングはミス以外評価テキスト不要」「始点はタップ」「経由はホールドしていれば取れる」を、既存判定を変えずに確認する。始点の手動タップは通常タップと同様に評価文字を表示する。ミス時の×、コンボ、リザルトは残す。

## 原作と原因

Re:LASER 2.17 Scratch 388537072、project.json SHA-256 `7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68`。中継完了は `main/my (type=linkJoint)` がスコアを記録し、`K) → @~ → [a → cb,` は該当リンクを終えるだけで文字は追加しない。手動始点は `mx (type=linkHead) → KP → a*~ / pR` が実際に `just` を200ms表示。破断は `[g → a-]` のMISS描画。始点は `a.;` が押し始め、失敗後の中継は `a,* → pZ → a/k` が現在の保持を見て、過去のMISSは残したまま次のリンクへ進む。

現行Rustの `Engine::score` は `kind!=4` の全成功を表示イベントに変換していた。判定源 `source == 1`（手動、キー/どちらのタッチ方式も共通）の成功だけ表示する。保持完了の内部JUST（source 2）・破断/取り逃しで明示的に出す×はそのまま。時間窓、長押しの復帰、入力、採点、リプレイ形式、音予約、Canvasレイアウトには差分なし。旧の独立テスト用枝にあった試行パッチの本体一行だけを現在の統合に適用。

## 再現・回帰

- 旧バンドルのWASMを `NE013_HOLD_LABEL_BASE_WASM` に指定。隔離した新規ディレクトリーで `RELASER_REFERENCE=... sh build.sh`、`node tools/package.mjs --game-mount`。 `RELASER_BROWSER_DEPS` と `RELASER_WEBKIT_PATH` にPlaywrightとWPEを指定し `node --test tools/hold-label-browser.test.mjs`。同一アプリ/資産を別々のlocalhostで起動し、旧側はWASMだけを対照に置換する。外部音源の通信は合成WAVに差し替え、再生時刻だけ制御。Playwrightで実タイトル→Package→Map→難易度と実キー操作、Canvasのアトラス／MISS衣装の描画命令と描画済み画素、結果の表示を確認する。原作素材や生成済み本体はパッチに含めない。
- 120 BPM。直線ロングの500ms始点は実タップで評価、1000ms中継と1500ms終点は押したまま成立して評価文字なし。2500msの通常タップは評価あり。破断パターンは1000msでD＋F、直後にDだけ離し、1220msにMISS。Fを離さず押し直しもせず、1500msの中継から再開して2000msで到着。後続通常タップも含め対照と結果を比較する。SKIPが始点側を切り離す例外は元の判定であり改変しない。
- `node --test tools/hold-recovery-contract.test.mjs tools/playfield.test.mjs` でWASMの保持、失敗済み終点の非復活、始点・SKIPの違い、原作実譜面とコマンドの比較を確認。旧WASMは `RELASER_HOLD_WASM` に指定。物理端末のタッチ、原作2.15.1、全譜面/全Style、音源権利・配信の合格とは別。

結果: Chromium 4:3 / WPE WebKit フルの実操作とも、旧は中継・終点・復帰後終点で各1回JUST表示、新は0回。消えたのは該当フレームの実画素でも確認（通常打・ロング始点・MISS・復帰中継の画素SHAは旧と一致）。全保持時は両版とも AJ・1000000点・JUST4/MISS0、破断からF保持のみで復帰する場合は両版とも750000点・JUST3/MISS1。Rust31、原作固定・WASM・描画合計18、旧WASMの保持/原作対照4とも合格。再生成した配信用静的ファイルはWASMのみ差分（旧 `c8199107…` → 新 `c444148e…`）。
