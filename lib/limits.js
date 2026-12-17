// Simple per-visitor daily limits so strangers can't drain the AI budget.
// (They reset when the server restarts, which is fine for a free demo.)
const buckets = new Map();

export function allow(kind, ip, limit) {
  const key = `${kind}:${new Date().toISOString().slice(0, 10)}:${ip}`;
  const n = (buckets.get(key) || 0) + 1;
  buckets.set(key, n);
  if (buckets.size > 10_000) buckets.clear();
  return n <= limit;
}

export const visitorIp = (req) => (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();

// Give a use back when the request failed for reasons that weren't the visitor's fault.
export function refund(kind, ip) {
  const key = `${kind}:${new Date().toISOString().slice(0, 10)}:${ip}`;
  const n = buckets.get(key) || 0;
  if (n > 0) buckets.set(key, n - 1);
}
