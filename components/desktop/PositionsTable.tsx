"use client";

import { Fragment, useMemo, useState } from "react";
import type { Alert, OptionKind, OptionPosition } from "@/lib/types";
import {
  daysBetween,
  daysToExpiry,
  fmtMoney,
  fmtPct,
  optionBasis,
  optionNetValue,
  optionPnl,
  optionPnlPct,
  positionAnnualizedReturn,
  positionRemainingAnnualizedReturn,
  positionReturnOnCapital,
  spotPercentChange,
  strikeBelowCost,
} from "@/lib/calc";
import { positionDailyTheta } from "@/lib/theta";
import { MarketCountdown } from "@/components/desktop/MarketCountdown";
import { RollAnalysisPanel } from "@/components/desktop/RollAnalysisPanel";
import { fmtWeekdayShort } from "@/lib/dates";
import { spreadDirections } from "@/lib/spread";
import type { SourcedEquity } from "@/components/desktop/CoverableSharesTable";

// Upstream (OptionsEvaluator tagVerticalSpreads) tags every vertical, credit or
// debit, as plain call-spread / put-spread; the direction (Bull-C, Bear-C,
// Bull-P, Bear-P) comes from the paired legs, see spreadDirections. The
// spread entries here are only the fallback for a leg whose partner isn't held.
const STRATEGY_CODE: Record<OptionKind, string> = {
  csp: "CSP",
  "covered-call": "CC",
  "leap-call": "LEAPS",
  "leap-put-hedge": "HDG",
  "put-spread": "P-SPR",
  "call-spread": "C-SPR",
  "call-butterfly": "Bfly-C",
  "put-butterfly": "Bfly-P",
  other: "OTH",
};

// One hue per strategy kind so the badge doubles as an at-a-glance category
// marker across a wide, ungrouped table — distinct from the DTE/P&L columns'
// own semantic (good/warning/bad) colors, so a strategy's color never gets
// read as a signal about how that position is doing. Each hue is a single
// theme-aware token (globals.css) used at low opacity for the tint and full
// opacity for the border/text, rather than a separate light-only Tailwind
// shade pair — the same shape --pos/--neg already used, extended to every
// category chip so this table doesn't need one saturated-Tailwind palette
// for light mode and none at all for dark.
const STRATEGY_STYLE: Record<OptionKind, string> = {
  csp: "border-info/30 bg-info/10 text-info",
  "covered-call": "border-violet/30 bg-violet/10 text-violet",
  "leap-call": "border-warn/30 bg-warn/10 text-warn",
  "leap-put-hedge": "border-fuchsia/30 bg-fuchsia/10 text-fuchsia",
  "put-spread": "border-teal/30 bg-teal/10 text-teal",
  "call-spread": "border-indigo/30 bg-indigo/10 text-indigo",
  "call-butterfly": "border-indigo/30 bg-indigo/10 text-indigo",
  "put-butterfly": "border-teal/30 bg-teal/10 text-teal",
  other: "border-border bg-surface-2 text-muted",
};

// A position tagged with which real account it came from — computed by the
// server page (app/desktop/page.tsx) since neither Schwab's own combined
// export nor the SnapTrade fold-in carry per-account attribution on an
// individual OptionPosition; the page builds this by iterating every real
// account itself rather than reading the pre-merged "combined" bucket.
export type SourcedOption = OptionPosition & { sourceLabel: string };

type GroupBy = "none" | "strategy" | "dte" | "ticker" | "account";
type SortKey = "ticker" | "strategy" | "qty" | "dit" | "dte" | "strike" | "spot" | "gap" | "spotPct" | "theta" | "arr" | "ror" | "unrealized" | "remArr" | "todayPl" | "marketValue" | "manage" | "source";

// A row's identity is account + contract, not the contract alone: the same
// OCC symbol can be held in two brokerages at once (e.g. an INTC put in both
// Schwab and E*TRADE). Keying React rows on o.id alone gave them duplicate
// keys, and React then left stale rows behind when the grouping changed.
function rowKey(o: SourcedOption): string {
  return `${o.sourceLabel}|${o.id}`;
}

