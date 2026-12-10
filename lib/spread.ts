// Combines the two legs of a vertical spread into one synthetic position with
// net statistics (credit, risk, P/L, breakeven, annualized return-on-remaining).
// The Schwab bridge feeds each leg as its own OptionPosition tagged put-spread /
// call-spread; here we pair short+long back into the complete spread the trader
// actually opened.
import { DAYS_PER_YEAR, daysToExpiry, optionPnl } from "@/lib/calc";
import type { OptionPosition } from "@/lib/types";

export interface Spread {
  id: string;
  symbol: string;
  kind: "put-spread" | "call-spread";
  optionType: "put" | "call";
  expiration: string;
  openedAt?: string;
  qty: number;
  shortStrike: number;
  longStrike: number;
  width: number; // strike distance, per share
  netCredit: number; // per share at entry (positive ⇒ credit spread, negative ⇒ debit paid)
  isCredit: boolean;
  netMark: number; // per share now — cost to close the spread
  maxProfit: number; // total $ (the credit kept if it expires worthless)
  maxLoss: number; // total $ — capital at risk
  collateral: number; // alias for maxLoss; the "money working" denominator
  pnl: number; // net $ P/L across both legs
  pnlPct: number; // pnl ÷ maxProfit — % of the credit captured
  dte: number;
  breakeven: number;
  underlyingPrice?: number;
  toStrike: number | null; // signed cushion from underlying to the short strike (+ = OTM)
  remainingYield: number; // remaining spread value ÷ collateral
  yr: number; // remainingYield annualized (×365/DTE) — current working rate
  short: OptionPosition;
  long: OptionPosition;
}

function makeSpread(s: OptionPosition, l: OptionPosition): Spread {
  const qty = Math.min(s.qty, l.qty) || s.qty;
  const isPut = s.optionType === "put";
  const width = Math.abs(s.strike - l.strike);
  const netCredit = s.entryPerShare - l.entryPerShare; // short collected − long paid; negative ⇒ a debit spread
  const netMark = s.mark - l.mark; // current cost to buy the spread back (negative ⇒ what it would sell for)
  const isCredit = netCredit >= 0;
  // A credit spread risks the width less the credit and can make the credit; a
  // debit spread risks the debit paid and can make the width less the debit.
  // (Treating every spread as a credit spread overstated a debit spread's risk by
  // width + debit and showed a negative max profit.)
  const maxProfit = (isCredit ? netCredit : width + netCredit) * 100 * qty;
  const maxLoss = (isCredit ? Math.max(width - netCredit, 0) : -netCredit) * 100 * qty;
  const pnl = optionPnl(s) + optionPnl(l);
  const pnlPct = maxProfit !== 0 ? pnl / Math.abs(maxProfit) : 0;
  const dte = daysToExpiry(s.expiration);
  // Credit: the short strike less/plus the credit. Debit: the long strike less/plus the debit.
  const breakeven = isCredit ? (isPut ? s.strike - netCredit : s.strike + netCredit) : isPut ? l.strike + netCredit : l.strike - netCredit;
  const up = s.underlyingPrice ?? l.underlyingPrice;
  const toStrike = up && up > 0 ? (isPut ? (up - s.strike) / up : (s.strike - up) / up) : null;
  const collateral = maxLoss;
  // What is still on the table, as a share of the risk: a credit spread's remaining
  // value to decay; a debit spread's max profit not yet earned.
  const remainingValue = isCredit ? netMark * 100 * qty : maxProfit - pnl;
  const remainingYield = collateral > 0 ? remainingValue / collateral : 0;
  const yr = remainingYield * (DAYS_PER_YEAR / Math.max(dte, 1));
  return {
    id: `${s.id}|${l.id}`,
    symbol: s.symbol,
    kind: isPut ? "put-spread" : "call-spread",
    optionType: s.optionType,
    expiration: s.expiration,
    openedAt: s.openedAt ?? l.openedAt,
    qty,
    shortStrike: s.strike,
    longStrike: l.strike,
    width,
    netCredit,
    isCredit,
    netMark,
    maxProfit,
    maxLoss,
    collateral,
    pnl,
    pnlPct,
    dte,
    breakeven,
    underlyingPrice: up,
    toStrike,
    remainingYield,
    yr,
    short: s,
    long: l,
  };
}

