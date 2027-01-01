# Loop 開発メモ

個人向けのローカル運用が前提。ユーザー向け UI、ドキュメント、応答は日本語。最初に [README](README.md) と [設計判断](docs/ADR-001.md)、[Claude の取得方針](docs/ADR-002.md) と [収集制御](docs/ADR-003.md) を読む。

## 境界

- 推論や会話の送信を利用枠確認に使わない。公式 CLI の機械可読な利用枠を使う。Claude は statusLine の rate_limits と Desktop のローカル履歴の利用率・観測時刻だけを取り込む。Claude の起動、/usage の自動操作、設定の上書きは行わない。Cookie、トークン、ログイン設定、セッション本文を読んだり永続化したりしない。生の CLI 出力や例外を API、コンソール、テストデータにコピーしない。
- 本番で架空値を表示しない。期限切れや失敗時は最終成功時刻と状態を明示する。数値ゼロと欠損を区別する。ダッシュボードのサンプルを本番 DB に入れない。
- localhost のみ。公開、デプロイ、launchd 登録や既存設定の書換えを通常のビルド・テストに含めない。ホスト CLI を起動するので Docker や外部サーバーを前提にしない。
- .local、DB、ログ、バックアップ、CLI 実行物と利用者の個人データは Git に追加しない。

## 構成とプロバイダー追加

1. shared/model.ts に ID と表示名を追加。期間の単位は分、日時はミリ秒。消費率と残量は百分率で、modelGroup がない共通枠は空文字。単一アカウント仕様。
2. server/providers.ts で UsageProvider を実装して collectors と sources に登録。定期取得では isAvailable と fetchUsage を分け、引数は固定する。受信型は readLatest を実装し、受信元の時刻を保持する。未知版で usage が推論に解釈される CLI はバージョンを検証する。返却項目は許可リスト方式で抽出する。
3. server/collector.ts がスケジュールと再試行、server/store.ts が SQLite と履歴、server/api.ts が REST を担当する。追加の成功履歴は既存スキーマに収まる。破壊的な DB 変更はバックアップと移行テストを先に行う。
4. src/ui.tsx にローカルアイコンと色を追加。src/Overview.tsx、src/History.tsx、src/Contracts.tsx は可変の利用枠を扱う。新しい月次枠などで期間やリセットをラベルから推測しない。計算ロジックは shared 以下に集約する。
5. test 以下で欠損、複数枠、期限切れ、失敗時の保持、機密情報の除外を検証する。テストは一時 DB と合成したデータを使用。エージェント連携にはまず読み取り専用 API を使う。

## 確認

```sh
npm ci
npm test
npm run build
git diff --check
```

開発時は npm run dev。本番と同じポートを使用するため二重起動に注意。ブラウザでデスクトップとスマートフォン幅の概要、個別詳細、期間切替、取得エラー、契約編集を確認する。依存更新時は npm audit と公式出力仕様を再確認し、署名・ハッシュ確認を維持する。
