// A complete, self-consistent EXAMPLE portfolio used by "Example" mode so the
// app can be demoed to others without exposing real values. Every view is
// exercised: all option kinds (with full greeks + underlying live/close so
// Simulate and Top Movers work), equities enriched with covered-call ladders,
// gamma walls, Bollinger σ and 7-day price history, crypto, a value history,
// two accounts (so the account switcher shows), and closed round-trips in each
// bucket spread across recent months. Tickers are drawn from the approved
// universe so the CSP board / research / holdings-overlap flags look authentic.
// Numbers are invented but internally consistent (the summary adds up).
import type {
  Snapshot,
  ClosedCSPFile,
  ClosedLeapFile,
  ClosedCoveredFile,
  ClosedSpreadFile,
  ClosedStockFile,
  PortfolioRiskFile,
  MonthlyGoalFile,
  BenchmarkFile,
  AlertsFile,
  CSPCandidatesFile,
  SingleLegCandidatesFile,
  SpreadCandidatesFile,
  SuggestionPerformanceFile,
  StrategyPerformanceFile,
  ScoreFactorsFile,
  FactorStat,
  MyTradesFile,
  MyTrade,
  BucketStat,
  BotSnapshot,
  BotTrade,
  CspPicksFile,
} from "./types";
import type { WatchlistRow } from "./watchlist-api";
import type { RollAnalysisCandidate, RollAnalysisMode, RollAnalysisResponse } from "./roll-api";
import { buildChartData, type ChartData } from "./chart-indicators";
import { EXAMPLE_CLOSES, EXAMPLE_EARNINGS } from "./example-market";

const ACC = "EX000000"; // primary margin account
const IRA = "EX000001"; // second account, to exercise the account switcher

// Dates are derived from today rather than written down, so the demo always reads
// as a snapshot of right now: expirations stay in the future, days-to-expiry and
// annualized yields stay sensible, and the closed trades stay recent. Hardcoding
// them means the whole dataset silently rots the moment the calendar passes it.
const DAY_MS = 86_400_000;
const isoDay = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);
const NOW_ISO = new Date().toISOString();

