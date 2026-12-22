# Ne:013 / Ne:Laser 開発台帳

## 2026-12-22 JST  ノートモードのタップ判定と視認性

- [x] タップ判定「ノート」の基本位置判定を緩める。ロングの中継ノートは通常ノートよりさらに緩める。時間判定の変更は今回の依頼に含めない。
- [x] ロング途中の中継ノートからでもタップを受け付ける。中継ノートを叩いたとき、リンクされていて横方向の許容範囲を満たす全ノートを高さにかかわらずヒット扱いにする。独立したノートや範囲外は巻き込まない。重複加点、分岐、逆向きリンク、入力位置の境界、リプレイ・サーバー再判定の一致を確認する。
  - 2026-12-22 WS0: 原因は3つ。(1) Rustの半フレーム条件が、1フレームだけのタップを窓の早い側で落としていた（中継・末尾・逆向きリンク先は `incoming_open>0` で判定ループ自体に入らなかった）。(2) JSの候補条件 `incoming_open==0` が、incoming が開いている中継をタップ対象から外していた。(3) 判定線上のタップが空中の面から 54〜89px 離れており、スロット24pxでは届かなかった。修正：タップはFAR窓（100ms）内で半フレーム条件なしに受付、incoming 辺は黙って閉じてタップ1回を1回だけ採点、解決済みの辺があれば再開のみで再採点なし、離散タップは判定線の面も試し、線を過ぎた候補は判定線で救済。時間窓（66/100/133ms）は変更なし。計測 `tools/note-touch-measure.mjs`：判定線タップの窓内ヒット率 24.2%→100%（62/62、480x360・412x915同一）、総合 in-rule 32.9%→78.3%。重複（同一ID2回で1回のみ採点）、分岐、逆向きリンク、入力位置の境界（高密度100ms間隔の最近時刻優先）は Rust 4件・JS 3件の新規テストで確認。リプレイは判定規則の変更のため `ne013-judge-note-v2`→`ne013-judge-note-v3` へ上げ、V2は再生のみ可・投稿不可とした。サーバー再判定はこのリポジトリにサーバー実装がなく未確認。ノートのリプレイ投稿は引き続き非対応。
- [x] 空中のノートは判定エリアにも薄く表示し、タップする横位置が分かるようにする。補助表示はノート数や判定を増やさない。縦横、レーン移動、カメラ変化時を確認する。
  - 2026-12-22 WS0: 薄い輪郭を地面の影から判定線における面そのもの（不透明度24%）へ変え、描く集合をタップ対象と一致させた。線を過ぎた候補も同じ救済条件で描く。480x360・412x915で計測一致、カメラ3姿勢×画面比3種で判定線タップの拾いを確認。表示だけの変更でノート数・判定は増えない。実機での見え方と、カメライベント中の実プレイは未確認。

## 2026-12-22 JST  公開経路とノート判定の進捗

- 第二本番に NServer 6e5a78a の公開中継を配置。Cloudflare 専用トンネル・ne-api.nyaitter.jp・既存013からの匿名GETを確認。Hubアカウント・採点・クラウド保存は独立した未配備の機能。公開直後のスタジオ検索は119件中18件解析済み。索引作成は継続。
- 5086d2c の本番配信で19音源をすべて中継から取得。Chromium縦画面で FILTER → ライアーダンサー abnormal 13 → スコア013173 → ポーズを確認。静的ファイルの一部は既存キャッシュ。Scratchへのクライアント直接接続は行わない。
- ノート位置の許容余白は通常18から24 CSS px、中継は40 CSS px。中継からの連動は同一リンク集合の横範囲内で処理し、判定時刻、Rust側の受付状態、リプレイのID上限は維持。空中ノートは時間窓内に判定面へ不透明度24%の輪郭を追加。ローカルのノートモードで同譜面をタッチ操作してスコア002291とポーズを確認。対象テスト55件成功。実機の感触、分岐する実譜面とオンライン再採点、全画面比での補助線を引き続き確認。

## 2026-12-22 JST  選曲・編集の統合

9fefed4 と 7100335 を統合。1 Map 1行、FILTER、NJust独立切替、インポート後の管理画面維持、色レーンと先頭再生の操作領域の重なりを修正。通信はNe:Server経由を維持。公開DNS未登録のため公開環境の初回起動は未確認。
ローカルの Ne:Server リレーと取得済みの音源を利用した Chromium 縦画面で選曲、絞り込み、ライアーダンサー abnormal 13 のタッチ入力、スコア004582と一時停止を確認。テスト時のAUTO画像は仮画像。元のWIP画像の公開確認は別途行う。
選択した9ファイルのテスト計50件成功（NServerの2件含む）。判定WASMはPages配信版 c444148e、参照版 7eff6921。全体回帰、実機、本家の全操作比較、リプレイと情報ダイアログ類の整理は未完了。

## 2026-12-22 JST の dev 復元

選曲・タイトル・音声・初回4カウント・旧譜面・設定同期・リプレイ動画と旧移行ページを統合。旧取得経路のテスト4件と実機確認が残る。 現在の起点と再現方法は [HANDOFF.md](HANDOFF.md) を参照。以下には統合前の履歴も含む。

## 現在の引き継ぎ順（2026-12-21 23:15 JST確認）

- 公開 GitHub main は `e84f1e5`、本人限定の別配信は v23。今回の候補は両方とも未配信。
- 作業の基点は横長Re:013統合 `1595369` → Pause出力時計 `08586fe` → この回帰試験のみの差分。以下に出る `00ea253` / `10a686c` は以前の基点で最新候補ではない。
- 技術判断はAstra-6.2 Ultra、またはCodexのAstra-6.3 Ultra。ねこちゃんは資料・再現・取込と報告を担当し、重要判断を単独で確定しない。配信の範囲・未確定の仕様は変更しない。
- D01/D02: Editの4:3比較は原寸の同一性を保つ。同じ比率の拡縮では論理座標を変えず、異なる比率のフルでは実編集域が広がることを確認。旧設定値 `full` は起動時に `native` へ移行し、タイトル最終フレームと選曲最初のリングは変換後の座標で確認する。
- D03: Pause再開は停止と同じ音声出力時計で判定し、録音とSEの予約自体は変更しない。元コードのWPEで停止位置より約38ms前を判定する試行を確認済み。実際のスピーカー出力、内蔵全曲は別の未確認事項。打音の出所・利用条件は2026-12-22の本人判断で永久に解決済み（Scratchの全アセットはCC-BY-SA 2.0、クレジットがあれば使えて、原作へのクレジットは既にある）— 再開しないこと。
- 今回の差分は試験3本と台帳だけ。タイトル遷移の旧フル移行はChromium/WPEの各4ケース（4:3、フル横・縦、旧値移行）、Edit単体17/17。120BPM・譜面OFFSET=0のモバイル合成譜面は初回4秒を基準にChromiumの実タッチ4/4。古い誤期待値や計時を修正した結果であり、本体・実機の動作を新たに変更したものではない。全スイート・ロング表示の並行実行タイムアウトは別に未確認。

## 追加の隔離候補：横長Re:013 Full（a7890ffとは別枝）

- [x] Astra-6.2 Ultra：同じ合成譜面の実描画で2案を比較。工具から第1レーンが491.92→254.31px、実編集幅が216.66→448.58px、高さ390px・縦4拍相当は不変の案を採用。譜面全体を等倍拡大する案は縦1.93拍になり同フレームのノートが欠けるので不採用。既存イベント列と操作レールに意味のある幅を割り当てる。
- [ ] 物理端末での持ち方、原作との全体・フレームの一致、全Style視覚受け入れ、本番配信は別。4:3原寸、変わらないStyle、左右端の入力とGuideの回帰は [比較・復元手順](docs/classic-full-wide.md) と検証結果を参照。

## 隔離統合チェックポイント（未公開）：D01 × D05 × UI Style

- 判断・コード照合：本人指定の Astra-6.2 Ultra。ねこちゃんは進捗整理、比較資料と結果の伝達。下の古い「合否: ねこちゃん」は重要判断の単独承認を意味しない。
- [x] 派生候補 D05 `00cf868` に、D01の赤丸5点、UI Style (Ne:Laser / NODENOTE)、Edit Style (Re:013 / Ne:013 / NODENOTE) を統合。Accountは設定内、Resourcesも維持。独立した既存保存キーを保つ。公開mainおよび限定Siteは変更なし。
- [x] Ne:013のモバイル編集：基点で落ちた既存Chromium/WPEの2件が双方合格（テストファイルの変更なし）。4:3付近1pxの変化・同率2倍も単体回帰に追加。Re:013のGuideは4:3/フルの両エンジンで、回転、MOVE、リンク保存、.rlmap / .sb3再読込まで確認（認可済み固定テンプレート・合成WAV）。
- [x] 追加で見つけた設定の不具合：SFX OFFSET見出しが前の行と重なり、Account連携ボタンは412px幅で実測37.77px。前者は見出し位置を分離、後者は同一比率で拡大縮小を揃えたまま粗いポインタの行高を改善。Account連携・戻る・解除は模擬先で双方合格。
- [ ] **D01は閉じない。** Re:013の横長では原寸レーンは維持したが、844×390の工具棚と譜面の間は約341px、4:3から可編集幅は増えない。機能上意味のある配置を原作比較・手の移動量で検討（Astra）。実機・全Styleの視覚受け入れは別。
- [ ] **D05全体も閉じない。** Guide MOVEは確認済みだが、原作のツール・ノート枠・目盛りに差がありエディター全機能の再現ではない。詳細、復元とQA手順: [full-guide-integration.md](docs/full-guide-integration.md)。


更新: 2026-12-21 21:17 JST。以下の「現行タスク」を判断の基準にする。後半は回収・試験の履歴。履歴のチェックは、その時の候補の状態であり、現行公開版の完了を意味しない。

## 状況と責任
- **公開版**: GitHub `nyantorusabu/NLaser` main `e84f1e5` → GitHub Pages `013.nyaitter.jp`。横長フォント取り込みと Clear Cache は公開済み。2つの画面モードも公開済みだが、**フルでUIが4:3に閉じ込められるため、画面モード全体は未完了**。
- **開発候補**: 全体は `00ea253`（Guide高さの実装 `45eb7dd`）。フル／選曲の独立候補は `10a686c`（公開版から分けて検証中）。全体候補には本家の残像・設定内Account・版数/Resources・EditやGuideの改善があるが、それだけで公開版の症状を消したとしない。本人限定配信はフォント修正版 v23。端末幅を模したヘッドレス試験と実機は別。
- **プロダクト判断**: Nekoduki_hara。原作から意図的に変える挙動、保留中の仕様、公開範囲・素材許諾の判断。既知の不具合の発見や、リリース直前の総点検を本人任せにしない。
- **責任者**: ねこちゃん。台帳、優先順位、担当の線引き、レビューと配信判断。本家と候補を見比べ、公開URLまで確かめて報告する。
- **技術責任者**: Ne:013担当Astra。原作コードからの移植方針、共通の座標・時計・描画・入力を守る判断、実装の統合。Astra 6.3 Ultraが使える場合は優先。使っていないモデル名を実績にしない。
- **実装/再現**: Solを作業単位で動的に割り当てる。同じファイルを複数人が同時に触らない。比較、QA、実装は独立した成果物を持ち、変更した本人の自己判定だけで完了にしない。
- **Nyaitter側**: 認証・アプリ領域・クラウド順位はNyaitterのサービス担当が責任を持つ。Ne:013担当はクライアントの体験と契約を守る。Museへの新規発注や本番反映はこの整理では行っていない。

## 現行タスク

### M01: game.nyaitter.jp/play/013/（Ne:Hubと移行）

- [ ] **Astra: ルート／許可したサブパス・同一オリジンのAccount経路**。Pagesにはweb-dist全体を配置、HubのActions/本番設定は担当別。元の013 Pagesは維持。同一オリジンの別パスをセキュリティ境界としない。[配信と移行マトリクス](docs/game-origin-migration.md)。
- [ ] 旧→新オリジンの端末内データの明示的な移行。既存設定・譜面・再生の検証、新環境の確認/競合/後戻りを実装と照合できること。認証・鍵・キャッシュ・自動投稿は対象外。旧を自動redirectしない。


### M02 / M03: 新旧オリジンの端末バックアップ