interface Row {
  o: SourcedOption;
  strategyCode: string;
  dit: number | null;
  dte: number;
  spot: number | null;
  gap: number | null;
  spotPct: number | null;
  theta: number;
  unrealized: number;
  unrealizedPct: number;
  // Dollar amount still on the table if held to expiration — the buy-to-close
  // cost magnitude, i.e. optionBasis minus what's already been captured.
  // Meaningful as "how much is left to capture" ONLY for a short (credit)
  // position, where max profit is capped at the premium collected. For a
  // long position (a LEAP call) the identical Math.abs(marketValue) is just
  // today's mark, not a bounded remaining amount — a long call's upside has
  // no ceiling the way a short position's does. See remainingLabel.
  remainingDollar: number;
  // "left" for a short position (bounded, real remaining premium), "value"
  // for a long one (today's mark, not a ceiling) -- see remainingDollar's
  // own doc comment for why these need different words, not just the same
  // number relabeled cosmetically. Caught live: CRDO's LEAP call showed
  // "$6,415 left," implying a bounded remaining opportunity that doesn't
  // exist for a long call.
  remainingLabel: "left" | "value";
  // Same formula as the mobile "close for X% annualized" alert
  // (positionRemainingAnnualizedReturn) — null for anything that isn't a
  // short CSP/covered-call, same gating as arr/ror above.
  remainingAnnualized: number | null;
  todayPl: number | null;
  todayPlPct: number | null;
  // Set only when todayPl is a FALLBACK to the most recent real trading
  // day (a weekend/holiday has no session) — see OptionPosition's own
  // dayValueChangeAsOf doc comment.
  todayPlAsOf: string | null;
  greeksAsOf: string | null;
  marketValue: number;
  arr: number | null;
  ror: number | null;
  // The tracker's alert on this exact contract, if any -- the Manage
  // column's action. One per contract: the backend already merges every
  // check that fired on it into one leading alert (merge.go).
  alert: Alert | null;
  // The tracker's whole-name alert (name_over_allocated), keyed by the
  // ticker rather than a contract, so it shows on every row of the name.
  nameAlert: Alert | null;
  // The tracker's `roll` rationale for a short CSP: the row's 🔄
  // roll-analysis button turns into 🛡️ with this as its tooltip, since
  // the panel behind it switches to the defensive search for an ITM put
  // (RollAnalysisPanel's DefensiveRollBlock) — one icon says both "this
  // needs a roll" and "the roll on offer is the defensive kind".
  defensiveRoll: string | null;
}

// MANAGE is the Manage column's label and color per tracker action, in
// the table's own theme tokens. The labels say what to do (or what's
// coming); the full rationale is one click away.
const MANAGE: Record<string, { label: string; cls: string }> = {
  close: { label: "Close", cls: "text-neg" },
  profit_target: { label: "Take profit", cls: "text-pos" },
  roll: { label: "Roll", cls: "text-warn" },
  assignment_likely: { label: "Assignment likely", cls: "text-neg" },
  earnings: { label: "Earnings", cls: "text-warn" },
  roll_up: { label: "Roll up", cls: "text-pos" },
  leap_expiring: { label: "Expiring", cls: "text-warn" },
  leaps_over_allocated: { label: "Over-allocated", cls: "text-warn" },
  pcc_caution: { label: "Sentiment caution", cls: "text-info" },
  name_over_allocated: { label: "Over 10% cap", cls: "text-warn" },
  watch: { label: "Watch", cls: "text-info" }, // retired; only in an alerts.json written before 2026-10-09
};

// Urgency order for sorting the Manage column, mirrored from the Go
// side's merge.go actionRank. "Hold" (no alert) sorts last.
const MANAGE_RANK: Record<string, number> = {
  close: 0,
  roll: 1,
  assignment_likely: 2,
  earnings: 3,
  leap_expiring: 5,
  leaps_over_allocated: 6,
  profit_target: 7,
  roll_up: 8,
  pcc_caution: 9,
  name_over_allocated: 10,
};

function manageStyle(a: Alert): { label: string; cls: string } {
  return MANAGE[a.action] ?? { label: a.action, cls: "text-muted" };
}

// manageDetail is the one short line under the Manage label: the roll
// target when there is one, the report date for an earnings heads-up,
// otherwise how much of the credit a short position has kept.
function manageDetail(r: Row): string | null {
  const a = r.alert;
  if (a?.rollToStrike != null && a.rollToExpirationDate) {
    const net = a.rollToNetCredit != null ? ` · ${a.rollToNetCredit >= 0 ? "+" : "−"}$${Math.abs(a.rollToNetCredit).toFixed(2)}/sh` : "";
    return `→ $${a.rollToStrike} ${a.rollToExpirationDate.slice(5)}${net}`;
  }
  if (a?.action === "earnings") {
    const m = /^earnings (\w{3} \w{3} \d+)/.exec(a.rationale);
    if (m) return `reports ${m[1]}`;
  }
  if (r.o.side === "short") return `${fmtPct(r.unrealizedPct, 0)} kept`;
  return null;
}

// OptionPosition.qty is a plain magnitude (side carries the sign) — signed
// here to match how a short position's size/value is conventionally shown
// (e.g. "-1" contract, a negative Market Value representing the liability
// to buy it back), not because the underlying field is itself signed.
function signedQty(o: OptionPosition): number {
  return o.side === "short" ? -o.qty : o.qty;
}

// Smallest yesterday-value ($) a Today P/L % is computed against.
const MIN_PCT_BASE = 1;

