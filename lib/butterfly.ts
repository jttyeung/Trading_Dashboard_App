// Butterflies: OptionsEvaluator tags the three legs of a 1:-2:1 fly as
// call-butterfly / put-butterfly (tagButterflies in internal/export/snapshot.go).
// Here the legs are put back together so the fly is sized as the one trade it
// is. Sized as two verticals instead, a long fly reads as a debit spread plus a
// credit spread and its risk as the debit plus the credit spread's width, when
// all it can lose is the net debit.
import type { OptionPosition } from "@/lib/types";

const MULT = 100;

// optionPnl's formula, repeated so calc.ts can import this file without a cycle.
const legPnl = (o: OptionPosition) => (o.side === "long" ? 1 : -1) * (o.mark - o.entryPerShare) * MULT * o.qty;

export const isButterflyKind = (k: OptionPosition["kind"]) => k === "call-butterfly" || k === "put-butterfly";

export interface Butterfly {
  lower: OptionPosition;
  body: OptionPosition;
  upper: OptionPosition;
  qty: number; // wing contracts (the body holds twice this)
  isLong: boolean; // short body + long wings: paid a debit
  netDebit: number; // per share at entry; negative ⇒ a credit was received
  maxProfit: number; // total $
  maxLoss: number; // total $
  cashRequirement: number; // total $ a broker holds beyond what was paid
  pnl: number; // total $ across the three legs
}

// Value per share at expiration of 1 lower + 1 upper − 2 body (a long fly),
// signed for a short fly. Piecewise linear, so its extremes sit at the three
// strikes or on a tail; one tail is always 0 and the other equals its nearest
// end strike, so checking 0 and the strikes covers every case, broken wings
// included.
function expiryValues(f: Pick<Butterfly, "lower" | "body" | "upper" | "isLong">): number[] {
  const call = f.body.optionType === "call";
  const intrinsic = (k: number, s: number) => Math.max(call ? s - k : k - s, 0);
  const sign = f.isLong ? 1 : -1;
  const at = (s: number) => sign * (intrinsic(f.lower.strike, s) - 2 * intrinsic(f.body.strike, s) + intrinsic(f.upper.strike, s));
  return [0, at(f.lower.strike), at(f.body.strike), at(f.upper.strike)];
}

function makeButterfly(lower: OptionPosition, body: OptionPosition, upper: OptionPosition): Butterfly {
  const isLong = body.side === "short";
  const qty = lower.qty;
  const sign = isLong ? 1 : -1;
  const netDebit = sign * (lower.entryPerShare + upper.entryPerShare - 2 * body.entryPerShare);
  const v = expiryValues({ lower, body, upper, isLong });
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  return {
    lower,
    body,
    upper,
    qty,
    isLong,
    netDebit,
    maxProfit: (hi - netDebit) * MULT * qty,
    maxLoss: Math.max(netDebit - lo, 0) * MULT * qty,
    // What can go below zero at expiry has to be covered; a debit already left
    // the cash balance when it was paid. Same stance as spreadCashRequirement.
    cashRequirement: Math.max(-lo, 0) * MULT * qty,
    pnl: legPnl(lower) + legPnl(body) + legPnl(upper),
  };
}

// Rebuild flies from tagged legs: within one underlying + expiration + type,
// each body (the leg whose qty is twice its opposite-side neighbours') takes
// the nearest wing on each side, matching the export's own pairing. A leg that
// can't be placed is returned as an orphan so nothing is hidden.
export function buildButterflies(legs: OptionPosition[]): { flies: Butterfly[]; orphans: OptionPosition[] } {
  const groups = new Map<string, OptionPosition[]>();
  for (const l of legs) {
    if (!isButterflyKind(l.kind)) continue;
    const k = `${l.symbol}|${l.expiration}|${l.optionType}`;
    const arr = groups.get(k);
    if (arr) arr.push(l);
    else groups.set(k, [l]);
  }
  const flies: Butterfly[] = [];
  const orphans: OptionPosition[] = [];
  for (const gl of groups.values()) {
    const used = new Set<OptionPosition>();
    for (const body of gl) {
      if (used.has(body)) continue;
      let below: OptionPosition | undefined;
      let above: OptionPosition | undefined;
      for (const w of gl) {
        if (used.has(w) || w.side === body.side || w.qty * 2 !== body.qty) continue;
        if (w.strike < body.strike && (!below || w.strike > below.strike)) below = w;
        if (w.strike > body.strike && (!above || w.strike < above.strike)) above = w;
      }
      if (!below || !above) continue;
      used.add(below).add(body).add(above);
      flies.push(makeButterfly(below, body, above));
    }
    orphans.push(...gl.filter((l) => !used.has(l)));
  }
  return { flies, orphans };
}

export const butterflyRiskCapital = (options: OptionPosition[]) =>
  buildButterflies(options).flies.reduce((s, f) => s + f.maxLoss, 0);

export const butterflyCashRequirement = (options: OptionPosition[]) =>
  buildButterflies(options).flies.reduce((s, f) => s + f.cashRequirement, 0);

/** Strikes of a closed spread row: "290/315/340" for a fly, "short/long" for a vertical. */
export function closedSpreadStrikes(r: { structure?: "butterfly"; strikes?: number[]; shortStrike: number; longStrike: number }): string {
  return r.structure === "butterfly" && r.strikes?.length === 3 ? r.strikes.join("/") : `${r.shortStrike}/${r.longStrike}`;
}
