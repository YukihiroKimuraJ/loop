# macOS での運用

## 保存先と起動オプション

| 環境変数 | 既定値 | 用途 |
| --- | --- | --- |
| `LOOP_DATA_DIR` | `~/Library/Application Support/Loop` | SQLite、バックアップ、ログの保存先。変更時は絶対パスを指定 |
| `LOOP_PORT` | 4317 | 手動起動時のポート。生成される LaunchAgent は既定のポートを使用 |
| `LOOP_CLAUDE_STATUS_FILE` | `${TMPDIR:-/tmp}/claude-statusline-last.json` | statusLine の読み取り先 |
| `LOOP_CLAUDE_DESKTOP` | 有効 | `0` で Desktop 履歴の読み取りを無効化 |

SQLite は WAL モードで動作する。新規の保存先は所有者専用で作成される。データは暗号化されないため、共有ディレクトリは避ける。履歴は自動削除されない。アカウントを切り替える場合は保存先を分ける。

## 更新とエラーへの対処

画面は通常15秒ごとに更新される。手動更新はサービスごとに60秒間隔で、更新できるサービスだけが対象になる。Claude はローカルの再読み込みのみ。[各連携の設定](providers.md) も参照。

| 状態 | 動作と対処 |
| --- | --- |
| 認証エラー | 定期取得を保留する。公式 CLI で再ログインしてから手動更新する |
| レート制限 | 最低30分は手動更新も停止する。収集設定で更新可能な時刻を確認する |
| 一時障害 | 1.5秒後に1回再試行する。ネットワークの状態を確認する |
| その他の失敗 | 即時再試行しない。CLI のインストールとバージョンを確認する |
| 古いデータ | 前回の観測時刻を確認する。Claude は入力元が更新されるまで待つ |

Codex と Antigravity の利用枠取得は1試行35秒まで。連続失敗時は間隔を最大60分まで延ばす。再起動後も停止状態、手動更新の待ち時間、直近の障害分類は残る。連続失敗回数はリセットされる。

## ログイン時に自動起動する

安定したパスにソースを置いてビルドし、[プロバイダー設定](providers.md) を済ませて手動起動でデータ取得を確認してから手動プロセスを停止する。ログインユーザー用の LaunchAgent のため再起動後はユーザーのログインが必要。スリープ中やログアウト中は収集しない。

```sh
npm run launchd
plutil -lint .local/launchd/*.plist
# 運用する Mac でのみ実行
npm run launchd -- --install
launchctl print "gui/$(id -u)/local.loop.server"
curl -fsS http://127.0.0.1:4317/health
```

環境変数を使う場合は生成時とインストール時の両方で指定する。生成のみなら `.local/launchd` に出力する。`--install` は `~/Library/LaunchAgents` に2個の plist を作成し bootstrap する。サーバーは KeepAlive、バックアップは毎日 04:10。作業ディレクトリと Node の絶対パスが変わった場合は解除して再生成する。プロセスはログインシェルを読まないため、CLI は .local/bin、~/.local/bin、/opt/homebrew/bin、/usr/local/bin 等から解決する。

```sh
# ビルド後の再起動
launchctl kickstart -k "gui/$(id -u)/local.loop.server"
```

自動起動を停止して登録を解除する場合だけ、次を実行する。

```sh
for job in server backup; do
  launchctl bootout "gui/$(id -u)/local.loop.$job"
  mv "$HOME/Library/LaunchAgents/local.loop.$job.plist" "$HOME/Library/LaunchAgents/local.loop.$job.plist.disabled"
done
```

ログは保存先の server.log と backup.log。サーバー起動時と毎時、1 MiB 以上なら .1 に1世代退避する。取得エラーはサービスごとに定型文で記録し、CLI の stdout・stderr・認証情報・会話をログに出さない。/health はプロセスの生存を示す。収集監視は /api/usage の status、fetchedAt、attemptedAt を参照する。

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