export const exampleSnapshot: Snapshot = {
  meta: {
    generatedAt: NOW_ISO,
    pricesAsOf: `${isoDay(0)} close`,
    source: "example",
    coveredCallsNextAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  },
  accounts: [
    { id: ACC, mask: "••••0000", type: "margin", brokerageType: "individual", nickname: "Individual", isDefault: true },
    { id: IRA, mask: "••••0001", type: "cash", brokerageType: "individual", nickname: "Roth IRA", isDefault: false },
  ],
  data: {
    [ACC]: {
      // equityValue tracks the holdings below (qty x price), and the four buckets sum
      // to totalValue so the allocation donut reconciles.
      //
      // totalValue is set so free cash lands at 18% of the account: the app derives
      // that slice as total minus everything deployed (equities, LEAP/hedge value, CSP
      // collateral, spread risk, crypto), which here comes to ~539k. The cash line
      // itself also covers the ~288k of collateral those thirteen puts secure — a
      // cash-secured book that showed less cash than collateral would misrepresent it.
      summary: {
        totalValue: 675830,
        equityValue: 220880,
        optionsValue: -1117,
        cryptoValue: 25606,
        cash: 430461,
        buyingPower: 370000,
        optionsBuyingPower: 493000,
      },
      // Prices are a real market reading, so the demo shows plausible levels rather
      // than invented ones. Cost bases are chosen to give a mix of winners and
      // losers — SOFI and IREN sit underwater, which the P&L and Stocks pages should
      // both be able to show.
      equities: [
        // ≥100 sh carry covered-call ladders whose strikes sit ABOVE cost basis, so
        // the Stocks "write a call" green flag lights up for the ones with no CC
        // written yet. AAPL has one open (see options), so it shows a CC count instead.
        {
          symbol: "AAPL", name: "Apple", qty: 200, avgCost: 260, price: 336.13, dayChange: -0.87, bbSigma: 0.4,
          priceHistory: [326.57, 332.27, 333.08, 331.34, 332.41, 337.00, 336.13],
          gamma: { flip: 340, callWall: 360, putWall: 330, net: "pos" },
          coveredCalls: [
            { targetDte: 14, dte: 14, strike: 340, delta: 0.31, mark: 4.45, premPct: 1.33, annPct: 35, oi: 30100, bbSigma: 1.2 },
            { targetDte: 21, dte: 21, strike: 350, delta: 0.27, mark: 5.49, premPct: 1.63, annPct: 28, oi: 22400, bbSigma: 1.6 },
            { targetDte: 30, dte: 30, strike: 360, delta: 0.24, mark: 6.74, premPct: 2.00, annPct: 24, oi: 41800, bbSigma: 2.0 },
          ],
        },
        {
          // Underwater against a 25 basis — the ladder's strikes still clear cost, so
          // a call written here would exit at a gain even though the position is red.
          symbol: "SOFI", name: "SoFi Technologies", qty: 500, avgCost: 22, price: 16.96, dayChange: 0.23, bbSigma: -0.8,
          priceHistory: [17.21, 17.32, 17.65, 17.07, 16.84, 16.73, 16.96],
          gamma: { flip: 17, callWall: 20, putWall: 15.5, net: "pos" },
          coveredCalls: [
            { targetDte: 14, dte: 14, strike: 23.5, delta: 0.14, mark: 0.16, premPct: 0.95, annPct: 25, oi: 41200, bbSigma: 2.3 },
            { targetDte: 21, dte: 21, strike: 24, delta: 0.12, mark: 0.21, premPct: 1.27, annPct: 22, oi: 55800, bbSigma: 2.7 },
            { targetDte: 30, dte: 30, strike: 25, delta: 0.11, mark: 0.28, premPct: 1.64, annPct: 20, oi: 55800, bbSigma: 3.0 },
          ],
        },
        {
          symbol: "GLW", name: "Corning", qty: 200, avgCost: 118, price: 150.13, dayChange: 2.33, bbSigma: 0.6,
          priceHistory: [163.12, 166.40, 143.60, 143.57, 144.16, 147.80, 150.13],
          gamma: { flip: 150, callWall: 165, putWall: 140, net: "pos" },
          coveredCalls: [
            { targetDte: 14, dte: 14, strike: 155, delta: 0.32, mark: 3.30, premPct: 2.20, annPct: 57, oi: 8400, bbSigma: 1.1 },
            { targetDte: 21, dte: 21, strike: 160, delta: 0.27, mark: 4.06, premPct: 2.70, annPct: 47, oi: 5100, bbSigma: 1.6 },
            { targetDte: 30, dte: 30, strike: 165, delta: 0.23, mark: 4.81, premPct: 3.20, annPct: 39, oi: 6700, bbSigma: 2.1 },
          ],
        },
        {
          // Also underwater — the ladder's strikes above basis are the ones that
          // matter here, which exercises the "above avg cost" styling.
          symbol: "IREN", name: "IREN", qty: 400, avgCost: 53, price: 46.68, dayChange: 3.20, bbSigma: -0.9,
          priceHistory: [43.64, 43.83, 43.17, 41.58, 42.62, 43.48, 46.68],
          gamma: { flip: 47, callWall: 53, putWall: 42, net: "neg" },
          coveredCalls: [
            { targetDte: 14, dte: 14, strike: 56, delta: 0.24, mark: 1.22, premPct: 2.63, annPct: 69, oi: 14200, bbSigma: 1.6 },
            { targetDte: 21, dte: 21, strike: 58, delta: 0.20, mark: 1.50, premPct: 3.22, annPct: 56, oi: 9800, bbSigma: 2.0 },
            { targetDte: 30, dte: 30, strike: 62, delta: 0.17, mark: 1.78, premPct: 3.82, annPct: 46, oi: 7300, bbSigma: 2.4 },
          ],
        },
        {
          symbol: "PLTR", name: "Palantir", qty: 200, avgCost: 148, price: 177.64, dayChange: 1.40, bbSigma: 1.4,
          priceHistory: [165.86, 167.23, 173.31, 172.56, 174.34, 176.24, 177.64],
          gamma: { flip: 180, callWall: 200, putWall: 160, net: "pos" },
          coveredCalls: [
            { targetDte: 14, dte: 14, strike: 190, delta: 0.30, mark: 4.29, premPct: 2.42, annPct: 63, oi: 22100, bbSigma: 1.5 },
            { targetDte: 21, dte: 21, strike: 195, delta: 0.27, mark: 5.19, premPct: 2.92, annPct: 51, oi: 31400, bbSigma: 1.9 },
            { targetDte: 30, dte: 30, strike: 200, delta: 0.24, mark: 6.31, premPct: 3.56, annPct: 43, oi: 18900, bbSigma: 2.2 },
          ],
        },
        // < 100 sh: no covered-call ladder (exercises the "can't write a call" path).
        { symbol: "MU", name: "Micron Technology", qty: 60, avgCost: 820, price: 1015.80, dayChange: 38.30, bbSigma: 0.8, priceHistory: [977.41, 975.26, 924.03, 927.60, 926.55, 977.50, 1015.80] },
      ],
      crypto: [
        { symbol: "BTC", name: "Bitcoin", qty: 0.25, avgCost: 52000, price: 81336 },
        { symbol: "ETH", name: "Ethereum", qty: 2, avgCost: 2100, price: 2636 },
      ],
      // One of every OptionKind. underlyingLive ≠ underlyingClose so Simulate is
      // enabled; dayValueChange + underlyingChange feed Top Movers; shorts carry
      // chanceOfProfitShort; CSPs carry erDate so the -ER flag shows.
      // The CSPs are written so all three insight buckets have something in them —
      // the At risk / Rollable / Hold filter chips are a big part of this screen:
      //   SOFI, IREN — most premium harvested, remaining yield annualizes under 25% → "Rollable"
      //   MU         — through the strike on delta                                 → "Assignment risk"
      //   CDE, INTC, GLW, CLS, TSM — premium still working, well OTM               → "Hold"
      options: [
        { id: "ex-o1", kind: "csp", symbol: "SOFI", optionType: "put", side: "short", qty: 1, strike: 15.5, expiration: isoDay(20), entryPerShare: 0.66, mark: 0.13, delta: -0.12, gamma: 0.08, vega: 0.03, theta: 0.015, iv: 0.58, breakeven: 14.84, underlyingPrice: 16.96, underlyingChange: 0.23, underlyingClose: 16.73, underlyingLive: 16.96, dayValueChange: 2.8, bbSigma: -1.4, chanceOfProfitShort: 0.88, openedAt: isoDay(-38), erDate: EXAMPLE_EARNINGS.SOFI },
        { id: "ex-o2", kind: "csp", symbol: "MU", optionType: "put", side: "short", qty: 1, strike: 1050, expiration: isoDay(27), entryPerShare: 27.85, mark: 43.92, delta: -0.56, gamma: 0.002, vega: 1.35, theta: 1.10, iv: 0.62, breakeven: 1022.15, underlyingPrice: 1015.80, underlyingChange: 38.30, underlyingClose: 977.50, underlyingLive: 1015.80, dayValueChange: 2144.8, bbSigma: -0.9, chanceOfProfitShort: 0.44, openedAt: isoDay(-43), erDate: EXAMPLE_EARNINGS.MU },
        { id: "ex-o3", kind: "csp", symbol: "CDE", optionType: "put", side: "short", qty: 1, strike: 18, expiration: isoDay(34), entryPerShare: 0.74, mark: 0.52, delta: -0.22, gamma: 0.05, vega: 0.04, theta: 0.011, iv: 0.61, breakeven: 17.26, underlyingPrice: 19.76, underlyingChange: -0.22, underlyingClose: 19.98, underlyingLive: 19.76, dayValueChange: -4.8, bbSigma: -0.5, chanceOfProfitShort: 0.78, openedAt: isoDay(-32), erDate: EXAMPLE_EARNINGS.CDE },
        { id: "ex-o11", kind: "csp", symbol: "IREN", optionType: "put", side: "short", qty: 1, strike: 42, expiration: isoDay(13), entryPerShare: 1.58, mark: 0.23, delta: -0.09, gamma: 0.02, vega: 0.05, theta: 0.02, iv: 0.74, breakeven: 40.42, underlyingPrice: 46.68, underlyingChange: 3.20, underlyingClose: 43.48, underlyingLive: 46.68, dayValueChange: 28.8, bbSigma: -1.7, chanceOfProfitShort: 0.91, openedAt: isoDay(-29), erDate: EXAMPLE_EARNINGS.IREN },
        { id: "ex-o12", kind: "csp", symbol: "INTC", optionType: "put", side: "short", qty: 1, strike: 105, expiration: isoDay(27), entryPerShare: 3.20, mark: 2.29, delta: -0.28, gamma: 0.01, vega: 0.19, theta: 0.06, iv: 0.51, breakeven: 101.80, underlyingPrice: 108.60, underlyingChange: -0.20, underlyingClose: 108.80, underlyingLive: 108.60, dayValueChange: -5.6, bbSigma: -0.7, chanceOfProfitShort: 0.72, openedAt: isoDay(-19), erDate: EXAMPLE_EARNINGS.INTC },
        { id: "ex-o13", kind: "csp", symbol: "GLW", optionType: "put", side: "short", qty: 1, strike: 140, expiration: isoDay(41), entryPerShare: 5.81, mark: 4.51, delta: -0.25, gamma: 0.006, vega: 0.34, theta: 0.09, iv: 0.36, breakeven: 134.19, underlyingPrice: 150.13, underlyingChange: 2.33, underlyingClose: 147.80, underlyingLive: 150.13, dayValueChange: 58.2, bbSigma: -0.6, chanceOfProfitShort: 0.75, openedAt: isoDay(-12), erDate: EXAMPLE_EARNINGS.GLW },
        { id: "ex-o14", kind: "csp", symbol: "CLS", optionType: "put", side: "short", qty: 1, strike: 310, expiration: isoDay(34), entryPerShare: 12.23, mark: 9.53, delta: -0.27, gamma: 0.004, vega: 0.58, theta: 0.21, iv: 0.57, breakeven: 297.77, underlyingPrice: 332.63, underlyingChange: 2.69, underlyingClose: 329.94, underlyingLive: 332.63, dayValueChange: 72.6, bbSigma: -0.5, chanceOfProfitShort: 0.73, openedAt: isoDay(-24), erDate: EXAMPLE_EARNINGS.CLS },
        // A second cohort of CSPs on larger-cap names, so the screen shows the range
        // of strike sizes a real book carries rather than only small-dollar tickers.
        { id: "ex-o15", kind: "csp", symbol: "AMAT", optionType: "put", side: "short", qty: 1, strike: 420, expiration: isoDay(28), entryPerShare: 12.60, mark: 14.32, delta: -0.31, gamma: 0.004, vega: 0.62, theta: 0.44, iv: 0.38, breakeven: 407.40, underlyingPrice: 444.57, underlyingChange: 27.17, underlyingClose: 417.40, underlyingLive: 444.57, dayValueChange: 842.3, bbSigma: -0.5, chanceOfProfitShort: 0.69, openedAt: isoDay(-9), erDate: EXAMPLE_EARNINGS.AMAT },
        { id: "ex-o16", kind: "csp", symbol: "COHR", optionType: "put", side: "short", qty: 1, strike: 310, expiration: isoDay(21), entryPerShare: 10.07, mark: 19.85, delta: -0.42, gamma: 0.008, vega: 0.47, theta: 0.46, iv: 0.52, breakeven: 299.93, underlyingPrice: 317.36, underlyingChange: 21.38, underlyingClose: 295.98, underlyingLive: 317.36, dayValueChange: 898.0, bbSigma: -1.1, chanceOfProfitShort: 0.58, openedAt: isoDay(-14), erDate: EXAMPLE_EARNINGS.COHR },
        { id: "ex-o17", kind: "csp", symbol: "LRCX", optionType: "put", side: "short", qty: 1, strike: 270, expiration: isoDay(21), entryPerShare: 9.14, mark: 10.07, delta: -0.33, gamma: 0.006, vega: 0.51, theta: 0.38, iv: 0.41, breakeven: 260.86, underlyingPrice: 288.11, underlyingChange: 18.80, underlyingClose: 269.31, underlyingLive: 288.11, dayValueChange: 620.4, bbSigma: -0.3, chanceOfProfitShort: 0.67, openedAt: isoDay(-11), erDate: EXAMPLE_EARNINGS.LRCX },
        { id: "ex-o18", kind: "csp", symbol: "CRDO", optionType: "put", side: "short", qty: 1, strike: 160, expiration: isoDay(14), entryPerShare: 5.51, mark: 8.41, delta: -0.30, gamma: 0.007, vega: 0.33, theta: 1.26, iv: 0.68, breakeven: 154.49, underlyingPrice: 175.89, underlyingChange: 7.64, underlyingClose: 168.25, underlyingLive: 175.89, dayValueChange: 229.2, bbSigma: -0.7, chanceOfProfitShort: 0.70, openedAt: isoDay(-7), erDate: EXAMPLE_EARNINGS.CRDO },
        // Through its strike — lands in the Assignment-risk bucket.
        { id: "ex-o19", kind: "csp", symbol: "CCL", optionType: "put", side: "short", qty: 1, strike: 22.5, expiration: isoDay(28), entryPerShare: 0.46, mark: 1.11, delta: -0.53, gamma: 0.09, vega: 0.03, theta: 0.02, iv: 0.44, breakeven: 22.04, underlyingPrice: 21.84, underlyingChange: -0.33, underlyingClose: 22.17, underlyingLive: 21.84, dayValueChange: -17.5, bbSigma: -1.5, chanceOfProfitShort: 0.47, openedAt: isoDay(-16), erDate: EXAMPLE_EARNINGS.CCL },
        // Most of the premium already harvested — remaining yield annualizes ~22%, so
        // this one reads as Rollable.
        { id: "ex-o20", kind: "csp", symbol: "DRAM", optionType: "put", side: "short", qty: 1, strike: 49, expiration: isoDay(28), entryPerShare: 1.54, mark: 0.84, delta: -0.13, gamma: 0.02, vega: 0.07, theta: 0.04, iv: 0.56, breakeven: 47.46, underlyingPrice: 59.61, underlyingChange: 1.83, underlyingClose: 57.78, underlyingLive: 59.61, dayValueChange: 23.8, bbSigma: -1.3, chanceOfProfitShort: 0.87, openedAt: isoDay(-22), erDate: null },
        // Five contracts against the 500 SOFI shares — fully covered. The strike sits
        // below the 25 cost basis, so the Stocks page will show it as a call written
        // under water rather than one that exits at a gain.
        { id: "ex-o21", kind: "covered-call", symbol: "SOFI", optionType: "call", side: "short", qty: 5, strike: 18.5, expiration: isoDay(20), entryPerShare: 0.56, mark: 0.37, delta: 0.28, gamma: 0.06, vega: 0.02, theta: 0.012, iv: 0.55, breakeven: 19.06, underlyingPrice: 16.96, underlyingChange: 0.23, underlyingClose: 16.73, underlyingLive: 16.96, dayValueChange: -32.2, bbSigma: 1.9, chanceOfProfitShort: 0.72, openedAt: isoDay(-13) },
        { id: "ex-o4", kind: "leap-call", symbol: "NVDA", optionType: "call", side: "long", qty: 2, strike: 185, expiration: isoDay(146), entryPerShare: 35.72, mark: 49.90, delta: 0.71, gamma: 0.004, vega: 0.82, theta: -0.09, iv: 0.47, breakeven: 220.72, underlyingPrice: 222.27, underlyingChange: 2.93, underlyingClose: 219.34, underlyingLive: 222.27, dayValueChange: 416.1, bbSigma: 0.7, openedAt: isoDay(-194) },
        { id: "ex-o5", kind: "leap-put-hedge", symbol: "SMH", optionType: "put", side: "long", qty: 1, strike: 530, expiration: isoDay(209), entryPerShare: 31.69, mark: 25.15, delta: -0.31, gamma: 0.002, vega: 1.42, theta: -0.11, iv: 0.29, breakeven: 498.31, underlyingPrice: 573.00, underlyingChange: 12.39, underlyingClose: 560.61, underlyingLive: 573.00, dayValueChange: -384.1, bbSigma: 0.9, openedAt: isoDay(-143) },
        { id: "ex-o6", kind: "covered-call", symbol: "AAPL", optionType: "call", side: "short", qty: 2, strike: 340, expiration: isoDay(20), entryPerShare: 6.63, mark: 4.72, delta: 0.32, gamma: 0.008, vega: 0.41, theta: 0.12, iv: 0.26, breakeven: 346.63, underlyingPrice: 336.13, underlyingChange: -0.87, underlyingClose: 337.00, underlyingLive: 336.13, dayValueChange: 55.7, bbSigma: 1.5, chanceOfProfitShort: 0.68, openedAt: isoDay(-35) },
        { id: "ex-o7", kind: "put-spread", symbol: "GOOGL", optionType: "put", side: "short", qty: 1, strike: 330, expiration: isoDay(34), entryPerShare: 11.55, mark: 8.16, delta: -0.31, gamma: 0.005, vega: 0.62, theta: 0.17, iv: 0.31, breakeven: 318.45, underlyingPrice: 349.54, underlyingChange: 2.21, underlyingClose: 347.33, underlyingLive: 349.54, dayValueChange: 68.5, bbSigma: 0.4, chanceOfProfitShort: 0.69, openedAt: isoDay(-39) },
        { id: "ex-o8", kind: "put-spread", symbol: "GOOGL", optionType: "put", side: "long", qty: 1, strike: 320, expiration: isoDay(34), entryPerShare: 7.30, mark: 4.96, delta: -0.19, gamma: 0.004, vega: 0.48, theta: -0.11, iv: 0.33, breakeven: 312.70, underlyingPrice: 349.54, underlyingChange: 2.21, underlyingClose: 347.33, underlyingLive: 349.54, dayValueChange: -42.0, bbSigma: 0.1, openedAt: isoDay(-39) },
        { id: "ex-o9", kind: "call-spread", symbol: "NVDA", optionType: "call", side: "short", qty: 2, strike: 235, expiration: isoDay(34), entryPerShare: 8.69, mark: 7.14, delta: 0.38, gamma: 0.006, vega: 0.55, theta: 0.14, iv: 0.45, breakeven: 243.69, underlyingPrice: 222.27, underlyingChange: 2.93, underlyingClose: 219.34, underlyingLive: 222.27, dayValueChange: -222.7, bbSigma: 0.7, chanceOfProfitShort: 0.62, openedAt: isoDay(-51) },
        { id: "ex-o10", kind: "call-spread", symbol: "NVDA", optionType: "call", side: "long", qty: 2, strike: 250, expiration: isoDay(34), entryPerShare: 5.28, mark: 4.19, delta: 0.27, gamma: 0.005, vega: 0.47, theta: -0.10, iv: 0.47, breakeven: 255.28, underlyingPrice: 222.27, underlyingChange: 2.93, underlyingClose: 219.34, underlyingLive: 222.27, dayValueChange: 158.2, bbSigma: 0.7, openedAt: isoDay(-51) },
        // A long call butterfly (1x2x1, 20 wide): three legs that the positions
        // table chips Bfly-C and sizes by its net debit, not as two verticals.
        { id: "ex-o22", kind: "call-butterfly", symbol: "META", optionType: "call", side: "long", qty: 1, strike: 700, expiration: isoDay(55), entryPerShare: 38.4, mark: 41.1, delta: 0.62, gamma: 0.003, vega: 1.1, theta: -0.21, iv: 0.36, breakeven: 0, underlyingPrice: 722.5, underlyingClose: 718.9, underlyingLive: 722.5, openedAt: isoDay(-12) },
        { id: "ex-o23", kind: "call-butterfly", symbol: "META", optionType: "call", side: "short", qty: 2, strike: 720, expiration: isoDay(55), entryPerShare: 27.1, mark: 29.3, delta: 0.52, gamma: 0.003, vega: 1.2, theta: -0.23, iv: 0.35, breakeven: 0, underlyingPrice: 722.5, underlyingClose: 718.9, underlyingLive: 722.5, openedAt: isoDay(-12) },
        { id: "ex-o24", kind: "call-butterfly", symbol: "META", optionType: "call", side: "long", qty: 1, strike: 740, expiration: isoDay(55), entryPerShare: 18.6, mark: 20.2, delta: 0.42, gamma: 0.003, vega: 1.2, theta: -0.22, iv: 0.35, breakeven: 0, underlyingPrice: 722.5, underlyingClose: 718.9, underlyingLive: 722.5, openedAt: isoDay(-12) },
      ],
      valueHistory: [
        { label: "Jul", value: 150000 },
        { label: "Aug", value: 158000 },
        { label: "Sep", value: 152000 },
        { label: "Oct", value: 165000 },
        { label: "Nov", value: 172000 },
        { label: "Dec", value: 169000 },
        { label: "Jan", value: 181000 },
        { label: "Feb", value: 188000 },
        { label: "Mar", value: 179000 },
        { label: "Apr", value: 186000 },
        { label: "May", value: 189000 },
        { label: "Jun", value: 191610 },
      ],
    },
    [IRA]: {
      // A cash account: the cash line has to cover the $41,000 its one put secures,
      // or the reserve math reads a Roth IRA as borrowing. Free cash is the $10,000
      // left over, about 10% of the account.
      summary: {
        totalValue: 100191,
        equityValue: 50177,
        optionsValue: -986,
        cryptoValue: 0,
        cash: 51000,
        buyingPower: 10000,
        optionsBuyingPower: 10000,
      },
      equities: [
        { symbol: "GOOGL", name: "Alphabet", qty: 100, avgCost: 261, price: 349.54, dayChange: 2.21, bbSigma: 0.4, priceHistory: [332.60, 338.50, 349.39, 344.98, 342.87, 347.33, 349.54], gamma: { flip: 350, callWall: 370, putWall: 330, net: "pos" }, coveredCalls: [ { targetDte: 21, dte: 21, strike: 370, delta: 0.28, mark: 6.18, premPct: 1.77, annPct: 31, oi: 12800, bbSigma: 1.5 } ] },
        { symbol: "AMZN", name: "Amazon", qty: 60, avgCost: 192, price: 253.71, dayChange: 2.52, bbSigma: 0.5, priceHistory: [251.89, 256.78, 253.54, 248.42, 245.96, 251.19, 253.71] },
      ],
      options: [
        { id: "ex-ira1", kind: "csp", symbol: "TSM", optionType: "put", side: "short", qty: 1, strike: 410, expiration: isoDay(27), entryPerShare: 12.24, mark: 9.86, delta: -0.26, gamma: 0.003, vega: 0.71, theta: 0.24, iv: 0.37, breakeven: 397.76, underlyingPrice: 434.67, underlyingChange: 4.41, underlyingClose: 430.26, underlyingLive: 434.67, dayValueChange: 114.7, bbSigma: -0.4, chanceOfProfitShort: 0.74, openedAt: isoDay(-36), erDate: EXAMPLE_EARNINGS.TSM },
      ],
      valueHistory: [
        { label: "Jan", value: 41000 },
        { label: "Feb", value: 43500 },
        { label: "Mar", value: 42200 },
        { label: "Apr", value: 45100 },
        { label: "May", value: 46800 },
        { label: "Jun", value: 48250 },
      ],
    },
  },
};

const META = { generatedAt: NOW_ISO, source: "example" as const };