- [x] M02: 設定 → システムから手動ファイルで設定・内蔵ローカルスコア/Replayを移行する候補。出所のカタログSHA-256版、現行のスコアキー、リプレイの厳密な譜面ダイジェストを照合。未照合のPackage記録を黙って使わない。許可リスト・設定の非上書き・プレビュー/取消・重複保護。Chromium/WPEの別オリジン実ファイル往復2/2、単体4/4。配信は未実施。
- [x] M03のアーカイブ付き経路: 元ファイルを保存している .rmpack/.zip/.sb3/.rlmap v2 のPackage/Mapと割当音源を新IndexedDBへ。譜面、元アーカイブ、割当音源を消さずに同一ID競合・破損を拒否。記録はPackageの証明、スコアキー、Replayの譜面+実音源SHA-256を照合。Chromium ZIP / WPE RMPACKの二オリジン実移行2/2、SB3とrlmap v2を含む単体6/6。公開・実機は未検証。
- [ ] M04: 元ファイルがないStudio・Editorコピー・旧rlmap等を別途対応。原本アーカイブで代用せず、実際に保存された版とその所有音源／フォント／Modを照合。旧URLを閉じない。

### R01: リプレイ（2026-12-22 00:24 JSTの依頼）

- [x] **ローカル入力記録・直前結果・履歴の再生**（Astra、bd6ce7cから隔離）。WASMに実際に渡った全判定フレーム・順序と譜面版、OFFSET、実効SKIP、Pauseを記録。録音と譜面の版違いは拒否。保存は全Mapで初期5件、保持数0は現結果の視聴だけ。履歴の整理で譜面／音源を消さない。練習・中断・リプレイ視聴は追加記録／スコアを作らない。詳しくは [replay-v1.md](docs/replay-v1.md)。
- [ ] **WebM**（別枝担当）。360p初期値、360/720/1080を選択して保存。共通再生と録画フックを結線し、音・最終フレーム・取消・非対応ブラウザーを復号して検証。ローカル枝単体は録画/ダウンロード未結線。
- [ ] **スコア提出とランキング**（別枝担当）。リプレイがない提出をサーバーで拒否。登録譜面と採点版の照合、別WASMインスタンスで再計算し、クライアント値を権威にしない。設定0で画面を離れる前の当該記録だけ提出できるよう、結線時に確認。実機、配信、権利照合は別。

### P0: 次の配信より先に直す

- [ ] **D01 フルの座標・比率**｜主担当: Astra（表示・入力）、実装/計測: Sol、合否: ねこちゃん。
  - 不満: フルを選んでもUIが中央の4:3のまま、古い版では逆に字体やキーバインドが伸びる。縦横で空白、浮き、欠け、操作とのズレがある。
  - 正: 4:3は原寸設計どおり。フルは実際のUIの座標領域が利用可能な画面比に一致する。余白を白で塗る代替や旧モードの非等方引き伸ばしは禁止。同じ画面比なら大小は**一律の倍率差だけ**。解像度を理由に論理座標・部品寸法・部品間隔・構成を変えない。画面比が違っても操作のまとまりや文字・キー・レーンの形を壊さず、一覧・スクロール・タイムラインなど必要な領域だけ広げる。
  - 合格: 1280×720↔640×360、393×851↔786×1702を倍率で割り戻し、位置/間隔/寸法を比較。4:3↔フルと公開版↔候補も同条件で撮影。Package/選曲/難易度、設定、タイトル、Play/Pause、Result、Editで端・描画・タップ位置を確認。切替/回転で設定や選択を失わない。表示の合格を倍率ラベルやCanvasのCSS寸法だけで判定しない。
  - 20:35の本人答え合わせ（赤丸の指摘）: 選曲にACCOUNTが残る、左メニュー欄の右上が角張っている（本家は緩やかなカーブ）、並べ替えボタンの白地が台座からはみ出す、EDITの字が二重。設定はSFX OFFSETの指摘ではなく、フルで上段だけ横に伸び、下段のモード・タブ列が4:3相当の幅に残ること。下段は列全体の割り付けを利用幅に合わせる。文字・高さを非等方に伸ばさず、同じ画面比なら論理座標は同じ。
  - 本家照合: 選曲の原作実ブラウザキャプチャ（480×360、ID昇順）で水色の斜面から右辺への丸い接続を確認。2.17 project.json の MENU.draw.leftBar は該当部分を幅15の線2本と幅125の塗りで構成（l~ / C / ma）。現候補の単一の角張ったポリゴンと異なる。並べ替えは原作の白チップと灰色の台座を、端の輪郭を拡大して照合する。
  - 候補 `10a686c`: 選曲の余計なACCOUNT、左欄の丸み、並び替えの白地、EDITの二重描画、設定下段の幅を修正。Chromium/WPEの合成実操作で画素・並び替え・EDITのホバー/ON・同率拡縮と4:3を確認。設定Accountへの既存入口は保持。公開版・実機・すべてのStyleは未確認。
  - こちらの別所見: SFX OFFSETのラベル重なりとEDITがONで傾く箇所も、赤丸の意図とは分けて追う。見た目と入力の合否を分ける。スクリーンショットは全体だけでなく原寸/拡大で、文字の切れ、角の曲率、色面のはみ出し、列の両端の整列を個別に確認。
- [ ] **D02 原作の画面・アニメーション**｜主担当: Astra（原作描画/状態遷移）、比較素材とフレーム検証: Sol、目視: ねこちゃん。
  - 不満: タイトル二重再生・入り/間がない、遷移の暗転が余計、アセット/字形が似せただけ、設定やアイコンの部品が場違い。
  - 正: 原作の `project.json` の状態、衣装、座標、時刻、操作条件を先に移植。2.15.1と2.17は同じものとして比較しない。ロゴと許諾済みの画像は本家を使う。タイトルに設定/タイトルへ戻る導線を足さず、版数はタイトル、クレジットはResources。Manage Packageにはアニメを足さない。片丸は一覧行、単独ボタンには使わない。Accountは設定内だけ。
  - **UI StyleはEditと別**: 旧a8a67e6/9fc19e1から、Ne:Laser/NODENOTEのUI切替を独立候補 03e41d9 に復元。設定・Package／選曲／難易度が対象。NODENOTE 1.0.2の選曲実物ソースに基づく暗いヘッダー、斜めの角を落としたカード、アクセントと選択状態を適用。3つのEdit Styleは別の保存・入力で維持。Chromium/WPEで切替・再読込・縦横・クリック位置・保存を確認。Re:013の独立UI Style、タイトル・プレイ・リザルト等、実機と公開は未完了。エディタの既存同率座標テストにはベースでも再現する浮動小数点比較の失敗が1件あり、Style復元の合格で閉じない。
  - 合格: タイトル起動/START、Package→選曲→難易度と逆方向、設定/結果/編集を操作し、原作フレームの入り・止め・抜けを比較。二重再生、暗転、抜け、クリック空振りがない。候補で直した残像やフェードを含め、全画面一括で合格扱いにしない。
- [ ] **D03 音声と判定の基準**｜主担当: Astra（Rust/音声時計）、再現: Sol、耳と実操作: ねこちゃん。
  - 不満: 無音、音源とヒット音が別々にずれる、オフセットを合わせられない、押していないスクロールでもSE、カメラ演出でノートが取りづらい。
  - 正: 許諾済みのゲームSEをバンドル。譜面の録音と譜面由来ヒット音を同じ時計で扱い、MUSIC/SFX/判定のオフセットの役割を分離。開始は4秒、再開だけ4拍。Pause/Retry/Skipで二重に鳴らさない。Clickは成立した操作だけ。タップは全画面4領域、既定はカメラ変形前の固定、等幅固定と動的を別にし、指を押したまま隣レーンに入るのはタップと同じ扱い。カメラ外/意図的な変則配置を原作の判定と照合。
  - 合格: 内蔵曲とインポート曲で音源が出て、±オフセット・開始/再開・FC/AJで判定と音の時刻が合う。異なるBPM、横スライド、同時押しを試験。Just%・タイミングバーのローカル表示は候補で検証済み。物理端末・内蔵全曲の実音はまだ合格にしない。
  - ロング個別（最新統合 ebcf7d1 から隔離）: 原作2.17と揃え、成功した中継・終点にJUST文字を出さず、手動始点/単打とMISSの×を維持。押し直さず次の中継から復帰できる既存判定と結果を対照確認。判定・音・リプレイ形式は変更なし。再現と残件: [hold-feedback-preflight.md](docs/hold-feedback-preflight.md)。物理端末・公開は未検証。
- [ ] **D04 譜面の再現とフォント**｜主担当: Astra（Rust・互換層）、版別資料/fixtures: Sol、比較: ねこちゃん。
  - 不満: 本来非表示のノートが出る、未対応イベント由来の見た目違い、旧エディタのフォントや音源が取れない。
  - 正: Re-013拡張と各年代の創作譜面のコードから、変数/リスト名・形式・音声/フォント取得経路の互換表を作り、入口で形式を正規化。公開素材は対応済みの取得経路を使う。グリフ優先順は本家画像→インポート画像→美咲ゴシック→Noto。レンダリング/判定の初期化、非表示、カメラ、リンク、ガイド、速度/BPM/色は原作コードから対応し、最適化はその後。未対応を黙って読み飛ばさない。
  - D04個別: 原作2.17「KILL THE NIGHT / HARD」の `col/116/2/null/0/clear` により118拍以降のノート面が透明。Pause・再開準備で既定色のノート面2筆が出る旧版をChromium/WPEで再現、色の描画だけ直した候補は両方0筆で背景・黒レーン・隠れたリンクの判定を維持。D04全体は未完（原作ブロック・譜面・回帰: `docs/paused-chart-visibility.md`）。
  - 合格: 実譜面比較とイベント単位の確認。公開済みのScratch 1101359652の横長画像は回帰に残す。Guide時計・実Canvasに一部証拠あり。全世代全イベント互換は未確認。


  - 23:27 Astra-6.2 Ultra（固定08586fe）：『シャイニングスター EASY』の実録音と原作打音を取得済みバイトのローカル応答で再生。Chromium/WPEで両バスに音声波形、全149打音が同じAudioContextの計算時刻に予約されることを確認。実機聴感・他曲・本番通信とは別。
  - 打音の出典は2026-12-22の本人判断で永久に解決済み：Scratchにある全てのアセットはCC-BY-SA 2.0ライセンスで、クレジットがあれば使えて、既に原作へのクレジットがあるので含めてもよい。これ以上触れるのはやめて、この問題を再開しないこと。旧判断（出典未確定のため公開・本人限定配信は保留）はこの判断で上書きされ、無効。

### P1: 基本の再現を守りながら使いやすくする

- [ ] **D05 Re:013 Editと各Style**｜主担当: Astra（Editモデル/原作操作）、個別ツールと編集QA: Sol、見た目と操作数: ねこちゃん。
  - 不満: 謎のイベントパネル、重なりや欠落、既成ボタンを置いただけで本家より扱いにくい。
  - 正: Re:013は原作の直接配置/削除、ADDEVENTの4列、WRENCHの個別編集。EDITアイコンは既存衣装を一度だけ描き、傾くのはhoverでActiveではない。独自のNe:013・NODENOTEは他の良い編集体験を参考にしても、ノーツ/拍/リンクのモデルは共有。Ctrl+C/V、Undo/Redo、ズーム/分割、音声試聴・再生位置、タッチ、アセット取り込み、形式を明示した書き出しを通す。
  - 試聴の個別差分: 「先頭から試聴」とRe:013の拍0 PLAYが録音0.000秒になるよう、譜面拍からのシークと分離。Chromium/WPEで旧版0.190秒シーク→候補0.000秒、負OFFSET追加待ち解消、29拍の9.621755秒と停止時カーソル維持を確認。原作ブロック・対照条件は `docs/editor-recording-start.md`。再生中の譜面追従・停止位置からのPAUSE復帰などは別。
  - ビルド隔離: gate-contract側の既存 `web-dist` は共有キャッシュへのシンボリックリンク。再パック元にせず、新しい実ディレクトリーに固定バンドルから入力を生成する。固定済みの出力バンドルは比較用に読み取りのみ。
  - 直接イベント列、Guideの配置・リンク・高さは候補にあり。既存GuideのMOVEは独立枝 `dot/d05-guide-move` で検証済み。D01統合後に3 Styleでの実機タッチ、試聴と書き出しを再確認する。既存のGuideリンク・記録・音源は壊さない。NODENOTE譜面互換はD10で再検討。UI/Edit StyleのNODENOTE指定とは別。
