// Domain models for the portfolio app.
// Data is loaded from data/*.json (written by the data bridge) at runtime, with a
// built-in example dataset as a fallback. The shapes below are the contract the UI
// relies on, independent of where the data comes from.

export interface Account {
  id: string; // opaque, one-way-hash-derived id (schwab.MaskAccountNumber) — never a real digit of the account number
  mask: string; // last 4 chars of a hash-derived id, e.g. "••••9c1d" — not real account digits
  type: string; // "margin" | "cash" | "all" (a source's blended entry) | "paper" (OptionsEvaluator's Auto Trader accounts, never in All Accounts)
  brokerageType: string; // "individual"
  nickname?: string;
  isDefault: boolean;
}

export interface PortfolioSummary {
  totalValue: number;
  equityValue: number;
  optionsValue: number;
  cryptoValue: number;
  cash: number;
  buyingPower: number;
  optionsBuyingPower?: number; // Schwab options buying power (deployable, net of collateral)
}

export interface Equity {
  symbol: string;
  name: string;
  qty: number;
  avgCost: number; // average cost per share
  price: number; // latest close per share
  assignedStrike?: number; // strike of the latest short put assigned on this name in this account (what the shares were bought at); absent for shares bought outright
  account?: string; // Combined View only: the account(s) these shares sit in (label; "A + B" when merged)
  accountIndex?: number; // Combined View only: the account's position in the combined set, which picks its marker colour
  dayChange?: number | null; // per-share $ move today (vs prior close), for Top Movers
  coveredCalls?: CoveredCallQuote[]; // ~30Δ call premiums at 1–4 week tenors (holdings ≥100 sh)
  farCalls?: CoveredCallQuote[]; // ~0.10Δ calls 28–35 days out, for shares to keep (taxable gains); every rung is ≤35 DTE
  bbSigma?: number | null; // current price's σ from its 20-day mean (−2 = lower band)
  gamma?: GammaWalls | null; // naive dealer-gamma walls from option OI (holdings ≥100 sh)
  priceHistory?: number[] | null; // last ~7 daily closes (oldest→newest), for the expanded mini chart
}

// Naive dealer-gamma walls from option open interest — same shape the Brief uses.
export interface GammaWalls {
  flip: number | null; // zero-gamma flip strike
  callWall: number | null; // highest call-OI strike (resistance)
  putWall: number | null; // highest put-OI strike (support)
  net: "pos" | "neg"; // net dealer gamma sign
}

// One ~30-delta covered-call quote at a target tenor, written by the bridge for held
// stock of ≥100 shares. Premiums refresh on a short cache during market hours.
export interface CoveredCallQuote {
  targetDte: number; // requested tenor (14 | 21 | 30)
  dte: number; // actual days to the chosen expiration
  strike: number;
  delta: number;
  mark: number; // premium per share to sell the call
  premPct: number; // mark ÷ spot, %
  annPct: number | null; // premPct annualized (×365/dte)
  oi: number;
  bbSigma?: number | null; // this call strike's σ from the underlying's 20-day mean
  expiration?: string; // ISO yyyy-mm-dd; absent on ladders stored before it was recorded
}

export interface CryptoHolding {
  symbol: string; // e.g. "BTC"
  name: string; // e.g. "Bitcoin"
  qty: number;
  avgCost?: number; // average cost per unit (optional — connector may not supply)
  price: number; // latest price per unit
}

// Extended to carry every category the Schwab bridge (export_to_app.py)
// classifies. The original three (csp / leap-call / leap-put-hedge) still drive
// the CSP and LEAPS tabs; the rest flow through the data so nothing is dropped
// and get their own surfaces incrementally.
export type OptionKind =
  | "leap-call"
  | "leap-put-hedge"
  | "csp"
  | "covered-call"
  | "put-spread"
  | "call-spread"
  | "call-butterfly"
  | "put-butterfly"
  | "other";

export interface OptionPosition {
  id: string;
  kind: OptionKind;
  symbol: string;
  optionType: "call" | "put";
  side: "long" | "short";
  qty: number;
  strike: number;
  expiration: string; // ISO yyyy-mm-dd
  entryPerShare: number; // premium per share at entry (cost basis); positive magnitude
  mark: number; // current mark per share
  delta: number;
  gamma?: number | null; // dΔ/dS (long-option convention), for the Simulate projection
  vega?: number | null; // dV/dσ per vol-point (long-option convention), for the Simulate IV-shift term
  theta: number;
  iv: number; // implied volatility (decimal, e.g. 0.61)
  breakeven: number;
  underlyingPrice?: number; // current price of the underlying (for "to strike")
  underlyingChange?: number | null; // underlying per-share $ move today (Top Movers)
  underlyingClose?: number | null; // regular-session close — Simulate reference price
  underlyingLive?: number | null; // current/after-hours last — Simulate target price
  // ISO generatedAt of the snapshot file the underlying* fields above came
  // from, stamped on load by lib/snapshot.ts (never in the JSON itself).
  // Each broker's file quotes the underlying at its own sync time, so two
  // positions on one ticker can carry different prices; this says which is newer.
  underlyingAsOf?: string;
  dayValueChange?: number | null; // this leg's signed $ value move today (Top Movers)
  // Set only when dayValueChange is a FALLBACK to the most recent real
  // trading day (a weekend/holiday has no session -- e.g. Schwab's own
  // currentDayProfitLoss genuinely reads 0 for every position then, not a
  // bug) -- the YYYY-MM-DD it's actually from. Absent on a real trading
  // day, when dayValueChange is today's own live figure.
  dayValueChangeAsOf?: string;
  // Set only when delta/gamma/vega/theta/iv are carried forward from an
  // earlier session rather than live -- Schwab computes no Greeks on a day
  // with no trading session, so without the carry-forward the whole book
  // reads a flat 0 theta every weekend and holiday.
  greeksAsOf?: string;
  bbSigma?: number | null; // strike's σ from the underlying's 20-day mean (−2 = lower BB)
  chanceOfProfitShort?: number; // 0..1, for short positions
  openedAt?: string; // ISO date the position was opened (held positions only)
  erDate?: string | null; // next earnings date (ISO) for the underlying, if known
  account?: string; // Combined View only: the account this position came from (its label)
  accountIndex?: number; // Combined View only: the account's position in the combined set, which picks its marker colour
}