export const exampleCspFile: ClosedCSPFile = {
  meta: META,
  closed: [
    { id: "ex-c1", symbol: "SOFI", name: "SoFi Technologies", strike: 15.5, expiration: isoDay(-8), openedAt: isoDay(-53), closedAt: isoDay(-8), contracts: 2, creditPerShare: 0.36, creditReceived: 72, costToClose: 0, realizedPnl: 72, outcome: "expired", daysHeld: 45, collateral: 3100, returnOnCollateral: 0.0232, annualized: 0.188, washSaleWarning: null, accountId: ACC },
    { id: "ex-c2", symbol: "MU", name: "Micron Technology", strike: 850, expiration: isoDay(-12), openedAt: isoDay(-57), closedAt: isoDay(-19), contracts: 1, creditPerShare: 18.61, creditReceived: 1861, costToClose: 553, realizedPnl: 1308, outcome: "closed_profit", daysHeld: 38, collateral: 85000, returnOnCollateral: 0.0154, annualized: 0.148, washSaleWarning: null, accountId: ACC },
    { id: "ex-c3", symbol: "NVDA", name: "NVIDIA", strike: 180, expiration: isoDay(-34), openedAt: isoDay(-77), closedAt: isoDay(-34), contracts: 1, creditPerShare: 3.08, creditReceived: 308, costToClose: 0, realizedPnl: 308, outcome: "expired", daysHeld: 43, collateral: 18000, returnOnCollateral: 0.0171, annualized: 0.145, washSaleWarning: null, accountId: IRA },
    { id: "ex-c4", symbol: "SOFI", name: "SoFi Technologies", strike: 16, expiration: isoDay(-61), openedAt: isoDay(-96), closedAt: isoDay(-61), contracts: 3, creditPerShare: 0.33, creditReceived: 99, costToClose: 0, realizedPnl: 99, outcome: "expired", daysHeld: 35, collateral: 4800, returnOnCollateral: 0.0206, annualized: 0.215, washSaleWarning: null, accountId: ACC },
    { id: "ex-c5", symbol: "CLS", name: "Celestica", strike: 340, expiration: isoDay(-89), openedAt: isoDay(-120), closedAt: isoDay(-96), contracts: 1, creditPerShare: 6.57, creditReceived: 657, costToClose: 128, realizedPnl: 529, outcome: "closed_profit", daysHeld: 24, collateral: 34000, returnOnCollateral: 0.0156, annualized: 0.237, washSaleWarning: null, accountId: ACC },
    { id: "ex-c6", symbol: "INTC", name: "Intel", strike: 85, expiration: isoDay(-3), openedAt: isoDay(-31), closedAt: isoDay(-3), contracts: 4, creditPerShare: 1.38, creditReceived: 552, costToClose: 0, realizedPnl: 552, outcome: "expired", daysHeld: 28, collateral: 34000, returnOnCollateral: 0.0162, annualized: 0.212, washSaleWarning: null, accountId: ACC },
    { id: "ex-c7", symbol: "IREN", name: "IREN", strike: 36, expiration: isoDay(-8), openedAt: isoDay(-45), closedAt: isoDay(-15), contracts: 3, creditPerShare: 1.05, creditReceived: 315, costToClose: 21, realizedPnl: 294, outcome: "closed_profit", daysHeld: 30, collateral: 10800, returnOnCollateral: 0.0272, annualized: 0.331, washSaleWarning: null, accountId: IRA },
    { id: "ex-c8", symbol: "GLW", name: "Corning", strike: 145, expiration: isoDay(-6), openedAt: isoDay(-40), closedAt: isoDay(-6), contracts: 2, creditPerShare: 2.03, creditReceived: 406, costToClose: 0, realizedPnl: 406, outcome: "expired", daysHeld: 34, collateral: 29000, returnOnCollateral: 0.014, annualized: 0.15, washSaleWarning: null, accountId: ACC },
  ],
};

export const exampleLeapFile: ClosedLeapFile = {
  meta: META,
  closed: [
    { id: "ex-l1", symbol: "NVDA", name: "NVIDIA", optionType: "call", strike: 145, expiration: isoDay(-66), openedAt: isoDay(-215), closedAt: isoDay(-90), contracts: 1, entryPerShare: 59.75, costBasis: 5975, proceeds: 7449, realizedPnl: 1474, outcome: "closed_profit", daysHeld: 125, returnPct: 0.247, annualized: 0.72, washSaleWarning: null, accountId: ACC },
    { id: "ex-l2", symbol: "GOOGL", name: "Alphabet", optionType: "call", strike: 230, expiration: isoDay(146), openedAt: isoDay(-179), closedAt: isoDay(-110), contracts: 1, entryPerShare: 86.58, costBasis: 8658, proceeds: 16957, realizedPnl: 8299, outcome: "closed_profit", daysHeld: 69, returnPct: 0.959, annualized: 5.07, washSaleWarning: null, accountId: ACC },
    { id: "ex-l3", symbol: "AAPL", name: "Apple", optionType: "call", strike: 200, expiration: isoDay(118), openedAt: isoDay(-170), closedAt: isoDay(-78), contracts: 1, entryPerShare: 76.39, costBasis: 7639, proceeds: 12552, realizedPnl: 4913, outcome: "closed_profit", daysHeld: 92, returnPct: 0.643, annualized: 2.55, washSaleWarning: null, accountId: IRA },
  ],
};

export const exampleCoveredFile: ClosedCoveredFile = {
  meta: META,
  closed: [
    { id: "ex-cc1", symbol: "AAPL", name: "Apple", strike: 340, expiration: isoDay(-11), openedAt: isoDay(-42), closedAt: isoDay(-11), contracts: 2, creditPerShare: 2.29, creditReceived: 458, costToClose: 0, realizedPnl: 458, outcome: "expired", daysHeld: 31, returnOnNotional: 0.0067, annualized: 0.079, washSaleWarning: null, accountId: ACC },
    { id: "ex-cc2", symbol: "CLS", name: "Celestica", strike: 350, expiration: isoDay(-25), openedAt: isoDay(-48), closedAt: isoDay(-25), contracts: 1, creditPerShare: 4.18, creditReceived: 418, costToClose: 0, realizedPnl: 418, outcome: "expired", daysHeld: 23, returnOnNotional: 0.0119, annualized: 0.19, washSaleWarning: null, accountId: ACC },
    { id: "ex-cc3", symbol: "NVDA", name: "NVIDIA", strike: 210, expiration: isoDay(-52), openedAt: isoDay(-82), closedAt: isoDay(-67), contracts: 1, creditPerShare: 2.11, creditReceived: 211, costToClose: 406, realizedPnl: -195, outcome: "closed_loss", daysHeld: 15, returnOnNotional: -0.0093, annualized: -0.226, washSaleWarning: null, accountId: IRA },
    { id: "ex-cc4", symbol: "INTC", name: "Intel", strike: 110, expiration: isoDay(-9), openedAt: isoDay(-34), closedAt: isoDay(-9), contracts: 2, creditPerShare: 1.18, creditReceived: 236, costToClose: 0, realizedPnl: 236, outcome: "expired", daysHeld: 25, returnOnNotional: 0.0107, annualized: 0.157, washSaleWarning: null, accountId: ACC },
    // Reopened exactly 30 days after ex-cc3's NVDA call loss closed (the edge of the
    // wash-sale window), so the closed-trades screen has a real warning to show.
    // Strike sits above every NVDA close in the window (example-market.ts); the
    // premium is Black-Scholes off NVDA's $224.09 close at open, 47% IV, 28 DTE.
    { id: "ex-cc5", symbol: "NVDA", name: "NVIDIA", strike: 235, expiration: isoDay(-9), openedAt: isoDay(-37), closedAt: isoDay(-9), contracts: 1, creditPerShare: 7.48, creditReceived: 748, costToClose: 0, realizedPnl: 748, outcome: "expired", daysHeld: 28, returnOnNotional: 0.0318, annualized: 0.415, washSaleWarning: `possible wash sale: a CALL loss on NVDA closed ${isoDay(-67)} — reopening this may disallow that loss for tax purposes (not tax advice, verify with a preparer)`, accountId: IRA },
  ],
};

export const exampleSpreadFile: ClosedSpreadFile = {
  meta: META,
  closed: [
    { id: "ex-s1", symbol: "GOOGL", name: "Alphabet", optionType: "put", shortStrike: 310, longStrike: 290, width: 20, expiration: isoDay(-14), openedAt: isoDay(-52), closedAt: isoDay(-14), contracts: 1, isCredit: true, netCreditPerShare: 5.6, netOpen: 560, netClose: 0, realizedPnl: 560, maxRisk: 1440, outcome: "closed_profit", daysHeld: 38, returnOnRisk: 0.389, annualized: 3.74 },
    { id: "ex-s2", symbol: "NVDA", name: "NVIDIA", optionType: "call", shortStrike: 225, longStrike: 235, width: 10, expiration: isoDay(-58), openedAt: isoDay(-90), closedAt: isoDay(-65), contracts: 2, isCredit: true, netCreditPerShare: 2.8, netOpen: 560, netClose: 200, realizedPnl: 360, maxRisk: 1440, outcome: "closed_profit", daysHeld: 25, returnOnRisk: 0.25, annualized: 3.65 },
    { id: "ex-s3", symbol: "AAPL", name: "Apple", optionType: "put", shortStrike: 290, longStrike: 270, width: 20, expiration: isoDay(-21), openedAt: isoDay(-48), closedAt: isoDay(-21), contracts: 1, isCredit: true, netCreditPerShare: 5.6, netOpen: 560, netClose: 0, realizedPnl: 560, maxRisk: 1440, outcome: "closed_profit", daysHeld: 27, returnOnRisk: 0.389, annualized: 5.26 },
  ],
};

export const exampleStockFile: ClosedStockFile = {
  meta: META,
  closed: [
    { id: "ex-st1", symbol: "NVDA", name: "NVIDIA", side: "long", shares: 100, avgOpen: 219.44, avgClose: 225.16, costBasis: 21944, proceeds: 22516, realizedPnl: 572, outcome: "closed_profit", openedAt: isoDay(-131), closedAt: isoDay(-36), daysHeld: 95, returnPct: 0.026, annualized: 0.1 },
    { id: "ex-st2", symbol: "MU", name: "Micron Technology", side: "long", shares: 10, avgOpen: 1020.76, avgClose: 920.95, costBasis: 10208, proceeds: 9210, realizedPnl: -998, outcome: "closed_loss", openedAt: isoDay(-95), closedAt: isoDay(-57), daysHeld: 38, returnPct: -0.098, annualized: -0.94 },
    { id: "ex-st3", symbol: "AAPL", name: "Apple", side: "long", shares: 50, avgOpen: 304.99, avgClose: 316.22, costBasis: 15250, proceeds: 15811, realizedPnl: 562, outcome: "closed_profit", openedAt: isoDay(-121), closedAt: isoDay(-11), daysHeld: 110, returnPct: 0.037, annualized: 0.12 },
    { id: "ex-st4", symbol: "SOFI", name: "SoFi Technologies", side: "long", shares: 300, avgOpen: 17.74, avgClose: 17.65, costBasis: 5322, proceeds: 5295, realizedPnl: -27, outcome: "closed_loss", openedAt: isoDay(-109), closedAt: isoDay(-5), daysHeld: 104, returnPct: -0.005, annualized: -0.02 },
    { id: "ex-st5", symbol: "CLS", name: "Celestica", side: "long", shares: 60, avgOpen: 354.78, avgClose: 371.15, costBasis: 21287, proceeds: 22269, realizedPnl: 982, outcome: "closed_profit", openedAt: isoDay(-72), closedAt: isoDay(-46), daysHeld: 26, returnPct: 0.046, annualized: 0.65 },
  ],
};

// Portfolio risk — reuses the same "Individual"/"Roth IRA" labels
// as exampleSnapshot's accounts so the demo stays consistent across screens.
// Technology intentionally sits above maxSectorAllocationPct so the sector
// table's "over cap" state has something real to show, not an all-green screen.
export const examplePortfolioRiskFile: PortfolioRiskFile = {
  meta: { generatedAt: NOW_ISO },
  overall: {
    thetaToday: 38.5,
    thetaPct: 0.016,
    thetaStatus: "on_target",
    thetaMinPct: 0.01,
    thetaTargetMaxPct: 0.02,
    thetaMaxPct: 0.03,
    thetaGapToTarget: 0,
    sectorValues: {
      Technology: 21000,
      Financials: 9800,
      "Consumer Discretionary": 8200,
      Healthcare: 6500,
      "Communication Services": 5100,
      Energy: 4200,
      Industrials: 3600,
    },
    maxSectorAllocationPct: 0.3,
    portfolioValue: 58400,
    openPnL: 3200,
    openPnLPct: 0.0548,
    openPnLStatus: "on_target",
    openPnLMinPct: -0.1,
  },
  perAccount: [
    {
      accountId: ACC,
      accountLabel: "Individual",
      thetaToday: 25.0,
      thetaPct: 0.018,
      thetaStatus: "on_target",
      thetaMinPct: 0.01,
      thetaTargetMaxPct: 0.02,
      thetaMaxPct: 0.03,
      thetaGapToTarget: 0,
      portfolioValue: 35500,
    },
    {
      accountId: IRA,
      accountLabel: "Roth IRA",
      thetaToday: 13.5,
      thetaPct: 0.013,
      thetaStatus: "on_target",
      thetaMinPct: 0.01,
      thetaTargetMaxPct: 0.02,
      thetaMaxPct: 0.03,
      thetaGapToTarget: 0,
      portfolioValue: 22900,
    },
    // SnapTrade/E*TRADE accounts — informational only, not part of the theta
    // ceiling's real gating decision (see PortfolioRiskFile's own doc comment).
    {
      accountId: "EX000002",
      accountLabel: "Fidelity Individual",
      thetaToday: 18.2,
      thetaPct: 0.00021,
      thetaStatus: "below_target",
      thetaMinPct: 0.0005,
      thetaTargetMaxPct: 0.001,
      thetaMaxPct: 0.002,
      thetaGapToTarget: 25.5,
      portfolioValue: 87400,
    },
    {
      accountId: "EX000003",
      accountLabel: "E*TRADE Individual",
      thetaToday: 11.4,
      thetaPct: 0.00016,
      thetaStatus: "below_target",
      thetaMinPct: 0.0005,
      thetaTargetMaxPct: 0.001,
      thetaMaxPct: 0.002,
      thetaGapToTarget: 24.2,
      portfolioValue: 71200,
    },
  ],
  blended: {
    portfolioValue: 58400,
    thetaToday: 68.4,
    thetaPct: 0.00117,
    thetaStatus: "on_target",
    thetaMinPct: 0.0007,
    thetaTargetMaxPct: 0.0015,
    thetaMaxPct: 0.002,
    thetaGapToTarget: 0,
    thetaGoal: 100,
    thetaGoalGap: 31.6,
    beta: 0.82,
    betaCoverage: 0.85,
    betaStatus: "on_target",
    betaMinTarget: 0.6,
    betaMaxTarget: 1.05,
    openPnL: 3200,
    openPnLPct: 0.0548,
    openPnLStatus: "on_target",
    openPnLMinPct: -0.1,
    // Blended buckets (every account), tickers from exampleSnapshot's own
    // names. Technology deliberately sits over the cap so the "over" state
    // has something to show; Unclassified is the broad-fund bucket and is
    // never judged against the cap.
    maxSectorAllocationPct: 0.3,
    sectors: [
      { sector: "Technology", value: 21000, pct: 0.3596, over: true, unclassified: false, tickers: [{ symbol: "MU", value: 9500 }, { symbol: "AAPL", value: 6500 }, { symbol: "GLW", value: 5000 }] },
      { sector: "Unclassified", value: 12400, pct: 0.2123, over: false, unclassified: true, tickers: [{ symbol: "VTI", value: 8400 }, { symbol: "SCHD", value: 4000 }] },
      { sector: "Financials", value: 9800, pct: 0.1678, over: false, unclassified: false, tickers: [{ symbol: "SOFI", value: 9800 }] },
      { sector: "Communication Services", value: 5100, pct: 0.0873, over: false, unclassified: false, tickers: [{ symbol: "GOOGL", value: 5100 }] },
      { sector: "Tech / Data", value: 4200, pct: 0.0719, over: false, unclassified: false, tickers: [{ symbol: "PLTR", value: 4200 }] },
      { sector: "Crypto Mining", value: 3600, pct: 0.0616, over: false, unclassified: false, tickers: [{ symbol: "IREN", value: 3600 }] },
    ],
  },
};