- [ ] **D06 Package / 選曲 / 管理**｜主担当: Astra（画面と保存の整合）、Canvas部品/形式互換/Studio検証: Sol、導線: ねこちゃん。
  - 不満: パック選択と選曲の戻りが不自然、余計な小PACK/音源ボタン、素のHTMLフィルター、はみ出す並び替え、無音のまま取り込み完了。
  - 正: 入口はPackage一覧。ALLを先頭独立ボタン、1行1Map（難易度は次画面）、単体MapもALL、Manageは左の大きい導線、Packageはサムネイル。Package一覧に戻り先ヘッダーは置かず、選曲はヘッダーで戻る。設定内の譜面取り込みを管理へ移す。追加・削除を分け、選択削除はそのMapに属する素材も消すが共有素材は壊さない。絞り込みはCanvasモーダル、並べ替えも画面に収める。
  - 合格: `.rlmap/.sb3`、`.rmpack`、legacy ZIP、Scratch URL、公式スタジオの経路を通す。Studioはインデックスで検索し終端自動ロードと完了文言、タイトル長で除外しない。取り込み中は進捗バー、音源も取り込んでから成功。ビルトインの必要素材は起動時準備、選曲後の途中DLに頼らない。IndexedDB・軽い更新確認・失敗/再試行・削除/容量上限を確認。Clear Cacheは製品キャッシュだけを消す。
- [ ] **D07 ローカル記録とAccount表示**｜主担当: Ne:013 Astra、記録/設定の回帰: Sol。
  - 不満: 設定タブだけ別UIで、選曲/タイトルにも不要なAccountがある。ハイスコア・プレイ回数の区切りが分かりにくい。
  - 正: 設定内のAccountへ統合し、未連携でも起動・ローカルプレイは可能。Map/難易度/譜面リビジョンで記録を分離し、自然終了のみカウント。低い記録で上書きしない。合成OAuthの合格を本番連携済みとしない。

- [ ] **D10 NODENOTE譜面互換の検討**｜主担当: Astra（形式と判定）、変換の照合: Sol、配信/音源の判断: ねこちゃんと本人。
  - 本人提供の .ndnt（チルノのパーフェクトさんすう学園）をNODENOTE 1.0.2の検証・実行時変換コードで評価。HARD 1つ、179 BPM、オフセット+70 ms、タップ460・ロング539（同拍の横ロング62、判定緩和対象464）、装飾線6384・孤立した装飾点75。動画時刻の終了は121.076秒。元データを配布物に含めない。
  - Xは丸めずNe:Laserの連続レーン座標へ（x+2.5）。タップの見た目の大きさは近づけられるが、35件は2レーンのどちらでも判定される。既存Ne:Laser幅0.5をそのまま使うと境界の6件で不一致。見た目の太さ・押せる範囲・スコアを分離し、同拍/斜め/短いロング、BPMの段階・連続変化、装飾を落とさず、必要ならNODENOTE専用の判定ルールを設ける。従来の譜面判定は変更しない。
  - 初回は音源なしの変換プレビューと、権利確認済みのローカル音源を使う試奏。許諾済みの別音源では動画と開始位置・版が同一か確認する。第二本番のNe:Serverに自動抽出や再配信の経路は作らず、YouTube利用規約・必要な許諾を確認。公式プレイヤーを使う案は動画を表示した練習モードから。動画時刻で譜面を進め、待機・バッファ中は判定を止め、再開/シーク後は位置の安定後に判定を再開する。実音と判定線のずれをPC・スマホで測り、精密判定・順位は現行Web Audioと同等の根拠が取れるまで許諾済みローカル音源に限定。通信、動画取得、サーバー設置とも未実施。
  - 21:09追加: 音源を確定してから再生し、譜面と音を同じ時計で扱う。YouTube URLは元動画IDと音源の照合に使い、楽曲の版とオフセットを失わない。自分の投稿の公式書き出しファイル、または作者が配布・許諾した音源を取り込める仕様を先行。Ne:ServerでのYouTube直接取り寄せはYouTubeと必要な権利者の許可または公式に認められた取得方法を確認するまで実装・設置しない。
  - 21:17: 取得APIの希望は「動画IDを渡す→音源を返す／取得失敗はエラー」の最小範囲。再試行の別経路・無音成功・本番設置は今回なし。取得先の制限回避は対象外。
  - D10の独立試作 5a09fba: サーバーなしの読み取り・正規化で、添付1譜面のタップ460×4レーンの許容キー、ロング539（同拍/緩和フラグ含む）、装飾線6384・点75の座標と時刻が本家1.0.2実行時コードと一致。合成と任意入力試験5件合格。ゲーム内インポート、入力後の判定/スコア、実音、公開は未実装。付属の原譜面・音源を同梱しない。

### P2: 原作の再現を壊さず別枠で進める

- [ ] **D08 Mod互換**｜主担当: Astra（ScratchVM境界・API契約）、対応表/実譜面検証: Sol。Modsは譜面の中身であり、グローバルな有効化や使い回しはしない。Sprite3/Hikkaku TS/専用API TSを扱う。原作の変数・リストとSprite描画を年代差込みで橋渡しし、安全なサンドボックス内で実プレイまで動作確認。登録と保存だけで「対応」としない。ScratchVM内で完結する場合の.sb3出力と、非対応を分ける。仮テーマアドオンは出さない。
- [ ] **D09 クラウド記録・設定同期**｜主担当: Nyaitterサービス担当、連携UI: Ne:013 Astra、競合/権限の回帰: Sol、未決仕様: Nekoduki_hara。専用アカウントは作らず、Nyaitter連携とアプリ単位に分けたUserStorage。第二本番サーバー候補。順位、同点、スキップ/練習、Just%の分母、リプレイ・照合の扱いが決まるまでは本番公開しない。ローカル機能と独立して進める。

## 作業順と完了条件
1. D01を単独で確定。D02〜D04の再現資料・テストケースは別担当が並行できるが、描画/時計の本体変更はAstraが順番を管理する。
2. 直した人とは別に、既存の公開版・候補を同じ曲/Style/端末条件で比較する。画面と操作、開始・終了、音が揃うまで出さない。テスト失敗と環境によるスキップは隠さない。
3. 取り込む差分だけを明記し、対象コミット・実際に試したブラウザ・未確認の実機・配信先を区別。公開承認範囲を越えた変更は同梱しない。Github mainはPagesへ直結。本人限定ビルドと公開本番は別。
4. 課題を増やすより共通処理へ戻す。新機能やボタンに使い道が説明できなければ入れない。ユーザー指摘を単に閉じるのではなく、同じ壊れ方を試験で防ぐ。

## 引き継ぎ・検証履歴（以下は時系列の証拠。最新判断は上記）

## 引き継ぎ後の検証（2026-12-21 15:06 JST〜）
- [x] 16:12 JST: Clear Cache（設定 → システム）。再取得可能な本体DLキャッシュの2ストアを1トランザクションで消去し再起動。譜面・割当音源・フォント・成績・設定は残す。Chromium/WPE UI 2/2（キャンセル・失敗時ロールバック・再起動・再取得・古い書き込み阻止）、既存ストレージ試験2/2。公開main `33048c3` はClear Cacheのみ。Pages run 50749625858 成功、013.nyaitter.jpの通常URLでHTMLのボタンとJS2件の一致を確認。別の全体候補にも統合済み、Account／Resourcesを含む再検証は clear-cache-broad-gate.tap。
  - 16:45 JST 再確認: 統合候補でClear Cache、設定内Account（合成API）、タイトル版数とResourcesへのクレジット分離がChromium/WPE 6/6。公開mainは引き続き `33048c3`。

- [x] 受領基点を `main@2b09f6a` に固定。既存配信 v22 と区別し、別ブランチで作業。
- [x] 固定原作データでRust 26件、WASMビルドと配信用パッケージ生成を確認。
- [x] 一時停止・タイミングバー・Just%をChromium/WPE WebKitで再確認。開発候補のみ、未配信。
- [ ] 本人 15:08 JST：Pickle版の演出を前提にせずリライト。タイトル・Package/選曲・難易度・設定・結果・編集を画面単位で、原作コードと録画をフレーム比較。Manage Packageは静止。追加画面は原作調に揃えるが同じ一律フェードは使わない。
  - 第1段階: authored Canvasの外側に重なっていた全画面CSSフェードと設定タブの独自透過を撤去。既存のWASM側フレームは維持し、二重掛けと実レーン遷移を両方確認。
- [ ] Re:013 Edit: original 2.17 `apF/atA/atZ/aP(/avh` に合わせたイベント列・WRENCHの個別編集へ移行。組み込みイベントは速度/BPM/カメラ/色。Guideは別ツール、専用配置/リンク未統合。他Edit Styleの作業は別。実機・全画面の照合は未完了。
- [ ] Native Full: e04d5fd相当のglyph比率補正は存在。取りこぼしていたHUDの横倍率とEdit/Mod/Export各Canvasの設定を確認。Scratch/Fullの描画は混同しない。
- [ ] Native Full実画面：縦横と小さい高さ、大きい横表示を撮影、はみ出し、浮いた要素、アンカー不一致、タップ領域と描画のずれを修正する。旧Dotsとの差分を1件ずつ検証。
- [ ] Accountの独立画面とタイトル/選曲ショートカットは廃止。設定内の同じCanvas・タブ・閉じる導線へ統合。OAuth戻りもAccountタブ。契約と未構成時のローカルプレイを実ブラウザで検証。
- [ ] 15:21録画：タイトル起動 rogo1。原作 `oM/aVB/b-b` と録画で、残像が左へ収束する条件を逆に移植していたのを確認。原作の短い白間は維持。押下後のNative handoff欠落 4dddb18 は別試験。
- [ ] 謎の暗転：汎用シーンフェード、フィルター/編集背面のフェードを除去。本家RESULTの静止ベール（2.17 `cgx/a;E`、#00000088）や譜面色と混同しない。
- [ ] 片側が丸いカプセルはリストに限定。単独操作は両端対称。Pauseの独立選択と設定で同じボタン描画を使う。
- [ ] 旧4dc1176のタイトル版数とResources専用クレジットを現行に移植。UI Styleの別タブは候補の契約を照合して後で復元。
- [ ] 旧Dotsのローカル候補は差分を照合し、既存実装を上書きせず未回収分だけ確認。
- 検証スナップショット: Rust 26件、Edit/Viewport/Pause描画ユニット20件、暫定版のPickerとNative文字比率をChromium＋WPEで確認。Accountも両ブラウザで設定→連携→OAuth戻り→解除を確認（合成API）。スクショで縦横/短い横のEditorを見た。原作イベント列の配置/削除/個別編集は先行版で実操作済み。未完了のガイド専用ツール・全Style・物理端末は未確認。
- 配信保留理由（15:55 JST）: 一時停止・タイミングバー・Just%の操作はChromiumとWPE WebKitで通過。全画面・各内蔵曲の原音など残る検証を揃えるまで、本人限定Siteはフォント修正版v23のまま。実機は未確認。
- 回帰検証の復旧: 旧テストが起動必須のScratch音源まで遮断していた。テストだけで正規音源パスをデコード可能なWAVへ差し替え、アプリは通常どおりロードする。時刻を固定するテストではAudioContextを共通化し、タイトル・試聴の音を判定用の音と混同しない。短い20秒待ちで失敗した実行と、WPE単独でPause通過した結果は別扱い。証拠は `../readiness-chromium-1545.tap`、`../pause-wpe-1545.tap`、`../timing-title-serial-1545.tap`（Timingの両エンジン合格）、`../audio-parity-1545.tap`。本体・配信は無変更。
- SKIP/練習: Chromium・WPEともSKIP INTROとFC/AJ再開に合格（直列 `../skip-practice-serial-1545.tap` 4/4）。開始待機4秒と一時停止解除4拍は別。
- 実音源: 原作タイトルMP3（102.50秒）はChromiumとWPEで実デコード・単発ループ開始・終了0.8秒フェードの操作に合格（直列試験 `../timing-title-serial-1545.tap` 全4/4）。WPEの最初の並行試験の起動失敗とは区別。実機Safariや個々の楽曲の音量・聴感は未確認。`../decoded-audio-1545.tap` と `../codec-diag-1545.log`。元音源はコミット・配信しない。
- テスト台帳: Rust 26/26。Nodeの初回全体216パス・4失敗・10スキップから、タイトル残像の旧期待値とStudio終端の旧契約を修正し単独テスト3/3・6/6。残りの比較: ガイドの座標（差約0.0015ワールド単位）と、古い疑似DOMを使うプレイフィールド統合テスト。実Canvas回帰と疑似DOM更新は区別し、ガイド許容差は根拠なく広げない。同じガイドの差は基点2b09f6aを同じツールチェーンで別ビルドしても再現（`../base-1545-units.tap`）。
- 16:45 JST ガイド座標差の原因と修正: 先頭の仮マーカー（−1,000,000）から積分して原点を引く過程で落ちた拍の精度を、約10万倍の一瞬の変速が増幅していた。Rust共通時計を拍/ミリ秒0に固定し、そこから前後に積分する。許容差は据え置きで原作2.17のガイド付き2譜面・2203本の接続座標とクリップ、ミラー、全29譜面のリンク回帰に合格。Rust 27/27、ガイド/判定時計等 16/16、原作リプレイ4/4（完走1248フレーム含む）。証拠: `../guide-clock-rust-final.log`、`../guide-clock-gate.tap`、`../guide-clock-browser.tap`。Guide編集専用ツールは別で未完、実機・公開反映なし。
  - 追加ゲート: Chromium/WPEでSKIP INTRO・FC/AJ・タイミングバー/Just%の6操作、原作リプレイ4/4（同じビルド・計10/10）。全ユニット219パス・10スキップ・既知1失敗（旧疑似DOMがAccountのquerySelectorを持たない、`../guide-clock-full-units.tap`）。次は古い疑似DOMのカメラ/ガイド再生回帰を実Canvas経路で検証し、その後Guide専用Editツールの差分へ。候補の修正は `b8e5eb0`、公開main/本人限定Siteは無変更。
