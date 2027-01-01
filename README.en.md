<h1 align="center"><img src="docs/media/wordmark.svg" width="100%" alt="Loop"></h1>

<p align="center">
  <strong>Make every AI subscription count.</strong><br>
  <a href="README.md" lang="ja">日本語</a> · English · <strong><a href="https://yukihirokimuraj.github.io/loop/">Try the demo</a></strong> · <a href="#quick-start">Quick start</a> · <a href="#provider-setup">Provider setup</a>
</p>

Which AI should you ask to review your next pull request?

**Loop** puts Codex, Claude and Antigravity quotas and reset times side by side on your Mac. It recommends a quota you're likely to leave unused at your current pace. You don't have to count requests or send prompts to check your balance.

<picture>
  <source media="(max-width: 640px)" srcset="docs/media/overview-mobile.png">
  <img src="docs/media/overview.png" width="100%" alt="Loop shows 64% of the weekly Codex quota left, 78% for Claude Code and 27% for Antigravity. It recommends Claude Code, which resets in 26 hours.">
</picture>

*Sample data. Claude Code resets in 26 hours. At this pace, 73.9% of its weekly quota will go unused. The dashboard UI is in Japanese.*

[Try it in your browser](https://yukihirokimuraj.github.io/loop/) without signing in. Switch scenarios using the サンプル menu to see how recommendations change. The demo uses synthetic data. Reloading the page resets your edits.

## Quick start

You'll need an Apple Silicon Mac, Node.js 24.14 or later, npm and Git. Start with [one provider](#provider-setup) and run Loop under the same macOS account as the official CLI.

```sh
git clone https://github.com/YukihiroKimuraJ/loop.git
cd loop
npm ci
npm run build
npm start
```

Open [http://127.0.0.1:4317/](http://127.0.0.1:4317/). The first readings may take several dozen seconds to appear.

### Provider setup

- **Codex** — Install the [official CLI](https://developers.openai.com/codex/cli/) and run `codex login` with your ChatGPT account. The dashboard shows Codex quotas only.
- **Claude Code** — Configure the status line using the instructions below. Limits may appear only after a regular response.
- **Antigravity** — Use `agy` 1.5.22 or later, or run `npm run setup:cli` before starting Loop to install a verified local copy. Run `.local/bin/agy login` if it doesn't pick up your desktop sign-in. API keys don't provide quota information.

<details>
<summary>Connect Claude Code or keep your existing status line</summary>

Install <code>jq</code> and copy the [helper](scripts/claude-statusline.sh) from the repository root. Check for an existing file before replacing it.

```sh
mkdir -p "$HOME/.claude"
install -m 700 scripts/claude-statusline.sh "$HOME/.claude/loop-statusline.sh"
```

**New status line** — Merge this key into `~/.claude/settings.json` and keep your other settings.

```json
{
  "statusLine": {
    "type": "command",
    "command": "\"$HOME/.claude/loop-statusline.sh\""
  }
}
```

**Existing status line** — Keep your command. If it's a shell script, add this right after it reads the JSON from standard input. Use the variable that holds the JSON in your script. Don't read standard input twice.

```sh
printf '%s' "$input" | "$HOME/.claude/loop-statusline.sh" --quiet 2>/dev/null || :
```

Restart Claude Code. When using the helper, start Loop with this environment variable set in the same shell.

```sh
export LOOP_CLAUDE_STATUS_FILE="$HOME/Library/Application Support/Loop/claude-limits.json"
npm start
```

If your status line already saves JSON containing `rate_limits` to a private file, skip the helper and point `LOOP_CLAUDE_STATUS_FILE` at that file instead.

</details>

## Reading the dashboard

- **Overview (概要)** — Gauges and bars both show the remaining quota and decrease as you use it. Switch windows or model groups and select a gauge for reset times and forecasts. Stale readings and failed checks are excluded from recommendations.
- **History (履歴・分析)** — Track remaining quota over 24 hours or 7, 30 or 90 days. The chart marks scheduled resets and shows readings on either side of the latest one.
- **Subscriptions (契約管理)** — Record plans, prices and renewal dates. Loop converts annual prices to monthly costs. You can also track subscriptions such as music and video services.

## How it works

<img src="docs/media/flow.svg" width="100%" alt="Loop reads quota data from official CLIs and local Claude files, stores readings in SQLite on your Mac and displays them in a local browser.">

| Service | Source | Default update |
| --- | --- | --- |
| Codex | [App Server](https://developers.openai.com/codex/app-server/) via `account/rateLimits/read` | Every 10 minutes |
| Claude | [Claude Code statusLine](https://code.claude.com/docs/en/statusline#rate-limit-usage) and local Desktop history | When files change |
| Antigravity | [Official CLI](https://antigravity.google/docs/cli/commands/usage/) via `agy usage --json` | Every 15 minutes |

Claude Desktop history uses an undocumented format and may lag behind. It has no reset times, so Loop skips forecasts and recommendations for those readings. If Claude Code and Desktop use different accounts, disable Desktop history with `LOOP_CLAUDE_DESKTOP=0 npm start`.

The polling intervals are Loop defaults and carry no guarantee of provider approval.

History stays on your Mac in `~/Library/Application Support/Loop` by default. Closing the browser leaves collection running while the server is up. Use the gear icon to pause individual services without deleting their history. A CLI command that's already running may still finish.

**Keep the dashboard and API on localhost.** Other processes on the same Mac can access them without authentication. Never expose the server to the public internet.

Further reading in Japanese · [Providers](docs/providers.md) · [Forecasts](docs/analytics.md) · [Startup, troubleshooting and backups](docs/operations.md) · [Remote access](docs/remote-access.md) · [REST API](docs/api.md)

## Contributing

See the [contribution guide](CONTRIBUTING.md) for development and testing instructions. Use [Issues](https://github.com/YukihiroKimuraJ/loop/issues/new/choose) for bugs and ideas. [Report vulnerabilities privately](SECURITY.md). Leave out credentials, billing details and real usage history.

## Disclaimer

Loop is an unofficial open source project. It is independent of the service providers and has no affiliation with or endorsement from them.

Loop does not guarantee the accuracy of usage data, reset times, forecasts or recommendations. Check each provider’s official information before making important decisions.

Review each provider’s terms of service and use Loop at your own risk. To the fullest extent permitted by applicable law, the authors accept no liability for damages arising from use of this software.

## License and credits

Loop's original code is available under the [MIT License](LICENSE). Include the copyright and permission notices in all copies or substantial portions of the software. Dependencies and third-party icons retain their own licenses.

Service icons come from [Lobe Icons](https://github.com/lobehub/lobe-icons). Product names and logos belong to their respective owners.