// Monthly premium-income goal (data/monthly-goal.json) — mid-month,
// partway to target, so the progress bar/pacing numbers all have something real
// to show rather than an all-zero first-of-the-month state.
export const exampleMonthlyGoalFile: MonthlyGoalFile = {
  meta: { generatedAt: NOW_ISO },
  realizedThisMonth: 890,
  targetPercent: 3,
  floorPercent: 2,
  asOfDate: isoDay(0),
  daysInMonth: 30,
  portfolioValueBaseline: 657160, // matches the combined account's own totalValue above
  // Invented to sit BELOW the baseline, so the demo shows the ordinary
  // "base looks current" state rather than the stale-base warning.
  // A short run of invented months so the history strip has a mix of met
  // and missed to render, rather than a single in-progress chip.
  history: [
    { yearMonth: "2026-06", targetPercent: 3, capitalBase: 600000, goal: 18000, realized: 19420, met: true, inProgress: false },
    { yearMonth: "2026-07", targetPercent: 3, capitalBase: 620000, goal: 18600, realized: 14880, met: false, inProgress: false },
    { yearMonth: "2026-08", targetPercent: 3, capitalBase: 640000, goal: 19200, realized: 21340, met: true, inProgress: false },
    { yearMonth: "2026-09", targetPercent: 3, capitalBase: 657160, goal: 19715, realized: 890, met: false, inProgress: true },
  ],
};

// Active tracker alerts (data/alerts.json) — one of each action type so the
// "Needs attention" panel and its badges all have something to show.
// Each alert is on a real open position in exampleSnapshot (same strike, expiry,
// entry and mark), so the Needs Attention panel and the positions table agree.
// Roll targets are Black-Scholes prices off that position's own IV.
const occ = (root: string, days: number, pc: "P" | "C", strike: number) =>
  root.padEnd(6) + isoDay(days).replace(/-/g, "").slice(2) + pc + String(Math.round(strike * 1000)).padStart(8, "0");

export const exampleAlertsFile: AlertsFile = {
  meta: { generatedAt: NOW_ISO },
  alerts: [
    {
      ticker: "IREN",
      putCall: "PUT",
      contractSymbol: occ("IREN", 13, "P", 42),
      strike: 42,
      expirationDate: isoDay(13),
      dte: 13,
      entryCredit: 158,
      currentValue: 23,
      profitLoss: 135,
      profitPct: 0.854,
      underlyingPrice: 46.68,
      action: "close",
      rationale: "85.4% of max profit captured — safe to close now rather than risk the last two weeks for a small remainder.",
      rollToSymbol: null,
      rollToStrike: null,
      rollToExpirationDate: null,
      rollToDte: null,
      rollToDelta: null,
      rollToNetCredit: null,
      rollUpConviction: 0,
      accountLabel: "Brokerage",
      evaluatedAt: NOW_ISO,
    },
    {
      ticker: "MU",
      putCall: "PUT",
      contractSymbol: occ("MU", 27, "P", 1050),
      strike: 1050,
      expirationDate: isoDay(27),
      dte: 27,
      entryCredit: 2785,
      currentValue: 4392,
      profitLoss: -1607,
      profitPct: -0.577,
      underlyingPrice: 1015.8,
      action: "roll",
      rationale: "ITM with delta at -0.56 — roll down and out to a later expiration for a net credit rather than take assignment at $1,050.",
      rollToSymbol: occ("MU", 55, "P", 1000),
      rollToStrike: 1000,
      rollToExpirationDate: isoDay(55),
      rollToDte: 55,
      rollToDelta: 0.42,
      rollToNetCredit: 41.82,
      rollUpConviction: 0,
      accountLabel: "Roth IRA",
      evaluatedAt: NOW_ISO,
    },
    {
      ticker: "COHR",
      putCall: "PUT",
      contractSymbol: occ("COHR", 21, "P", 310),
      strike: 310,
      expirationDate: isoDay(21),
      dte: 21,
      entryCredit: 1007,
      currentValue: 1985,
      profitLoss: -978,
      profitPct: -0.971,
      underlyingPrice: 317.36,
      action: "earnings",
      rationale: "earnings Thu Oct 22 after the close, before this put expires " +
        isoDay(21).slice(5) +
        " — an overnight gap could move through the $310.00 strike; last session before the report is Thu Oct 22; currently DOWN $978.00",
      rollToSymbol: null,
      rollToStrike: null,
      rollToExpirationDate: null,
      rollToDte: null,
      rollToDelta: null,
      rollToNetCredit: null,
      rollUpConviction: 0,
      accountLabel: "Rollover IRA",
      evaluatedAt: NOW_ISO,
    },
    {
      ticker: "SOFI",
      putCall: "PUT",
      contractSymbol: occ("SOFI", 20, "P", 15.5),
      strike: 15.5,
      expirationDate: isoDay(20),
      dte: 20,
      entryCredit: 66,
      currentValue: 13,
      profitLoss: 53,
      profitPct: 0.803,
      underlyingPrice: 16.96,
      action: "roll_up",
      rationale:
        "3/3 conviction to roll up — stock up 1.4% today (VIX 14.8, calm): 80% profit captured, delta at -0.12, target $16.00 exp " +
        isoDay(35) +
        " (35 DTE, Δ0.33) nets $0.61/sh more credit for $50 more collateral tied up",
      rollToSymbol: occ("SOFI", 35, "P", 16),
      rollToStrike: 16,
      rollToExpirationDate: isoDay(35),
      rollToDte: 35,
      rollToDelta: 0.33,
      rollToNetCredit: 0.61,
      rollUpConviction: 3,
      accountLabel: "HSA, Roth IRA",
      evaluatedAt: NOW_ISO,
    },
  ],
};

const CANDIDATE_META = {
  generatedAt: NOW_ISO,
  pricesAsOf: `${isoDay(0)} close`,
  dteBasis: `as of ${isoDay(0)}`,
  universe: "example watchlist",
};

// Screened CSP candidates (data/csp-candidates.json). No wash-sale warning here:
// the example history has no closed PUT loss, and a candidate only matches one
// (the closed-trade demo is exampleCoveredFile's ex-cc3/ex-cc5 call pair).
// exampleCspPicksFile -- demo-mode engine picks for the Theta turnover
// panel: same tickers as exampleWatchlistBoard so the VRP/tier reads line
// up, one short-dated CSP_AGGRESSIVE row so that band is visibly present.
export const exampleCspPicksFile: CspPicksFile = {
  meta: { generatedAt: "2026-09-12T14:30:00Z", suggestedAt: "2026-09-12 08:30:00" },
  picks: [
    { ticker: "NVDA", strategy: "CSP", contractSymbol: "NVDA  261016P00200000", strike: 200, expiration: isoDay(28), dte: 28, delta: 0.24, premium: 4.1, annualizedRorPct: 27, rank: 1, rationale: "VRP rich; positive net gamma; put wall 200", thetaPerDay: 14.2, iv: 0.63, atmIV: 0.61, vrp: "rich", vrpRatio: 1.42, vrp20: "rich", vrpRatio20: 1.36, ivRank: 81, tier: "S" },
    { ticker: "AMD", strategy: "CSP", contractSymbol: "AMD   261016P00175000", strike: 175, expiration: isoDay(28), dte: 28, delta: 0.22, premium: 3.6, annualizedRorPct: 27, rank: 2, rationale: "VRP rich; above 20-day SMA", thetaPerDay: 12.1, iv: 0.55, atmIV: 0.524, vrp: "rich", vrpRatio: 1.31, vrp20: "rich", vrpRatio20: 1.25, ivRank: 58, tier: "S" },
    { ticker: "COHR", strategy: "CSP_AGGRESSIVE", contractSymbol: "COHR  260925P00285000", strike: 285, expiration: isoDay(7), dte: 7, delta: 0.26, premium: 3.9, annualizedRorPct: 71, rank: 1, rationale: "short-dated; clears the aggressive ARR floor", thetaPerDay: 38.4, iv: 0.7, atmIV: 0.665, vrp: "fair", vrpRatio: 1.08, vrp20: "rich", vrpRatio20: 1.21, ivRank: null, tier: "A" },
    { ticker: "GLW", strategy: "CSP", contractSymbol: "GLW   261016P00140000", strike: 140, expiration: isoDay(28), dte: 28, delta: 0.21, premium: 2.2, annualizedRorPct: 20, rank: 3, rationale: "VRP fair; RSI 48", thetaPerDay: 7.6, iv: 0.39, atmIV: 0.372, vrp: "fair", vrpRatio: 1.04, vrp20: "rich", vrpRatio20: 1.2, ivRank: 34, tier: "A" },
    { ticker: "MU", strategy: "CSP_SAFE", contractSymbol: "MU    261016P00800000", strike: 800, expiration: isoDay(28), dte: 28, delta: 0.14, premium: 9.8, annualizedRorPct: 16, rank: 1, rationale: "20-delta safe band", thetaPerDay: 31.0, iv: 0.6, atmIV: 0.582, vrp: "fair", vrpRatio: 0.97, vrp20: "fair", vrpRatio20: 1.12, ivRank: 47, tier: "A" },
    { ticker: "SOFI", strategy: "CSP", contractSymbol: "SOFI  261016P00016000", strike: 16, expiration: isoDay(28), dte: 28, delta: 0.25, premium: 0.42, annualizedRorPct: 34, rank: 4, rationale: "VRP thin; RSI 30 oversold", thetaPerDay: 1.5, iv: 0.57, atmIV: 0.55, vrp: "thin", vrpRatio: 0.82, vrp20: "thin", vrpRatio20: 0.77, ivRank: 22, tier: "B" },
  ],
};

export const exampleCspCandidatesFile: CSPCandidatesFile = {
  meta: CANDIDATE_META,
  candidates: [
    {
      id: "cand-csp-1",
      symbol: "MU",
      name: "Micron Technology",
      sector: "Technology",
      underlyingPrice: 98.4,
      strike: 90,
      expiration: isoDay(30),
      dte: 30,
      bid: 1.55,
      ask: 1.65,
      mark: 1.6,
      delta: 0.22,
      theta: -0.04,
      iv: 0.42,
      openInterest: 3200,
      volume: 410,
      chanceOfProfitShort: 0.78,
      fundamentals: { largeCap: true, sp500: true, profitable: true },
      ivRank: 58,
      technical: { aboveSma50: true, rsi: 48, strikeBelowSupport: true },
      flags: { earningsBeforeExp: false, exDivBeforeExp: false },
      washSaleWarning: null,
      source: "discovered",
    },
    {
      id: "cand-csp-2",
      symbol: "AAPL",
      name: "Apple",
      sector: "Technology",
      underlyingPrice: 228.5,
      strike: 210,
      expiration: isoDay(35),
      dte: 35,
      bid: 2.1,
      ask: 2.25,
      mark: 2.18,
      delta: 0.19,
      theta: -0.05,
      iv: 0.27,
      openInterest: 8800,
      volume: 1200,
      chanceOfProfitShort: 0.81,
      fundamentals: { largeCap: true, sp500: true, profitable: true },
      ivRank: 41,
      technical: { aboveSma50: true, rsi: 55, strikeBelowSupport: true },
      flags: { earningsBeforeExp: false, exDivBeforeExp: true },
      washSaleWarning: null,
      source: "discovered",
    },
    {
      id: "cand-csp-3",
      symbol: "CLS",
      name: "Celestica",
      sector: "Technology",
      underlyingPrice: 118.2,
      strike: 110,
      expiration: isoDay(32),
      dte: 32,
      bid: 2.8,
      ask: 3.05,
      mark: 2.92,
      delta: 0.23,
      theta: -0.06,
      iv: 0.48,
      openInterest: 1800,
      volume: 260,
      chanceOfProfitShort: 0.77,
      fundamentals: { largeCap: false, sp500: false, profitable: true },
      ivRank: 66,
      technical: { aboveSma50: true, rsi: 50, strikeBelowSupport: true },
      flags: { earningsBeforeExp: false, exDivBeforeExp: false },
      washSaleWarning: null,
      source: "discovered",
    },
  ],
};

