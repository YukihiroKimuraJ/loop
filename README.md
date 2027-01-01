<img src="public/loop.svg" width="48" height="40" alt="">

# Loop

AI サブスクリプションの残量とリセット予定をまとめる個人用ダッシュボード。Mac 上の公式 CLI とローカルの利用履歴から自動収集し、ブラウザを閉じてもサーバーが動いている間は履歴を保存する。推論、エージェントの起動依頼、API キーの登録、手動の使用回数入力は不要。

| サービス | 取得元 | 既定の更新方法 |
| --- | --- | --- |
| Codex | [App Server](https://developers.openai.com/codex/app-server/) の `account/rateLimits/read` | 10分ごと |
| Claude | [Claude Code statusLine](https://code.claude.com/docs/en/statusline#rate-limit-usage) と Desktop のローカル履歴（参考） | ファイルの更新時 |
| Antigravity | [公式 CLI](https://antigravity.google/docs/cli/commands/usage/) の `agy usage --json` | 15分ごと |

Loop は各社とは独立した非公式ツール。更新間隔は運用上の初期値で、各社が保証する許容頻度ではない。利用前に各社の最新の規約を確認し、不要な連携は歯車から停止できる。公開対象はソースコードのみ。ダッシュボードと API は localhost 専用で、インターネットへ公開しない。

## Mac で起動する

Apple Silicon Mac、Node.js 24.14 以上と npm が必要。開発確認は Node 26.14.0。CLI と同じユーザーで実行する。Codex CLI と Claude Code は各社の公式手順であらかじめインストールし、個人サブスクでログインしておく。使わないサービスの CLI がなくても他の収集は継続する。

```sh
git clone https://github.com/YukihiroKimuraJ/loop.git
cd loop
npm ci
npm run setup:cli  # Antigravity を使う場合のみ
npm test
npm run build
npm start
```

[http://127.0.0.1:4317/](http://127.0.0.1:4317/) を開く。最初の取得には数十秒かかる場合がある。PORT は LOOP_PORT、保存先は LOOP_DATA_DIR で変更できる。待受は 127.0.0.1 固定。開発中は npm start の代わりに npm run dev で Vite の再ビルドと Node の再起動を監視する。フロントの変更後はブラウザを更新する。

### 初回の設定と副作用

- npm run setup:cli は [Google Antigravity CLI](https://antigravity.google/docs/cli/commands/usage/) 1.6.6 をダウンロードして SHA-256 と署名を確認し、プロジェクトの .local/bin にのみ置く。シェル設定を変更しない。更新時は [セットアップスクリプト](scripts/setup-cli.sh) でリリースのハッシュと [Homebrew の cask](https://github.com/Homebrew/homebrew-cask/blob/master/Casks/a/antigravity-cli.rb) を照合する。コミットや再配布には含めない。
- Claude は下記のローカル連携を利用する。Loop は Claude Code や CodexBar を起動せず、既存の設定や信頼登録、インストール済みのファイルを変更しない。
- 収集には公式 CLI のログインを使う。Google のデスクトップ版と認証を共有できないときはその Mac で .local/bin/agy login を行う。Codex は codex login status、Claude は claude auth status で確認できる。CLI の生出力には識別情報が含まれ得るので貼り付けやファイル保存を避ける。
- 対象は単一のアクティブアカウント。メールアドレス等は保存しない。アカウント切替時は履歴の混在を避けるため LOOP_DATA_DIR を分ける。移行先では CLI の認証をやり直し、認証ファイルをコピーしない。

### Claude の連携

- **Claude Code** は通常の応答後に statusLine に届く5時間枠と週次枠を使う。既存の表示を維持し、[最小限の保存例](docs/ADR-002.md#別の-mac-に移す場合) に従って利用枠だけを保存する。既定の読取先は `${TMPDIR:-/tmp}/claude-statusline-last.json`。Claude Code 自体はこのファイルを作らない。別の保存先には `LOOP_CLAUDE_STATUS_FILE` で絶対パスを指定する。
- **Claude Desktop** は同じ Mac の `~/Library/Application Support/Claude/plan-usage-history.json` があれば読み取る。この形式は非公開で、更新が不定期なため参考値として扱う。リセット日時と予測は表示できない。無効化するには `LOOP_CLAUDE_DESKTOP=0 npm start` を使う。LaunchAgent 生成時も同じ環境変数を設定する。
- 両方が同じアカウントのときに併用する。新しい記録を採用し、20分経つと「古いデータ」と表示する。新しい記録がなければ前回の取得日時を維持する。履歴がない場合は「受信待ち」。別の Mac での利用は自動転送されない。詳しくは [ADR 003](docs/ADR-003.md) を参照。

## 使い方

- 概要のメーターは残量、明細バーは消費率。右上の枠名から期間とモデルグループを切り替える。メーターや明細行で経過率、予測、最終成功時刻、取得元を確認できる。サービス名で契約編集を開く。
- 歯車からサービスごとに収集を停止・再開し、Codex と Antigravity の間隔を変更できる。停止すると新しい取得と再試行を止め、履歴は保持する。実行中の CLI は終了まで動く場合がある。画面は15秒ごとに更新する。
- 手動更新はサービスごとに60秒の待ち時間を設ける。Claude はローカルファイルの再読み込みのみ。Codex と Antigravity は1試行35秒まで。一時障害だけ1.5秒後に1回再試行する。レート制限時は最低30分待機し、認証エラー時は再ログイン後に手動更新する。判別できないエラーは即時再試行しない。連続失敗時は間隔を最大60分まで延ばす。
- 履歴は24時間・7日・30日・90日。保存開始前の値は補完しない。期間の上限は表示用で、SQLite の観測履歴は自動削除しない。予測、曜日別の集計と閾値は [ADR 001](docs/ADR-001.md) に記載。
- 契約管理では金額と通貨を登録する。料金や契約の有無は自動判定しない。年額は12分割し、契約中の金額を通貨別に合算する。解約後は解約済みに変更する。契約管理ページは認証情報・クエリ・フラグメントを含まない HTTPS URL を使う。トークン、Cookie、個人情報は入力しない。
- Tier 2 の6サービスは取得不可と明示。Spotify、Netflix などの一般サブスクは契約の追加から入力できる。Gmail や家計簿には接続しない。

## 保存とアクセス

既定の保存先は ~/Library/Application Support/Loop。SQLite の loop.sqlite は WAL モード。親ディレクトリは新規作成時に 0700、ファイルは 0600。アプリ独自の暗号化はないため共有ディスクには置かない。API は同じ Mac のプロセスから認証なしで参照できる。Host・Origin・ブラウザのクロスサイト要求・書込時の JSON を検査する。外部公開、CORS 許可、Tailscale Serve や Funnel の設定はしない。

別の PC からは、双方が同一 tailnet に所属し接続先で既に SSH と ACL が設定済みなら、次のローカル転送を使える。SSH を有効化する設定変更はこのプロジェクトに含めない。

```sh
ssh -N -L 127.0.0.1:4317:127.0.0.1:4317 mac-mini
```

接続側で同じ 127.0.0.1:4317 を開く。mac-mini は実際の接続先に置換する。スマートフォンもローカル転送対応の SSH クライアントを利用できる。将来のリバースプロキシ利用時は認証と許可ホストを設計してから導入する。

## Mac mini で常時起動する

安定したパスにソースを置いてビルドし、対話起動でデータ取得を確認してから手動プロセスを停止する。ログインユーザー用の LaunchAgent のため再起動後はユーザーのログインが必要。スリープ中やログアウト中は収集しない。

```sh
npm run launchd
plutil -lint .local/launchd/*.plist
# 運用する Mac でのみ実行
npm run launchd -- --install
launchctl print "gui/$(id -u)/local.loop.server"
curl -fsS http://127.0.0.1:4317/health
```

生成のみなら .local/launchd に出力する。--install は ~/Library/LaunchAgents に2個の plist を作成し bootstrap する。サーバーは KeepAlive、バックアップは毎日 04:10。作業ディレクトリと Node の絶対パスが変わった場合は解除して再生成する。プロセスはログインシェルを読まないため、CLI は .local/bin、~/.local/bin、/opt/homebrew/bin、/usr/local/bin 等から解決する。

```sh
# ビルド後の再起動
launchctl kickstart -k "gui/$(id -u)/local.loop.server"
# 登録解除と自動起動の停止
for job in server backup; do
  launchctl bootout "gui/$(id -u)/local.loop.$job"
  mv "$HOME/Library/LaunchAgents/local.loop.$job.plist" "$HOME/Library/LaunchAgents/local.loop.$job.plist.disabled"
done
```

ログは保存先の server.log と backup.log。サーバー起動時と毎時、1 MiB 以上なら .1 に1世代退避する。通常の取得エラーはプローブの状態に定型文で記録し、CLI の stdout・stderr・認証情報・会話をログに出さない。/health はプロセスの生存を示す。収集監視は /api/usage の status、fetchedAt、attemptedAt を参照する。

## バックアップと復元

```sh
npm run backup
DATA="$HOME/Library/Application Support/Loop"
ls -lt "$DATA/backups"
# ファイル名は実際のバックアップ名に置換。存在しない新規ディレクトリを指定する
npm run restore -- "$DATA/backups/loop-YYYY-MM-DDTHH-MM-SS.sssZ.sqlite" "$HOME/Loop-restored"
# 元サーバー停止後に復元先で起動
LOOP_DATA_DIR="$HOME/Loop-restored" npm start
```

SQLite のオンラインバックアップを使い、整合性検査後に直近14ファイルを保持する。稼働中の DB 本体だけを直接コピーしない。復元は整合性とテーブルを検査し、新規ディレクトリのみに書き込む。新しい Mac に移すならバックアップを安全な経路で転送し、復元先の LOOP_DATA_DIR を指定して launchd を再生成する。バックアップは同一ディスク内なので端末紛失・故障への対策には別の保管先が必要。

## ローカル REST API

日時は Unix ミリ秒、windowDuration は分、割合は 0〜100。account は識別情報を保存しないため null。書き込みは Content-Type: application/json。読み取り専用エージェントには usage と recommendations だけを渡す。

|メソッドと経路|内容|
|---|---|
|GET /health|起動確認|
|GET /api/usage または /api/usage/codex|全サービスまたは個別の最新値、状態と分析。ID は codex、claude、antigravity|
|GET /api/history?days=7|1、7、30、90 のいずれか。samples、resets、通貨別 costs|
|GET /api/recommendations|利用枠を余らせそうな候補。該当なしは空配列|
|GET /api/dashboard|画面向けの usage、subscriptions、recommendations|
|GET /api/subscriptions|有効な最新版の契約一覧。確認待ち、解約済みを含む|
|POST /api/subscriptions、PUT /api/subscriptions/:id|契約の追加・全項目更新。入力型は [shared/model.ts](shared/model.ts) の Subscription から id と provider を除く|
|PUT /api/settings|例 `{"id":"codex","minutes":10}` または `{"id":"claude","enabled":false}`。minutes は Codex と Antigravity のみ5〜60分。enabled は全サービス対象|
|POST /api/refresh|{} または {"provider":"claude"}。202 で受理し非同期再取得。Claude はローカルの再読み込みのみ。更新できる対象のみ実行。全件停止なら409、すべて待機中なら429と Retry-After を返す|

自動振り分け、MCP、決済情報の同期、クラウドへの送信は行わない。[開発メモ](AGENTS.md) に拡張方法を記載。

## セキュリティと帰属

不具合報告には認証情報、CLI の生出力、SQLite、契約情報、利用履歴、個人情報の写ったスクリーンショットを添付しない。セキュリティ上の注意は [SECURITY.md](SECURITY.md) を参照。

サービスのアイコンには [Lobe Icons](https://github.com/lobehub/lobe-icons) を使用する。各社の名称とロゴはそれぞれの権利者に帰属する。

## ライセンス

Loop の独自コードは [MIT ライセンス](LICENSE) で公開しています。商用利用、改変、再配布が可能です。ソフトウェアの複製物または重要な部分には、著作権表示と許諾文を含めてください。依存ライブラリや第三者のアイコンには、それぞれのライセンスと商標の条件が適用されます。
