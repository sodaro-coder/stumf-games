// A cache with a budget. Every entry has a cost (any unit: seconds, bytes); when the total passes the budget the
// entries used longest ago leave first. The entry being added or read is never the one to go.
export function budgetCache(budget) {
  const m = new Map(); let total = 0;   // insertion order = oldest use first
  const trim = (keep) => { for (const [k, e] of m) { if (total <= budget) break; if (k === keep) continue; m.delete(k); total -= e.cost; } };
  return {
    get(k) { const e = m.get(k); if (!e) return undefined; m.delete(k); m.set(k, e); return e.v; },
    set(k, v, cost = 0) { const o = m.get(k); if (o) { total -= o.cost; m.delete(k); } m.set(k, { v, cost }); total += cost; trim(k); return v; },
    cost(k, cost) { const e = m.get(k); if (e) { total += cost - e.cost; e.cost = cost; trim(k); } },   // set once the real size is known
    delete(k) { const e = m.get(k); if (e) { total -= e.cost; m.delete(k); } },
    has: (k) => m.has(k), get size() { return m.size; }, get total() { return total; },
  };
}