// The position on each ticker whose underlying quote is newest. Every broker's
// snapshot quotes the underlying at its own sync time (Schwab, Fidelity and
// E*TRADE minutes apart), so near the open two AMAT rows from different
// accounts read $3 apart. Mark/Chg % take the newest quote for the whole
// ticker; the option's own mark and P&L stay with its source.
function freshestUnderlying(options: SourcedOption[]): Map<string, SourcedOption> {
  const best = new Map<string, SourcedOption>();
  for (const o of options) {
    if (o.underlyingPrice == null && o.underlyingLive == null) continue;
    const cur = best.get(o.symbol);
    if (!cur || (o.underlyingAsOf ?? "") > (cur.underlyingAsOf ?? "")) best.set(o.symbol, o);
  }
  return best;
}

function spotOf(q: SourcedOption): number | null {
  return q.underlyingPrice ?? q.underlyingLive ?? q.underlyingClose ?? null;
}

// Short legs: red when in the money (assignment risk), green when out.
// Long legs and an exactly-at-the-money gap stay neutral.
function gapColor(o: SourcedOption, gap: number | null): string {
  if (gap == null || gap === 0 || o.side !== "short") return "text-text";
  const itm = o.optionType === "call" ? gap > 0 : gap < 0;
  return itm ? "text-neg" : "text-pos";
}

function buildRow(o: SourcedOption, alertBySymbol: Map<string, Alert>, quote: SourcedOption, directions: Map<string, string>): Row {
  const marketValue = optionNetValue(o); // long +, short − (the buy-back liability)
  const todayPl = o.dayValueChange ?? null;
  // Back out yesterday's value (today's value minus today's change) to get a
  // %; no separate "yesterday" field exists on OptionPosition, and Schwab's
  // own currentDayProfitLossPercentage isn't threaded through either, so
  // this derives it instead of carrying a second number. Still reads
  // null/"-" for a SnapTrade position (no per-position day-change data
  // there at all — see CRM's blank Mark/Theta for the same reason).
  // Below MIN_PCT_BASE the % is noise, not information: a near-worthless
  // contract backed into a ~$0.01 yesterday (live: an expiring CRM call
  // read -$13 as -129,900%). The $ figure still shows.
  const yesterdayValue = todayPl != null ? marketValue - todayPl : null;
  const todayPlPct =
    todayPl != null && yesterdayValue != null && Math.abs(yesterdayValue) >= MIN_PCT_BASE
      ? todayPl / Math.abs(yesterdayValue)
      : null;

  const alert = alertBySymbol.get(o.id) ?? null;
  const nameAlert = alertBySymbol.get(o.symbol) ?? null;
  const isShortCSP = o.kind === "csp" && o.side === "short";

  return {
    o,
    strategyCode: directions.get(o.id) ?? STRATEGY_CODE[o.kind] ?? "OTH",
    dit: o.openedAt ? daysBetween(o.openedAt) : null,
    dte: daysToExpiry(o.expiration),
    spot: spotOf(quote),
    // The underlying's own move today, measured against the SAME price
    // shown in the cell so the two can never disagree. underlyingPrice
    // and underlyingLive are the same value for every broker: the daemon
    // picks the extended-hours print only when its trade time is newer
    // (OptionsEvaluator internal/export/underlying_price.go).
    // Underlying minus strike, so the sign reads as where the stock sits
    // relative to the strike (+ above, - below). The color is by risk, not
    // sign (see gapColor): "above" is safe for a short put but ITM for a
    // short call.
    gap: spotOf(quote) != null ? spotOf(quote)! - o.strike : null,
    spotPct: spotPercentChange(quote),
    theta: positionDailyTheta(o),
    unrealized: optionPnl(o),
    unrealizedPct: optionPnlPct(o),
    remainingDollar: Math.abs(marketValue),
    remainingLabel: o.side === "long" ? "value" : "left",
    remainingAnnualized: positionRemainingAnnualizedReturn(o),
    todayPl,
    todayPlPct,
    todayPlAsOf: o.dayValueChangeAsOf ?? null,
    greeksAsOf: o.greeksAsOf ?? null,
    marketValue,
    arr: positionAnnualizedReturn(o),
    ror: positionReturnOnCapital(o),
    alert,
    nameAlert,
    defensiveRoll: isShortCSP && alert?.action === "roll" ? alert.rationale : null,
  };
}

