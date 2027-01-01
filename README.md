<img src="public/loop.svg" width="48" height="40" alt="">

# Loop

Loop は、AI サブスクリプションの残量とリセット予定を一画面で確認できる macOS 向けダッシュボードです。公式 CLI とローカルの履歴から利用率を取得し、今のペースでどの利用枠が余りそうかを表示します。利用回数の手入力や確認用の推論リクエストは不要です。

| サービス | 取得元 | 既定の更新方法 |
| --- | --- | --- |
| Codex | [App Server](https://developers.openai.com/codex/app-server/) の `account/rateLimits/read` | 10分ごと |
| Claude | [Claude Code statusLine](https://code.claude.com/docs/en/statusline#rate-limit-usage) と Desktop のローカル履歴（参考） | ファイルの更新時 |
| Antigravity | [公式 CLI](https://antigravity.google/docs/cli/commands/usage/) の `agy usage --json` | 15分ごと |

Loop は各社とは独立した非公式ツールです。更新間隔は各社が保証する許容頻度ではありません。各サービスの利用条件を確認してください。

## クイックスタート

Apple Silicon 搭載の Mac、Node.js 24.14 以上、npm、Git が必要です。利用したいサービスの [連携設定](docs/providers.md) を確認し、公式 CLI と同じユーザーで起動してください。すべてのサービスを設定する必要はありません。

```sh
git clone https://github.com/YukihiroKimuraJ/loop.git
cd loop
npm ci
npm run setup:cli  # Antigravity を使う場合のみ
npm run build
npm start
```

[http://127.0.0.1:4317/](http://127.0.0.1:4317/) を開きます。最初の取得には数十秒かかることがあります。Claude Code は [statusLine の設定](docs/providers.md#claude-code) が必要です。Desktop の履歴は不定期に更新され、リセット日時を含みません。

## 使い方

- **概要** — メーターは残量、明細バーは消費率を示します。枠名で期間やモデルグループを切り替え、メーターでリセット日時や予測を確認できます。
- **履歴・分析** — 24時間・7日間・30日間・90日間の推移を比較できます。[計算方法](docs/analytics.md) も参照してください。
- **契約管理** — プラン、料金、更新日を登録できます。利用率の自動取得に未対応のサービスや動画・音楽配信なども管理できます。
- **収集設定** — 歯車からサービスごとに停止・再開できます。停止中も履歴は残ります。開始済みの CLI は終了まで動く場合があります。

## データと運用

データは既定で `~/Library/Application Support/Loop` に保存されます。ブラウザを閉じてもサーバーの稼働中は収集が続きます。画面と API は localhost 限定です。同じ Mac のプロセスは認証なしで操作できるため、インターネットには公開しないでください。

- [サービス別の連携設定](docs/providers.md)
- [自動起動・エラー対処・バックアップ](docs/operations.md)
- [別の端末からのアクセス](docs/remote-access.md)
- [REST API](docs/api.md)

## 開発への参加

[コントリビューションガイド](CONTRIBUTING.md) に開発手順とテスト方法をまとめています。[通常の不具合や機能提案](https://github.com/YukihiroKimuraJ/loop/issues/new/choose) は公開 Issue へ、脆弱性は [非公開の報告窓口](SECURITY.md) へお願いします。認証情報や実際の契約・利用履歴は添付しないでください。

## ライセンスと帰属

Loop の独自コードは [MIT ライセンス](LICENSE) で公開しています。商用利用、改変、再配布が可能です。ソフトウェアの複製物または重要な部分には、著作権表示と許諾文を含めてください。依存ライブラリや第三者のアイコンには、それぞれのライセンスと商標の条件が適用されます。

サービスのアイコンには [Lobe Icons](https://github.com/lobehub/lobe-icons) を使用しています。各社の名称とロゴはそれぞれの権利者に帰属します。
