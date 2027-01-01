# Loop へのコントリビューション

不具合や機能の提案は [Issue](https://github.com/YukihiroKimuraJ/loop/issues/new/choose) からお知らせください。脆弱性は [非公開で報告](SECURITY.md) してください。

## 開発環境

Apple Silicon Mac、Node.js 24.14 以上、npm、jq を使用します。リポジトリをフォークし、変更用のブランチで作業してください。テストは合成データと一時 DB を使い、各社へのログインは不要です。

```sh
npm ci
npm test
npm run build
git diff --check
```

`npm run dev` は Vite の再ビルドとサーバーの再起動を監視します。画面の変更後はブラウザを更新してください。通常起動と同じポート・DB が既定なので、並行して開発する場合は次のように分けます。

```sh
LOOP_PORT=4318 LOOP_DATA_DIR="$HOME/Library/Application Support/Loop-dev" npm run dev
```

開発サーバーも起動時に連携先の CLI やローカルファイルを利用します。外部サービスに接続せず画面を確認するには、次のデモを使えます。

## デモの開発

`npm run build:demo` で [デモ専用の入り口](demo/main.tsx) から静的ファイルを `dist-demo/` に生成します。`npx vite preview --outDir dist-demo --host 127.0.0.1` でローカル確認できます。通常版の `dist/` と保存先が異なり、どちらのビルドも公開処理は行いません。

デモは [合成データ](demo/data.ts) とブラウザ内のメモリだけを使用します。サーバー用コードや取得 API を読み込まず、履歴や予測の計算は通常版と共有します。サンプルを変更した場合は、概要と履歴の整合性を [テスト](test/demo.test.ts) で確認してください。

## プロバイダーを追加する

1. [共通モデル](shared/model.ts) に ID と表示名を追加します。期間は分、日時は Unix ミリ秒、割合は 0〜100 を使用し、欠損とゼロを区別します。
2. [アダプター](server/providers.ts) で定期取得と受信型を区別し、収集対象と取得元を登録します。引数を固定し、推論が始まる可能性のある CLI は先にバージョンを検証します。保存する項目を明示し、生の応答を返さないでください。
3. [収集制御](server/collector.ts)、[保存](server/store.ts)、[API](server/api.ts) で間隔・停止・再試行と履歴の互換性を確認します。スキーマ変更には既存 DB からの移行テストを含めてください。
4. [表示部品](src/ui.tsx) にアイコンと色を登録し、複数枠、欠損、期限切れ、取得失敗、再起動後の保持、機密項目の除外をテストします。[連携ガイド](docs/providers.md) も更新してください。

[収集方式](docs/adr/001-collection.md)・[Claude Code](docs/adr/002-statusline.md)・[Desktop と収集制御](docs/adr/003-controls.md)・[アプリ構成](docs/adr/004-architecture.md) に設計上の判断を記載しています。

## プルリクエスト

- 目的、変更点、確認結果を記載してください。UI 変更ではデスクトップとスマートフォン幅で概要・詳細・エラー表示を確認し、画像には合成データを使ってください。
- 依存更新時は `npm audit` を実行します。Antigravity の固定版を更新する場合は [セットアップスクリプト](scripts/setup-cli.sh) の配布元と SHA-256 を [Homebrew cask](https://github.com/Homebrew/homebrew-cask/blob/master/Casks/a/antigravity-cli.rb) などと照合し、署名検証を維持してください。CLI 本体はコミットしません。
- CI はテスト、ビルド、Gitleaks によるシークレット検査を実行します。自動検査では個人情報をすべて検出できません。差分・コミットの作者情報・添付画像に意図しない情報が含まれていないか確認してください。