// Screened LEAPS/CC/LONG_PUT/BEAR_MKT_PUT candidates (data/single-leg-candidates.json).
export const exampleSingleLegCandidatesFile: SingleLegCandidatesFile = {
  meta: CANDIDATE_META,
  candidates: [
    {
      id: "cand-cc-1",
      strategy: "CC",
      putCall: "CALL",
      symbol: "NVDA",
      name: "NVIDIA",
      sector: "Technology",
      underlyingPrice: 142.3,
      strike: 150,
      expiration: isoDay(24),
      dte: 24,
      bid: 2.1,
      ask: 2.3,
      mark: 2.2,
      delta: 0.28,
      theta: -0.05,
      iv: 0.44,
      openInterest: 9200,
      volume: 1500,
      rorPercent: 1.55,
      annualizedRorPercent: 23.6,
      fundamentals: { largeCap: true, sp500: true, profitable: true },
      ivRank: 52,
      technical: { aboveSma50: true, rsi: 58, strikeBelowSupport: null },
      flags: { earningsBeforeExp: false, exDivBeforeExp: false },
      washSaleWarning: null,
      source: "holding",
    },
    {
      id: "cand-leap-1",
      strategy: "LEAPS",
      putCall: "CALL",
      symbol: "MU",
      name: "Micron Technology",
      sector: "Technology",
      underlyingPrice: 98.4,
      strike: 85,
      expiration: isoDay(310),
      dte: 310,
      bid: 22.5,
      ask: 23.8,
      mark: 23.15,
      delta: 0.68,
      theta: -0.03,
      iv: 0.39,
      openInterest: 640,
      volume: 85,
      rorPercent: null,
      annualizedRorPercent: null,
      fundamentals: { largeCap: true, sp500: true, profitable: true },
      ivRank: 47,
      technical: { aboveSma50: true, rsi: 53, strikeBelowSupport: null },
      flags: { earningsBeforeExp: true, exDivBeforeExp: false },
      washSaleWarning: null,
      source: "discovered",
    },
  ],
};

// Screened credit/debit spread + PMCC candidates (data/spread-candidates.json).
export const exampleSpreadCandidatesFile: SpreadCandidatesFile = {
  meta: CANDIDATE_META,
  candidates: [
    {
      id: "cand-sp-1",
      strategy: "BULL_PUT",
      symbol: "SPY",
      name: "SPDR S&P 500 ETF",
      sector: "Index",
      underlyingPrice: 645.2,
      expiration: isoDay(21),
      dte: 21,
      longExpiration: null,
      longDte: null,
      putShortStrike: 625,
      putLongStrike: 615,
      callShortStrike: null,
      callLongStrike: null,
      netPremium: 2.15,
      isCredit: true,
      width: 10,
      maxProfit: 215,
      maxLoss: 785,
      rorPercent: 27.4,
      breakeven: 622.85,
      washSaleWarning: null,
      source: "discovered",
    },
    {
      id: "cand-sp-2",
      strategy: "IRON_CONDOR",
      symbol: "QQQ",
      name: "Invesco QQQ Trust",
      sector: "Index",
      underlyingPrice: 562.1,
      expiration: isoDay(18),
      dte: 18,
      longExpiration: null,
      longDte: null,
      putShortStrike: 540,
      putLongStrike: 530,
      callShortStrike: 585,
      callLongStrike: 595,
      netPremium: 2.6,
      isCredit: true,
      width: 10,
      maxProfit: 260,
      maxLoss: 740,
      rorPercent: 35.1,
      breakeven: 537.4,
      washSaleWarning: null,
      source: "discovered",
    },
  ],
};

// Suggestion-vs-actual scorecard (data/suggestion-performance.json) — spans two
// strategies and a spread of deltas so the strategy -> delta-bucket drill-down
// has more than one bucket to show.
export const exampleSuggestionPerformanceFile: SuggestionPerformanceFile = {
  meta: { generatedAt: NOW_ISO, totalSuggestions: 62 },
  matched: [
    {
      ticker: "IREN",
      strategy: "CSP",
      contractSymbol: "IREN  260815P00036000",
      strike: 36,
      delta: -0.24,
      dte: 37,
      rorPercent: 3.0,
      annualizedRorPercent: 29.6,
      rank: 2,
      timesSuggested: 6,
      firstSuggestedAt: isoDay(-52),
      openDate: isoDay(-45),
      closeDate: isoDay(-15),
      realizedPnl: 294,
      closeReason: "CLOSED_PROFIT",
    },
    {
      ticker: "GLW",
      strategy: "CSP",
      contractSymbol: "GLW   260824P00145000",
      strike: 145,
      delta: -0.28,
      dte: 34,
      rorPercent: 1.4,
      annualizedRorPercent: 15.2,
      rank: 4,
      timesSuggested: 5,
      firstSuggestedAt: isoDay(-44),
      openDate: isoDay(-40),
      closeDate: isoDay(-6),
      realizedPnl: 406,
      closeReason: "EXPIRED",
    },
    {
      ticker: "CLS",
      strategy: "CSP",
      contractSymbol: "CLS   260828P00340000",
      strike: 340,
      delta: -0.31,
      dte: 31,
      rorPercent: 2.0,
      annualizedRorPercent: 23.2,
      rank: 1,
      timesSuggested: 8,
      firstSuggestedAt: isoDay(-125),
      openDate: isoDay(-120),
      closeDate: isoDay(-96),
      realizedPnl: 529,
      closeReason: "CLOSED_PROFIT",
    },
    {
      ticker: "AAPL",
      strategy: "CC",
      contractSymbol: "AAPL  260821C00340000",
      strike: 340,
      delta: 0.32,
      dte: 31,
      rorPercent: 0.7,
      annualizedRorPercent: 8.0,
      rank: 3,
      timesSuggested: 4,
      firstSuggestedAt: isoDay(-45),
      openDate: isoDay(-42),
      closeDate: isoDay(-11),
      realizedPnl: 458,
      closeReason: "EXPIRED",
    },
  ],
};

// Phase 1 of the paper-bot feedback-loop plan (data/strategy-performance.json)
// — the same 4 real trades as exampleSuggestionPerformanceFile above (kept
// consistent across both example files) plus a much bigger paper-trade
// sample, matching the real shape this is meant to show: a small real
// sample next to a far larger simulated one, spanning both bots' delta
// bands (CSP 0.20-0.35, CSP_SAFE 0.10-0.20) with a mix of wins and losses.
export const exampleStrategyPerformanceFile: StrategyPerformanceFile = {
  meta: { generatedAt: NOW_ISO },
  rows: [
    { origin: "real", ticker: "IREN", strategy: "CSP", contractSymbol: "IREN  260815P00036000", delta: -0.24, dte: 37, rorPercent: 3.0, annualizedRorPercent: 29.6, realizedPnl: 294, win: true, openDate: isoDay(-45), closeDate: isoDay(-15) },
    { origin: "real", ticker: "GLW", strategy: "CSP", contractSymbol: "GLW   260824P00145000", delta: -0.28, dte: 34, rorPercent: 1.4, annualizedRorPercent: 15.2, realizedPnl: 406, win: true, openDate: isoDay(-40), closeDate: isoDay(-6) },
    { origin: "real", ticker: "CLS", strategy: "CSP", contractSymbol: "CLS   260828P00340000", delta: -0.31, dte: 31, rorPercent: 2.0, annualizedRorPercent: 23.2, realizedPnl: 529, win: true, openDate: isoDay(-120), closeDate: isoDay(-96) },
    { origin: "real", ticker: "AAPL", strategy: "CC", contractSymbol: "AAPL  260821C00340000", delta: 0.32, dte: 31, rorPercent: 0.7, annualizedRorPercent: 8.0, realizedPnl: 458, win: true, openDate: isoDay(-42), closeDate: isoDay(-11) },
    { origin: "paper", ticker: "LRCX", strategy: "CSP", contractSymbol: "LRCX  260918P00275000", delta: -0.33, dte: 23, rorPercent: 3.3, annualizedRorPercent: 52.4, realizedPnl: 908, win: true, openDate: isoDay(-30), closeDate: isoDay(-7) },
    { origin: "paper", ticker: "DELL", strategy: "CSP", contractSymbol: "DELL  260925P00400000", delta: -0.35, dte: 24, rorPercent: 5.3, annualizedRorPercent: 80.9, realizedPnl: 2128, win: true, openDate: isoDay(-31), closeDate: isoDay(-7) },
    { origin: "paper", ticker: "SOFI", strategy: "CSP", contractSymbol: "SOFI  260918P00017000", delta: -0.33, dte: 23, rorPercent: 2.7, annualizedRorPercent: 44.2, realizedPnl: 46, win: true, openDate: isoDay(-30), closeDate: isoDay(-7) },
    { origin: "paper", ticker: "SNDK", strategy: "CSP", contractSymbol: "SNDK  260918P01500000", delta: -0.35, dte: 23, rorPercent: 4.6, annualizedRorPercent: 73.5, realizedPnl: -3200, win: false, openDate: isoDay(-30), closeDate: isoDay(-4) },
    { origin: "paper", ticker: "CRDO", strategy: "CSP", contractSymbol: "CRDO  260918P00165000", delta: -0.30, dte: 23, rorPercent: 4.1, annualizedRorPercent: 65.9, realizedPnl: 685, win: true, openDate: isoDay(-30), closeDate: isoDay(-7) },
    { origin: "paper", ticker: "HPE", strategy: "CSP", contractSymbol: "HPE   260925P00047000", delta: -0.31, dte: 24, rorPercent: 4.3, annualizedRorPercent: 68.3, realizedPnl: 211, win: true, openDate: isoDay(-31), closeDate: isoDay(-7) },
    { origin: "paper", ticker: "BE", strategy: "CSP_SAFE", contractSymbol: "BE    260925P00195000", delta: -0.15, dte: 24, rorPercent: 2.2, annualizedRorPercent: 33.4, realizedPnl: 195, win: true, openDate: isoDay(-31), closeDate: isoDay(-7) },
    { origin: "paper", ticker: "SKHY", strategy: "CSP_SAFE", contractSymbol: "SKHY  260918P00150000", delta: -0.14, dte: 23, rorPercent: 1.8, annualizedRorPercent: 28.6, realizedPnl: -545, win: false, openDate: isoDay(-30), closeDate: isoDay(-3) },
    { origin: "paper", ticker: "COHR", strategy: "CSP_SAFE", contractSymbol: "COHR  261002P00250000", delta: -0.12, dte: 31, rorPercent: 1.4, annualizedRorPercent: 16.5, realizedPnl: 1130, win: true, openDate: isoDay(-37), closeDate: isoDay(-6) },
  ],
};

// Pre-OTU portfolio counterfactual vs. S&P 500 vs. actual (data/benchmark.json).
// All three are a deterministic sine-based walk (not Math.random) so a
// rebuild doesn't reshuffle the demo chart between deploys — same "invented
// but internally consistent" spirit as the rest of this file. Mirrors the
// real backend's own guarantees: actual's first point exactly equals
// frozen's first point (both are the same cutoff-day snapshot by
// construction), and actual's last point exactly equals actualToday
// (today's exact value, not an approximation). actual noticeably beats
// frozen's own ending value, matching the real account's own story (options
// income outperforming a same-holdings buy-and-hold baseline).
const BENCHMARK_DAYS = 60;
function benchmarkWalk(startValue: number, dailyDriftPct: number, noiseAmplitude: number, seedOffset: number): number[] {
  const values: number[] = [];
  let value = startValue;
  for (let day = -BENCHMARK_DAYS; day <= 0; day++) {
    const noise = Math.sin((day + seedOffset) * 0.7) * noiseAmplitude;
    value = value * (1 + dailyDriftPct) + noise;
    values.push(Math.round(value * 100) / 100);
  }
  return values;
}

const frozenWalk = benchmarkWalk(60200, 0.0006, 120, 3);
const spyWalk = benchmarkWalk(745, 0.0007, 1.8, 11);
const qqqWalk = benchmarkWalk(510, 0.0009, 2.4, 7); // Nasdaq-100, drifts up a bit faster/choppier than SPY
const actualWalk = benchmarkWalk(60200, 0.0016, 140, 19);
const ACTUAL_TODAY = 68420.5;
actualWalk[0] = frozenWalk[0];
actualWalk[actualWalk.length - 1] = ACTUAL_TODAY;
const benchmarkDates = Array.from({ length: BENCHMARK_DAYS + 1 }, (_, i) => isoDay(i - BENCHMARK_DAYS));

// A synthetic $5,000 deposit partway through the window (a permanent step
// up in the raw walk, same as a real deposit would be) -- demonstrates
// actualDailyReturns correctly excluding it from the return series, rather
// than a naive start/end comparison misreading it as a trading gain. Only
// this one day carries a non-zero externalFlow.
const DEPOSIT_DAY_INDEX = 30;
const DEPOSIT_AMOUNT = 5000;
for (let i = DEPOSIT_DAY_INDEX; i < actualWalk.length; i++) {
  actualWalk[i] = Math.round((actualWalk[i] + DEPOSIT_AMOUNT) * 100) / 100;
}
const exampleActualDailyReturns = benchmarkDates.map((date, i) => {
  if (i === 0) return { date, return: 0, externalFlow: 0 };
  const flow = i === DEPOSIT_DAY_INDEX ? DEPOSIT_AMOUNT : 0;
  const prev = actualWalk[i - 1];
  return { date, return: prev !== 0 ? (actualWalk[i] - flow - prev) / prev : 0, externalFlow: flow };
});

export const exampleBenchmarkFile: BenchmarkFile = {
  meta: {
    generatedAt: NOW_ISO,
    cutoffDate: benchmarkDates[0],
    frozenHoldings: { AAPL: 40, SOFI: 300, GLW: 150, IREN: 200, MU: 50, SWVXX: 8000 },
    frozenCash: 2500,
    rolloverBackfillValue: 0,
    note: "Pre-OTU holds the cutoff-date basket static — no reinvestment of dividends/interest — so it's a conservative lower bound on a true buy-and-hold. Actual reconstructs real, changing holdings + cash day by day since the cutoff — it captures real cash flows from options trading, but not the unrealized value of any option position that was still open on a given past date, so treat it as a close approximation everywhere except its very last point, which is today's exact, options-inclusive account value.",
  },
  frozen: benchmarkDates.map((label, i) => ({ label, value: frozenWalk[i] })),
  spy: benchmarkDates.map((label, i) => ({ label, value: spyWalk[i] })),
  qqq: benchmarkDates.map((label, i) => ({ label, value: qqqWalk[i] })),
  actual: benchmarkDates.map((label, i) => ({ label, value: actualWalk[i] })),
  actualToday: ACTUAL_TODAY,
  actualDailyReturns: exampleActualDailyReturns,
};

