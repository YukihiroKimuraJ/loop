# ローカル REST API

既定のベース URL は `http://127.0.0.1:4317`。同じ Mac 上のプロセスは認証なしで契約の変更や更新リクエストも実行できる。外部公開しない。ブラウザからは同一オリジンで利用する。

日時は Unix ミリ秒、`windowDuration` は分、割合は 0〜100。識別情報を保存しないため `account` は常に null。書き込みには `Content-Type: application/json` が必要。

```sh
curl -fsS http://127.0.0.1:4317/api/usage
curl -fsS http://127.0.0.1:4317/api/recommendations
```

|メソッドと経路|内容|
|---|---|
|GET /health|起動確認|
|GET /api/usage または /api/usage/codex|全サービスまたは個別の最新値、状態と分析。ID は codex、claude、antigravity|
|GET /api/history?days=7|1、7、30、90 のいずれか。samples、resets、通貨別 costs|
|GET /api/recommendations|利用枠を余らせそうな候補。該当なしは空配列|
|GET /api/dashboard|画面向けの usage、subscriptions、recommendations|
|GET /api/subscriptions|契約ごとの最新情報。確認待ち、解約済みを含む|
|POST /api/subscriptions、PUT /api/subscriptions/:id|契約の追加・全項目更新。入力型は [shared/model.ts](../shared/model.ts) の Subscription から id と provider を除く|
|PUT /api/settings|例 `{"id":"codex","minutes":10}` または `{"id":"claude","enabled":false}`。minutes は Codex と Antigravity のみ5〜60分。enabled は全サービス対象|
|POST /api/refresh|`{}` または `{"provider":"claude"}`。202 で受理し非同期再取得。Claude はローカルの再読み込みのみ。更新できる対象のみ実行。全件停止なら409、すべて待機中なら429と Retry-After を返す|

## 鮮度とエラー

`status` は `ok`、`waiting`、`stale`、`error`、`unavailable`、`paused` のいずれか。前回の数値が残る場合があるため、集計前に状態と `fetchedAt`、各枠の `resetsAt` を確認する。未提供のリセット日時は null。`refreshAfter` は次の手動更新が可能になる時刻。429 の場合はレスポンスヘッダー `Retry-After` の秒数だけ待つ。

`POST /api/refresh` の 202 は受付を示す。実行対象の ID は `providers` に入る。完了状態は `GET /api/usage` の `refreshing` と `status` で確認する。障害の分類と対処は [運用ガイド](operations.md) を参照。