export interface ValuePoint {
  label: string;
  value: number;
}

export interface ResearchIdea {
  symbol: string;
  name: string;
  strategy: "csp" | "leap";
  thesis: string;
  signal: string; // short tag, e.g. "IV rank 62%"
  watch: boolean;
}

// ---- CSP screener model ----------------------------------------------------
/**
 * A screened cash-secured-put candidate. Raw inputs only — the composite score
 * is computed at render time by lib/csp-model.ts so the breakdown is always
 * visible. Fields the data bridge can't supply (IV Rank, technicals,
 * event calendar) are nullable and the score renormalizes over what's present.
 */
export interface CSPCandidate {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  underlyingPrice: number;
  strike: number;
  expiration: string; // ISO yyyy-mm-dd
  dte: number;
  bid: number;
  ask: number;
  mark: number; // per share
  delta: number; // assignment proxy, magnitude (e.g. 0.21)
  theta: number;
  iv: number; // decimal (absolute IV)
  openInterest: number;
  volume: number;
  chanceOfProfitShort: number; // 0..1
  fundamentals: {
    largeCap: boolean | null;
    sp500: boolean | null;
    profitable: boolean | null;
  };
  ivRank: number | null; // 0..100; null = no historical-IV feed
  technical: {
    aboveSma50: boolean | null;
    rsi: number | null;
    strikeBelowSupport: boolean | null;
  };
  flags: {
    earningsBeforeExp: boolean | null; // null = unverified (no earnings feed)
    exDivBeforeExp: boolean | null;
  };
  washSaleWarning: string | null; // heuristic, not tax advice — see the message itself for the specific prior loss
  source?: "holding" | "discovered"; // how the name entered the screen
  instrumentId?: string;
}

export interface CSPCandidatesFile {
  meta: {
    generatedAt: string;
    pricesAsOf: string;
    dteBasis: string; // human note, e.g. "as of 2026-06-15"
    universe: string;
    note?: string;
  };
  candidates: CSPCandidate[];
}

// ---------------------------------------------------------------------------
// The suggest engine's CURRENT short-put picks (data/csp-picks.json) — the
// Theta turnover panel's "on offer" side. Unlike CSPCandidate above (the
// screener's raw 20–45 DTE universe, scored client-side by lib/csp-model),
// these are the engine's own ranked rows across CSP / CSP_SAFE /
// CSP_AGGRESSIVE (so the 3–14 DTE band is included), each with the
// contract's theta and its ticker's Watchlist Board VRP / IVR / tier.
// ---------------------------------------------------------------------------
export interface CspPick {
  ticker: string;
  strategy: "CSP" | "CSP_SAFE" | "CSP_AGGRESSIVE";
  contractSymbol: string;
  strike: number;
  expiration: string; // ISO yyyy-mm-dd — recompute DTE from this, `dte` is as of suggestedAt
  dte: number;
  delta: number; // magnitude
  premium: number; // per share
  annualizedRorPct: number;
  rank: number; // the engine's rank within its strategy
  rationale: string;
  thetaPerDay: number | null; // $/day per contract a short seller earns (positive)
  iv: number | null; // the contract's own implied vol (decimal); null with thetaPerDay
  atmIV: number | null; // the ticker's Brief-logged ATM IV — the board's "IV" line
  vrp: "rich" | "fair" | "thin" | "n/a";
  vrpRatio: number | null;
  vrp20: "rich" | "fair" | "thin" | "n/a";
  vrpRatio20: number | null;
  ivRank: number | null;
  tier: "S" | "A" | "B" | "";
}

export interface CspPicksFile {
  meta: { generatedAt: string; suggestedAt: string };
  picks: CspPick[];
}

export type BotStatus = "pending_approval" | "approved" | "rejected";
export type BotOutcome = "WIN" | "ASSIGNED";
// Grade compares a DECIDED trade (approved/rejected) against its
// resolved outcome — see OptionsEvaluator's internal/export/paperbot.go
// gradeDecision for the full mapping. Empty/undefined means ungraded:
// either never decided, or decided but not yet resolved.
export type BotGrade = "good_call" | "risk_realized" | "missed_win" | "good_pass";

// One row of the /bot or /bot-20-delta-safe paper-trading review table —
// a frozen snapshot of a real suggestion-engine candidate (same scoring,
// same rationale as the live digest), plus whatever approval/outcome
// state has accumulated since. status is writable from the dashboard
// itself via lib/paperbot-api.ts (a live call into OptionsEvaluator's
// own localhost API) — the one place this app's frontend writes
// anything back, rather than only reading exported JSON.
export interface BotTrade {
  id: number;
  ticker: string;
  strategy: string; // CSP / CSP_SAFE
  contractSymbol: string;
  strike: number;
  expiration: string;
  dteAtPost: number;
  delta: number;
  ivPercent: number;
  premium: number; // per share
  premiumTotal: number; // per contract (×100)
  breakeven: number;
  rorPct: number;
  annualizedRorPct: number;
  score: number;
  rationale: string;
  stockPriceAtPost: number;
  postedAt: string;
  status: BotStatus;
  decidedAt?: string;
  outcome?: BotOutcome;
  stockPriceAtClose?: number;
  realizedPnl?: number;
  returnPct?: number;
  currentPrice?: number;
  itmOtm?: "ITM" | "OTM";
  grade?: BotGrade;
  // annotationTags/annotationNote are the account holder's own freeform
  // "why I thought this was/wasn't a good trade" notes -- editable any
  // time via the dashboard, not frozen at post time.
  annotationTags?: string;
  annotationNote?: string;
  // similarTrades surfaces past resolved trades that look like a
  // plausible reference point for this one (same ticker first, then same
  // strategy within a close delta band) -- cross-referenced at decision
  // time instead of something to go dig up separately.
  similarTrades?: SimilarTrade[];
}