// ---------------------------------------------------------------------------
// Chart a Ticker (SecurityChart.tsx) demo data. Served by app/api/chart's
// example-mode branch so a public demo never reaches the daemon or Yahoo.
// Indicators come from lib/chart-indicators.ts's buildChartData -- the same
// math the Yahoo fallback uses live -- so the fake series is internally
// consistent (a real Bollinger band computed from the fake closes).
const CHART_DAYS = 504; // ~2 trading years, matching a real chartapi response

function chartTradingDates(days: number): string[] {
  const dates: string[] = [];
  let offset = 0;
  while (dates.length < days) {
    offset -= 1;
    const d = new Date(Date.now() + offset * DAY_MS);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) dates.push(d.toISOString().slice(0, 10));
  }
  return dates.reverse();
}

function chartWalk(startValue: number, seedOffset: number, days: number): number[] {
  const values: number[] = [];
  let value = startValue;
  const amplitude = startValue * 0.012;
  for (let day = 0; day < days; day++) {
    const noise = Math.sin((day + seedOffset) * 0.35) * amplitude + Math.sin((day + seedOffset) * 1.3) * amplitude * 0.4;
    value = Math.max(startValue * 0.2, value * 1.0006 + noise);
    values.push(Math.round(value * 100) / 100);
  }
  return values;
}

// exampleChartData builds a fake-but-internally-consistent chart for
// whatever ticker was searched, seeded off the symbol's own characters so
// different tickers look distinct from each other rather than an identical
// line just relabeled.
export function exampleChartData(symbol: string): ChartData {
  const dates = chartTradingDates(CHART_DAYS);
  const seed = symbol.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const startValue = 40 + (seed % 200);
  let close = chartWalk(startValue, seed, CHART_DAYS);
  // Where real closes are on file, the recent stretch of the chart IS the real
  // tape, and the older synthetic part is scaled to run into it. The chart then
  // ends at the same price the rest of the demo quotes.
  const real = EXAMPLE_CLOSES[symbol];
  if (real?.length) {
    const tail = real.slice(-Math.min(real.length, CHART_DAYS - 1));
    const head = close.slice(0, CHART_DAYS - tail.length);
    const k = tail[0] / head[head.length - 1];
    close = [...head.map((v) => Math.round(v * k * 100) / 100), ...tail];
  }
  const open = close.map((c, i) => (i === 0 ? c : Math.round(close[i - 1] * (1 + Math.sin(i * 0.5) * 0.004) * 100) / 100));
  const high = close.map((c, i) => Math.round(Math.max(c, open[i]) * (1 + Math.abs(Math.sin(i * 0.9)) * 0.006) * 100) / 100);
  const low = close.map((c, i) => Math.round(Math.min(c, open[i]) * (1 - Math.abs(Math.cos(i * 0.9)) * 0.006) * 100) / 100);
  const spot = close[close.length - 1];
  return buildChartData(symbol, { dates, open, high, low, close }, {
    companyName: `${symbol} Corp (example)`,
    spotPrice: spot,
    callWall: Math.round((spot * 1.05) / 5) * 5,
    putWall: Math.round((spot * 0.95) / 5) * 5,
    gammaFlip: Math.round(spot * 1.01 * 100) / 100,
    asOf: NOW_ISO,
  });
}

// exampleWatchlistBoard is the Watchlist Board tab's demo-mode data --
// internal/watchlistapi's localhost API can't be reached from a public
// demo deployment (same reason exampleChartData exists for the Chart
// tab), so this stands in with a small fixed, internally-consistent
// roster: mostly sheet-sourced, one manual addition (to demo the "M"
// badge, with null call/put walls since a real manual add has no GEX
// snapshot yet either), and a mix of "building" vs. real IV Rank samples.
// VRP mirrors that: PANW's manual add has no IV sample yet, so it reads
// n/a even though its realized vol (from price history) is computable.
export function exampleWatchlistBoard(): WatchlistRow[] {
  return [
    { ticker: "AMD", company: "Advanced Micro Devices Inc", sector: "Semiconductors", category: "wheel", source: "sheet", dayChangePct: 0.0142, currentPrice: 187.42, bollingerUpper: 196.5, bollingerMid: 182.3, bollingerLower: 168.1, rsi14: 61.4, ivRank: 58, ivRankSamples: 142, vrp: "rich", vrpRatio: 1.31, tier: "S", atmIV: 0.524, ivAsOf: "2026-09-11", realizedVolBlend: 0.40, realizedVol20: 0.42, vrp20: "rich", vrpRatio20: 1.25, macdLine: 2.1, macdSignal: 1.6, macdHistogram: 0.5, callWall: 195.0, putWall: 175.0, beta: 1.92, ytdPct: 0.842, listedThisYear: false },
    { ticker: "NVDA", company: "NVIDIA Corp", sector: "AI / Semiconductors", category: "wheel", source: "sheet", dayChangePct: 0.0268, currentPrice: 219.74, bollingerUpper: 236.9, bollingerMid: 214.2, bollingerLower: 191.5, rsi14: 72.8, ivRank: 81, ivRankSamples: 210, vrp: "rich", vrpRatio: 1.42, tier: "S", atmIV: 0.61, ivAsOf: "2026-09-11", realizedVolBlend: 0.43, realizedVol20: 0.45, vrp20: "rich", vrpRatio20: 1.36, macdLine: 3.4, macdSignal: 2.2, macdHistogram: 1.2, callWall: 230.0, putWall: 200.0, beta: 1.78, ytdPct: 0.176, listedThisYear: false },
    { ticker: "GLW", company: "Corning Inc", sector: "Materials - Glass & Fiberoptics", category: "wheel", source: "sheet", dayChangePct: -0.0091, currentPrice: 154.3, bollingerUpper: 162.4, bollingerMid: 148.1, bollingerLower: 133.8, rsi14: 48.2, ivRank: 34, ivRankSamples: 96, vrp: "fair", vrpRatio: 1.04, tier: "A", atmIV: 0.372, ivAsOf: "2026-09-11", realizedVolBlend: 0.358, realizedVol20: 0.31, vrp20: "rich", vrpRatio20: 1.2, macdLine: 0.8, macdSignal: 1.1, macdHistogram: -0.3, callWall: 160.0, putWall: 145.0, beta: 1.08, ytdPct: 0.512, listedThisYear: false },
    { ticker: "SOFI", company: "SoFi Technologies Inc", sector: "Financials", category: "wheel", source: "sheet", dayChangePct: -0.0233, currentPrice: 17.66, bollingerUpper: 19.8, bollingerMid: 17.9, bollingerLower: 16.0, rsi14: 29.6, ivRank: 22, ivRankSamples: 88, vrp: "thin", vrpRatio: 0.82, tier: "B", atmIV: 0.55, ivAsOf: "2026-09-11", realizedVolBlend: 0.671, realizedVol20: 0.71, vrp20: "thin", vrpRatio20: 0.77, macdLine: -0.15, macdSignal: -0.05, macdHistogram: -0.1, callWall: 19.0, putWall: 16.0, beta: 1.71, ytdPct: -0.214, listedThisYear: false },
    { ticker: "MU", company: "Micron Technology Inc", sector: "Semiconductors", category: "wheel", source: "sheet", dayChangePct: 0.0317, currentPrice: 940.76, bollingerUpper: 1010.0, bollingerMid: 880.0, bollingerLower: 750.0, rsi14: 66.1, ivRank: 47, ivRankSamples: 175, vrp: "fair", vrpRatio: 0.97, tier: "A", atmIV: 0.582, ivAsOf: "2026-09-11", realizedVolBlend: 0.60, realizedVol20: 0.52, vrp20: "fair", vrpRatio20: 1.12, macdLine: 12.4, macdSignal: 9.8, macdHistogram: 2.6, callWall: 980.0, putWall: 900.0, beta: 1.64, ytdPct: 1.95, listedThisYear: false },
    { ticker: "BRK.B", company: "Berkshire Hathaway Inc Class B", sector: "Conglomerate", category: "safe_haven", source: "sheet", dayChangePct: -0.0018, currentPrice: 502.96, bollingerUpper: 512.0, bollingerMid: 499.0, bollingerLower: 486.0, rsi14: 52.9, ivRank: 12, ivRankSamples: 130, vrp: "rich", vrpRatio: 1.25, tier: "S", atmIV: 0.20, ivAsOf: "2026-09-11", realizedVolBlend: 0.16, realizedVol20: 0.15, vrp20: "rich", vrpRatio20: 1.33, macdLine: 0.9, macdSignal: 1.0, macdHistogram: -0.1, callWall: 510.0, putWall: 495.0, beta: 0.56, ytdPct: 0.061, listedThisYear: false },
    { ticker: "COHR", company: "Coherent Corp", sector: "Photonics - Semiconductor", category: "wheel", source: "sheet", dayChangePct: 0.0124, currentPrice: 306.43, bollingerUpper: 330.0, bollingerMid: 295.0, bollingerLower: 260.0, rsi14: 55.7, ivRank: null, ivRankSamples: 9, vrp: "fair", vrpRatio: 1.08, tier: "A", atmIV: 0.665, ivAsOf: "2026-09-11", realizedVolBlend: 0.616, realizedVol20: 0.55, vrp20: "rich", vrpRatio20: 1.21, macdLine: 4.2, macdSignal: 3.1, macdHistogram: 1.1, callWall: 320.0, putWall: 290.0, beta: 1.88, ytdPct: 0.338, listedThisYear: false },
    { ticker: "PANW", company: "Palo Alto Networks Inc", sector: "Cybersecurity", category: "wheel", source: "manual", dayChangePct: -0.0146, currentPrice: 333.26, bollingerUpper: 355.0, bollingerMid: 320.0, bollingerLower: 285.0, rsi14: 44.1, ivRank: null, ivRankSamples: 3, vrp: "n/a", vrpRatio: null, tier: "", atmIV: null, ivAsOf: "", realizedVolBlend: 0.412, realizedVol20: 0.36, vrp20: "n/a", vrpRatio20: null, macdLine: -1.2, macdSignal: -0.6, macdHistogram: -0.6, callWall: null, putWall: null, beta: null, ytdPct: -0.047, listedThisYear: false },
  ];
}

// exampleBotTrade fills in every field a real BotTrade row needs, with
// sensible always-off defaults for the ones the account holder explicitly
// asked NOT to expose in demo mode: status is always "pending_approval"
// (no approve/reject judgment shown) -- see the three exampleXBot
// functions below for why. decidedAt/outcome/grade/annotationTags/
// annotationNote/similarTrades are all omitted for the same reason --
// none of it is real judgment or real outcome data to reveal.
function exampleBotTrade(base: {
  id: number;
  ticker: string;
  strategy: string;
  strike: number;
  expiration: string;
  dteAtPost: number;
  delta: number;
  ivPercent: number;
  premium: number;
  rorPct: number;
  annualizedRorPct: number;
  score: number;
  rationale: string;
  stockPriceAtPost: number;
  postedAt: string;
}): BotTrade {
  const occExp = base.expiration.replace(/-/g, "").slice(2); // "2026-10-02" -> "261002"
  const strikeStr = String(Math.round(base.strike * 1000)).padStart(8, "0");
  return {
    id: base.id,
    ticker: base.ticker,
    strategy: base.strategy,
    // Every wheel-bot strategy here (CSP/CSP_SAFE/CSP_AGGRESSIVE) is a
    // short put, so the OCC symbol's put/call letter is always "P".
    contractSymbol: `${base.ticker.padEnd(6)}${occExp}P${strikeStr}`,
    strike: base.strike,
    expiration: base.expiration,
    dteAtPost: base.dteAtPost,
    delta: base.delta,
    ivPercent: base.ivPercent,
    premium: base.premium,
    premiumTotal: Math.round(base.premium * 100 * 100) / 100,
    breakeven: Math.round((base.strike - base.premium) * 100) / 100,
    rorPct: base.rorPct,
    annualizedRorPct: base.annualizedRorPct,
    score: base.score,
    rationale: base.rationale,
    stockPriceAtPost: base.stockPriceAtPost,
    postedAt: base.postedAt,
    status: "pending_approval",
  };
}

function exampleMyGrade(tradeCount: number) {
  return { goodCalls: 0, riskRealized: 0, missedWins: 0, goodPasses: 0, ungraded: tradeCount };
}

// exampleGeneralBot/example20DeltaSafeBot/exampleAggressiveBot are the
// three paper-bot review tables' demo-mode data. Per the account
// holder's own explicit ask: real numbers (strike/delta/premium/ROR/
// score, in the same ballpark as this app's own real historical trades
// for these same shortlist tickers) frozen at two fixed past dates,
// rather than a live/procedural feed -- but with fresh, hand-written
// rationale text (not copied from any real row) and status always at
// its neutral default, since a demo viewer should never see the account
// holder's own real approve/reject judgment. Uses the same shortlist
// roster as exampleWatchlistBoard above, for consistency across the
// demo dataset.
export function exampleGeneralBot(): BotSnapshot {
  const trades = [
    exampleBotTrade({
      id: 9001, ticker: "COHR", strategy: "CSP", strike: 250, expiration: "2026-10-02", dteAtPost: 31,
      delta: -0.3, ivPercent: 66.5, premium: 11.3, rorPct: 4.52, annualizedRorPct: 53.2, score: 8.8,
      rationale: "Near the lower Bollinger band with a supportive put wall at $250; positive theta of $30/day; within sector and portfolio allocation caps.",
      stockPriceAtPost: 271.17, postedAt: "2026-09-01T20:01:50Z",
    }),
    exampleBotTrade({
      id: 9002, ticker: "SOFI", strategy: "CSP", strike: 16.5, expiration: "2026-09-25", dteAtPost: 23,
      delta: -0.33, ivPercent: 46.3, premium: 0.46, rorPct: 2.79, annualizedRorPct: 44.2, score: 8.9,
      rationale: "At/below the lower Bollinger band with a supportive put wall at $17; positive gamma (stable); within sector and portfolio allocation caps.",
      stockPriceAtPost: 17.22, postedAt: "2026-09-02T13:46:44Z",
    }),
  ];
  return { generatedAt: "2026-09-02T13:46:44Z", bot: "general", trades, myGrade: exampleMyGrade(trades.length) };
}

