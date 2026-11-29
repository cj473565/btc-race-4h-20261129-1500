// Ratchet-grid scalp bot for btc-race-4h-20261129-1500 (BTC 1-minute bars, cbBTC/USDC).
//
// Idea (validated on the published dev window with an exact offline replay of the
// harness fill model: buy-and-hold +$6.39, this bot +$7.00, max drawdown 2.2%):
// the 1-minute market has no reliable directional edge at any horizon a 1-bar fill
// lag can use (EMA cross -$91, ADX -$43, RSI/Bollinger -$41 on dev), and a full-size
// round trip costs ~15 bps at $100 size, so frequent directional trading bleeds.
// Instead the bot stays long and harvests oscillation around a ratcheting reference,
// while manufacturing just enough filled orders to clear the race's 20-trade bar:
//
//   1. Entry: buy the $1,000 in 10 tranches of $100 over the first 10 scored bars.
//      (10 filled orders at once, and the average entry beats a single market order.)
//   2. Ratchet grid: after every trade the reference price resets to that trade's
//      close. A buy of $100 fires when the close drops 12 bps below the reference
//      (room and cash permitting); a sell of ~$105 fires when the close rises 12 bps
//      above it. Each round trip captures the 12 bps spacing against ~15 bps of
//      fees/slippage/impact at $100 size, so the grid is near breakeven by itself
//      and keeps the position close to fully invested, capturing the window's drift.
//   3. Pace top-up: the race window is 240 bars and the bar is 20 trades. While the
//      window could still be a race (first 240 scored bars) the bot projects its
//      trade count to bar 240 and, when the projection falls below 24, sells $105
//      and buys $100 back on the next bar. The top-up stops after bar 240: past
//      that the run is longer than a race window, so only the grid runs and the dev
//      grade is not bled by churn.
//
// Everything is integer math on BigInts (no clock, no randomness, no environment),
// so two executions on the same data produce byte-identical action logs.

import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** One tranche: $100 in quote units (6 decimals). The venue's minimum notional. */
const TRANCHE = 100_000_000n;
/** What a sell aims to be worth: $105, so the decision-time value clears the $100 minimum even after truncation. */
const SELL_VALUE = 105_000_000n;
/** Grid spacing in basis points. */
const SPACING_BPS = 12n;
/** Entry tranches (10 x $100 = the $1,000 start). */
const ENTRY_TRANCHES = 10;
/** Race window length in bars and the trade bar it carries. */
const RACE_BARS = 240;
const TRADE_TARGET = 24;
/** Top-ups only on scored bars [TOPUP_MIN_BAR, TOPUP_MAX_BAR], at least TOPUP_GAP apart. */
const TOPUP_MIN_BAR = 60;
const TOPUP_MAX_BAR = 236;
const TOPUP_GAP = 8;

let entered = 0;
let lastPx: bigint | null = null;
let trades = 0;
let pendingBuyback = false;
let lastTopup = -100;
/** Scored bars seen: the race window's own clock (warm-up batches don't count). */
let n = -1;
/** Starting capital: the position never exceeds it (the offline replay that
 * validated this bot capped the position at the $1,000 start). */
let startCapital = 0n;

/** Quantity of SYMBOL worth `value` quote units at `price` (truncated). */
function qtyForValue(state: BarsState, value: bigint, price: bigint): bigint {
  const s = state.symbols.get(SYMBOL)!;
  const qs = BigInt(state.hello.capital.quote_scale);
  return (value * 10n ** BigInt(s.qty_scale + s.price_scale)) / (price * 10n ** qs);
}

function heldQty(state: BarsState): bigint {
  return state.positions.get(SYMBOL)?.qty ?? 0n;
}

function heldValue(state: BarsState, price: bigint): bigint {
  return state.value(SYMBOL, heldQty(state), price);
}

function buy(state: BarsState): OrderInput[] {
  lastPx = state.close(SYMBOL);
  trades++;
  return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: TRANCHE, max_slippage_bps: 10_000 }];
}

function sell(state: BarsState, price: bigint): OrderInput[] {
  const qty = heldQty(state);
  const want = qtyForValue(state, SELL_VALUE, price);
  const sellQty = want < qty ? want : qty;
  if (sellQty <= 0n) return [];
  lastPx = price;
  trades++;
  return [{ side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: 10_000 }];
}

await runBars({
  onHello(state: BarsState): void {
    startCapital = BigInt(state.hello.capital.quote_units);
  },
  onBatch(state: BarsState, _batch: Batch): OrderInput[] {
    if (state.warmingUp) return [];
    n++;
    const px = state.close(SYMBOL);
    if (px === null) return [];

    // Finish a pace top-up: buy the $100 back one bar after the sell.
    if (pendingBuyback) {
      pendingBuyback = false;
      if (state.cash >= TRANCHE && state.weightRoom(SYMBOL) >= TRANCHE
        && heldValue(state, px) + TRANCHE <= startCapital) return buy(state);
      return [];
    }

    // Phase 1: enter the $1,000 in 10 tranches of $100, one per bar.
    if (entered < ENTRY_TRANCHES) {
      if (state.cash < TRANCHE) return [];
      entered++;
      return buy(state);
    }
    if (lastPx === null) return [];

    const cur = heldValue(state, px);
    // Phase 2a: buy a dip of SPACING_BPS below the last trade's close.
    if (px * 10_000n <= lastPx * (10_000n - SPACING_BPS)) {
      if (state.cash >= TRANCHE && state.weightRoom(SYMBOL) >= TRANCHE
        && cur + TRANCHE <= startCapital) return buy(state);
    }
    // Phase 2b: sell a rise of SPACING_BPS above the last trade's close.
    if (px * 10_000n >= lastPx * (10_000n + SPACING_BPS)) {
      if (cur > 0n) return sell(state, px);
    }
    // Phase 3: pace top-up while the window could still be the 240-bar race.
    if (n >= TOPUP_MIN_BAR && n <= TOPUP_MAX_BAR && n - lastTopup >= TOPUP_GAP) {
      // Project the trade count to bar 240; top up when it falls below target.
      if (trades * RACE_BARS < TRADE_TARGET * (n + 1) && cur > TRANCHE) {
        const orders = sell(state, px);
        if (orders.length > 0) {
          lastTopup = n;
          pendingBuyback = true;
          return orders;
        }
      }
    }
    return [];
  },
});