export interface SimilarTrade {
  ticker: string;
  strategy: string;
  delta: number;
  outcome: string;
  realizedPnl?: number;
  annotationTags?: string;
  annotationNote?: string;
  closedAt?: string;
}

// The account holder's own approve/reject track record — a mirror for
// THEIR judgment, distinct from the bot's own future self-performance
// scorecard (not built yet — the account holder's own stated "eventually"
// ask, deliberately deferred).
export interface MyGradeSummary {
  goodCalls: number; // approved, and it won
  riskRealized: number; // approved, and it got assigned
  missedWins: number; // rejected, but it would have won
  goodPasses: number; // rejected, and it would have been assigned
  ungraded: number; // pending, or decided but not yet resolved
}

export interface BotSnapshot {
  generatedAt: string;
  bot: string;
  trades: BotTrade[];
  myGrade: MyGradeSummary;
}

// A closed cash-secured-put round-trip (reconstructed from option order history).
export interface ClosedCSP {
  id: string;
  symbol: string;
  name: string;
  strike: number;
  expiration: string;
  openedAt: string;
  closedAt: string;
  contracts: number;
  creditPerShare: number;
  creditReceived: number; // $ credit at open
  costToClose: number; // $ debit to buy-to-close (0 if expired)
  realizedPnl: number; // $
  outcome: "closed_profit" | "closed_loss" | "expired" | "assigned";
  daysHeld: number;
  collateral: number;
  returnOnCollateral: number; // decimal
  annualized: number; // decimal
  washSaleWarning: string | null;
  accountId: string; // matches Account.id in snapshot.json
}

export interface ClosedCSPFile {
  meta: { generatedAt: string; source: string; note?: string };
  closed: ClosedCSP[];
}

// A closed long-LEAP round-trip (reconstructed from option order history).
export interface ClosedLeap {
  id: string;
  symbol: string;
  name: string;
  optionType: "call" | "put";
  strike: number;
  expiration: string;
  openedAt: string;
  closedAt: string;
  contracts: number;
  entryPerShare: number; // debit paid per share at open
  costBasis: number; // $ paid at open
  proceeds: number; // $ received at close (0 if expired worthless)
  realizedPnl: number; // proceeds − costBasis
  outcome: "closed_profit" | "closed_loss" | "expired";
  daysHeld: number;
  returnPct: number; // realizedPnl ÷ costBasis (decimal)
  annualized: number; // decimal
  washSaleWarning: string | null;
  accountId: string; // matches Account.id in snapshot.json
}

export interface ClosedLeapFile {
  meta: { generatedAt: string; source: string; note?: string };
  closed: ClosedLeap[];
}

// A closed covered-call round-trip (short call written against stock).
export interface ClosedCoveredCall {
  id: string;
  symbol: string;
  name: string;
  strike: number;
  expiration: string;
  openedAt: string;
  closedAt: string;
  contracts: number;
  creditPerShare: number;
  creditReceived: number; // $ collected at open
  costToClose: number; // $ to buy-to-close (0 if expired)
  realizedPnl: number;
  outcome: "closed_profit" | "closed_loss" | "expired" | "assigned"; // assigned = called away; premium folded into the shares' sale proceeds, no option gain booked
  daysHeld: number;
  returnOnNotional: number; // realizedPnl ÷ (strike × 100 × contracts), decimal
  annualized: number; // decimal
  washSaleWarning: string | null;
  accountId: string; // matches Account.id in snapshot.json
}

export interface ClosedCoveredFile {
  meta: { generatedAt: string; source: string; note?: string };
  closed: ClosedCoveredCall[];
}

// A closed vertical-spread round-trip (short + long leg, same expiration).
export interface ClosedSpread {
  id: string;
  // Optional here, required on every other closed type: the daemon stamps an
  // account on the rest but not on spreads, which is why the P&L page can't
  // filter spreads per account either.
  accountId?: string;
  symbol: string;
  name: string;
  optionType: "call" | "put";
  shortStrike: number;
  longStrike: number;
  width: number;
  expiration: string;
  openedAt: string;
  closedAt: string;
  contracts: number;
  isCredit: boolean;
  netCreditPerShare: number; // signed per share: + credit, − debit
  netOpen: number; // $ net received(+)/paid(−) at open
  netClose: number; // $ net to close (signed)
  realizedPnl: number;
  maxRisk: number; // defined risk in $
  outcome: "closed_profit" | "closed_loss" | "expired";
  daysHeld: number;
  returnOnRisk: number; // realizedPnl ÷ maxRisk, decimal
  annualized: number; // decimal
  // "butterfly" for a fly closed as one trade, with its lower/body/upper
  // strikes; absent on a vertical. shortStrike/longStrike still hold a pair
  // from the fly (body and a wing) for readers that ignore structure.
  structure?: "butterfly";
  strikes?: number[];
}

export interface ClosedSpreadFile {
  meta: { generatedAt: string; source: string; note?: string };
  closed: ClosedSpread[];
}

// A closed stock round-trip (FIFO buys→sells, or short cover).
export interface ClosedStock {
  id: string;
  accountId?: string; // matches Account.id — absent for Schwab's manual-entry stock sales, which aren't attributed to one account
  symbol: string;
  name: string;
  side: "long" | "short";
  shares: number;
  avgOpen: number; // avg fill at the opening side
  avgClose: number; // avg fill at the closing side
  costBasis: number; // $ at open
  proceeds: number; // $ at close
  realizedPnl: number;
  outcome: "closed_profit" | "closed_loss";
  openedAt: string;
  closedAt: string;
  daysHeld: number;
  returnPct: number; // realizedPnl ÷ costBasis (decimal)
  annualized: number; // decimal
  manualBasis?: boolean; // the cost came from the user (manual_cost_basis.json), not from Schwab's feeds
  manualEntry?: boolean; // the whole sale was added by hand (manual_stock_sales.json)
  schwabLots?: boolean; // cost taken from the lots Schwab sold (stock_lot_overrides.json), not first-in-first-out
}