export function example20DeltaSafeBot(): BotSnapshot {
  const trades = [
    exampleBotTrade({
      id: 9101, ticker: "SOFI", strategy: "CSP_SAFE", strike: 15.0, expiration: "2026-09-25", dteAtPost: 24,
      delta: -0.12, ivPercent: 47.5, premium: 0.135, rorPct: 0.9, annualizedRorPct: 13.7, score: 4.3,
      rationale: "Deep OTM 0.12 delta, near-zero assignment odds by design; MACD just crossed bearish; positive gamma (stable).",
      stockPriceAtPost: 17.16, postedAt: "2026-09-01T20:01:50Z",
    }),
    exampleBotTrade({
      id: 9102, ticker: "COHR", strategy: "CSP_SAFE", strike: 210.0, expiration: "2026-10-16", dteAtPost: 45,
      delta: -0.12, ivPercent: 71.0, premium: 4.45, rorPct: 2.12, annualizedRorPct: 17.2, score: 4.0,
      rationale: "Near the lower Bollinger band, deep OTM 0.12 delta; negative gamma (volatile), a secondary caution flag only.",
      stockPriceAtPost: 271.17, postedAt: "2026-09-01T20:01:50Z",
    }),
  ];
  return { generatedAt: "2026-09-01T20:01:50Z", bot: "20_delta_safe", trades, myGrade: exampleMyGrade(trades.length) };
}

export function exampleAggressiveBot(): BotSnapshot {
  const trades = [
    exampleBotTrade({
      id: 9201, ticker: "AMD", strategy: "CSP_AGGRESSIVE", strike: 437.5, expiration: "2026-09-11", dteAtPost: 8,
      delta: -0.25, ivPercent: 43.8, premium: 8.15, rorPct: 1.86, annualizedRorPct: 85.0, score: 9.0,
      rationale: "Short-dated 8 DTE, 0.25 delta; near the lower Bollinger band; clears the 80%+ annualized-return floor this bot requires.",
      stockPriceAtPost: 455.89, postedAt: "2026-09-03T20:32:55Z",
    }),
    exampleBotTrade({
      id: 9202, ticker: "NVDA", strategy: "CSP_AGGRESSIVE", strike: 225, expiration: "2026-09-12", dteAtPost: 10,
      delta: -0.22, ivPercent: 48.0, premium: 5.06, rorPct: 2.25, annualizedRorPct: 82.0, score: 8.2,
      rationale: "Short-dated 10 DTE, 0.22 delta; at the put wall; clears the 80%+ annualized-return floor this bot requires.",
      stockPriceAtPost: 235.4, postedAt: "2026-09-02T18:10:00Z",
    }),
  ];
  return { generatedAt: "2026-09-03T20:32:55Z", bot: "aggressive", trades, myGrade: exampleMyGrade(trades.length) };
}

// Synthetic roll-analysis result for the desktop table's expandable
// RollAnalysisPanel. Generated from the position's own strike so the demo
// stays internally consistent (candidates sit above the current strike,
// credits scale with distance), and carries no real contract, account or
// price data — see SECURITY.md's synthetic-data-only rule for public
// deployments.
export function exampleRollAnalysis(
  symbol: string,
  currentStrike: number,
  mode: RollAnalysisMode,
  targetArr: number | null,
): RollAnalysisResponse {
  const target = targetArr ?? 30;
  const candidates: RollAnalysisCandidate[] = [1, 2, 3, 4].map((i) => {
    const strike = Math.round(currentStrike * (1 + i * 0.01));
    const dte = 7 * i + 7;
    const netCreditPerShare = 0.55 + i * 0.28;
    const premium = netCreditPerShare + 0.9; // pretends a $0.90/sh cost to close the current leg
    const resultingArr = (netCreditPerShare / Math.max(strike - netCreditPerShare, 1)) * (365 / dte) * 100;
    // Same collateral base as resultingArr, but numerator is just the net
    // credit -- mirrors internal/rules/rollup.go's IncrementalARR, so the
    // demo shows the same "incremental reads well below resulting"
    // relationship the real endpoint does.
    const incrementalArr = (netCreditPerShare / Math.max(strike - premium, 1)) * (365 / dte) * 100;
    return {
      symbol: `${symbol}  EXAMPLE${String(strike).padStart(8, "0")}`,
      strike,
      expirationDate: "2026-12-19",
      dte,
      delta: -(0.18 + i * 0.04),
      premium,
      netCreditPerShare,
      netCreditTotal: netCreditPerShare * 100,
      resultingArr,
      incrementalArr,
      meetsTarget: resultingArr >= target,
    };
  });

  const eligible = mode === "target_arr" ? candidates.filter((c) => c.meetsTarget) : candidates;
  const ordered =
    mode === "max_cash" ? [...eligible].sort((a, b) => b.netCreditTotal - a.netCreditTotal) : eligible;

  return {
    symbol,
    mode,
    targetArrUsed: target,
    candidates: ordered,
    // "max cash" deliberately recommends nothing — it's an unfiltered
    // list, matching the real endpoint's own behavior.
    recommended: mode === "target_arr" ? ordered[0] ?? null : null,
    // The synthetic positions are all OTM, so the ITM-only defensive
    // section never applies here.
    defensive: null,
  };
}

// exampleScoreFactorsFile — demo data for the Scorecard's factor
// section. Built from a deterministic pseudo-random walk so the
// correlation series has a plausible shape (noisy early, settling as n
// grows) without any real outcome data behind it. The VRP/IVR rows
// deliberately show a positive read and the gamma-regime row a flat one,
// so the demo shows what "earning its place" vs "dead weight" look like.
function exampleFactor(key: string, label: string, split: "earned" | "median", n: number, nWith: number, target: number, seed: number): FactorStat {
  const series = [];
  let x = seed;
  const rnd = () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648 - 0.5;
  };
  for (let k = 10; k <= n; k++) {
    // Noise shrinks as the sample grows — the actual statistical story.
    const r = Math.max(-1, Math.min(1, target + (rnd() * 1.2) / Math.sqrt(k - 8)));
    series.push({ date: isoDay(-(n - k) * 3), n: k, r: Math.round(r * 100) / 100 });
  }
  const last = series[series.length - 1]?.r ?? null;
  return {
    key, label, split, n, nWith,
    winRateWith: Math.round(70 + target * 20), winRateWithout: Math.round(70 - target * 15),
    avgReturnWith: Math.round((1.4 + target) * 100) / 100, avgReturnWithout: Math.round((1.4 - target * 0.6) * 100) / 100,
    correlation: last, series,
  };
}

export const exampleScoreFactorsFile: ScoreFactorsFile = {
  meta: { generatedAt: NOW_ISO, minSample: 10 },
  groups: [
    {
      bot: "all", resolved: 42, tracked: 31,
      factors: [
        exampleFactor("vrpBonus", "VRP", "earned", 42, 18, 0.34, 7),
        exampleFactor("ivRankBonus", "IV Rank", "earned", 42, 15, 0.22, 11),
        exampleFactor("signalsScore", "Indicator signals", "median", 42, 20, 0.12, 3),
        exampleFactor("annualizedRorBonus", "Annualized ROR", "median", 42, 21, -0.18, 5),
        exampleFactor("gexProximityBonus", "At the put wall", "earned", 42, 9, 0.08, 13),
        exampleFactor("gammaRegimeBonus", "Positive gamma regime", "earned", 42, 33, 0.02, 17),
        exampleFactor("entryTimingBonus", "Entry timing", "earned", 42, 12, 0.15, 19),
      ],
      vrpBuckets: [
        { bucket: "rich", n: 11, wins: 10, winRate: 90.9, avgReturnPct: 2.1 },
        { bucket: "fair", n: 12, wins: 9, winRate: 75, avgReturnPct: 1.3 },
        { bucket: "thin", n: 8, wins: 5, winRate: 62.5, avgReturnPct: 0.4 },
      ],
      ivrBuckets: [
        { bucket: "70+", n: 6, wins: 6, winRate: 100, avgReturnPct: 2.4 },
        { bucket: "50-69", n: 9, wins: 7, winRate: 77.8, avgReturnPct: 1.6 },
        { bucket: "30-49", n: 10, wins: 7, winRate: 70, avgReturnPct: 1.1 },
        { bucket: "<30", n: 6, wins: 4, winRate: 66.7, avgReturnPct: 0.7 },
      ],
      // A demo shape for the account holder's own "reluctant above mid"
      // question: below-mid buckets shown winning more than at-or-above.
      bbTracked: 27,
      bollingerZoneBuckets: [
        { bucket: "below_lower", n: 5, wins: 5, winRate: 100, avgReturnPct: 2.6 },
        { bucket: "lower_to_mid", n: 10, wins: 8, winRate: 80, avgReturnPct: 1.7 },
        { bucket: "mid_to_upper", n: 9, wins: 5, winRate: 55.6, avgReturnPct: 0.5 },
        { bucket: "above_upper", n: 3, wins: 1, winRate: 33.3, avgReturnPct: -0.6 },
      ],
    },
    {
      bot: "general", resolved: 18, tracked: 12,
      factors: [exampleFactor("vrpBonus", "VRP", "earned", 18, 8, 0.3, 23)],
      vrpBuckets: [], ivrBuckets: [], bbTracked: 0, bollingerZoneBuckets: [],
    },
    {
      bot: "20_delta_safe", resolved: 9, tracked: 7,
      factors: [exampleFactor("vrpBonus", "VRP", "earned", 9, 4, 0.1, 29)],
      vrpBuckets: [], ivrBuckets: [], bbTracked: 0, bollingerZoneBuckets: [],
    },
    {
      bot: "aggressive", resolved: 15, tracked: 12,
      factors: [exampleFactor("vrpBonus", "VRP", "earned", 15, 6, 0.4, 31)],
      vrpBuckets: [], ivrBuckets: [], bbTracked: 0, bollingerZoneBuckets: [],
    },
  ],
};

// exampleMyTradesFile — demo data for the My Trades tab. The same four
// real trades as exampleSuggestionPerformanceFile (kept consistent) plus
// two unmatched ones, so the demo shows both a trade the engine had
// suggested and one it hadn't. Two of the six predate "capture" so the
// prospective sections show their fill-in state alongside graded rows.
// Every number is synthetic; the account ids are opaque demo strings.
function exampleMyTrade(t: Partial<MyTrade> & Pick<MyTrade, "ticker" | "contractSymbol" | "realizedPnl" | "dteAtOpen" | "dit">): MyTrade {
  const strike = Number(t.contractSymbol.slice(13)) / 1000;
  const returnPct = Math.round((t.realizedPnl / (strike * 100 * (t.quantity ?? 1))) * 10000) / 100;
  return {
    putCall: "PUT", strategy: "", source: "schwab", account: "acct-demo01", quantity: 1, openPrice: 2.5, closePrice: 0.8,
    closeReason: "CLOSED", deltaAtOpen: null, ivAtOpen: null, vixAtOpen: null, vixRegime: "", ivRankAtOpen: null,
    vrpAtOpen: "", daysToEarningsAtOpen: null, earningsBucket: "", concurrentPositions: 3, collateralPctOfAccount: null,
    profitCapturedPct: null, alertResponse: null, guidelines: {},
    openDate: isoDay(-(t.dit + 10)), closeDate: isoDay(-10),
    ...t,
    returnPct, collateral: strike * 100 * (t.quantity ?? 1), win: t.realizedPnl > 0, holdFraction: Math.min(1, t.dit / t.dteAtOpen),
    annualizedRorAtOpen: Math.round((((t.openPrice ?? 2.5) / strike) * (365 / t.dteAtOpen)) * 10000) / 100,
  };
}

