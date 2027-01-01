# サービス別の連携設定

必要なサービスだけ設定してください。Loop と各公式アプリを同じ macOS ユーザーで実行します。ログインは公式アプリで行い、認証ファイルをコピーしないでください。アカウントを切り替える場合は [保存先](operations.md) を分けてください。

## Codex

[公式 CLI](https://developers.openai.com/codex/cli/) を導入し、`codex login` から ChatGPT アカウントでログインします。`codex login status` で認証を確認できます。

Loop は [App Server](https://developers.openai.com/codex/app-server/) の `account/rateLimits/read` を使います。ChatGPT アプリの全モデルの残量を表すものではありません。取得できない場合は CLI を更新し、歯車から再取得してください。

## Claude Code

[公式の statusLine](https://code.claude.com/docs/en/statusline#rate-limit-usage) が受け取る JSON から、5時間枠と週次枠の利用率・リセット日時だけを保存します。以下の例には `jq` が必要です。`command -v jq` で見つからない場合は Homebrew の `brew install jq` などで導入してください。

### 初めて設定する場合

1. Loop のルートで次のコマンドを実行し、[連携スクリプト](../scripts/claude-statusline.sh) を配置します。すでに同名のファイルがある場合は内容を確認してから更新してください。

   ```sh
   mkdir -p "$HOME/.claude"
   install -m 700 scripts/claude-statusline.sh "$HOME/.claude/loop-statusline.sh"
   ```

2. `~/.claude/settings.json` に次のキーを追加します。他のキーは残してください。すでに `statusLine` がある場合は次節を参照してください。

   ```json
   {
     "statusLine": {
       "type": "command",
       "command": "\"$HOME/.claude/loop-statusline.sh\""
     }
   }
   ```

3. Claude Code を開き直し、下記の「Loop の起動」に進みます。利用枠が提供されるとターミナルにも消費率が表示されます。

### 既存の表示を維持する場合

すでに `rate_limits` を含む JSON をユーザー専用のファイルに保存している場合は、スクリプトを変更せず、そのファイルを読み取り先に指定できます。

保存していない場合は上記の手順1だけ行い、既存のシェルスクリプトが標準入力を `input` に取り込んだ直後に次の行を追加します。変数名は既存の実装に合わせてください。標準入力を再度読み込むと既存の表示に渡すデータがなくなるため、読み込み済みの変数を使います。

```sh
printf '%s' "$input" | "$HOME/.claude/loop-statusline.sh" --quiet 2>/dev/null || :
```

### Loop の起動

付属スクリプトを使う場合は、Loop を起動するシェルで次を実行します。常時起動する場合は [LaunchAgent の生成・登録](operations.md) 時にも同じ変数を指定します。

```sh
export LOOP_CLAUDE_STATUS_FILE="$HOME/Library/Application Support/Loop/claude-limits.json"
npm start
```

指定しない場合は `${TMPDIR:-/tmp}/claude-statusline-last.json` が読み取り先です。Claude Code はこのファイルを自動生成しません。保存先には自分が所有する通常ファイルを使ってください。シンボリックリンク、複数のハードリンク、他者が書き込めるファイル、256 KiB を超えるファイルは読み込めません。

**受信待ちが続く場合**は、通常利用で最初の応答が届いた後に保存先の更新日時と `jq` の実行可否を確認します。契約や利用状況によっては片方または両方の枠が提供されません。再読み込みでは Claude にリクエストを送信しません。

## Claude Desktop

同じ Mac に `~/Library/Application Support/Claude/plan-usage-history.json` がある場合、Loop は既定で最新の利用率を参考値として読みます。これは公式に保証された形式ではありません。応答のたびに更新されるとは限らず、リセット日時や予測は表示できません。複数の組織が混在するファイルは使用しません。

両方を使う場合、観測時刻の新しい方を採用し、同時刻なら statusLine を優先します。20分を過ぎると「古いデータ」と表示します。別の端末からの利用履歴は自動転送されません。

Loop は両者のアカウントが一致するか判定できません。異なるアカウントを使う場合や Desktop を読みたくない場合は `LOOP_CLAUDE_DESKTOP=0 npm start` で起動してください。すでに保存された履歴は残ります。

## Antigravity

[公式 CLI](https://antigravity.google/docs/cli/commands/usage/) の `agy usage --json` で、モデルグループ別の残量を取得します。Gemini アプリの利用枠とは別に扱います。

- `npm run setup:cli` は Apple Silicon Mac 用の agy 1.6.6 をダウンロードし、SHA-256 とコード署名を検証してリポジトリの `.local/bin/agy` に置きます。シェルの設定は変更しません。
- デスクトップ版のログインを共有できない場合は `.local/bin/agy login` を実行します。API キー認証では利用枠を取得できません。
- 既存の CLI を使う場合は `agy --version` で 1.5.22 以上であることを確認します。古い版では `usage` がプロンプトとして扱われる可能性があるため、Loop はバージョンを確認できない場合も取得を停止します。
