# ADR 002　Claude Code の statusLine を利用する

2027-01-01 採用。[ADR 001](001-collection.md) の Claude 連携を変更。Desktop との併用は [ADR 003](003-controls.md) に記載。

## 決定と理由

旧方式は CodexBar から疑似端末で `/usage` を操作していた。対話画面の表示変更やタイムアウトに影響されるため、[公式の statusLine 入力](https://code.claude.com/docs/en/statusline#rate-limit-usage) を使う。Loop から Claude Code を起動せず、認証情報にも触れない。

公式のインターフェースは標準入力に渡される JSON まで。Loop との受け渡しにはユーザー専用のファイルを使う。表示コマンドを置き換えずに導入でき、Loop の停止中もターミナルの表示は継続する。

## 制約

- `five_hour` と `seven_day` は独立して省略される。0% は有効で、リセット日時のない枠は予測しない。
- 観測時刻はファイル更新時刻。書き込み途中の JSON や利用枠のない入力で前回の値を上書きしない。
- 複数セッションが同じファイルに書き込む場合、確認時点の最新入力だけを取得する。全応答を網羅する履歴ではない。

導入方法は [Claude Code の設定](../providers.md#claude-code) を参照。