export interface ClosedStockFile {
  meta: { generatedAt: string; source: string; note?: string };
  closed: ClosedStock[];
}

export interface SnapshotMeta {
  generatedAt: string; // ISO timestamp the data was pulled
  pricesAsOf: string; // human label, e.g. "2026-06-12 close"
  source: string; // "schwab-bridge" | "seed"
  coveredCallsNextAt?: string | null; // ISO — when the covered-call ladders next refresh; null off-hours
}

/** Per-account market data. */
export interface AccountData {
  summary: PortfolioSummary;
  equities: Equity[];
  options: OptionPosition[];
  valueHistory: ValuePoint[];
  /**
   * Per-coin crypto holdings. Optional: the data bridge exposes no
   * crypto-positions read tool, so this is absent unless seeded by hand. When
   * absent, the UI falls back to summary.cryptoValue (aggregate only).
   */
  crypto?: CryptoHolding[];
}

/**
 * The live, refreshable market data the UI renders. Produced by the data bridge
 * and written to data/snapshot.json.
 *
 * `data` is keyed by account id (see `accounts[].id`).
 */
export interface Snapshot {
  meta: SnapshotMeta;
  accounts: Account[];
  data: Record<string, AccountData>;
}

// ---------------------------------------------------------------------------
// Single-leg candidates (LEAPS / CC / LONG_PUT / BEAR_MKT_PUT) — the raw
// qualifying universe, same design as CSPCandidate above, from
// data/single-leg-candidates.json. Note rorPercent/annualizedRorPercent mean
// "cost as % of buying the stock outright" for LEAPS/LONG_PUT (long,
// bought positions) — NOT a yield the way CSPCandidate's numbers are.
// ---------------------------------------------------------------------------
export interface SingleLegCandidate {
  id: string;
  strategy: "LEAPS" | "CC" | "LONG_PUT" | "BEAR_MKT_PUT";
  putCall: "PUT" | "CALL";
  symbol: string;
  name: string;
  sector: string;
  underlyingPrice: number;
  strike: number;
  expiration: string;
  dte: number;
  bid: number;
  ask: number;
  mark: number;
  delta: number;
  theta: number;
  iv: number;
  openInterest: number;
  volume: number;
  rorPercent: number | null;
  annualizedRorPercent: number | null;
  fundamentals: {
    largeCap: boolean | null;
    sp500: boolean | null;
    profitable: boolean | null;
  };
  ivRank: number | null;
  technical: {
    aboveSma50: boolean | null;
    rsi: number | null;
    strikeBelowSupport: boolean | null;
  };
  flags: {
    earningsBeforeExp: boolean | null;
    exDivBeforeExp: boolean | null;
  };
  washSaleWarning: string | null;
  source?: "holding" | "discovered";
}

export interface SingleLegCandidatesFile {
  meta: {
    generatedAt: string;
    pricesAsOf: string;
    dteBasis: string;
    universe: string;
    note?: string;
  };
  candidates: SingleLegCandidate[];
}

// ---------------------------------------------------------------------------
// Spread candidates (BULL_PUT / BEAR_CALL / IRON_CONDOR / BULL_CALL /
// BEAR_PUT / PMCC) from data/spread-candidates.json. Whichever strike pair
// a strategy doesn't use is null (e.g. a bull put spread only populates
// putShortStrike/putLongStrike). PMCC is the one shape with two distinct
// expirations — longExpiration/longDte is its LEAPS leg.
// ---------------------------------------------------------------------------
export type SpreadStrategy = "BULL_PUT" | "BEAR_CALL" | "IRON_CONDOR" | "BULL_CALL" | "BEAR_PUT" | "PMCC";

export interface SpreadCandidate {
  id: string;
  strategy: SpreadStrategy;
  symbol: string;
  name: string;
  sector: string;
  underlyingPrice: number;
  expiration: string; // the short-dated leg's expiration
  dte: number;
  longExpiration: string | null; // PMCC only
  longDte: number | null;
  putShortStrike: number | null;
  putLongStrike: number | null;
  callShortStrike: number | null;
  callLongStrike: number | null;
  netPremium: number;
  isCredit: boolean;
  width: number | null;
  maxProfit: number | null;
  maxLoss: number | null;
  rorPercent: number | null;
  breakeven: number | null; // iron condor: lower breakeven only — the upper one isn't persisted upstream
  washSaleWarning: string | null;
  source?: "holding" | "discovered";
}

export interface SpreadCandidatesFile {
  meta: {
    generatedAt: string;
    pricesAsOf: string;
    dteBasis: string;
    universe: string;
    note?: string;
  };
  candidates: SpreadCandidate[];
}

// ---------------------------------------------------------------------------
// Portfolio risk (theta ceiling, sector cap) from
// data/portfolio-risk.json. Thresholds ship alongside the values so the UI
// never hardcodes those numbers itself.
// ---------------------------------------------------------------------------
export interface RiskView {
  thetaToday: number;
  thetaPct: number;
  thetaStatus: "below_target" | "on_target" | "above_target_below_ceiling" | "over_ceiling" | "unknown";
  thetaMinPct: number;
  thetaTargetMaxPct: number;
  thetaMaxPct: number;
  thetaGapToTarget: number; // $/day more theta needed to reach thetaMinPct's floor — 0 once already there
  sectorValues: Record<string, number>;
  maxSectorAllocationPct: number;
  portfolioValue: number; // the liquidation value sectorValues/thetaPct were each computed against
  openPnL: number; // total unrealized P&L across every open position (Schwab only at this Overall/PerAccount level)
  openPnLPct: number;
  openPnLStatus: "on_target" | "below_target" | "unknown";
  openPnLMinPct: number;
}