// unrealizedPct for a short premium-selling position is mathematically the
// same number as "% of the credit already captured" (mark → 0 as the
// position decays toward its max profit) — so this same bar/fill doubles as
// a capture-progress bar for CSP/covered-call rows, not just a generic P/L
// gauge. The % label sits inside the bar itself (not as separate text next
// to it) — width is clamped to the track even past ±100% (a LEAP that's
// doubled, or a spread near its max loss), but the label always shows the
// real, unclamped number.
// summaryCells maps a totals object to the columns those totals belong
// under, keyed rather than positional.
//
// Both summary rows used to lay their figures out with hardcoded colSpans,
// so inserting a column (Chg %) shifted every total one place left — the
// theta sum rendering under Chg %, unrealized under ARR — with nothing in
// the types to catch it. Keying to COLUMNS makes the rows self-correcting:
// a column added or reordered carries its total along automatically.
function summaryCells(sum: Summary): Partial<Record<SortKey, React.ReactNode>> {
  return {
    theta: <span className="font-semibold text-muted">{fmtMoney(sum.theta)}</span>,
    unrealized: (
      <div className="inline-flex flex-col items-center gap-0.5">
        <div className="flex items-center gap-1">
          <PctBar pct={sum.unrealizedPct} label={fmtMoney(sum.unrealized, { sign: true })} />
          <span className={`whitespace-nowrap text-[10px] font-semibold ${pnlColor(sum.unrealizedPct)}`}>
            ({fmtPct(sum.unrealizedPct)})
          </span>
        </div>
        <span className="whitespace-nowrap text-[10px] text-muted">
          {fmtMoney(sum.remainingDollar)} {sum.remainingLabel}
        </span>
      </div>
    ),
    todayPl: sum.hasTodayPl ? (
      <span className={`font-semibold ${pnlColor(sum.todayPl)}`}>
        {fmtMoney(sum.todayPl, { sign: true })} ({fmtPct(sum.todayPlPct)})
      </span>
    ) : (
      <span className="text-muted">-</span>
    ),
    marketValue: <span className="font-semibold text-text">{fmtMoney(sum.marketValue, { sign: true })}</span>,
  };
}

// SummaryRow renders one totals row across the full column set. The label
// occupies the first two columns (ticker + strategy), which is why
// "strategy" is skipped rather than emitted empty.
function SummaryRow({
  label,
  sum,
  className,
  cellClassName,
}: {
  label: React.ReactNode;
  sum: Summary;
  className?: string;
  cellClassName: string;
}) {
  const cells = summaryCells(sum);
  return (
    <tr className={className}>
      {COLUMNS.map((c) => {
        if (c.key === "strategy") return null;
        if (c.key === "ticker") {
          return (
            <td key={c.key} colSpan={2} className={cellClassName}>
              {label}
            </td>
          );
        }
        return (
          <td key={c.key} className={`${cellClassName} whitespace-nowrap text-right tabular text-xs`}>
            {cells[c.key] ?? null}
          </td>
        );
      })}
    </tr>
  );
}

// ManageCell is the Manage column: the tracker's action for this row
// (or "Hold"), one short line of detail, and a whole-name cap warning
// when the name is over. Clicking opens the full rationale underneath.
function ManageCell({ r, open, onToggle }: { r: Row; open: boolean; onToggle: () => void }) {
  if (!r.alert && !r.nameAlert) {
    const detail = manageDetail(r);
    return (
      <div className="flex flex-col leading-tight">
        <span className="text-xs text-muted">Hold</span>
        {detail && <span className="text-[10px] text-muted">{detail}</span>}
      </div>
    );
  }
  const style = r.alert ? manageStyle(r.alert) : null;
  const detail = manageDetail(r);
  return (
    <button onClick={onToggle} className="flex flex-col items-start text-left leading-tight hover:opacity-80" title={open ? "Hide why" : "Show why"}>
      {style ? (
        <span className={`text-xs font-semibold ${style.cls}`}>
          {style.label}
          {r.alert?.action === "roll_up" && r.alert.rollUpConviction > 0 && (
            <span className="ml-1 font-normal text-muted">{r.alert.rollUpConviction}/4</span>
          )}
        </span>
      ) : (
        <span className="text-xs text-muted">Hold</span>
      )}
      {detail && <span className="text-[10px] text-muted">{detail}</span>}
      {r.nameAlert && <span className="text-[10px] font-semibold text-warn">{manageStyle(r.nameAlert).label}</span>}
    </button>
  );
}

// ManageDetail is the expanded rationale row: the contract's alert and
// the whole-name alert, each with the tracker's own words.
function ManageDetail({ r }: { r: Row }) {
  return (
    <div className="flex flex-col gap-1.5 text-xs leading-relaxed">
      {[r.alert, r.nameAlert].map((a) =>
        a ? (
          <p key={a.contractSymbol + a.action} className="text-muted">
            <span className={`mr-1.5 font-semibold ${manageStyle(a).cls}`}>{manageStyle(a).label}:</span>
            {a.rationale}
            {a.accountLabel && <span className="ml-1.5 text-[10px]">({a.accountLabel})</span>}
          </p>
        ) : null,
      )}
    </div>
  );
}

