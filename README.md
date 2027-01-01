<h1 align="center"><img src="docs/media/wordmark.svg" width="100%" alt="Loop"></h1>

<p align="center">
  <strong>AI サブスクを、余すことなく活用する。</strong><br>
  日本語 · <a href="README.en.md" lang="en">English</a> · <strong><a href="https://yukihirokimuraj.github.io/loop/">デモを試す</a></strong> · <a href="#クイックスタート">クイックスタート</a> · <a href="docs/providers.md">連携設定</a>
</p>

次のコードレビューは、どの AI に頼もう？

**Loop** は Codex、Claude、Antigravity の残量とリセット予定を並べて、今のペースで使い切れそうにない枠をおすすめする macOS 向けダッシュボードです。利用回数の手入力も、残量確認のためのプロンプトも不要です。

<picture>
  <source media="(max-width: 640px)" srcset="docs/media/overview-mobile.png">
  <img src="docs/media/overview.png" width="100%" alt="週次の残量は Codex 64%、Claude Code 78%、Antigravity 27%。あと1日2時間でリセットされる Claude Code をおすすめしている Loop の概要画面">
</picture>

*表示はサンプルデータです。Claude Code は週次枠があと1日2時間でリセットされ、このままのペースなら 73.9% 余る見込みです。*

[ブラウザで試す](https://yukihirokimuraj.github.io/loop/) · ログイン不要。「サンプル」を切り替えると、おすすめの AI が変わります。デモは架空のデータだけを使い、契約の編集は再読み込みで元に戻ります。

## クイックスタート

Apple Silicon 搭載の Mac、Node.js 24.14 以上、npm、Git が必要です。[連携設定](docs/providers.md) は使いたいサービスひとつから始められます。公式 CLI と同じ macOS ユーザーで実行してください。

```sh
git clone https://github.com/YukihiroKimuraJ/loop.git
cd loop
npm ci
npm run build
npm start
```

[http://127.0.0.1:4317/](http://127.0.0.1:4317/) を開きます。最初の取得には数十秒かかることがあります。

- **Codex** は [公式 CLI](https://developers.openai.com/codex/cli/) で `codex login` を済ませてください。
- **Claude Code** は [statusLine の設定](docs/providers.md#claude-code) が必要です。既存の表示を維持する方法もあります。
- **Antigravity** は対応する CLI がなければ起動前に `npm run setup:cli` を実行してください。[対応バージョンとログイン方法](docs/providers.md#antigravity)

## Loop でわかること

- **今どれを使うか** — メーターと明細バーはどちらも残り枠を示し、使うほど減ります。期間やモデルグループを切り替え、メーターを選ぶとリセット日時と予測を確認できます。取得エラーや古いデータはおすすめから除外します。
- **どれだけ余ったか** — 24時間・7日間・30日間・90日間の残り枠をグラフで確認できます。グラフ上の「リセット」は、直近の予定時刻とその前後の観測値を示します。[予測と履歴の読み方](docs/analytics.md)
- **毎月いくら払っているか** — プラン、料金、更新日を登録すると、年払いも月額に換算できます。動画や音楽のサブスクも登録できます。

## 利用率の取得と保存

<img src="docs/media/flow.svg" width="100%" alt="公式 CLI と Claude のローカルファイルから利用枠を取得し、Mac 上の SQLite に履歴を保存してブラウザに表示">

| サービス | 取得元 | 既定の更新方法 |
| --- | --- | --- |
| Codex | [App Server](https://developers.openai.com/codex/app-server/) の `account/rateLimits/read` | 10分ごと |
| Claude | [Claude Code statusLine](https://code.claude.com/docs/en/statusline#rate-limit-usage) と Desktop のローカル履歴（参考値） | ファイルの更新時 |
| Antigravity | [公式 CLI](https://antigravity.google/docs/cli/commands/usage/) の `agy usage --json` | 15分ごと |

Claude Desktop の履歴は非公式の形式で、更新は不定期です。リセット日時を含まないため、予測やおすすめには使いません。更新間隔は各社が保証する許容頻度ではありません。

履歴は既定で `~/Library/Application Support/Loop` に保存されます。ブラウザを閉じてもサーバーの稼働中は収集が続きます。歯車からサービスごとに停止・再開できます。停止しても履歴は残り、開始済みの CLI は終了まで動く場合があります。

**画面と API は localhost 限定です。** 同じ Mac のプロセスは認証なしで操作できるため、インターネットには公開しないでください。

[自動起動・エラー対処・バックアップ](docs/operations.md) · [別の端末からのアクセス](docs/remote-access.md) · [REST API](docs/api.md)

## 開発への参加

[コントリビューションガイド](CONTRIBUTING.md) に開発手順とテスト方法をまとめています。[不具合や機能提案](https://github.com/YukihiroKimuraJ/loop/issues/new/choose) は公開 Issue へ、脆弱性は [非公開の報告窓口](SECURITY.md) へお願いします。認証情報や実際の契約・利用履歴は添付しないでください。

## 免責事項

Loop は非公式のオープンソースプロジェクトです。各サービス提供元との提携・承認関係はありません。

表示される利用状況、リセット日時、予測値および推奨内容の正確性は保証されません。重要な判断をする際は、各サービスの公式情報をご確認ください。

各サービスの利用規約を確認のうえ、ご自身の責任でご利用ください。本ソフトウェアの利用によって生じた損害について、作者は適用法令で認められる最大限の範囲で責任を負いません。

## ライセンスと帰属

Loop の独自コードは [MIT ライセンス](LICENSE) で公開しています。商用利用、改変、再配布が可能です。ソフトウェアの複製物または重要な部分には、著作権表示と許諾文を含めてください。依存ライブラリや第三者のアイコンには、それぞれのライセンスと商標の条件が適用されます。

サービスのアイコンには [Lobe Icons](https://github.com/lobehub/lobe-icons) を使用しています。各社の名称とロゴはそれぞれの権利者に帰属します。