// AccountThetaView is one account's own theta-only reading — Schwab,
// SnapTrade (Fidelity), or E*TRADE alike. It used to carry a full
// RiskView (sector + open P&L) per Schwab-only account; the account
// holder asked to see every linked account here instead, with just
// theta — open P&L and sector exposure now live once, portfolio-wide, in
// Overall/Blended rather than being repeated per row.
export interface AccountThetaView {
  accountId: string; // the same masked id snapshot.json keys this account by — joins a row to the selected account
  accountLabel: string; // always masked/labeled server-side — never a raw account number
  thetaToday: number;
  thetaPct: number;
  thetaStatus: "below_target" | "on_target" | "above_target_below_ceiling" | "over_ceiling" | "unknown";
  thetaMinPct: number;
  thetaTargetMaxPct: number;
  thetaMaxPct: number;
  thetaGapToTarget: number; // mirrors RiskView's own field of the same name
  portfolioValue: number; // this one account's own value, not the whole portfolio's
}

// Theta, beta (weighted-to-QQQ target, 0.6-1.05), and open-P&L floor
// (-10%) combined across Schwab + SnapTrade +
// E*TRADE — Schwab alone reads nowhere near the account holder's own
// real numbers, since SnapTrade (Fidelity) + E*TRADE together hold
// roughly 2.5x Schwab's own value. All three soft guidance here (never a
// suggestion-engine gate) even though theta does gate at the
// Schwab-only Overall level (see RiskView above) — this blended theta is
// informational only. Sector exposure has no blended
// equivalent: the other accounts' holdings are mostly broad index funds
// with no one meaningful sector to attribute.
export interface BlendedRiskView {
  portfolioValue: number; // Schwab + SnapTrade + E*TRADE combined
  thetaToday: number;
  thetaPct: number;
  thetaStatus: "below_target" | "on_target" | "above_target_below_ceiling" | "over_ceiling" | "unknown";
  thetaMinPct: number;
  thetaTargetMaxPct: number;
  thetaMaxPct: number;
  thetaGapToTarget: number; // mirrors RiskView's own field of the same name
  thetaGoal: number; // $/day dollar goal (RULE-032) — the backend owns the number
  thetaGoalGap: number; // $/day still missing to reach it, 0 once there
  beta: number;
  betaCoverage: number; // fraction of portfolioValue with a computable per-underlying beta
  betaStatus: "below_target" | "on_target" | "above_target" | "unknown";
  betaMinTarget: number;
  betaMaxTarget: number;
  openPnL: number;
  openPnLPct: number;
  openPnLStatus: "on_target" | "below_target" | "unknown";
  openPnLMinPct: number;
  // Sector concentration across every account (Schwab + SnapTrade + E*TRADE),
  // bucketed by the data bridge (suggest.SectorBuckets) with the tickers behind
  // each bar. `over` is already judged against maxSectorAllocationPct so the UI
  // never re-derives the threshold. Never absent — [] when nothing to attribute.
  sectors: SectorBucket[];
  maxSectorAllocationPct: number;
}

// One sector's slice of the blended portfolio — shape shared with upstream
// Trading_Dashboard_App's SectorBucket so SectorBars renders either bridge's data.
export interface SectorBucket {
  sector: string;
  value: number; // capital in this sector: stock value + CSP collateral (strike basis)
  pct: number; // 0..1, share of blended portfolioValue
  over: boolean; // pct > maxSectorAllocationPct (never true for the unclassified bucket)
  unclassified: boolean; // capital whose ticker has no watchlist sector (broad funds, etc.)
  tickers: { symbol: string; value: number }[]; // sorted by value, desc
}

// The 2%/month floor, 3%/month target — real Schwab options
// realized P&L for the current calendar month, paced against
// portfolioValueBaseline: the blended (Schwab + SnapTrade + E*TRADE)
// portfolio value FROZEN once at the start of this calendar month, not
// the live current value — the account holder's own explicit ask, so
// the dollar target doesn't silently drift as the live portfolio value
// moves throughout the month. (An earlier version had no portfolio-value
// field at all and computed a live capital base client-side instead;
// that base was also corrected once already for being Schwab-only,
// understating Fidelity/E*TRADE's own real wheel positions — this
// baseline is blended across all three from the start.) realizedThisMonth
// is still Schwab-only, though: internal/pnl's own FIFO reconstruction
// has no SnapTrade/E*TRADE equivalent for options (only stocks).
// targetPercent is a starting point only; the dashboard itself lets the
// account holder override it (a personal pacing goal, not an enforced
// rule).
export interface MonthlyGoalFile {
  meta: { generatedAt: string };
  realizedThisMonth: number;
  targetPercent: number;
  floorPercent: number;
  asOfDate: string; // YYYY-MM-DD, America/New_York
  daysInMonth: number;
  portfolioValueBaseline: number;
  /** Every month on record, oldest first, including the one in progress. */
  history: MonthlyGoalRecord[];
}

// One month's goal and how it turned out. targetPercent/capitalBase are
// frozen at what they were THAT month -- the capital base is hand-raised
// over time as long-held stock is sold, and re-scoring an old month
// against today's larger base would judge it by a goal that never applied
// to it. realized is recomputed live from the FIFO tables, so a
// late-settling trade still corrects an old month.
export interface MonthlyGoalRecord {
  yearMonth: string; // YYYY-MM
  targetPercent: number;
  capitalBase: number;
  goal: number;
  realized: number;
  met: boolean;
  inProgress: boolean;
}

export interface PortfolioRiskFile {
  meta: { generatedAt: string };
  overall: RiskView;
  // Spans every linked account — Schwab, SnapTrade (Fidelity), E*TRADE —
  // each theta-only. Only the Schwab entries feed the theta ceiling's real gating
  // decision; the rest are informational only, same as blended below.
  perAccount: AccountThetaView[];
  blended: BlendedRiskView;
}

