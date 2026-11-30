# btc-race-4h-20261129-1500

[![make.fun · btc-race-4h-20261129-1500](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/cj473565/btc-race-4h-20261129-1500/rank.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/cj473565/btc-race-4h-20261129-1500/reward.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)

Ratchet-grid BTC scalp bot (long-only, 1-minute bars). It stays long and harvests oscillation: $1,000 enters in ten $100 tranches, then a ratchet grid buys $100 on a −12 bps dip and sells ~$105 on a +12 bps rise, with a pace top-up that keeps the trade count above the 20-trade bar. Dev window (24 h, kit grade): net PnL +$6.998767, 45 trades, max drawdown 2.21%.

Entered in [make.fun's BTC scalp race](https://make.fun/bounty/btc-race-4h-20261129-1500).

## Run it

The harness runs the bot and speaks the `agent-fun/bars-replay/v1` protocol over stdin/stdout (one 1-minute bar per batch, orders back as replies):

```sh
node main.ts
```

Grade it locally on the published dev window with the kit CLI:

```sh
node kit/cli/makefun.mjs grade-local --kit kit --bot bot --driver process
```

## License

MIT — see `LICENSE`.