const exampleMyTrades: MyTrade[] = [
  exampleMyTrade({ ticker: "IREN", contractSymbol: "IREN  260815P00036000", strategy: "CSP", realizedPnl: 294, quantity: 3, dteAtOpen: 37, dit: 30, closeReason: "CLOSED", openPrice: 1.05, closePrice: 0.07, openDate: isoDay(-45), closeDate: isoDay(-15), vixAtOpen: 17.8, vixRegime: "Slight Fear", ivRankAtOpen: 61, concurrentPositions: 2,
    guidelines: { dteBand: true, monthlyRoi: true, washSale: true } }),
  exampleMyTrade({ ticker: "GLW", contractSymbol: "GLW   260824P00145000", strategy: "CSP", realizedPnl: 406, quantity: 2, dteAtOpen: 34, dit: 34, closeReason: "EXPIRED", openPrice: 2.03, closePrice: 0, openDate: isoDay(-40), closeDate: isoDay(-6), vixAtOpen: 15.9, vixRegime: "Slight Fear", ivRankAtOpen: 44, concurrentPositions: 4,
    guidelines: { dteBand: true, monthlyRoi: true, washSale: true } }),
  exampleMyTrade({ ticker: "CLS", contractSymbol: "CLS   260828P00340000", strategy: "CSP", realizedPnl: 529, dteAtOpen: 31, dit: 24, closeReason: "CLOSED", openPrice: 6.57, closePrice: 1.28, openDate: isoDay(-120), closeDate: isoDay(-96), vixAtOpen: 22.4, vixRegime: "Fear", ivRankAtOpen: 78, concurrentPositions: 5, collateralPctOfAccount: 12.1,
    deltaAtOpen: -0.31, ivAtOpen: 58.2, vrpAtOpen: "rich", daysToEarningsAtOpen: 9, earningsBucket: "inside trade window", alertResponse: { action: "roll", firedAt: isoDay(-8), hoursToClose: null },
    guidelines: { deltaBand: true, dteBand: true, monthlyRoi: true, positionSize: false, sectorCap: true, washSale: true, earnings: false, liquidity: true } }),
  exampleMyTrade({ ticker: "AAPL", contractSymbol: "AAPL  260821C00340000", putCall: "CALL", strategy: "CC", realizedPnl: 458, quantity: 2, dteAtOpen: 31, dit: 31, closeReason: "EXPIRED", openPrice: 2.29, closePrice: 0, openDate: isoDay(-42), closeDate: isoDay(-11), vixAtOpen: 14.2, vixRegime: "Greed", ivRankAtOpen: 27, concurrentPositions: 5, collateralPctOfAccount: 8.4, profitCapturedPct: 100,
    deltaAtOpen: 0.32, ivAtOpen: 24.9, vrpAtOpen: "fair", daysToEarningsAtOpen: 40, earningsBucket: ">7d / none", alertResponse: { action: "profit_target", firedAt: isoDay(-12), hoursToClose: null },
    guidelines: { deltaBand: true, dteBand: true, monthlyRoi: true, positionSize: true, sectorCap: true, washSale: true, earnings: true, liquidity: true } }),
  exampleMyTrade({ ticker: "SOFI", contractSymbol: "SOFI  260918P00017000", realizedPnl: 46, dteAtOpen: 23, dit: 9, openPrice: 0.5, closePrice: 0.2, vixAtOpen: 16.4, vixRegime: "Slight Fear", ivRankAtOpen: null, concurrentPositions: 6, collateralPctOfAccount: 2.9, profitCapturedPct: 60,
    deltaAtOpen: -0.22, ivAtOpen: 71.0, vrpAtOpen: "thin", daysToEarningsAtOpen: 26, earningsBucket: "≤7d after expiry", alertResponse: { action: "close", firedAt: isoDay(-13), hoursToClose: 70 },
    guidelines: { deltaBand: true, dteBand: true, monthlyRoi: false, positionSize: true, sectorCap: true, washSale: true, earnings: true, liquidity: false } }),
  exampleMyTrade({ ticker: "HPE", contractSymbol: "HPE   260925P00047000", realizedPnl: 211, dteAtOpen: 24, dit: 5, openPrice: 2.1, closePrice: 0.8, vixAtOpen: 19.1, vixRegime: "Slight Fear", ivRankAtOpen: 52, concurrentPositions: 7, collateralPctOfAccount: 7.9, profitCapturedPct: 62,
    deltaAtOpen: -0.27, ivAtOpen: 43.5, vrpAtOpen: "rich", daysToEarningsAtOpen: null, earningsBucket: ">7d / none",
    guidelines: { deltaBand: true, dteBand: true, monthlyRoi: true, positionSize: true, sectorCap: false, washSale: false, earnings: true, liquidity: true } }),
];

// exampleBuckets / exampleGuidelines derive the section stats from the
// six demo trades above with the same definitions the Go export uses, so
// the demo can't disagree with its own rows.
function exampleBuckets(order: string[], keyOf: (t: MyTrade) => string): BucketStat[] {
  return order.flatMap((bucket) => {
    const rows = exampleMyTrades.filter((t) => keyOf(t) === bucket);
    if (rows.length === 0) return [];
    const wins = rows.filter((t) => t.win).length;
    return [{ bucket, n: rows.length, wins, winRate: (wins / rows.length) * 100, avgReturnPct: rows.reduce((a, t) => a + t.returnPct, 0) / rows.length }];
  });
}
function exampleGuideline(key: string, label: string, rule: string) {
  const checked = exampleMyTrades.filter((t) => key in t.guidelines);
  const ok = checked.filter((t) => t.guidelines[key]);
  const bad = checked.filter((t) => !t.guidelines[key]);
  const wr = (rows: MyTrade[]) => (rows.length === 0 ? null : (rows.filter((t) => t.win).length / rows.length) * 100);
  const ar = (rows: MyTrade[]) => (rows.length === 0 ? null : rows.reduce((a, t) => a + t.returnPct, 0) / rows.length);
  return { key, label, rule, nChecked: checked.length, nCompliant: ok.length, winRateCompliant: wr(ok), winRateViolated: wr(bad), avgReturnCompliant: ar(ok), avgReturnViolated: ar(bad) };
}

export const exampleMyTradesFile: MyTradesFile = {
  meta: { generatedAt: NOW_ISO, minSample: 10, tradeCount: exampleMyTrades.length, matchedCount: 4, scoredCount: exampleMyTrades.length, capturedSince: isoDay(-50).slice(0, 10) },
  trades: exampleMyTrades,
  factors: [
    exampleFactor("vrpBonus", "VRP", "earned", 4, 2, 0.3, 41),
    exampleFactor("signalsScore", "Indicator signals", "median", 4, 2, 0.1, 43),
    exampleFactor("gammaRegimeBonus", "Positive gamma regime", "earned", 4, 3, 0.05, 47),
  ].map((f) => ({ ...f, correlation: null, series: [] })),
  ivrBuckets: exampleBuckets(["70+", "50-69", "30-49", "<30", "building"], (t) => (t.ivRankAtOpen == null ? "building" : t.ivRankAtOpen >= 70 ? "70+" : t.ivRankAtOpen >= 50 ? "50-69" : t.ivRankAtOpen >= 30 ? "30-49" : "<30")),
  vrpBuckets: exampleBuckets(["rich", "fair", "thin", "n/a"], (t) => t.vrpAtOpen),
  guidelines: [
    exampleGuideline("deltaBand", "Delta inside a strategy band", "Wheel bot delta bands"),
    exampleGuideline("dteBand", "DTE inside a strategy window", "Wheel bot DTE windows"),
    exampleGuideline("monthlyRoi", "Clears the monthly ROI floor", "Monthly ROI floor"),
    exampleGuideline("positionSize", "Position within single-stock cap", "Single-stock position cap"),
    exampleGuideline("sectorCap", "Sector within allocation cap", "Sector allocation cap"),
    exampleGuideline("washSale", "No recent loss on the same name", "Wash-sale check"),
    exampleGuideline("earnings", "No earnings before expiry", "Earnings calendar check"),
    exampleGuideline("liquidity", "Liquid at entry", "Liquidity check"),
  ],
  management: {
    closeReason: exampleBuckets(["CLOSED", "EXPIRED", "ASSIGNED", "EXERCISED"], (t) => t.closeReason),
    profitCaptured: exampleBuckets(["<50%", "50-75%", "75-100%", "loss"], (t) => (t.profitCapturedPct == null ? "" : t.profitCapturedPct < 0 ? "loss" : t.profitCapturedPct < 50 ? "<50%" : t.profitCapturedPct < 75 ? "50-75%" : "75-100%")),
    holdFraction: exampleBuckets(["first third", "middle third", "last third", "to expiry"], (t) => (t.closeReason !== "CLOSED" ? "to expiry" : t.holdFraction < 1 / 3 ? "first third" : t.holdFraction < 2 / 3 ? "middle third" : "last third")),
    alertResponse: exampleBuckets(["<1 day", "1-3 days", ">3 days", "not acted"], (t) => (t.alertResponse == null ? "" : t.alertResponse.hoursToClose == null ? "not acted" : t.alertResponse.hoursToClose < 24 ? "<1 day" : t.alertResponse.hoursToClose <= 72 ? "1-3 days" : ">3 days")),
  },
  regime: exampleBuckets(["Extreme Greed", "Greed", "Slight Fear", "Fear", "Very Fearful", "Extreme Fear"], (t) => t.vixRegime),
  earnings: exampleBuckets(["inside trade window", "≤7d after expiry", ">7d / none"], (t) => t.earningsBucket),
  concurrency: exampleBuckets(["1-3", "4-6", "7+"], (t) => (t.concurrentPositions <= 3 ? "1-3" : t.concurrentPositions <= 6 ? "4-6" : "7+")),
  sizing: exampleBuckets(["<5%", "5-10%", ">10%"], (t) => (t.collateralPctOfAccount == null ? "" : t.collateralPctOfAccount < 5 ? "<5%" : t.collateralPctOfAccount <= 10 ? "5-10%" : ">10%")),
  rollChains: [
    {
      // A defensive roll that worked: the first leg was bought back at a
      // loss, the replacement expired worthless.
      ticker: "CLS", putCall: "PUT", status: "closed", openLegCredit: null,
      legs: [
        { contractSymbol: "CLS   260828P00370000", openDate: isoDay(-120), closeDate: isoDay(-100), closeReason: "CLOSED", realizedPnl: -1230 },
        { contractSymbol: "CLS   260925P00350000", openDate: isoDay(-100), closeDate: isoDay(-72), closeReason: "EXPIRED", realizedPnl: 1755 },
      ],
      firstLegPnl: -1230, laterLegsPnl: 1755, realizedPnl: 525,
    },
    {
      // A roll-up still in flight: the first leg closed for a profit, the
      // higher strike is open with its credit in play.
      ticker: "HPE", putCall: "PUT", status: "open", openLegCredit: 260,
      legs: [
        { contractSymbol: "HPE   260925P00047000", openDate: isoDay(-15), closeDate: isoDay(-10), closeReason: "CLOSED", realizedPnl: 211 },
        { contractSymbol: "HPE   261016P00050000", openDate: isoDay(-10), closeDate: "", closeReason: "", realizedPnl: null },
      ],
      firstLegPnl: 211, laterLegsPnl: 0, realizedPnl: 211,
    },
  ],
  leaps: {
    trades: [
      {
        // A deep-ITM LEAP flipped inside a week — inside the LEAPs entry window's DTE
        // window, delta unknown (a Fidelity position has no entry snapshot).
        ticker: "GOOGL", contractSymbol: "GOOGL 280616C00310000", putCall: "CALL", source: "fidelity", account: "acct-demo02",
        openDate: isoDay(-8), closeDate: isoDay(-2), closeReason: "CLOSED", quantity: 1, openPrice: 87.75, closePrice: 97.55,
        realizedPnl: 978.47, returnPct: 11.15, win: true, dit: 6, dteAtOpen: 647, deltaAtOpen: null, vixAtOpen: 15.7,
        vixRegime: "Slight Fear", ivRankAtOpen: null, pccAtOpen: 0.82, pccAtClose: 0.72,
        // Fidelity gets a real response too -- the tracker evaluates it
        // through the same checks as a Schwab LEAP.
        pccAlertResponse: { action: "pcc_caution", firedAt: isoDay(-3), hoursToClose: 28 },
        guidelines: { leapDte: true },
      },
      {
        // A ~90 DTE call bought as if it were a LEAP: DTE grade broken,
        // delta known from the tracker's entry snapshot.
        ticker: "AMD", contractSymbol: "AMD   261218C00150000", putCall: "CALL", source: "schwab", account: "acct-demo01",
        openDate: isoDay(-40), closeDate: isoDay(-12), closeReason: "CLOSED", quantity: 2, openPrice: 10.0, closePrice: 8.0,
        realizedPnl: -401.32, returnPct: -20.07, win: false, dit: 28, dteAtOpen: 99, deltaAtOpen: 0.75, vixAtOpen: 21.4,
        vixRegime: "Fear", ivRankAtOpen: 62, pccAtOpen: 0.85, pccAtClose: 0.80,
        // Acted the same day the alert fired -- still a loss, illustrating
        // that a fast response doesn't guarantee a win.
        pccAlertResponse: { action: "pcc_caution", firedAt: isoDay(-13), hoursToClose: 18 },
        guidelines: { leapDte: false, leapDelta: true },
      },
    ],
    guidelines: [
      { key: "leapDte", label: "365+ DTE at entry", rule: "LEAPs entry window", nChecked: 2, nCompliant: 1, winRateCompliant: 100, winRateViolated: 0, avgReturnCompliant: 11.15, avgReturnViolated: -20.07 },
      { key: "leapDelta", label: "0.70+ delta at entry", rule: "LEAPs entry window", nChecked: 1, nCompliant: 1, winRateCompliant: 0, winRateViolated: null, avgReturnCompliant: -20.07, avgReturnViolated: null },
    ],
    regime: [
      { bucket: "Slight Fear", n: 1, wins: 1, winRate: 100, avgReturnPct: 11.15 },
      { bucket: "Fear", n: 1, wins: 0, winRate: 0, avgReturnPct: -20.07 },
    ],
    ivrBuckets: [
      { bucket: "50-69", n: 1, wins: 0, winRate: 0, avgReturnPct: -20.07 },
      { bucket: "building", n: 1, wins: 1, winRate: 100, avgReturnPct: 11.15 },
    ],
    hold: [{ bucket: "<30d", n: 2, wins: 1, winRate: 50, avgReturnPct: -4.46 }],
    // Both trades opened in normal (>0.75) sentiment; GOOGL's window had
    // drifted into overheated territory by the time it closed, AMD's
    // hadn't — illustrates the open/close split, same as the real data.
    pccAtOpenBuckets: [{ bucket: "normal (>0.75)", n: 2, wins: 1, winRate: 50, avgReturnPct: -4.46 }],
    pccAtCloseBuckets: [
      { bucket: "overheated (<=0.75)", n: 1, wins: 1, winRate: 100, avgReturnPct: 11.15 },
      { bucket: "normal (>0.75)", n: 1, wins: 0, winRate: 0, avgReturnPct: -20.07 },
    ],
    // Only 2 resolved trades — well below the real minSample floor, so
    // both correlations stay null, same as the live scorecard would
    // show this early.
    pccAtOpenCorrelation: null,
    pccAtCloseCorrelation: null,
    // AMD (Schwab, 5h) lands in <1 day; GOOGL (Fidelity, 28h) lands in
    // 1-3 days -- both brokers get a real response.
    pccAlertResponseBuckets: [
      { bucket: "<1 day", n: 1, wins: 0, winRate: 0, avgReturnPct: -20.07 },
      { bucket: "1-3 days", n: 1, wins: 1, winRate: 100, avgReturnPct: 11.15 },
    ],
  },
};
