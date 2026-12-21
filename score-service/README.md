# R04: リプレイ同時提出（未接続）

このコードは**公開ゲームと別**のNe:Server向け候補。Pagesにサーバー処理や資格情報を同梱しない。現行worker/accountはプロフィール表示用の `profile:read` のみ。ランキングの認証基盤・譜面登録台帳・サーバー常駐プロセスはこの枝にない。実在しないサービスを真似て成功を返したり、プレイ中の自動送信をしたりしない。採点結果は入力列と判定器の整合を示す。人間の手入力、本人の実演、端末や録画の真正性を証明するものではない。

**提出物**：ゲームの「スコアを送信」操作が構成された時のみ、`uploadReplayScore(replay,{configured:true,publishReplay:true,rankedChartId})` が同一オリジンの `POST /api/v1/score-submissions` へ `{schema:"nelaser-score-submission/v1",audience:"public-score-and-replay",rankedChartId,replay}` を送る。APIへは同じゲーム入力・判定バージョン・譜面ダイジェスト・結果が同じリクエストで届く。個人キー名、タッチ座標、ローカル所在、譜面、ユーザー音源、WebMは送らない。保存数0でも、リザルトで生存中のパケットを同じ方法で提出できる。これを用意できなければ送信不可。既存リザルトへの偽の送信ボタンは追加しない。

**受理**：

1. 同一オリジンでの明示POST、ゲーム用の実セッション＋専用の `nelaser:score:submit` grantを認証アダプターでチェックする。デモの認証プロバイダーやトークンのサンプルは提供しない。外部OAuthトークンをゲーム画面に返さない。
2. JSON UTF-8のみ、全受信サイズ4 MiB、最大120,000フレームと2,048回のポーズ。これはサーバー試作の上限でローカルの保存・再生可能上限とは別。長いプレイに対し入力を間引いて点を変えることはしない。超過は不受理。
3. サーバーの登録表が認可した不変のMap/難易度版IDと `chartDigest` の**両方**を照合。構成が同じ別の譜面を同じランキングに混ぜない。音源自体はこのダイジェストに含まれないため、曲や音源の差し替えも登録側が新しい版IDを発行する。Modに依存した未対応の版は公開ランキング対象外。
4. ビルド時に選んだ信頼済みRust/WASMのSHA-256を、サーバー設定内の期待値と照合してロードする（リクエストからバイナリやその期待値を受けない）。提出ごとの独立インスタンスに信頼する譜面をロード。ゲームと同じWASM・Just%計算に、記録されたFloat64時刻・4レーンの保持/押下を順に渡す。入力OFFSETやポーズ時間を二重に適用しない。全編結果条件（全判定＋結果フレーム到達）を満たすまで受理しない。スキップがノートにかからないイントロは可。ノートを飛ばしたプレイはローカル履歴には残せるがこの全編ランキングでは不可。申告結果と再計算が異なる場合は拒否。
5. SQLiteアダプターはスコアとリプレイを専用DBの**同一行に1回のINSERT**で保管し、完全に同一の提出の再送は同じIDを返す。本人はクライアントの入力でなく認証済みセッションから得る。旧バージョンで非公開だった行は非公開のまま。スコア・リプレイ公開を本人が選んで提出した行のみ、ゲームとNe:Hubで閲覧できる。ファイル容量、保存期間、アカウント離脱時の消去、掲載同意、監査ログに本文を残さない運用は実配備前の課題。

`201`=新規受理、`200`=同一提出の再送、`401/403`=認証・権限/Origin、`413/415`=サイズ・形式、`422`=リプレイ/譜面版/結果、`503`=未構成または保存不能。どれもオフラインで遊ぶ機能を止めない。処理時間/並列数/利用者別上限、WASMの隔離、信頼済み譜面の事前承認、監視・データ保管、実認証と同一オリジンproxyは接続前に別途検証。WebページのOriginヘッダーだけを本人認証にはしない。

## 共通読取契約（ゲームとNe:Hub、未配備）

- GET /api/v1/scoreboards?limit=20&offset=0 → `{scoreboards:[{rankedChartId,title,difficulty}],nextOffset}`。公開カタログからNe:013の登録対応譜面/難易度版を選ぶ。NODENOTEのコミュニティ譜面ファイル掲載は別機能で、NODENOTE結果・順位・リプレイは対応予定。
- GET /api/v1/scoreboards/{rankedChartId}/entries?limit=20&offset=0 → `{entries:[{submissionId,rankedChartId,position,score,rank,counts,justPercent}],nextOffset}`。positionは得点降順、同点はJust%降順、次は提出ID昇順。同一の再送を除く提出の一覧で自己ベストのみではない。rankはAJ等のゲームランク。未確認のプレイヤー名や内部actor_idを表示名として公開しない。
- GET /api/v1/scoreboards/{rankedChartId}/entries/{submissionId}/replay → `{submissionId,rankedChartId,replay}`。同じDB行を読む。別ボード、旧非公開行、未登録・取り下げ済みは404。動画は含まない。
- `authorizeRead` は既存サービス同様の閲覧範囲を返す。登録済み公開カタログと本人が公開のために提出した行の積集合で表示する。未構成503、権限なし403。送信時に「スコアとリプレイをゲームとNe:Hubで閲覧できる」旨を表示し、ローカル保存とは区別する。画面側が結果表示するための二重書き込みは不要。

## 再現

R01の `web/replay.mjs` が必要（R04は複製/別実装しない）。Node 24とRust wasm32ターゲットを使用。PagesのNode20ビルドにnode:sqliteを持ち込まない。

    cargo build --locked --offline --release --target wasm32-unknown-unknown
    node --test --test-reporter=tap score-service/test/submission.test.mjs

`NELASER_SCORE_TEST_WASM` で手元の検証用WASMを指定可能。ブラウザ試験まで回す場合はプロジェクトの `RELASER_BROWSER_DEPS`（playwright-coreとChromium）、`RELASER_WEBKIT_PATH`（WPE WebKit実行ファイル）も指定。すべて合成データ、一時的な専用DB、ブラウザー試験もloopbackのみ。本物のランキング・アカウント・スマートフォン実機の確認ではない。