// ---------------------------------------------------------------------------
// Active position alerts (close/roll/watch/...) from data/alerts.json —
// always the tracker's current full set, not history (see position_alerts'
// own doc comment on the Go side).
// ---------------------------------------------------------------------------
export interface Alert {
  ticker: string;
  // "" on a name_over_allocated alert, which is about a whole name, not
  // one contract (its contractSymbol is the ticker itself).
  putCall: "PUT" | "CALL" | "";
  contractSymbol: string;
  strike: number;
  expirationDate: string;
  dte: number;
  entryCredit: number;
  currentValue: number;
  profitLoss: number;
  profitPct: number;
  underlyingPrice: number;
  // Mirrors internal/agents/tracker/evaluate.go's Action* constants.
  // assignment_likely is an ITM short option with no roll inside
  // the $100/contract debit cap (a heads-up, not an action);
  // leaps_over_allocated is a held LEAP breaching the allocation caps;
  // earnings is a short put whose underlying reports before it expires
  // (a heads-up); name_over_allocated is a whole name (shares, put
  // collateral, spread risk and LEAPS together) over the one-name cap.
  // "watch" (delta climbing while OTM) was retired 2026-10-09 but can
  // still sit in an alerts.json written before then.
  action:
    | "close"
    | "roll"
    | "watch"
    | "profit_target"
    | "leap_expiring"
    | "roll_up"
    | "assignment_likely"
    | "leaps_over_allocated"
    | "earnings"
    | "pcc_caution"
    | "name_over_allocated";
  rationale: string;
  rollToSymbol: string | null;
  rollToStrike: number | null;
  rollToExpirationDate: string | null;
  rollToDte: number | null;
  rollToDelta: number | null;
  rollToNetCredit: number | null;
  // 0-3 "how many of the three supporting measures are true" score,
  // meaningful only when action === "roll_up" (profit captured >=20%,
  // delta <=0.15, target strike at a real support level) -- see
  // internal/agents/tracker/roll_up.go's rollUpConviction.
  rollUpConviction: number;
  // Which account(s) hold the contract, by nickname, never by number --
  // comma-separated when the same contract is held in several (see
  // internal/agents/tracker/accounts.go). "" from an alerts.json written
  // before the field existed.
  accountLabel: string;
  evaluatedAt: string;
}

export interface AlertsFile {
  meta: { generatedAt: string };
  alerts: Alert[];
}

// ---------------------------------------------------------------------------
// Suggestion-vs-actual-performance scorecard from data/suggestion-performance.json
// — a mirror for spotting your own patterns (e.g. "0.25-delta CSPs closed at
// 82% win rate, 0.30-delta at 65%"), not a self-tuning input. Only
// suggestions actually traded appear here; grouping/win-rate math happens
// client-side, same as lib closed-trade data already does for the P&L page.
// ---------------------------------------------------------------------------
export interface MatchedSuggestion {
  ticker: string;
  strategy: string;
  contractSymbol: string;
  strike: number | null;
  delta: number | null;
  dte: number | null;
  rorPercent: number | null;
  annualizedRorPercent: number | null;
  rank: number | null;
  timesSuggested: number;
  firstSuggestedAt: string;
  openDate: string;
  closeDate: string;
  realizedPnl: number;
  closeReason: string;
  // Other strategies the same contract was suggested under (a strangle's
  // put leg shares a CSP's OCC symbol; CSP/CSP_SAFE overlap in delta).
  // One real trade is one row; these are the attributions it didn't get.
  alsoSuggestedAs?: string[];
  deltaAtOpen?: number | null;
  dteAtOpen?: number | null;
  ivAtOpen?: number | null;
}

export interface SuggestionPerformanceFile {
  meta: { generatedAt: string; totalSuggestions: number };
  matched: MatchedSuggestion[];
}

// ---------------------------------------------------------------------------
// Phase 1 of the paper-bot feedback-loop plan: real-trade (matched
// suggestion_history) and paper-trade (resolved paper_trades, both bots)
// outcomes unioned into one flat list from data/strategy-performance.json,
// so "does the paper bots' much bigger sample agree with the smaller
// real-trade sample" is answerable on one screen instead of two that can't
// be compared. win is always derived from realizedPnl > 0 for both origins
// (never paperbot's own WIN/ASSIGNED outcome label) so the two stay
// comparable on the same definition. Grouping/win-rate math happens
// client-side, same convention as MatchedSuggestion above.
// ---------------------------------------------------------------------------
export interface PerformanceRow {
  origin: "real" | "paper";
  ticker: string;
  strategy: string;
  contractSymbol: string;
  delta: number | null;
  dte: number | null;
  rorPercent: number | null;
  annualizedRorPercent: number | null;
  realizedPnl: number;
  win: boolean;
  openDate: string;
  closeDate: string;
  // Real trades only: the delta/DTE the contract was ACTUALLY sold at, from
  // the daemon's first-sighting entry snapshot — preferred over `delta` (a
  // suggestion row's own reading, possibly days earlier) for the delta
  // buckets. Absent for paper rows (their delta IS at post) and for real
  // trades opened before capture existed.
  deltaAtOpen?: number | null;
  dteAtOpen?: number | null;
}

export interface StrategyPerformanceFile {
  meta: { generatedAt: string };
  rows: PerformanceRow[];
}

// ---------------------------------------------------------------------------
// Pre-OTU portfolio counterfactual vs. S&P 500 vs. actual (data/benchmark.json).
// All three are full historical series from cutoffDate to today, plotted on
// the same axis. "frozen" and "spy" are exactly reconstructable (real
// historical prices, no options involved). "actual" reconstructs the
// account's real, changing holdings + cash day by day — a close
// approximation everywhere except its own last point, which is
// "actualToday" exactly (today's real, options-inclusive account value) —
// see meta.note for what it can't capture.
// ---------------------------------------------------------------------------
export interface BenchmarkMeta {
  generatedAt: string;
  cutoffDate: string;
  frozenHoldings: Record<string, number>; // ticker -> shares, includes cash-equivalents
  frozenCash: number;
  // Real money (a former-employer 401(k), rolled over into two Fidelity
  // IRAs) folded into both "frozen" and "actual" -- hand-entered statement
  // values before the rollover, real SnapTrade-tracked value from the day
  // it landed there as cash onward. See meta.note. Zero when that money
  // has no data yet.
  rolloverBackfillValue: number;
  note: string;
}