function PctBar({ pct, label }: { pct: number; label?: string }) {
  const positive = pct >= 0;
  const width = Math.min(100, Math.abs(pct) * 100);
  return (
    <div className={`relative h-5 w-24 overflow-hidden rounded-full ${positive ? "bg-pos/15" : "bg-neg/15"}`}>
      <div className={`h-full rounded-full ${positive ? "bg-pos" : "bg-neg"}`} style={{ width: `${width}%` }} />
      {/* A fixed dark warm tone, not a theme token — --pos/--neg are always
          light-ish in both themes (they double as legible status TEXT
          elsewhere), so a dark label reads fine against either fill. */}
      <span className="absolute inset-0 flex items-center justify-center whitespace-nowrap text-[10px] font-semibold text-[#2c2620]">
        {label ?? fmtPct(pct, 0)}
      </span>
    </div>
  );
}

// Weekly buckets out to 45 DTE (the wheel bands' own ceiling), one
// catch-all to 89, then the LEAPS-side bands the account holder asked
// for directly — 90-119 / 120-179 / 180-364 / 365+ — instead of one
// "LEAPS" pile, so a 4-month diagonal leg and a 2-year LEAP don't sit in
// the same group. The last weekly bucket runs 36-45 (ten days) rather
// than splitting a lone 43-45 sliver off. Upper bounds are inclusive.
const DTE_BUCKETS: { max: number; key: string; label: string }[] = [
  { max: 7, key: "0-7", label: "0-7 DTE" },
  { max: 14, key: "8-14", label: "8-14 DTE" },
  { max: 21, key: "15-21", label: "15-21 DTE" },
  { max: 28, key: "22-28", label: "22-28 DTE" },
  { max: 35, key: "29-35", label: "29-35 DTE" },
  { max: 45, key: "36-45", label: "36-45 DTE" },
  { max: 89, key: "46-89", label: "46-89 DTE" },
  { max: 119, key: "90-119", label: "90-119 DTE" },
  { max: 179, key: "120-179", label: "120-179 DTE" },
  { max: 364, key: "180-364", label: "180-364 DTE" },
  { max: Infinity, key: "365+", label: "365+ DTE" },
];

function dteBucket(dte: number): { key: string; label: string; order: number } {
  const i = DTE_BUCKETS.findIndex((b) => dte <= b.max);
  const b = DTE_BUCKETS[i === -1 ? DTE_BUCKETS.length - 1 : i];
  return { key: b.key, label: b.label, order: i === -1 ? DTE_BUCKETS.length - 1 : i };
}

function dteColor(dte: number): string {
  if (dte <= 7) return "bg-neg/10 text-neg";
  if (dte <= 21) return "bg-warn/10 text-warn";
  return "bg-pos/10 text-pos";
}

function pnlColor(n: number | null): string {
  if (n == null) return "text-muted";
  return n >= 0 ? "text-pos" : "text-neg";
}

function sortValue(r: Row, key: SortKey): number | string {
  switch (key) {
    case "ticker":
      return r.o.symbol;
    case "strategy":
      return r.strategyCode;
    case "qty":
      return signedQty(r.o);
    case "dit":
      return r.dit ?? -Infinity;
    case "dte":
      return r.dte;
    case "strike":
      return r.o.strike;
    case "spot":
      return r.spot ?? -Infinity;
    case "gap":
      return r.gap ?? -Infinity;
    case "spotPct":
      return r.spotPct ?? -Infinity;
    case "theta":
      return r.theta;
    case "arr":
      return r.arr ?? -Infinity;
    case "ror":
      return r.ror ?? -Infinity;
    case "unrealized":
      return r.unrealized;
    case "remArr":
      return r.remainingAnnualized ?? -Infinity;
    case "todayPl":
      return r.todayPl ?? -Infinity;
    case "marketValue":
      return r.marketValue;
    case "manage":
      return r.alert ? (MANAGE_RANK[r.alert.action] ?? 50) : 99;
    case "source":
      return r.o.sourceLabel;
  }
}

type Summary = ReturnType<typeof sumRows>;

function sumRows(rows: Row[]) {
  const unrealized = rows.reduce((s, r) => s + r.unrealized, 0);
  const remainingDollar = rows.reduce((s, r) => s + r.remainingDollar, 0);
  const todayPl = rows.reduce((s, r) => s + (r.todayPl ?? 0), 0);
  const marketValue = rows.reduce((s, r) => s + r.marketValue, 0);
  const theta = rows.reduce((s, r) => s + r.theta, 0);
  // % versions: weighted by each row's own basis magnitude so a subtotal's %
  // means "blended return on the capital in this group," not a naive average
  // of already-normalized per-row percentages.
  const unrealizedBasis = rows.reduce((s, r) => s + Math.abs(optionBasis(r.o)), 0);
  const unrealizedPct = unrealizedBasis !== 0 ? unrealized / unrealizedBasis : 0;
  const todayBasis = rows.reduce((s, r) => s + Math.abs(r.marketValue - (r.todayPl ?? 0)), 0);
  const todayPlPct = todayBasis !== 0 ? todayPl / todayBasis : 0;
  // Distinct from "$0 today" — a group that's entirely SnapTrade positions
  // (no per-position day-change data there, see buildRow's own note) should
  // read as unavailable, not flat.
  const hasTodayPl = rows.some((r) => r.todayPl != null);
  // A group/total can freely mix short and long positions (grouping by DTE
  // or account, say), so the aggregate can't always claim one clean word the
  // way a single row can -- "combined" rather than guessing wrong in either
  // direction when the rows underneath don't agree.
  const labels = new Set(rows.map((r) => r.remainingLabel));
  const remainingLabel: "left" | "value" | "combined" = labels.size === 1 ? [...labels][0] : "combined";
  return { unrealized, unrealizedPct, remainingDollar, remainingLabel, todayPl, todayPlPct, marketValue, theta, hasTodayPl };
}