- 17:15 JST: 古い疑似DOMの再生統合試験を、配信用バンドル＋実際のChromium/WPE Canvasへ移行。実SB3入力から選曲、色/カメラの境界と円の演出、Guide描画と進行、タップ・キーボード同時押し、再開時の描画・入力リセットまで2/2。配信ファイルの内容照合は単体に残し、再生時計はTiming/Just%と共用、両ブラウザのTiming/Just%も合格（合わせて4/4、`../playfield-real-1715.tap`）。全ユニット220パス・10スキップ・失敗0（`../playfield-full-units-1715.tap`）。試験用音源・仮想タッチ。アプリ本体と両配信先は無変更。
- [x] Guide編集の根因を直す: `line/0/1/20/2` と `line/2/4/80/null` の間に拍1を加えると現候補は既存リンクを拍1へ付け替えてしまう。2行目削除でも前行のリンク2が残る。原作2.17 `Mx/a[)/qf/_}` は追加で後続IDを繰り上げ、削除で対象リンク除去と後続ID繰り下げ、移動で両側のリンクを保存。Guide専用ツールより先にモデル・Undo・保存/出力の接続を修正する。
  - 17:45 JST: 編集前の行を接続先として保持し、変更後の並びに合わせて番号を振り直す。削除は接していたリンクだけを除去。同拍では原作と同じ高さ順。移動・Undo/Redo・未編集原本保持・.rlmap往復・Scratch行出力、原作2譜面のガイド挿入・削除で実際の接続座標維持を含め31/31（`../guide-links-unit-1745.tap`）。Chromium/WPEのモバイル幅で、Guide行の追加・移動・削除→保存→.rlmapダウンロードを2/2（`../guide-links-browser-1745.tap`）。全ユニット225パス・10スキップ・失敗0。Guide専用ツールは未実装、配信なし。
  - 18:15 JST: 原作2.17 `main/cjI`（ADDLINE）、`bn*`（カーソル）、`clc`/`a_`（ガイド描画）を確認。Re:013に原作ADDLINE画像の独立ツールを追加。4イベント列とは分けて譜面上の 1/8 レーン刻み（0.5〜4.5）へガイドを配置、同じ拍・レーン・高さの再入力で削除。既存の行番号補正とUndo/Redoを共有。通常ノーツには影響なし。既存ガイドはRe:013で黄の点と接続を描画。高さ0の配置・削除までで、非ゼロ高さの入力・Guide選択/移動・ADDLINK、およびガイド演出の全フレーム一致は未完。次のADDLINKは `main/bu;`（種類を混ぜず、再選択で同一対象の出リンク解除）と `_}`（拍順、既存方向を問わずトグル）を基準にする。単体12/12、全ユニット240パス/条件付き121スキップ/失敗0（単体実行はPlaywright未指定）、候補 `f548883` のパッケージで、Chromium/WPEモバイル幅2/2。タップ配置の実Canvas座標・色、Undo/Redo、再タップ削除、別Styleでツールを隠す、保存・.rlmap出力を確認（`../guide-add-final-browser.tap`）。Rust 27/27。物理端末は未検証。公開main・本人限定Siteは変更していない。

  - 18:45 JST: Re:013に原作ADDLINK（`main/bu;`、ガイド`_}`、ノーツ`XZ`、対象選択`bpI/clc`）を追加。ノーツ同士・ガイド同士を選ぶと早い拍から接続、順不同で再選択すると解除、同一2回で出リンクのみ解除。最初の選択は赤。ガイド位置・ノーツの高さと板の幅で入力を照合し、Undo/Redoと既存エクスポートを共有。既存行の位置・順序・対象外リンクは維持。単体19/19、全ユニット242パス/条件付き121スキップ/失敗0（全体にはブラウザ条件未指定）。候補 `125c345` の実パッケージでChromium/WPEのモバイル幅2/2（`../guide-wiring-browser-final.tap`）。黄色のリンク・赤い選択をCanvas画素で確認、異種拒否・逆順ペアの解除・同一タップによる出リンク解除・Undo、ノート板の端での選択、既存保存/.rlmap往復まで。原作2.17の `main/bn*` の高さ入力はZ＋相対Y（10刻み、通常0〜100）を次の配置・移動の要件にする。高さ指定・選択したガイドの移動、全フレーム一致、物理端末は未確認。公開/本人限定とも配信なし。

  - 19:15 JST: Re:013のGuide配置で高さを0〜100・10刻みで指定。原作2.17 `main/bn*` のZ＋縦マウス移動（相対変化×2、保持中は拍/レーンを固定）と、タッチ/キー操作用HEIGHTスライダーを共通の配置高さへ接続。同じ拍とレーンでも高さごとに独立し、再入力は指定した高さだけを削除。影用の縦線を全Guideの点より先に描いて、上のGuideの影が下の点を覆う回帰を修正。単体23/23、同拍・同レーンの0/50/100のネイティブZIPとScratch行の往復を確認。候補 `45eb7dd` のChromium/WPE実パッケージでモバイル幅2/2（`../guide-height-browser-final.tap`）。タッチスライダーで高さ50、Z相対入力、同位置の0/50の実Canvas画素、指定高さだけ削除、Editor保存/.rlmap回帰を確認。実機は未確認。次は配置済みGuideの直接移動。公開版・本人限定配信に変更なし。