// ActualDailyReturn is Actual's own day-over-day return with any real
// deposit/withdrawal detected that day already backed out (see the Go
// side's benchmark.DailyExternalFlow) -- geometrically link a date-sliced
// window of these (see lib/benchmark-calc.ts's twrForRange, or its
// monthlyPerformance for one entry per calendar month) for a real time-
// weighted return, rather than a raw start/end comparison on actual[]'s
// dollar values, which still include deposits/withdrawals.
export interface ActualDailyReturn {
  date: string;
  return: number;
  externalFlow: number;
}

export interface BenchmarkFile {
  meta: BenchmarkMeta;
  frozen: ValuePoint[];
  spy: ValuePoint[];
  qqq: ValuePoint[];
  actual: ValuePoint[];
  actualToday: number;
  actualDailyReturns: ActualDailyReturn[];
}

// ---------------------------------------------------------------------------
// Score-factor scorecard (data/score-factors.json) — for every term in the
// paper bots' own score breakdown, did the trades that EARNED it do better
// than the ones that didn't? Computed server-side in OptionsEvaluator's
// internal/export/score_factors.go (one tested definition of the split and
// the correlation, unlike the group-bys above that happen client-side)
// because a Pearson r with a sample floor and a cumulative series is more
// than a group-by. A mirror only; nothing here changes a weight.
// ---------------------------------------------------------------------------
export interface ScoreFactorsFile {
  meta: { generatedAt: string; minSample: number };
  groups: FactorGroup[];
}

export interface FactorGroup {
  bot: "all" | "general" | "20_delta_safe" | "aggressive";
  resolved: number; // resolved trades carrying a score breakdown
  tracked: number; // of those, rows that also froze IV rank / VRP at post time
  factors: FactorStat[];
  vrpBuckets: BucketStat[];
  ivrBuckets: BucketStat[];
  // bbTracked/bollingerZoneBuckets run over every RESOLVED trade with a
  // frozen strike_bollinger_zone, independent of `tracked`/`resolved`
  // (this column started tracking later than IV rank/VRP, and can be
  // missing even on a breakdown-bearing row if bands were unavailable at
  // post time). below_lower / lower_to_mid / mid_to_upper / above_upper,
  // bottom to top -- where the CHOSEN STRIKE sat against the Bollinger
  // bands, not the underlying's price.
  bbTracked: number;
  bollingerZoneBuckets: BucketStat[];
}

export interface FactorStat {
  key: string;
  label: string;
  split: "earned" | "median";
  n: number;
  nWith: number;
  winRateWith: number | null;
  winRateWithout: number | null;
  avgReturnWith: number | null; // mean return % on collateral
  avgReturnWithout: number | null;
  correlation: number | null; // Pearson r vs return %, null below minSample or when the term never varied
  series: CorrelationPoint[]; // r recomputed over the first k trades, k = minSample..n
}

export interface CorrelationPoint {
  date: string;
  n: number;
  r: number;
}

export interface BucketStat {
  bucket: string;
  n: number;
  wins: number;
  winRate: number;
  avgReturnPct: number;
}

// ---------------------------------------------------------------------------
// My Trades scorecard (data/my-trades.json) — the account holder's own
// closed short-option trades graded against how THEY traded: execution
// vs the OTU guidelines, management behavior, VIX regime at entry,
// earnings proximity, concurrency/sizing, plus the same factor and
// IVR/VRP buckets the Bot Scorecard shows for paper picks. Mirrors
// internal/export/my_trades.go, which is the source of truth for every
// number here (one tested definition; nothing is recomputed client-side).
// Deliberately not a bot-vs-human comparison. Prospective inputs (entry
// snapshot: delta band, liquidity, earnings, VRP, alert response) are
// null/absent on trades opened before capture began and are left out of
// those stats' N — an absent guideline key means "unknown," not "passed."
// ---------------------------------------------------------------------------
export interface MySpread {
  ticker: string;
  putCall: "PUT" | "CALL";
  shortSymbol: string;
  longSymbol: string;
  shortStrike: number;
  longStrike: number;
  source: string;
  account: string;
  openDate: string;
  closeDate: string;
  quantity: number;
  netPerShare: number; // credit − debit at open, per share
  realizedPnl: number;
  collateral: number; // max loss; 0 when unknown
  returnPct: number;
  win: boolean;
  dit: number;
  dteAtOpen: number;
  // "butterfly" for a fly closed as one trade, with its lower/body/upper
  // strikes; absent on a vertical. shortStrike/longStrike still hold a pair
  // from the fly (body and a wing) for readers that ignore structure.
  structure?: "butterfly";
  strikes?: number[];
}

export interface MyTradesFile {
  meta: {
    generatedAt: string;
    minSample: number;
    tradeCount: number;
    matchedCount: number; // trades that matched a suggestion
    scoredCount?: number; // trades scored at their own open (feed the factor rows); absent in older files
    capturedSince: string; // YYYY-MM-DD of the first entry snapshot; "" until one exists
  };
  trades: MyTrade[];
  factors: FactorStat[];
  ivrBuckets: BucketStat[];
  vrpBuckets: BucketStat[];
  guidelines: GuidelineStat[];
  management: {
    closeReason: BucketStat[];
    profitCaptured: BucketStat[];
    holdFraction: BucketStat[];
    alertResponse: BucketStat[];
  };
  regime: BucketStat[];
  earnings: BucketStat[];
  concurrency: BucketStat[];
  sizing: BucketStat[];
  rollChains: RollChain[];
  // Verticals closed as a unit (bull put, bear call, debit): one trade each,
  // kept out of `trades`. Absent in older files.
  spreads?: MySpread[];
  // Closed LONG option trades (LEAPs), graded on their own terms and kept
  // out of every section above — a bought call has no collateral, credit
  // kept, or roll chain; its return is on cost.
  leaps: LeapsSection;
}