// Pair legs into spreads. Group by underlying + expiration + kind, then zip the
// sorted short and long legs (handles multiple spreads on the same expiry).
// Any leg that can't be paired is returned as an orphan so nothing is hidden.
export function buildSpreads(legs: OptionPosition[]): { spreads: Spread[]; orphans: OptionPosition[] } {
  const groups = new Map<string, OptionPosition[]>();
  for (const l of legs) {
    const k = `${l.symbol}|${l.expiration}|${l.kind}`;
    const arr = groups.get(k);
    if (arr) arr.push(l);
    else groups.set(k, [l]);
  }
  const spreads: Spread[] = [];
  const orphans: OptionPosition[] = [];
  for (const gl of groups.values()) {
    const shorts = gl.filter((x) => x.side === "short").sort((a, b) => a.strike - b.strike);
    const longs = gl.filter((x) => x.side === "long").sort((a, b) => a.strike - b.strike);
    const n = Math.min(shorts.length, longs.length);
    for (let i = 0; i < n; i++) spreads.push(makeSpread(shorts[i], longs[i]));
    orphans.push(...shorts.slice(n), ...longs.slice(n));
  }
  return { spreads, orphans };
}

// Management action for a credit spread, mirroring the CSP Rollable/Hold chips.
// The desk rule: take winners at 50% of max profit, and manage *everything* at
// 21 DTE (gamma risk rises into expiration) — whichever comes first.
export type SpreadAction = "manage" | "hold";
export interface SpreadInsight {
  action: SpreadAction;
  label: string;
  detail: string;
}
export function spreadInsight(sp: Spread): SpreadInsight {
  const captured = sp.pnlPct >= 0.5;
  const nearExpiry = sp.dte <= 21;
  if (captured || nearExpiry) {
    const detail = captured
      ? `${Math.round(sp.pnlPct * 100)}% of max profit captured — close or roll to lock the gain and free the risk capital.`
      : `${sp.dte} DTE — gamma risk rising into expiration. Close or roll to manage.`;
    return { action: "manage", label: "Manage Spread", detail };
  }
  return {
    action: "hold",
    label: "Hold",
    detail: `${Math.round(sp.pnlPct * 100)}% captured · ${sp.dte} DTE — below the 50% / 21-DTE triggers, let it work.`,
  };
}

// Short chip text ("Bull-C" = bull call spread) so it fits the desktop table's
// strategy column.
export type SpreadDirection = "Bull-C" | "Bear-C" | "Bull-P" | "Bear-P";

// Names each tagged spread leg by its direction, keyed by the leg's id. The
// export tags every vertical as plain call-spread / put-spread (credit or
// debit), so a single leg can't tell a bull call from a bear call: it takes the
// partner leg's strike. Legs pair within one account + underlying + expiration
// + kind, each short with the nearest-strike long. A call spread is bull when
// the long strike is the lower one (a debit), bear when it's the higher (a
// credit). A put spread is bull when the long strike is the lower one (a
// credit: short the higher put), bear when it's the higher (a debit). An unpaired leg is left out so the
// caller falls back to a generic label.
export function spreadDirections(legs: (OptionPosition & { sourceLabel?: string })[]): Map<string, SpreadDirection> {
  const groups = new Map<string, (OptionPosition & { sourceLabel?: string })[]>();
  for (const l of legs) {
    if (l.kind !== "call-spread" && l.kind !== "put-spread") continue;
    const k = `${l.sourceLabel ?? ""}|${l.symbol}|${l.expiration}|${l.kind}`;
    const arr = groups.get(k);
    if (arr) arr.push(l);
    else groups.set(k, [l]);
  }
  const out = new Map<string, SpreadDirection>();
  for (const gl of groups.values()) {
    const longs = gl.filter((x) => x.side === "long");
    const used = new Set<string>();
    for (const s of gl.filter((x) => x.side === "short")) {
      let best: OptionPosition | undefined;
      for (const l of longs) {
        if (used.has(l.id) || l.strike === s.strike) continue;
        if (!best || Math.abs(l.strike - s.strike) < Math.abs(best.strike - s.strike)) best = l;
      }
      if (!best) continue;
      used.add(best.id);
      const longBelow = best.strike < s.strike;
      const dir: SpreadDirection =
        s.optionType === "call" ? (longBelow ? "Bull-C" : "Bear-C") : longBelow ? "Bull-P" : "Bear-P";
      out.set(s.id, dir);
      out.set(best.id, dir);
    }
  }
  return out;
}