// align mirrors how each column's own cells render. Every numeric column
// is right-aligned in the body, so a left-aligned header left the label
// stranded at the opposite edge of a wide column from its own digits.
const COLUMNS: { key: SortKey; label: string; align?: "right" }[] = [
  { key: "ticker", label: "Ticker" },
  { key: "strategy", label: "Strategy" },
  { key: "qty", label: "Qty", align: "right" },
  { key: "dit", label: "DIT", align: "right" },
  { key: "dte", label: "DTE", align: "right" },
  { key: "strike", label: "Strike", align: "right" },
  { key: "spot", label: "Mark", align: "right" },
  { key: "gap", label: "Gap $", align: "right" },
  { key: "spotPct", label: "Chg %", align: "right" },
  { key: "theta", label: "Theta $", align: "right" },
  { key: "ror", label: "RoR %", align: "right" },
  { key: "arr", label: "ARR", align: "right" },
  { key: "unrealized", label: "Unrealized P/L", align: "right" },
  { key: "remArr", label: "ARR Left", align: "right" },
  { key: "todayPl", label: "Today P/L", align: "right" },
  { key: "marketValue", label: "Market Value", align: "right" },
  { key: "manage", label: "Manage" },
  { key: "source", label: "Source" },
];

// What the shares behind each covered call cost, keyed by account + ticker
// since the same name can sit in two accounts at different prices. Same
// "Bought at" the Shares to Cover table shows: the assigned put's strike when
// the shares came from an assignment, else the broker's average cost.
function costByAccountSymbol(equities: SourcedEquity[]): Map<string, number> {
  return new Map(equities.map((e) => [`${e.sourceLabel}|${e.symbol.toUpperCase()}`, e.assignedStrike ?? e.avgCost]));
}