export interface LeapsSection {
  trades: MyLeapTrade[];
  guidelines: GuidelineStat[]; // LEAPs entry window: 365+ DTE and 0.70+ delta at entry
  regime: BucketStat[];
  ivrBuckets: BucketStat[];
  hold: BucketStat[]; // "<30d" | "30-90d" | "90-365d" | "365d+"
  // CBOE Total Put/Call ratio (RULE-026) split by RULE-026's own
  // overheated ("<=0.75")/normal (">0.75") threshold — "overheated
  // (<=0.75)" | "normal (>0.75)" — at open and at close respectively.
  // Looked up retroactively from pcc_snapshots (same treatment as
  // ivrBuckets/ivRankAtOpen), so a trade that closed before the PCC
  // agent existed simply has no reading and isn't counted in either.
  pccAtOpenBuckets: BucketStat[];
  pccAtCloseBuckets: BucketStat[];
  // Pearson r between the raw PCC reading and returnPct, null below
  // minSample resolved trades carrying that reading — real closed LEAP
  // round-trips are a far smaller, slower-growing sample than the Bot
  // Scorecard's paper CSP trades, so this reads null for a good while.
  // Not a bug — same "building" honesty as every other null here.
  pccAtOpenCorrelation: number | null;
  pccAtCloseCorrelation: number | null;
  // Win rate split by how long it took to close after the tracker's own
  // ActionPCCCaution first fired on the position — same alertResponseOrder
  // vocabulary ("<1 day" | "1-3 days" | ">3 days" | "not acted") the
  // short-trade sections' own alertResponse bucket uses. A sharper read
  // than the static open/close snapshot above: it asks whether acting
  // promptly on the alert mattered, not just what the ratio read.
  pccAlertResponseBuckets: BucketStat[];
}

export interface MyLeapTrade {
  ticker: string;
  contractSymbol: string;
  putCall: string;
  source: "schwab" | "fidelity";
  account: string; // opaque masked id
  openDate: string;
  closeDate: string;
  closeReason: string;
  quantity: number;
  openPrice: number;
  closePrice: number;
  realizedPnl: number;
  returnPct: number; // on open price × 100 × qty (cost), NOT collateral
  win: boolean;
  dit: number;
  dteAtOpen: number;
  deltaAtOpen: number | null; // Schwab or Fidelity; null when the tracker never saw the position open
  vixAtOpen: number | null;
  vixRegime: string;
  ivRankAtOpen: number | null;
  // CBOE Total Put/Call ratio (RULE-026) as of the open/close date,
  // read retroactively from pcc_snapshots — null for a trade outside
  // that table's coverage (before the PCC agent existed, or a gap
  // wider than the lookup's own staleness allowance).
  pccAtOpen: number | null;
  pccAtClose: number | null;
  // The earliest ActionPCCCaution the tracker raised on this contract,
  // and how long it took to close after it (null hoursToClose = ran to
  // expiry/exercise rather than an active close). Populated for
  // Fidelity too, not just Schwab — the tracker evaluates Fidelity/
  // E*TRADE LEAPs through the same checks. Null only when no
  // ActionPCCCaution ever fired on this contract.
  pccAlertResponse: { action: string; firedAt: string; hoursToClose: number | null } | null;
  guidelines: Record<string, boolean>; // absent key = input unknown, not a pass
}

// RollChain — one position followed through every roll, linked by Schwab
// order id (a roll is two transactions sharing one orderId). firstLegPnl
// is what closing the first leg alone would have booked; laterLegsPnl is
// what the rolls added since (realized legs only) — the "did rolling beat
// taking the loss" read. An open chain's last leg has no P&L yet;
// openLegCredit is the credit it still holds.
export interface RollChain {
  ticker: string;
  putCall: string;
  legs: { contractSymbol: string; openDate: string; closeDate: string; closeReason: string; realizedPnl: number | null }[];
  firstLegPnl: number;
  laterLegsPnl: number;
  realizedPnl: number;
  status: "closed" | "open";
  openLegCredit: number | null;
}

export interface MyTrade {
  ticker: string;
  contractSymbol: string;
  putCall: string;
  strategy: string; // "" when no suggestion ever matched
  alsoSuggestedAs?: string[];
  source: "schwab" | "fidelity" | "etrade"; // which broker's FIFO closed it
  account: string; // opaque masked id
  openDate: string;
  closeDate: string;
  closeReason: string;
  quantity: number;
  openPrice: number;
  closePrice: number;
  realizedPnl: number;
  returnPct: number; // on strike × 100 × qty
  collateral?: number; // strike × 100 × qty; absent in files exported before it was added
  win: boolean;
  dit: number;
  dteAtOpen: number;
  deltaAtOpen: number | null;
  ivAtOpen: number | null;
  annualizedRorAtOpen: number;
  vixAtOpen: number | null;
  vixRegime: string;
  ivRankAtOpen: number | null;
  vrpAtOpen: string;
  daysToEarningsAtOpen: number | null;
  earningsBucket: string;
  concurrentPositions: number;
  collateralPctOfAccount: number | null;
  profitCapturedPct: number | null;
  holdFraction: number;
  alertResponse: { action: string; firedAt: string; hoursToClose: number | null } | null;
  guidelines: Record<string, boolean>;
  rolledFrom?: string;
  rolledTo?: string;
}

export interface GuidelineStat {
  key: string;
  label: string;
  rule: string;
  nChecked: number;
  nCompliant: number;
  winRateCompliant: number | null;
  winRateViolated: number | null;
  avgReturnCompliant: number | null;
  avgReturnViolated: number | null;
}