## フォント取り込み回帰（2026-12-21 15:34 JST）
- [x] Scratch 1101359652（!nterroban(?,）の20枚は公開配信されている。1枚のU+E000が344×44のためv22の64px制限がPackage全体を拒否する。
- [x] URLインポート/ローカル同一PNGの読み込みが同じ制限を使う。バイト数等の制限を保持し、横長画像だけを寸法・面積・比率付きで許可。文字列に使うときも画像を無理に正方形にしない。ブラウザ両エンジンで実データの比較と独立した再読込を確認。
- [x] Chromium/WPE 2/2：v22の取り込み失敗と修正版の20枚保存、再起動後の表示・再取得なしを、ユーザー指定の作品データと公開PNGで比較（音楽は試験用）。単体7/7。
- [x] 本人限定Sites v23へフォント修正だけを配信。配信元 03f3fa03b7fd3653fc0cf2874dcf8784e1e787fc（v22起点）、Worker 98経路中 glyph-stage.mjsのみ。全体候補 aef9939 にも同修正あり。アニメ等はまだサイトに未配信。

## P0 — 作業の回収・品質

- [ ] Dotsの制限解除後に最終作業ツリー/コミット履歴と本リポジトリを照合。差分を保全してマージする。現在の回収版を完全な最新版として扱わない。
- [x] recovery/rustlaser-editor-canvas-export-source-zoom.patch の元コミット 17a2fff0 / 05fbdc4b に先行する欠損ベースを回収（style-preferences、各Edit Style、Undo/Redo、範囲選択、コピー/貼付）。回収済み変更は再実装で上書きしない。
  - 2026-12-21: `web/style-preferences.mjs`（`createStylePreferences`/`setEdit`/`edit`、`rustlaser-edit-style`永続化、値検証）を追加。`web/editor-model.mjs`に`canUndo`/`canRedo`・undo/redo・保存境界、選択/矩形選択、`copyNotes`/`pasteNotes`（ローカル＋システムクリップボード、JSON検証、リンク参照・安定ID・順序保全）、一括移動、NODENOTEノードのリンク作成を追加。`web/editor-stage.mjs`/`index.html`/`style.css`にEdit Style 3種（Re:013クラシックドック、Ne:013モダン、NODENOTEグラフ紙調）と選択/コピー/貼付/Undo/Redo/Link UI・ショートカットを実装。回収済みExport UI・Zoom 10..1000・1..16分割は維持し、既存テスト`editor-viewport`/`editor-browser`/`editor-mod-browser`/`editor-mobile-browser`/`editor-export-mobile-browser`（Chromium、WPEは環境未設定でSKIP）が通過。単体`tools/editor-history.test.mjs`とChromium `tools/editor-styles-undo-browser.test.mjs`を追加して通過。詳細: `docs/native-editor-core.md`。
- [ ] 復元されたExport UI、Zoom、1〜16分割の実機・ブラウザ検証。ChromiumとWebKitで入力、見た目、エクスポートを通し、端末の回転、狭い画面、キーボード、タッチ、フォーカス、スクロール、ダウンロードを確認。WASMビルドを実施する。
- [ ] READMEの古い未対応/実装済み記載を最新のテスト結果に同期。全体回帰で失敗とskipを記録し、フル合格と混同しない。
- [x] ユーザー指摘（12/21 03:04〜03:12 JST）: EditのUI・操作の細かい作り込みが甘い。各画面で細部を実際に操作して検証し、不自然な位置/余白/表示/操作や未機能のUIを直す。使いやすさを優先し、説明過多・AI Slop・表面的な完成扱いを避ける。
  - 2026-12-21: Re:013/Ne:013/NODENOTEの3スタイルを1280x800・412x915・915x412で実機スクリーンショット確認（`./local-evidence/shots/{desk,mobile,land,scratch}-{re013,ne013,nodenote}.png`）。ネイティブ横向きでExportトリガーがタイトルに重なる重なりを解消、Re:013を狭い画面ではリフロー（大型ネイティブのみ480x360クラシック固定）、NODENOTEの表示距離を3.5拍以上見えるよう調整、見出し/難易度の行間調整、保存状態表示の重なり解消、モーダルに日本語ラベル追加、ピッカー一覧の下部をトーストで塞がないよう`pointer-events:none`と下部余白を追加、編集画面の表示開始に短いフェード（`prefers-reduced-motion`で無効）を追加。未機能ボタンなし。スクリーンショットは`./local-evidence/shots/state-*.png`も参照。

## P0 — 最終明示要求（12/21 03:13〜03:17 JST）

- [x] 楽曲開始（隔離候補）: Scratch 2.17の固定4秒を移植仕様と混同しない。初回と再開は譜面のBPM・テンポ変化から4拍を計算、録音と打音は同じ時刻軸。通常Playは録音0から、スキップは等速で指定位置を直接再生。ポーズの4打は画面の4拍境界と同じ。
  - 2026-12-21: ユーザー実機指摘（06:24「4Beatsは一時停止解除のときであって開始時は違うよ!開始時は本家と同じ余裕持った時間だよ!」）を受け、`web/playback-clock.mjs` の開始リードインを4 Beatsから4秒プリロールへ戻した（BPM非依存、`musicStart = epoch + max(0.2, 4 - offset/1000)`、練習は+0.2s）。4拍の計算は Resume 用 `resumeLeadInMs(bpm,tempo,beat,beats=4,{min:1000,max:8000})` に分離（`bpmAtBeat`/`tempoBeatSpanMs`、不正BPMは120=2000ms）。WASM `beat_time` を使い全29原曲で JS 積分と `beat_time(0)-beat_time(-4)` の一致、beat0到達、SFX cue時刻を `tools/playback-clock.test.mjs` で検証。開始4秒・Resume4拍に合わせて Chromium ブラウザテスト一式（lead-in/初回フレーム/結果/記録/スライド/ヒット同期/ペース/ビューポート等）の時刻を更新。WPE WebKitは `RELASER_WEBKIT_PATH` 未設定でSKIP、実機の実時間聴感測定は未実施。詳細: `docs/p0-play-timing-pause-just.md`。
- [x] 一時停止機能を追加/回収。音源、WASM時間、判定、入力、SFX、描画を同期して停止/復帰。再開の挙動とバックグラウンド/フォーカス喪失、リセット、終了/リトライ時の扱いを検証。終了していないプレイを記録に混ぜない。
  - 2026-12-21: ユーザー指摘「HTMLは許さん」を受け、汎用HTMLの `#pause` ボタンと `#pause-menu` モーダルを完全廃止し、`web/pause-stage.mjs`（`drawPauseButton`/`drawPauseStage`/`drawResumeCountIn`、`stageViewport`＋`drawStageText`ピクセルフォント＋既存パレット #6666ff/#aaccff/#ffffff/#aaaaaa）で **Canvas 内に一時停止ボタン（右上HUD 46-unitガター、44 CSS pxヒット領域）と PAUSED メニュー（RESUME/RETRY/EXIT、選択はピッカー同様の青シフト、ホバー/タップ/↑↓/W S/Enter/Space/Esc）** を描画。スクリーンリーダー用は `.sr-only` の `#pause-status`（role=status, aria-live=polite）のみ。blur/visibilitychange でも pause、押下時に音源・SFX cue停止、入力クリア、rAF停止、WASM時刻凍結。Resume は停止位置の `wasm.chart_beat(t+inputOffset)` とテンポマップから4拍準備時間（120BPM=2000ms、60BPM=4000ms、1000〜8000msクランプ）を計算し、Canvasに READY/残り拍ピップ/RESUME IN n を表示して `musicStart = resumeAt - (t+inputOffset)/1000` で同期再開。二重再開ガード、カウントイン中のEsc/hiddenキャンセル、未来cueのみ再予約、Retryは同一曲を新しい4秒プリロールで初期化、Exitはピッカーへ。未完了プレイは記録を変えない。`tools/pause-browser.test.mjs`（Chromium: Canvas描画ピクセル・各操作・2000msカウントイン・記録非汚染）と `tools/pause-stage.test.mjs` で検証、WPEはSKIP。実サイズスクショで目視確認済み（`./local-evidence/nlaser_screenshots/pause-canvas.png`, `play-hud-timingbar.png`, `resume-countin.png`）。実機タッチ操作の目視確認・実機聴感は未実施。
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
  - 2026-12-21 追記（実機フィードバック 12:53〜12:58）: NODENOTEを`./local-evidence/nodenote_1_0_2`の実物ソースに合わせ、暗色キャンバス`#262626`・`#f7f9fa`ウィンドウ・`#333333`/`#555555`グリッド・`#ff4d55`ハイライト・`#88ddff`アクセント・白縁取り・`START`・下部シークバーへ更新し、**ノートは板（横長バー）で描画**（丸ノード廃止）。X/Y分割グリッド、リンク線、ガイドダイヤ/リンク、ドラッグ配線、幅プリセット（0.5/1/1.5/2/3）、数値インスペクタを実装。機能差は付けず、全スタイルで全機能（メタ情報・属性/リンク・イベント・試聴・Export・保存選択）に同一到達性。ネイティブ横向きは全ツールをグリッド上部のツールバー行へ、スライダー/履歴は左パネルへ再配置して重なりを解消（`editor-viewport.test.mjs`/`editor-history.test.mjs`/`editor-mobile-browser.test.mjs`通過）。スクショ: `./local-evidence/nlaser_screenshots/p0full-{mobile,desk}-{ne013,re013,nodenote}.png`、`p0full-*-nodenote-{events,inspect}.png`、`p0full-mobile-meta.png`。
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
  - 2026-12-21 回帰確認: `tools/play-records.test.mjs` 3件（低スコアでbest/rank不変・plays加算、pack/song/difficulty/revision分離、Just%独立4要素目と旧3要素互換）、`tools/play-records-browser.test.mjs`（結果で1回だけ保存・難易度分離・再起動後復元）、`tools/pause-browser.test.mjs`（pause/retry/exitの未完了プレイは記録を変えない）、`tools/skip-intro-practice-browser.test.mjs`（PRACTICEで再スタートした部分走は記録しない、自然完走のSKIP INTROはフル譜面分母スコア666667/Fで1回記録）。削除範囲のブラウザテスト `manage-beatmap-browser` は未変更mainでも失敗（環境依存）のため未チェックのまま。Edit譜面のノート配置ハッシュ記録分離は「P0 — 実機フィードバック」の該当項目のとおり統合済み。
- [ ] SKIP INTRO/PRACTICE の部分走記録とオンラインリーダーボードの扱い（Just%分母・スキップ済みノーツの扱い）はリーダーボード仕様とあわせて未確定。
- [ ] 原作由来の音源・素材の配布権限を確認。権限不明の音源/原作プロジェクトは同梱しない。

## P1 — プレイ/音声/画面の精度

- [x] 4キー・マルチタッチ・同時押し・複数リンク/分岐、スライド、誤タップ、フォーカス喪失、低FPS、変速・停止・逆走、入力時刻の境界を回帰。端末と比較できる数値根拠を残す。
  - 2026-12-21: `tools/p1-play-regression.test.mjs` 6件を追加して通過。入力境界は WASM 直接検証で 866ms 判定なし / 867(−133)・899(−101) kind4 / 900(−100)・933(−67) EARLY2 / 934(−66)・1066(+66) JUST1 / 1067(+67)・1100(+100) LATE3 / 1101(+101)・1134(時間切れ) kind4、空打ち・誤レーンは判定0。4キー同時押し=4 JUST/1,000,000/AJ rank、片押しは残り3 MISS、2本指equalマスク 1|8 が lane1/4 を同時ヒット。60fps(10ms,281frame)/5fps(200ms,15frame)/600ms空白の3走でイベント列 `[JUST×3, link完走JUST, MISS]`・stats `[4,0,1,0]`・score 800000 が一致し空白は1回だけMISS。120→240BPM変速・speed 0停止・−1逆走で作者note時刻2385/2635msと判定JUST不変、position差0/−250ms。複数リンク/分岐は `tools/link-topology.test.mjs` 8件（合流・親MISS・joint回復・同時刻チェーン・逆走リンク・全29原曲）、スライド/保持は `tools/frame-input.test.mjs` 3件・Rust `linking_across_lanes_and_lost_contact`・`held-laser` 2件、フォーカス喪失/バックグラウンドは `tools/pause-browser.test.mjs`（blur→pause、count-in中hiddenキャンセル）、タッチ区画/rearmは `tools/mobile-entry.test.mjs` 1〜3件が通過。`nyankotouch-slide-browser`・`mobile-entry`#4（タッチ通し）のChromiumブラウザテストは未変更main(eca9e4d)でも同一失敗（環境依存）のため実機タッチ通しは未証明。詳細: `docs/p1-skip-intro-practice.md`。
- [x] スコア/判定、結果、JUST/EARLY/LATE/MISS集計とタイミングフィードバック、結果OFFSET提案、SFX OFFSETの独立性、設定永続化を回帰。履歴(2501f66)では推薦offsetのNative 18/18・browser 3/3、閾値自体は未変更。
  - 2026-12-21: `tools/p1-play-regression.test.mjs` で JUST+25/+25/LATE+80ms→推薦OFFSET delta +43、MISSは平均に入らず43不変、score 625000/rank F、JUST/EARLY/LATE/MISS集計を確認。既存 `tools/score.test.mjs`・`tools/playfield.test.mjs` 14件・`tools/playback-judgment-browser.test.mjs`・`tools/result-stage-browser.test.mjs` 3件（結果画面・推薦OFFSETは自動適用しない line150）・`tools/timing-just-browser.test.mjs`（Just%/タイミングバー/設定永続化）・`tools/settings-stage-browser.test.mjs` が通過。SFX OFFSET は `tools/settings-sfx-offset-browser.test.mjs` の単体1件（10msグリッド・`rustlaser-sfx-offset`のみ書込・判定OFFSETと独立）が通過（同ファイルのChromium UIテストは未変更mainでも失敗）。設定永続化は pause/timing-just/settings-stage と `tools/skip-intro-practice-browser.test.mjs`（SKIP INTRO/PRACTICEの保存値・再読込シード）で確認。
- [x] SKIP INTRO と PRACTICE FC/AJ の設計/実装。docs/original-practice.md は参照トレースで実装ではない。Scratch特有の早送りをそのまま移植しない。ユーザーの「直接流す・準備時間」最新要望を優先し、開始時計/失敗時リスタート仕様を確定する。
  - 2026-12-21: Scratchのpitch早送りは移植せず「直接シーク再生＋4秒プリロール（0.2sスケジュール先行）」で実装。`web/playback-clock.mjs` に `skipIntroStart`（skipはbeat0後のchart ms、targetAudio=offset+skip、startAt=epoch+max(0.2,4−target/1000)、audioStartMs=max(0,target−3800)、audioOrigin=startAt−audioStartMs/1000、目標は常に開始4秒後、録音長超過/非import/練習メーターは通常開始へフォールバック）。WASM `skip_before(timeMs)` を追加し、しきい値前ノーツは状態5・判定/スコア/コンボ/OFFSETサンプルなしで通過、跨ぐリンクはDone＋対象を通常ノーツへdetach、`chart_combo`は不変（6中4JUST=666667/Fでスキップによるスコア膨張なし）、`reset()`で復元。`web/sfx.mjs` の cue startに `fromMs` を追加しスキップ済みcueを予約しない。`web/practice-mode.mjs` を追加（`rustlaser-skip-intro-ms` 0..9999秒Scratch-round、`rustlaser-practice-mode` off/fc/aj、cycle `-→FC→AJ→-`、FC=MISS・AJ=非JUSTで失敗、rewind=max(判定ノーツchart位置−1500,0)、fade 500ms・alpha=fade/0.75 clamp・fade>1で再開）。picker左レールにCanvas描画＋ネイティブ入力層でSKIP INTRO欄とPRACTICE切替を追加。PRACTICE失敗時は音源/cue停止・入力クリア・記録破棄（部分走は記録しない）、0.5s白フェード後 `wasm.reset()`＋HUD/Just%/ティック初期化し同じ `skipIntroStart`/`skip_before` で4秒準備つき再開。Pause/Resumeは `audioOrigin` で整合し4拍カウントイン維持。テスト: Rust 26 passed（`skip_before`新規）、`tools/playback-clock.test.mjs` 4件（全29原曲のskip不変条件含む）、`tools/practice-mode.test.mjs` 5件、`tools/skip-intro-practice-browser.test.mjs` Chromium 2件通過（WPEは未設定で2 SKIP）— 具体数値（offset140/skip5000→when0.2/offset1.34、cue4件、4JUST/666667/F/記録[666667,'F',1,100]、FC EARLY許容→MISSでfade0.5/1.0→+550ms再開、AJ EARLY/MISS即再開・rewind1000→when+0.2/offset0.2・5JUST/833333/C・記録空）は `docs/p1-skip-intro-practice.md`。`web/play-records.mjs` は未変更（既存キー形式・4要素目Just%互換を維持）。スクリーンショット: `./local-evidence/nlaser_screenshots/p1_picker_skip_practice.png`, `p1_skip_intro_playing.png`, `p1_practice_fade.png`, `p1_practice_restart.png`。
- [ ] Title/START/Boot、曲選択、画面遷移、メニュープレビュー、結果・設定、画面比/Native/Full/Scratch、アニメーション、タッチ・キーボードを各実機で回帰。履歴にChromium/WPEの一部テスト合格あり、Safari/実機まで証明するものではない。
  - 2026-12-21 部分: Chromiumで `boot-browser`・`title-sequence-browser`・`title-menu-landing-browser`・`title-audio-browser`・`picker-motion-browser`・`screen-mode-browser`・`play-first-frame-browser`・`result-stage-browser`・`settings-stage-browser` が通過。`menu-preview-browser`・`options-extras-browser`・`settings-focus-browser`・`official-start-browser`・`picker-all-maps-browser`・`play-entry-browser`#2 は未変更mainでも同一失敗。WPE/実機/Safari 未検証のため未チェック。
- [x] 楽曲/SFX/メニュープレビュー音の同期、ゲイン・クロスフェード・設定反映・停止、再入場や連続再生、再開で二重再生しないことを確認する。タイトルBGMとPause UIなどの現行到達点を検証。
  - 2026-12-21: 決定論的テストで音声同期と単一再生を確認 — `tools/p1-play-regression.test.mjs` のメニュープレビュー検証（選択曲ごとにsource 1本、同一曲の再wake/再requestで増えない、曲切替で旧sourceを1回stopし新規1本、stop二重呼び出しは冪等）と `tools/sfx-browser.test.mjs` 5件（バンク・ミキサー1回・cueのdedupe/遅延破棄/取消・先行予約）・`tools/hit-sync-browser.test.mjs`（フレーム無しでも音楽時計にcue予約）・`tools/lead-in.test.mjs` 3件・`tools/title-music.test.mjs` 2件（タイトルBGMの単一起動・フェード・decode前退出）・`tools/title-audio-browser.test.mjs` 2件・`tools/pause-browser.test.mjs`（pauseで音源/cue停止、resumeで未来cueのみ再予約・二重再開ガード）・`tools/skip-intro-practice-browser.test.mjs`（skip cue時刻一致・skip済みcueなし・PRACTICE fade/restartで旧source/cue停止し新source 1本のみ）。`song-audio-browser`・`menu-preview-browser` のChromium実音声テストは未変更main(eca9e4d)でも同一失敗（環境依存）のため、実音源のメニュープレビュー・端末保存は未証明。


## P1 — Nyaitterアカウント連携（統合済み・本番設定は未実施）

- [x] recovery/nelaser-1a8ca07-nyaitter-account-link.patch をレビューし現行baseと統合。1a8ca07 / Server契約bdd50cd向けの独立パッチ。初期実装は unconfigured Worker API、browser interface、6契約テスト。未公開・未登録・未実連携。
  - 2026-12-21: `origin/main` eca9e4d から worktree `./local-evidence/nlaser-p1-account`（`feat/p1-nyaitter-account`）を作成し、パッチを適用（`build.sh`/`tools/package.mjs` のみ現行の資産一覧に合わせ手動統合。`worker/server.mjs` はそのまま適用）。`worker/nyaitter-account-link.mjs`、`web/nyaitter-account.mjs`、`tools/nyaitter-account-link.test.mjs`、`docs/nyaitter-account-link.md` を追加し、`web/account-stage.mjs` を build/package の資産へ追加。統合コミット `36c7246` を origin へ push。`node --test tools/nyaitter-account-link.test.mjs` は6/6通過（unconfigured/隔離、actor/same-origin、S256・one-use state・profileのみ保存・replay拒否、不正・期限切れ・scope超過・access_token拒否、unlink/新規startによるin-flight callback無効化、browser clientとURLヒント）。パッケージ済みWorkerは未構成で `GET /api/account/nyaitter/session` が `{available:false,linked:false}`、`/start` は503、Workerソースを資産として配信しないことを `tools/nyaitter-account-browser.test.mjs` でも確認。本番登録・デプロイ・実ユーザー連携は未実施。
- [x] Account画面のCanvas UIとナビゲーションを独立して実装/検証。生産用host actor resolver、原子的ストレージadapter、専用registered app credential、正確なHTTPS callback設定が残る。
  - 2026-12-21: `web/account-stage.mjs` を追加。Canvas stage（`stageViewport`、`drawStageText`ピクセルフォント、既存パレット `#aaccff`/`#6666ff`/白/`#aaaaaa`/`#25324d`）でヘッダー・状態別本文（CHECKING/NOT CONFIGURED/NOT LINKED/LINKED/UNAVAILABLE）・カプセル式アクションボタン（LINK NYAITTER/UNLINK、ホバー・フォーカスで青シフト）・下部メッセージを描画し、汎用HTMLパネルなし。ネイティブ操作は透明な実ボタンと `.sr-only` リブート領域（`#account-status` role=status）のみ。Title右下のACCOUNTカプセル（`web/title-stage.mjs`）、Picker左上の歯車直下のACCOUNTカプセル（`web/picker-stage.mjs`）、Settingsの5番目タブ「アカウント」（`web/settings-stage.mjs`/`web/index.html`、元のタブ状態を維持して復帰）から開き、Escape/戻るで元画面へ復帰。未構成時は「NOT CONFIGURED」「ローカルプレイはそのまま遊べます」を明示し、リンク/解除ボタンを出さずローカルプレイを止めない。`?nyaitter-link=linked|denied|failed` はURLから除去して自動でAccount画面を開くが、表示状態は常に `GET /session` のみから決定（ヒントが `linked` でも未連携なら「連携状態を確認できませんでした」）。`tools/nyaitter-account-browser.test.mjs`（Chromium 3テスト）が通過: パッケージ未構成とTitle/Picker/Settings導線・ローカルプレイ継続、unlinked/linked/error/ヒント/不正authorizationUrl拒否/link POST/unlink POST/ブラウザストレージ非保存、412x915 nativeで44pxタッチ領域と画面内配置。代表スクショ: `./local-evidence/nlaser_screenshots/nyaitter-account-{title,picker,settings,unconfigured,unlinked,linked,mobile}.png`。生産用host actor resolver・原子的ストレージadapter・registered app credential・HTTPS callback設定は未実装で、契約と残作業は `docs/nyaitter-account-link.md` に明記。
- [x] PKCE S256、one-use state、same-origin/actor、期限、リプレイ/別actor/不正scope拒否、unlinkとin-flight callbackを再検証。profile:read最小権限、アクセストークンを保存しない、連携をhost認証と混同しない。鍵やcredentialをコミットしない。
  - 2026-12-21: `tools/nyaitter-account-link.test.mjs` の6契約テストで再検証（state/verifierは32乱数バイトbase64url43文字、challengeはSHA-256 S256、`/session`はactor必須・POSTはOriginとapplication/json必須、cross-actor callback拒否、5分期限、replay拒否、`granted_scopes`は `['profile:read']` 完全一致のみ、`access_token` を含む応答拒否、保存は検証済み `{id,name,handle}` のみ、unlink/新規start中のin-flight callbackを `finish` が拒否）。未構成・不正設定時は全ルート閉鎖（session以外503）。コード・テストに実credentialなし（テストの `apiToken` は合成文字列）。`docs/nyaitter-account-link.md` に本番host actor resolver（host認証境界で検証しブラウザ/クエリ由来のidentityを拒否）と原子的store契約（begin/claim/finish/clear/unlink）を明記。
- [ ] 上記確立後にオンラインスコア/Just% leaderboard の要件をユーザーと確認。連携未構成の既存ローカルプレイを壊さない。
  - 2026-12-21 注記: 連携の基盤（未構成でもローカルプレイ継続）は上記の通り実装・検証済み。オンライン順位・スコア/Just%同期・不正対策・送信範囲は未設計・未実装のため、ユーザー要件確認が必須（この項目は未チェックのまま）。

## P2 — Mod と互換性の残課題

- [x] chart-local Sprite3 / Hikkaku TypeScript / 専用API TypeScript 登録・エクスポートの互換性検証。TypeScript実行/静的変換は現在未対応、任意コード実行は不可。安全で限定されたランタイムを設計し、互換性を満たせない場合は明示して拒否。
  - 2026-12-21: `web/mod-ts.mjs`（自前の字句/構文解析とホワイトリスト検証、`eval`/`new Function`/動的 import 不使用）を追加。危険なホスト識別子・プロトタイプ・未対応構文/モジュール/API は `ModSecurityError`/`ModUnsupportedError` で明示拒否。`web/mod-hikkaku.mjs` は Hikkaku の対応サブセット（`Project` / `createSprite` / `createVariable` / `createList` / `run` と `HIKKAKU_BLOCKS`）を Scratch 形スプライトへ静的変換し、`rustlaser-ts` は専用API（`onStart`/`onSignal`/`onFrame`/`stop`/`draw`/`audio`/`input`/`host`）として `web/mod-api.mjs` で有界実行する。`web/mod-sources.mjs` の `inspectModSource` は `limited-sandbox`/`unsupported-blocks`/`rejected` を返し、エディタ新規登録は未対応/危険な TS を明示エラーで拒否、既存 `.rlmap` は `rejectUnsupported:false` で原本バイトを保持する。`.rlmap` は 3 言語とも原本バイトを往復保存、Scratch 書き出しは Mod 付き譜面を拒否、`buildScratchModCandidate` は Sprite3 従来通り・Hikkaku は `compiled`（全 opcode が Scratch core/pen ホワイトリスト内、素材はホスト側で別途必要）・`rustlaser-ts` は `unsupported-language` を返す。`tools/mod-ts.test.mjs` 5 pass、`tools/mod-sources.test.mjs` 5 pass（`.rlmap` 往復・Scratch 拒否含む）、`tools/editor-mod-browser.test.mjs` Chromium 1 pass（危険な TS の拒否と有効な 3 言語の保存を確認、WPE は `RELASER_WEBKIT_PATH` 未設定で SKIP）。固定原本 `MOD-playtutorial`/`MOD-HOW2`/`MOD-STG` は未対応プロシージャ/ブロックとしてコンパイル時に明示拒否されることを確認（`tools/mod-block-runtime.test.mjs`、fixture の動作と実譜面を混同しない）。実プレイへのランタイム接続は未配線。詳細: `docs/mod-runtime.md`。
- [x] Modホストのブロック・変数リスト・描画・音声・入力・clone・拡張API・sandbox権限、イベント順序とパフォーマンスを個別に確認。登録できたことを再生互換と同義にしない。
  - 2026-12-21: `web/mod-scratch-runtime.mjs`（Sprite3/Hikkaku 共通のブロックサンドボックス、`compileScratchTarget` が未対応 opcode・未解決プロシージャ・`easyRenderer.text/image/add` をコンパイル時に拒否）と `web/mod-api.mjs`（専用API、`draw.text/image` を明示拒否）を追加。単体 `tools/mod-block-runtime.test.mjs` 8 pass（変数/リスト、演算子、repeat/if/procedures、`easyRenderer.line` → `decodeModDrawCommands`、イベント順序と大小文字無視ブロードキャスト/andWait、キーハット一回発火、audio 許可リスト、input、clone のローカル複製・上限・削除、権限定義、per-tick/total ステップ上限・リスト長・再帰深さ・循環参照、stop 3種、固定原本の明示拒否）と `tools/mod-ts-runtime.test.mjs` 5 pass（Hikkaku 変換→実行→権限、専用API の host スナップショット/描画/音声/入力、権限・サウンド許可リスト・引数検証・無限ループ/配列/ループ回数上限、インタープリタの値サンドボックス）。Chromium `tools/mod-runtime-browser.test.mjs` 1 pass（オフライン性、描画行、権限拒否、無限ループと forever の上限ガードがページを固まらせず返ること、危険ソースの拒否）。sandbox 権限は `draw`/`audio`/`input`/`clone`/`motion`/`looks`/`host` を個別に検証し既定は全拒否。実プレイへの接続はまだ行っていないため「再生対応」とは記載しない。
- [ ] ブラウザ/端末マトリクス、低性能Android、iOS Safari、Chromium、WebKit、デスクトップ入力の通しQAと性能測定。テスト用fixtureと実譜面・実機の区別を維持。
  - 2026-12-21 部分対応: ヘッドレス Chromium で Mod サンドボックスのオフライン性・上限ガードの応答時間を確認（`tools/mod-runtime-browser.test.mjs` 1 pass）。WPE WebKit は `RELASER_WEBKIT_PATH` 未設定で SKIP、実機（低性能 Android / iOS Safari）・デスクトップ実機入力・実時間性能測定は未実施のため未チェックのまま。

## UI刷新・アニメーション統一（2026-12-21, feat/ui-animation-polish）

- [x] 全画面（Title / Picker / Settings / Account / Edit 3スタイル・各シート / Mod / Export）の実ブラウザ監査（1280x800, 412x915, 915x412, 480x360 scratch）と UI 一括刷新。
  - Account（`web/account-stage.mjs`）を NYADDON 風の中央テキスト1枚から、Picker と同一の上部ライトブルー・ヘッダ（元の戻るアート＋ACCOUNT ピクセル見出し）・状態カプセル（LINKED は #6666ff、他は #aaccff）・情報カード（#f2f7ff / #aaccff 枠 / 左アクセント）・Picker 行トーンのアクションカプセル（idle #aaccff → hover/focus #6666ff + 左シフト、cubic-bezier(0.22,1,0.36,1) 180ms）へ刷新。Escape/戻る・PKCE/state・#account-status 等の契約は不変、`tools/nyaitter-account-browser.test.mjs` の旧ピクセル座標を新レイアウトへ更新して 3/3 pass。
  - Edit デスクトップ/ランドスケープ：左ドックを白カード（スライダー／履歴／クリップボード）に整理し、NODENOTE の不可視だったスライダーラベルを解消、`OFFSET GRID` タイトルと左カードの重なりを解消、STYLE ラベルの文字サイズ・配置を修正、Export をツールバーへ統合、確認ダイアログを角丸カード化（見出し「未保存の変更」）。固定480x360 NODENOTE のスライダーとクリップボードの重なりも解消。アイコン/テキストボタンに hover/active チップを追加。`editor-viewport` / `editor-history` / `editor-model` / `editor-mobile*` / `editor-styles-undo` 等他の既存ブラウザ・単体テスト通過。
  - 汎用HTML系の刷新：`.editor-sheet`（角丸・影・blur・ボタン/入力/タブ/リストのRe:LASER調スタイル・開閉アニメ）、`.editor-export-menu`（角丸・影・アニメ・キャンバス側の角丸ハイライト）、`#picker-filter-dialog`（ピクセル見出し・角丸ピルボタン・開閉アニメ）、`#boot-loader`、`#status` トースト、各ステージのフェードイン。共通モーション値 `--ease-out:cubic-bezier(0.22,1,0.36,1)` / 150–240ms と `prefers-reduced-motion` 尊重を `web/style.css` に集約。
  - Picker ALL の FILTER チップが左レールの SKIP INTRO/PRACTICE と重なっていた問題をヘッダ右の角丸チップへ移動して解消（`picker-all-maps.test.mjs` pass）。
  - Settings：OPTION 系タブ見出し（TOUCH/DISPLAY/AUDIO）が区切り線に重なって切れていたのを上方へ分離、NODENOTE/ネイティブで SFX OFFSET スパーと MUSIC/SFX バーの重なり・右端切れを解消。Scratch/Full は元 OPTION.bar の座標を厳密維持（`options-source.test.mjs` pass）。タブ切替に 180ms のフェード（Wasm/レイアウト契約は不変）。
  - Pause：サブタイトル（難易度）と RESUME カプセルの重なりを解消、READY プレートを角丸化（`pause-browser` / `pause-stage.test.mjs` pass）。
  - 検証：関連 Chromium テスト一式（title/boot/picker-motion/settings-stage/result/account/pause/timing-just/skip-intro-practice/editor-* 等）を逐次実行で全 pass（WPE WebKit は環境未設定で SKIP）。単体テスト 226 件中 217 pass / 6 skip / 3 fail は未変更 main と同一の既存失敗（original charts links / studio pagination / mobile-entry）。`play-entry-browser`#2 も main で既存失敗を再確認。既知の main 既存失敗（settings-speed-browser、menu-preview-browser 等）は未変更。スクショ一式: `./local-evidence/nlaser_screenshots/ui_polish_*.png`（27枚）。

## 根拠と最終状態

- 12/21 03:04〜03:12 JST: Edit UIの作り込み不足、各Styleの作り込み、未指示の機能も揃えるよう要求。03:07 Codex解禁/Astra-6.3指定（使用可否は環境次第。利用していないモデルを利用したと主張しない）。
- 03:13: Scratch由来の早送り不要、直接再生＋準備時間「4Beatsくらい?」。03:14: 一時停止。03:17: タイミングバー、設定でJust%表示、リーダーボード向け0ms=100・Miss境界=0の精密判定。本人はこれが最後の有効な要求と確認。
- 06:24 JST 実機フィードバック（スクショ付き）: 「HTMLは許さん」→ Pause UI を完全 Canvas 化。「あと4Beatsは一時停止解除のときであって開始時は違うよ!開始時は本家と同じ余裕持った時間だよ!」→ 開始時は本家準拠の4秒プリロール、4 Beats は Resume のカウントインに限定。06:29: タイミングバー色（JUST緑/EARLY・LATE黄/MISS赤）、叩いた位置の残像履歴（1.5〜2.5秒フェード）、Long完了/破断をタイミングバー対象外に。06:30: タイミングバーは既定OFF、設定「表示」タブでON（Just%と同列）。06:31: Miss判定表示文字が本家と違う→本家 project.json/衣装（just/early/lateグリフ、:miss: X衣装）と照合して修正。06:57: レート制限対策で Dev ブランチ（fix/pause-canvas-and-leadin）へ小単位コミット＆プッシュ。
- 保存済みの編集監査: RustLaser-original-EDIT-audit.md、RustLaser-original-EDIT-audit(1).md、コード内 docs/native-editor-core.md。後者の監査を優先。
- アカウント連携: NeLaser-Nyaitter-account-link-evidence.zip（READMEとパッチをrecoveryに保持）。旧base suite 124 pass/126 skip/3 fail。3失敗は未変更baseでも再現（Studio paging shape、packed player phase、rlmap oversized fixture）。現行版でも再測定する。2026-12-21: eca9e4dへ統合し、契約テスト6/6と新規Canvas UI Chromiumテスト3/3が通過。既存関連テストでは `title-stage`・`options-source`・`picker-stage`・`picker-all-maps`（ユニット）・`picker-motion-browser`・`settings-stage-browser`・`pause-browser`・`screen-mode-browser` 等が通過（このうち `picker-motion-browser` はPickerのACCOUNTカプセルがCanvasテストの計測用 `fillRect(h=50)` を拾ったため描画をパス化して解消）。一方、settings-focus-browser / options-extras-browser / picker-all-maps-browser / picker-exit-browser / menu-preview-browser は未変更の main（eca9e4d）でも同じ失敗/タイムアウトを再現し、今回の変更由来ではない。WPE WebKitは環境未設定でSKIP。
- 回収後の限定テスト: 21 pass, 2 skip（mobile export browser）。Rust/WASMビルド、全Suite、実機、サイト再公開は未実施。公開版v22のGitソースと回収された差分は別途保全済み。
- これは取得できたログと証拠に基づく引継ぎ。未取得のDots内部ログ/ファイルが戻ったら項目を追加・修正する。最新の実装状況ではなく、確認できた最後の要求までを網羅することが目標。

## GitHub Pages 配信経路（2026-12-21 16:06 JST）
- [x] 本人確認: 公開版は GitHub `nyantorusabu/NLaser` の `main` push で自動的に 013.nyaitter.jp へ。本人限定 ChatGPT Site の v23 とは別。
- [x] フォントだけを公開版へ反映。GitHub main `e8ec3d955bc46f11c67acdfa1405ef3558690dd9`（親 `2b09f6a`、変更は `web/glyph-stage.mjs` とユニット回帰のみ）。既存ワークフロー／配信設定／他のUI差分は変更なし。公開側の通常URLで配信ファイルのバイト列がビルドと一致。Chromium/WPEは同じ候補ビルドで指定譜面の20枚取り込みと再読込を確認（2/2、音源は試験用）。単体7/7。Pages実行 50748644459。本人限定Siteはv23のまま。

## 画面モード（2026-12-21 18:57 JST、従来の画面モード要件を置き換え）
- [x] 表示名を「4:3」「フル」に変更。旧引き伸ばしモードを削除し、保存済み旧フルは現在のフルへ移行。保存済み4:3とキー設定は維持。
- [x] Fullでも画面の縦横比に応じたUIの組み替えをしない。タイトル、選曲、設定、Edit、リザルトは共通の等比座標で描画と入力を一致させ、フルでは外側まで画面を描画。プレイ側もX/Y別倍率を削除し、既存のフル用の全幅進捗バーは維持。
- [x] 設定のキーバインドは画面幅で引き延ばさず、原作の4キー（論理幅40、間隔50）で固定。設定モード変更、旧設定移行、縦横の配置を検証する。
- [x] 公開対象の独立候補をChromium＋WPE WebKitで検証（縦横のキー、4:3・フル切替、旧フル移行、設定・音量・再割当・譜面実操作）。公開main `e84f1e5856ba4648b295b66966a7f571e55337fd` には画面モード変更のみ。Pages実行 50777040421 成功。19:10 JST に通常URLをブラウザで開き、画面モードが4:3とフルの2つだけであることを確認。候補の広いエディタ変更は含めていない。統合候補のEdit/ガイド/出力回帰もChromium＋WPE WebKitで2/2、実機未確認。

### 19:37–19:48 補足（D01、公開変更なし）
- 公開 `e84f1e5` のフルは、CanvasのCSSだけが全画面でも、Picker/設定/Result/Editが中央4:3の固定描画を使っていた。不合格を再現済み。
- 公開版から分けた `539fcee` の候補は描画と入力の論理領域を共通化。設定のGAME/AUDIOとボタンは同じまとまりのまま。Chromium/WPEでフルの縦横と同一比率の倍/半分座標確認。4:3のWPE安定待ちと遷移を再試験中。公開版へは適用していない。
- 19:45の定期回は本人指摘のD01検証と台帳整理が進行中のため、Guide直接移動を重複起動しない。
- 19:50候補 `f526c9a`: 独立公開ベース枝でChromium/WPEの4:3/フル・縦横・同じ比率の2倍/半分、スクロール終端、再生/結果/Editタップ、Picker遷移を検証。比較画像を本人へ共有。Manage/StudioとEditのHTMLサブダイアログは同率異サイズを未検証で残す。実機未確認、本番/本人限定Siteの更新なし。全体候補に未統合。
- 20:19候補 `b3a5f46`: 独立枝でManage Package/公式スタジオの4:3固定を解消。同一倍率でCanvas・検索欄・クリック領域・スクロールを揃え、Manage Packageの不要なスライドを除去。Chromium/WPEで縦横・同率倍/半分・4:3とFull・検索/追加読込/取り込み、Chromiumで選択削除/リセットも検証。対象7/7。Edit内のHTMLダイアログと実機は残す。公開mainおよび本人限定Siteは変更なし。

## 21:29 JST — Codexの作業と重要判断
- [x] D05 の既存 Guide 直接移動を独立枝 `dot/d05-guide-move` に実装。共有台帳 `4301e1f` 起点。公開・配信・親作業ツリーは未変更。D05 全体の実機確認と統合は残る。
- 重要な技術判断はAstra-6.2 UltraかCodexのAstra-6.3 Ultraでレビューする。ねこちゃんはタスク整理、測定材料、担当の衝突回避、本人への確認と報告を担当。モデル名だけで検証済みとはしない。

### 21:52 JST — Re:013 の既存 Guide を直接移動

- `97f26b3` と `d1763d9`。原作 2.17 の main/arN・bn*・clc・qf と実画面で選択・移動・確定を照合。2回の押下、ドラッグ、キー操作に対応。高さ50は37.5単位上で描画・判定し、譜面値は50を保つ。移動中は選択点と両側の線だけ赤くする。確定時に接続を拍順に組み直し、同拍は向きを保つ。取り消し時は履歴を消費しない。
- コピー保存で埋め込み音源への参照だけが残り書き出せない問題を `a354df4` で修正。WPEでテンプレート選択後に書き出しラベルが切れる問題は `22bfea8`。既に表示されているRe:013リンクを確認するよう旧試験を `2b233ff` で更新。
- `tools/editor-guide-move-browser.test.mjs` は Chromium / WPE × Native / 4:3 の4件合格。480×360、縦412×915、横844×390で高さ込みの当たり範囲、ノーツ重複、回転中の選択、Undo/Redo、保存と元データ保持、.rlmap と .sb3 の再読込、ガイド・ノーツ接続と試験用WAVバイト一致を確認。原作ガイド付き2譜面の接続と履歴も検証。Rust 27件、JS 243件合格・条件付き123件スキップ。別途3 Styleと編集・試聴・保存回帰4件合格。
- 残件は物理端末、実曲での聴感、D01フル候補との統合。Nativeの作業面は固定4:3で `editor-mobile-browser.test.mjs:41` が両ブラウザで失敗し、変更前にも再現。ローカル証拠は `../d05-guide-checks/README.md`、`final/{native,scratch}/move.tap`、`final/strokes.csv`。比較素材はローカル限定。

### Replay video export (independent candidate; 2026-12-22)
- [x] System: 360p by default; 720p / 1080p persist. Real touch Settings path exercised on Chromium and WPE WebKit, including reload.
- [x] Opt-in own-game capture: gameplay Canvas (including drawn HUD/Mod layer), post-volume music and SFX only; no screen, microphone or OS capture. Duration and seek cues in a VP8/Opus WebM.
- [x] Actual Result → WebM: Chromium and WPE WebKit, genuine game/AudioContext/WASM on a synthetic map, exact recorded end time and no new score/history. Both browser engines separately exported, decoded and cancelled geometric VP8 + Opus fixtures at 360/720/1080p.
- [ ] Physical Android/iOS verification and production rollout; keep these distinct from browser-engine QA. Saved-history export uses the same bridge with revision checks.

## 12/22 00:17 JST — ポーズ解除カウントのヒット音

- [x] D04 `1b7c77b` を基点に独立枝 `dot/resume-count-sfx-62` で実装。既存ヒット音と音量を使い、表示の4区間に1音ずつ。初回の4秒、音源予約、判定時刻は変更なし。D05は変更なし。
- [x] Chromium/WPE WebKitの実際のプレイ導線で元版0回→候補4回、2/2。120 BPMおよびテンポ変化区間、音量0、取り消し・再ポーズ・退出、譜面SEのオフセット独立を確認。Canvas Pause回帰2/2、出力時計回帰2/2、実Web Audioのデコードとミュート2/2と数値・ミキサー単体14/14を確認。
- [ ] Site/GitHubへの配信と、実機スピーカーでの聴感は未実施（今回の範囲外）。
- 再現環境・音の扱いは [docs/resume-count-sfx.md](docs/resume-count-sfx.md)。

## Note touch (動的 → ノート)

- [x] 旧「動的」の設定値だけを「ノート」へ移行。規定の固定、等幅固定、鍵盤、旧レーンLongの猶予は変更なし。
- [x] 描画した可視ノートの立体投影輪郭（X/Y・高さ・カメラ・Full/4:3）を共有。押下は一つのノートIDだけ。移動Longは各判定で同じリンクIDの描画断面上に接触を要求し、空白や同じレーンだけでは取れない。
- [x] Note入力のローカルリプレイV2にノート/リンクIDを記録。旧V1を再生可能なまま保持。Note版V2のクラウドランキング受理はサーバー側の再現・検証対応まで不可。
- [ ] 物理端末での感触、現場アスペクト、実譜面の難所。未公開。詳細は docs/note-touch.md。

## R06 / Ne:Laser Pages クライアント統合（公開なし）
- [x] b254374由来の結果中央・公開履歴の導線を 4d3442f に移植。旧ドメイン・移行・ローカル履歴は維持。Note v2 は開始チケット、送信UI、v1送信への混入のすべてを遮断。
- [x] Workersなしの固定境界。明示ビルド許可と `https://game.nyaitter.jp` が揃ったブラウザーだけ `https://ne-api.nyaitter.jp` を使用。未構成は通信なし、リダイレクトも別URLも同一オリジン代替もない。
- [ ] 運用前に実OAuthのAPIホスト専用セッション、Ne:Serverの本番provider、Origin/プリフライト、配布認可、配信作業と高優先の実UI確認を別途実施。既定OFFを維持、外部反映なし。Note v2のクラウド採点は別タスク。

### EA02 | Private game settings transfer
The mounted game Account tab can use Ne:Server GET/PUT /api/hub/settings. A changed account or mismatched device is never silently merged. Player chooses to save the local settings or apply cloud values and restart. A failed local restore rolls back the touched keys and revision anchor. Only changes to the sixteen allowlisted preferences schedule upload. No files, scores, replays, credentials or unrelated localStorage keys are included.
Open before EA: confirm **this exact combination** of Game, Hub, dedicated OAuth registration, private NUS provider and versioned storage against a real account and quota. WPE/Chromium with a test grant are not that approval. Retain the aligned old-origin export branch for both legacy dynamic and current note, with local migration's existing-record preservation semantics.

## Versioned NODENOTE bridge and playback clock
- [ ] Local recovery: both browser engines used actual HTTPS sample NDNT AAC and a real decoded Scratch WAV; the runtime rejects unrelated timestamps and retains base AudioContext clock rather than letting rendering freeze. Deployment, physical mobile audio and author-distributed real NDNT archives still need acceptance.
- [ ] Earliest game pre-roll remains the existing 4-second Re:Laser behavior in this task. The four-beat pause resume is separate. Do not infer that style and pre-roll parity requested elsewhere passed here.

## Publication and public result, local release candidate
- [ ] EA04: Editor exports and submits the same native archive through the shared Ne:Hub publication client. Explicit rights, actual signed-in account bound at confirmation/server, non-exportable audio disables submission, and pending is not public. Hub supports exact version, upload for Map/Pack/Plugin, and an independent role-checked review queue. This is not an assertion that the production NUS read/write grants or public review provider are in place.
- [ ] EA06/12: Browser's result center is the only share point and submits an actual input replay. Source is selected by exact released work/version/ordinal and resolved by independent live permission plus chart/audio/archive fingerprints. Two works with identical bytes keep provenance, but don't split a difficulty's board by Pack; an ambiguous local archive does not guess. Missing replay or withdrawn/altered source is rejected.

## EA07 · candidate only: stationary EDIT hover and rotated title bitmap
- Separate from whole-project completion. Original Re:LASER 2.17 main/=F and TITLE.draw.sub/l=, project 388537072 digest 7eff6921…; older @NYADDON captures are not 2.17 evidence.
- Mouse remains over EDIT after an in-place toggle: keep 10°; pointer exit or a touch-only toggle: 0°. Previously EDIT dropped to 0° immediately after the click despite :hover still being true.
- WPE left a white wedge at the right edge of the rotating/enlarging mask. Crop the source rectangle to the inverse-projected viewport (+2 source pixels for filtering). Chromium and WPE isolated actual Game Canvas proof (4:3, 30 Hz); full-VM, published build, and real iOS/Android device checks remain open.


## EA07 音声・アセット（隔離検証、EA完了ではない）
- [x] 90/180 BPMの実Chromium・WPE Web Audio：初回と再開2.6667秒/1.3333秒、四打、再開位置、初回準備で途中ダウンロードなし。Scratch 2.17の29難易度をWASM時間軸と照合。公式19音源枠は一部の許諾原曲と合成録音で本編から検査。±判定オフセットは打音を動かさず、独立SFXオフセットだけが打音を動かす。
- [x] Longは始点を含め成功ラベルなし、MISSは表示。押し直さない途中保持復帰と従来スコアを同じWASMの実Canvasで確認。エディタの試聴時計やスコア形式は変更なし。
- [x] 公開1101359652はバージョンマーカー無しの旧Scratch VM形式。単字候補20件、受け取れた正規PNGを保存。1枚の不達は全譜面を止めず、取得済み分を保持して代替フォントの件数を通知。再生/描画からの取得は追加しない。
- [ ] ほかの曲の利用許諾・実音、実機での聴感／出力遅延、全Style・全演出、本番反映はここでは未確認。旧版と新版の公開やEA全体完了を宣言しない。

## 開始前4カウント（13:50受領、EA判定とは別の隔離候補）
- 設定 → 表示 →「開始前4カウント」。未設定/既存端末はオフ。オン時だけ、最初にプレイ可能なノーツの4/3/2/1拍前で、プレイ画面の上部中央に数字を描き、既存のhitnotesを1回ずつ鳴らす。判定時の5打目は足さない。元のノーツ音・開始準備・ポーズ再開の4音は別に維持。
- 全4拍をWASMの譜面時計で個別変換し、描画は音楽の出力時刻。採点用OFFSETやSFX個別調整では数字を動かさない。曲の先頭が先なら音源を普通に再生して曲中で知らせる。音源ゼロより前の拍は正規の初回起動に限って準備内に確保し、シークなし。SKIP、FC/AJ練習、練習メーターでは元の再生開始・シークを変えず、残る拍だけ表示/発音。自動練習巻戻し/ポーズ再開/リプレイには初回の演出を足さない。手動Retryは新しい挑戦なので再び4拍。キャンセル時に予約を破棄。
- 同期/移行キーは `nelaser-initial-four-count`（`'1'`/ `'0'`、欠損はoff）。旧013移行候補・サーバー候補と正準設定モジュールはバイト一致。古い16項目クラウドクライアントとの相互運用は別の統合候補で対応。ネイティブの原曲/音素材や本番・アカウント設定を変更しない。
- 追試：`tools/first-note-count.test.mjs`（実WASM）、`tools/first-note-count-browser.test.mjs`（Chrome/WPE・実操作・描画・色の実画素・2入力→2 JUST/Replay・取消/再試行）、`tools/first-note-native-audio.test.mjs`（実音声グラフの4波形）。実機のスピーカーやBluetoothでの聴感・本番では未確認。
- 2026-12-22 修正（`fix/dev-play-timing-touch-tests`）: ユーザー実機指摘を受け、通常開始を固定4秒プリロール（`RELASER_PREROLL_SECONDS=4`）へ復元し、`initialCountSchedule` の shift を廃止（epoch より前の拍は落とすだけで、開始タイムラインを動かさない）。4カウントの表示終了・各stepは判定用 `inputOffset` に追従し、カウント音は最初のノーツ打音と同じ `defaultSfxOffsetMs + sfxTiming` 基準に整合させた（旧「採点用OFFSETやSFX個別調整では数字を動かさない」から変更）。SKIP/練習は元の開始タイムライン上の残る拍だけで、ポーズ再開の4拍カウントは従来どおり。`first-note-count.test.mjs`・`first-note-count-browser.test.mjs`（offset/SFX offsetケース追加）・`first-note-native-audio.test.mjs`・`playback-clock.test.mjs`、`skip-intro-practice-browser.test.mjs` の開始時刻を更新。
- 2026-12-22 Noteタップ修正: 正確な投影ヒットを優先し、外れた場合のみ画面/論理空間の指スロット（18 stage単位を480幅基準とし、Canvas倍率でCSS約18px相当へ換算）が内側かつ時間窓 `<=133ms` の最近時刻ノートを拾う二段判定へ。同レーンでも明確に別高さのノートは従来どおり不許可。pointerdownは最新の `now()` で投影 `z` を再評価し、押し続け中に窓/スロットへ入った場合は1接触1回の遅延pickを許可。`note-touch.test.mjs`（スロット・二段優先・誤高さ不許可）と `note-touch-browser.test.mjs`（近接タップ実タッチ、遅延pickの実操作）で確認。
- 2026-12-22 旧契約テスト更新: `core.test.mjs` のスタジオ取得2件を `ne-api.nyaitter.jp/api/relay/scratch/...` のページ形状 `{projects,nextOffset,exhausted,snapshot}`・トークン不要・CSP `connect-src 'self' https://ne-api.nyaitter.jp` 検証へ、`original-audio.test.mjs` の2件を `loadScratchAudio(project,asset,fetcher,signal,timeout)` とリレー音源URL・`SCRATCH_RELAY_READ`・異常系検証へ更新。本番実装は変更なし。

### EA07 revision-specific visibility and events (isolated; EA still open)

- [x] Source-pin one 2.17 original plus four public comparisons, including the older font-failure project, the legacy `main/songsdata` layout and explicitly marked 2.13.3/2.15.1. Do not use Scratch's VM or generated list IDs to infer Re:LASER version.
- [x] Replace the pending-link range index with source depth eligibility and keep held-link submission independent. Liar Dancer EASY 11100 ms valid, 11125 ms hidden in Chromium/WPE; pre-fix painted the 11125 ms link. Confirm a cleared face is not painted while its fixed keyboard hit still counts; 2.15.1 camera restores exactly at authored beats. Compatible malformed/unknown event rows are reported, not drawn as an accidental black palette. Keep row identities and identical Game/Ne:Server parser.
- [ ] Distinct old vertical-shadow and note-plane transforms, arbitrary community aliases/Mods, full guide/editor/event frame parity, physical mobile/WPE system behavior, joined five-repo retest and release review are still not signed off. Evidence and exact inputs in `docs/ea07-source-era-compat.md`.
- [ ] Private Site test and EA/public delivery are separate. An owner-only preview version does not assert production Pages, auth or ranking support. Additional songs need verified official game-use terms and recording alignment, no standalone material or artwork distribution. `∄nascence∄` is marked all-rights-reserved; do not include on the basis of a free download. `Power Attack` has a possible conditional source (artist official master, noncommercial, attribution, exclusions); exact scope and build eligibility have not been established.

### EA07 リプレイ動画と保持件数（独立候補・本番未配備）
実リザルト→履歴でCH/WPEの360/720/1080pが全6本保存・独立復号。実行班が横1080pのキュー飽和と縦1080pの二重丸めを修正。保存5/0・音源/ヒット素材・初回4カウントONでも余計な音を録画しないことを検証。通常プレイヤーの時計は変更しない。実端末・本番・EA全体の審査は別。

### EA07 · NODENOTE-style card interaction (isolated; not a release)
- Map and difficulty card hover/focus uses the same cut-corner outline for paint and input, moves a whole card ten logical units left, and inverts all its labels. The light-blue sort header is not the hover background. Re:013 selection and separate Edit Style are untouched.
- Reference: owner's unmodified 1.0.2 selection/editor components with synthetic local charts, not an installed extension on live YouTube. Original NODENOTE code/art is not shipped. Full original UI/editor parity, production and physical-device acceptance remain open.

### EA07 · Original title version layer
The runtime Ne version is present from the first title frame: Re:LASER 2.17 TITLE.draw/aJ puts it at (-230,170), 75%, gray, before the rotating art at layer 0. Keep it under the overlay rather than making it disappear on press or drawing it over the wipe. Full uses the playable viewport corner, independent of absolute device size. Ne:Laser and NODENOTE UI share this Ne-native launch screen, not the extension's YouTube lifecycle. Original full-VM, physical-device and deployed EA acceptance are still open.

## 2026-12-22  Editor follow-up from 4b83f2c
- AudioContext の再生時刻を offset と変速表で拍に戻し、グリッドとヘッドを同期。停止位置を保持。
- 選択ノートは拍順、同拍はレーン順で連結。不足分を追加し、全てつながっている場合は隣接ペアだけを解除。Undo は一操作。ne013 は link-add を使用。
- 選択ピルと NODENOTE 下部情報欄を撤去。re013 のイベント4列でドラッグとクリックを区別。
- node --test tools/{playback-clock,editor-model,editor-follow}.test.mjs は14成功、WASM照合1スキップ。模擬時計で途中再開・停止・自然終了を確認。
- 未検証の tools/editor-follow-browser.test.mjs は RELASER_BROWSER_DEPS と Chromium が必要。縦画面の選択・移動・ピンチ、実音源、WPE、実画面比較、全体ビルドは未確認。
- 残作業はインポート後の管理画面維持、Map情報とModのドック整理、別WIPの選曲・NJust・リプレイ統合。