export function PositionsTable({
  options,
  alerts = [],
  equities = [],
}: {
  options: SourcedOption[];
  alerts?: Alert[];
  equities?: SourcedEquity[];
}) {
  const [groupBy, setGroupBy] = useState<GroupBy>("dte");
  const [sortKey, setSortKey] = useState<SortKey>("dte");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Which CSP rows have their "Roll analysis" panel open --
  // keyed by rowKey (account + contract). Lazy-mounted: RollAnalysisPanel
  // only fires its live chain fetch once a row is actually expanded, so
  // opening this table never fires N live calls up front.
  const [rollAnalysisOpen, setRollAnalysisOpen] = useState<Set<string>>(new Set());
  function toggleRollAnalysis(id: string) {
    setRollAnalysisOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // One lookup for both kinds of alert: a contract alert is keyed by its
  // OCC symbol (the row's id), a whole-name alert by the bare ticker.
  const alertBySymbol = useMemo(() => new Map(alerts.map((a) => [a.contractSymbol, a])), [alerts]);
  const costBySource = useMemo(() => costByAccountSymbol(equities), [equities]);

  const rows = useMemo(() => {
    const quotes = freshestUnderlying(options);
    const directions = spreadDirections(options);
    return options.map((o) => buildRow(o, alertBySymbol, quotes.get(o.symbol) ?? o, directions));
  }, [options, alertBySymbol]);

  // Which rows have their Manage rationale open, keyed by rowKey.
  const [manageOpen, setManageOpen] = useState<Set<string>>(new Set());
  function toggleManage(id: string) {
    setManageOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const groups = useMemo(() => {
    type Group = { key: string; label: string; order: number; rows: Row[] };
    const map = new Map<string, Group>();
    for (const r of rows) {
      let key: string, label: string, order: number;
      if (groupBy === "none") {
        key = "all";
        label = "";
        order = 0;
      } else if (groupBy === "strategy") {
        key = r.strategyCode;
        label = r.strategyCode;
        order = key.charCodeAt(0);
      } else if (groupBy === "dte") {
        const b = dteBucket(r.dte);
        key = b.key;
        label = b.label;
        order = b.order;
      } else if (groupBy === "account") {
        key = r.o.sourceLabel;
        label = r.o.sourceLabel;
        order = 0;
      } else {
        key = r.o.symbol;
        label = r.o.symbol;
        order = 0;
      }
      const g = map.get(key) ?? { key, label, order, rows: [] };
      g.rows.push(r);
      map.set(key, g);
    }
    const list = Array.from(map.values());
    list.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.label.localeCompare(b.label)));
    for (const g of list) {
      g.rows.sort((a, b) => {
        const av = sortValue(a, sortKey);
        const bv = sortValue(b, sortKey);
        const cmp = typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number);
        return cmp * sortDir;
      });
    }
    return list;
  }, [rows, groupBy, sortKey, sortDir]);

  const total = useMemo(() => sumRows(rows), [rows]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(1);
    }
  }

  function toggleGroup(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function collapseAll() {
    setCollapsed(new Set(groups.map((g) => g.key)));
  }
  function expandAll() {
    setCollapsed(new Set());
  }
  const allCollapsed = groupBy !== "none" && groups.length > 0 && groups.every((g) => collapsed.has(g.key));

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-border bg-surface">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-text">Open Positions</h2>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">{rows.length}</span>
        </div>
        <MarketCountdown />

        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
            Group
            <div className="flex overflow-hidden rounded-lg border border-border">
              {(["none", "strategy", "dte", "ticker", "account"] as GroupBy[]).map((g) => (
                <button
                  key={g}
                  onClick={() => setGroupBy(g)}
                  className={`px-2.5 py-1 text-xs font-medium capitalize ${
                    groupBy === g ? "bg-accent/15 text-accent" : "bg-transparent text-muted hover:text-text"
                  }`}
                >
                  {g === "none" ? "None" : g === "dte" ? "DTE" : g.charAt(0).toUpperCase() + g.slice(1)}
                </button>
              ))}
            </div>
          </div>
          {groupBy !== "none" && (
            <button
              onClick={allCollapsed ? expandAll : collapseAll}
              className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-muted hover:text-text"
            >
              {allCollapsed ? "Expand all" : "Collapse all"}
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <table className="w-full min-w-[1080px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted">
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                className={`whitespace-nowrap px-3 py-2 font-medium ${c.align === "right" ? "text-right" : ""}`}
              >
                <button
                  onClick={() => toggleSort(c.key)}
                  className={`flex items-center gap-1 hover:text-text ${c.align === "right" ? "w-full justify-end" : ""}`}
                >
                  {c.label}
                  <span className="text-[9px]">{sortKey === c.key ? (sortDir === 1 ? "▲" : "▼") : "↕"}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const isCollapsed = groupBy !== "none" && collapsed.has(g.key);
            const gSum = groupBy !== "none" ? sumRows(g.rows) : null;
            return (
              <Fragment key={g.key}>
                {groupBy !== "none" && (
                  <SummaryRow
                    key={`${g.key}-header`}
                    className="border-b border-border bg-surface-2/60"
                    cellClassName="px-3 py-2"
                    sum={gSum!}
                    label={
                      <button onClick={() => toggleGroup(g.key)} className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-text">
                        <span className={`transition-transform ${isCollapsed ? "-rotate-90" : ""}`}>▾</span>
                        {g.label} <span className="font-normal text-muted">({g.rows.length})</span>
                      </button>
                    }
                  />
                )}
                {!isCollapsed &&
                  g.rows.map((r) => {
                    const isShortCSP = r.o.kind === "csp" && r.o.side === "short";
                    const rollOpen = rollAnalysisOpen.has(rowKey(r.o));
                    // A call written under what the shares cost: assignment
                    // would sell them at a loss, so it's one to manage early.
                    const cost = costBySource.get(`${r.o.sourceLabel}|${r.o.symbol.toUpperCase()}`);
                    const belowCost = r.o.kind === "covered-call" && r.o.side === "short" && strikeBelowCost(r.o.strike, cost);
                    return (
                  <Fragment key={rowKey(r.o)}>
                    <tr
                      className={`border-b border-border/60 ${belowCost ? "bg-amber-500/10 hover:bg-amber-500/15" : "hover:bg-surface-2/40"}`}
                      title={belowCost ? `Strike ${fmtMoney(r.o.strike)} is below the ${fmtMoney(cost!, { cents: true })} you paid for the shares — assignment sells them at a loss` : undefined}
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-text">
                        {r.o.symbol}
                        {isShortCSP && (
                          <button
                            onClick={() => toggleRollAnalysis(rowKey(r.o))}
                            title={r.defensiveRoll ?? "Roll analysis"}
                            className={`ml-1 text-xs ${rollOpen ? "text-accent" : r.defensiveRoll ? "text-amber-400 hover:text-amber-300" : "text-muted/50 hover:text-text"}`}
                          >
                            {r.defensiveRoll ? "🛡️" : "🔄"}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${STRATEGY_STYLE[r.o.kind] ?? STRATEGY_STYLE.other}`}
                        >
                          {r.strategyCode}
                        </span>
                      </td>
                      <td className={`px-3 py-2 text-right tabular ${r.o.side === "short" ? "text-neg" : "text-text"}`}>{signedQty(r.o)}</td>
                      <td className="px-3 py-2 text-right tabular text-info">{r.dit ?? "-"}</td>
                      <td className="px-3 py-2 text-right">
                        <span className={`rounded px-1.5 py-0.5 text-xs font-semibold tabular ${dteColor(r.dte)}`}>{r.dte}</span>
                      </td>
                      <td className="px-3 py-2 text-right tabular text-text">{fmtMoney(r.o.strike)}</td>
                      <td className="px-3 py-2 text-right tabular text-text">{r.spot != null ? fmtMoney(r.spot) : "-"}</td>
                      <td className={`px-3 py-2 text-right tabular whitespace-nowrap ${gapColor(r.o, r.gap)}`}>
                        {r.gap != null ? fmtMoney(r.gap, { sign: true }) : "-"}
                        {r.gap != null && r.o.strike > 0 && (
                          <span className="ml-1 text-[10px] opacity-70">{fmtPct(r.gap / r.o.strike)}</span>
                        )}
                      </td>
                      <td className={`px-3 py-2 text-right tabular ${r.spotPct != null ? pnlColor(r.spotPct) : "text-text"}`}>
                        {r.spotPct != null ? fmtPct(r.spotPct) : "-"}
                      </td>
                      <td className={`px-3 py-2 text-right tabular ${pnlColor(r.theta)}`}>
                        <div className="flex flex-col items-end leading-tight">
                          <span>{fmtMoney(r.theta, { sign: true })}</span>
                          {r.greeksAsOf && (
                            <span
                              className="text-[10px] text-muted"
                              title={`Markets were closed today, so Schwab computed no Greeks — showing ${r.greeksAsOf}'s values instead`}
                            >
                              as of {fmtWeekdayShort(r.greeksAsOf)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular text-text">{r.ror != null ? fmtPct(r.ror, 1) : "-"}</td>
                      <td className="px-3 py-2 text-right tabular text-text">{r.arr != null ? fmtPct(r.arr, 1) : "-"}</td>
                      <td className="px-3 py-2 text-right tabular">
                        <div className="inline-flex flex-col items-center gap-0.5">
                          <div className="flex items-center gap-1">
                            <PctBar pct={r.unrealizedPct} label={fmtMoney(r.unrealized, { sign: true })} />
                            <span className={`whitespace-nowrap text-[10px] font-semibold ${pnlColor(r.unrealizedPct)}`}>
                              ({fmtPct(r.unrealizedPct)})
                            </span>
                          </div>
                          <span className="whitespace-nowrap text-[10px] text-muted">
                            {fmtMoney(r.remainingDollar)} {r.remainingLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular text-text">
                        {r.remainingAnnualized != null ? fmtPct(r.remainingAnnualized, 1) : "-"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular">
                        {r.todayPl != null ? (
                          <div className="flex flex-col items-end">
                            <span className={pnlColor(r.todayPl)}>
                              {fmtMoney(r.todayPl, { sign: true })} {r.todayPlPct != null && `(${fmtPct(r.todayPlPct)})`}
                            </span>
                            {r.todayPlAsOf && (
                              <span className="text-[10px] text-muted" title={`Markets were closed today — showing ${r.todayPlAsOf}'s close-to-close change instead`}>
                                as of {fmtWeekdayShort(r.todayPlAsOf)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular text-text">{fmtMoney(r.marketValue, { sign: true })}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <ManageCell r={r} open={manageOpen.has(rowKey(r.o))} onToggle={() => toggleManage(rowKey(r.o))} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{r.o.sourceLabel}</td>
                    </tr>
                    {manageOpen.has(rowKey(r.o)) && (r.alert || r.nameAlert) && (
                      <tr className="border-b border-border/60 bg-surface-2/30">
                        <td colSpan={COLUMNS.length} className="px-4 py-2.5">
                          <ManageDetail r={r} />
                        </td>
                      </tr>
                    )}
                    {rollOpen && (
                      <tr className="border-b border-border/60 bg-surface-2/30">
                        <td colSpan={COLUMNS.length} className="px-4 py-3">
                          <RollAnalysisPanel position={r.o} currentArrLeft={r.remainingAnnualized} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                    );
                  })}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <SummaryRow
            className="border-t border-border bg-surface-2/60 font-semibold"
            cellClassName="px-3 py-2.5"
            sum={total}
            label={<span className="text-xs uppercase tracking-wide text-muted">Total</span>}
          />
        </tfoot>
      </table>
    </div>
  );
}
