"use client";

import { useEffect, useState } from "react";
import { fetchMarketStatus } from "@/lib/chart-api";
import { isExampleClient } from "@/lib/demo";
import { isRegularSession } from "@/lib/market-hours";

interface MarketState {
  open: boolean;
  isTradingDay: boolean | null;
  closesAt: Date | null;
}

// useMarketStatus polls OptionsEvaluator's own real, holiday-aware
// market-status check (internal/chartapi's /market-status, backed by
// marketclock.IsTradingDay against Schwab's own exchange calendar) so
// the dashboard's market-open state agrees with what the daemon itself
// actually did that day. Fixes a real bug: the previous pure
// isRegularSession() check (weekday + time-of-day only, no holiday
// awareness by design) showed "MARKET OPEN" on a real Labor Day.
//
// isTradingDay is null until the first live check resolves, or if the
// daemon isn't reachable from this browser at all (a demo deployment
// with no live daemon, or a genuine network hiccup) -- in either case
// `open` falls back to the pure isRegularSession() check, the same
// still-mostly-correct behavior this hook replaces, rather than the UI
// getting stuck or showing nothing.
//
// A demo build skips the poll entirely rather than relying on that
// fallback. The catch() already degraded correctly there, but the
// request itself still went out every 5 minutes -- and on a public
// deployment it resolves against the VISITOR's own localhost:8092,
// never ours, so it was both guaranteed to fail and not ours to make.
//
// closesAt is today's close as the daemon reports it (13:00 ET on a half
// day), null until known.
export function useMarketStatus(pollMs = 5 * 60 * 1000): MarketState {
  const [state, setState] = useState<MarketState>(() => ({
    open: isRegularSession(),
    isTradingDay: null,
    closesAt: null,
  }));

  useEffect(() => {
    if (isExampleClient()) return;
    let cancelled = false;
    function check() {
      fetchMarketStatus()
        .then((status) => {
          if (cancelled) return;
          setState({
            open: status.isOpen,
            isTradingDay: status.isTradingDay,
            closesAt: status.closesAt ? new Date(status.closesAt) : null,
          });
        })
        .catch(() => {
          if (cancelled) return;
          setState((prev) => ({ ...prev, open: isRegularSession(new Date(), prev.closesAt) }));
        });
    }
    check();
    const id = setInterval(check, pollMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pollMs]);

  return state;
}
