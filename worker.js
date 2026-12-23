// Coin-Wächter für Cloudflare Workers (Cron: jede Minute)
// Variablen (als Secret): TG_TOKEN, TG_CHAT, KEY, SITE   ·   KV-Bindung: KV
// Er kauft und verkauft nichts und kennt keinen Wallet-Schlüssel.
const API = "https://api.dexscreener.com";
const SOL = "So11111111111111111111111111111111111111112";
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
// Gleiche Regeln wie in index.html (Objekt R) – beim Ändern beide anpassen
const R = { minLiquidity: 20000, minVolume1h: 5000, minAgeMin: 30, maxPump1h: 100, maxRugScore: 30,
  minLpLocked: 80, minScore: 65, stop: -20, halfAt: 50, trailFrom: 20, trail: 15, maxHours: 6, liqDrop: 30 };

// Link, der die Seite direkt in der Phantom-App öffnet (dort ist der Betrag vorausgefüllt)
const inPhantom = url => `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;
const get = async url => {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
};
const send = async (env, text) => (await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ chat_id: env.TG_CHAT, text }) })).ok;

async function pairsFor(addrs) {
  const best = {};
  for (const p of await get(`${API}/tokens/v1/solana/${addrs.slice(0, 30).join(",")}`)) {
    const a = p.baseToken?.address;
    if (addrs.includes(a) && (!best[a] || (p.liquidity?.usd || 0) > (best[a].liquidity?.usd || 0))) best[a] = p;
  }
  return best;
}

// Liefert den Score, wenn der Coin gerade in der Kaufzone ist, sonst null
async function buyScore(p, budget) {
  const tx = t => p.txns?.[t] || { buys: 0, sells: 0 };
  const share = t => tx(t).buys / (tx(t).buys + tx(t).sells || 1);
  const price = +p.priceUsd, liq = p.liquidity?.usd || 0, v1 = p.volume?.h1 || 0, v5 = p.volume?.m5 || 0;
  const c1 = p.priceChange?.h1 || 0, c5 = p.priceChange?.m5 || 0;
  const age = p.pairCreatedAt ? (Date.now() - p.pairCreatedAt) / 60000 : 0;
  if (!price || liq < R.minLiquidity || v1 < R.minVolume1h || age < R.minAgeMin || c1 > R.maxPump1h || c1 <= 5 || tx("h1").sells < 5) return null;
  const low = price / (1 + c1 / 100), high = Math.max(price, price / (1 + c5 / 100)), move = high - low;
  if (price > high - 0.3 * move || price < high - 0.5 * move || share("m5") < 0.5) return null;
  if (budget.n <= 0) return null;
  budget.n--;
  const j = await get(`https://api.rugcheck.xyz/v1/tokens/${p.baseToken.address}/report/summary`);
  const rug = j.score_normalised;
  if (typeof rug !== "number" || rug > R.maxRugScore || (j.risks || []).some(r => r.level === "danger")) return null;
  if (age < 10080 && !(j.lpLockedPct >= R.minLpLocked)) return null;
  const clamp = x => Math.max(0, Math.min(1, x));
  const score = Math.round(20 * clamp(liq / 100000) + 20 * clamp((share("h1") - 0.45) / 0.2) +
    15 * clamp((share("m5") - 0.45) / 0.2) + 15 * clamp((v5 * 12) / (v1 || 1) / 1.5) +
    15 * (c1 < 60 ? 1 : 0.5) + 15 * clamp(1 - rug / 50));
  return score >= R.minScore ? score : null;
}

async function run(env) {
  const state = (await env.KV.get("state", "json")) || { sent: {}, peaks: {} };
  const before = JSON.stringify(state);
  const positions = (await env.KV.get("pos", "json")) || [];
  const now = Date.now();
  const once = async (key, ms, text) => {
    if (now - (state.sent[key] || 0) >= ms && await send(env, text)) state.sent[key] = now;
  };
  try {
    // 1. Offene Positionen zuerst
    if (positions.length) {
      const best = await pairsFor(positions.map(p => p.addr));
      for (const p of positions) {
        const pair = best[p.addr];
        if (!pair) { await once("gone" + p.id, 1800000, `ACHTUNG ${p.name}: keine Kursdaten, selbst prüfen!`); continue; }
        const price = +pair.priceUsd;
        const peak = state.peaks[p.id] = Math.max(state.peaks[p.id] || p.entry, price);
        const gain = (price / p.entry - 1) * 100;
        let s = "";
        if ((pair.liquidity?.usd || 0) < p.liq * (1 - R.liqDrop / 100)) s = "SOFORT VERKAUFEN: Liquidität bricht weg";
        else if (gain <= R.stop) s = "VERKAUFEN: Stop-Loss";
        else if ((peak / p.entry - 1) * 100 >= R.trailFrom && (1 - price / peak) * 100 >= R.trail) s = "VERKAUFEN: Kurs fällt vom Hoch";
        else if (!p.half && gain >= R.halfAt) s = "HÄLFTE VERKAUFEN: Gewinn sichern";
        else if ((now - p.time) / 3600000 >= R.maxHours && gain < 10) s = "VERKAUFEN: Zeit abgelaufen";
        if (s) await once(p.id + s, 900000, `${p.name}: ${s} (${gain.toFixed(1)} %)\n${inPhantom(env.SITE)}`);
      }
    }
    // 2. Neue Kandidaten (jede Minute eine Gruppe von 30, wegen des 10-ms-Limits)
    const lists = await Promise.allSettled(["/token-boosts/latest/v1", "/token-boosts/top/v1", "/token-profiles/latest/v1"].map(u => get(API + u)));
    const all = [...new Set(lists.flatMap(l => l.status === "fulfilled" ? l.value : [])
      .filter(t => t.chainId === "solana").map(t => t.tokenAddress))].filter(a => ADDR.test(a) && a !== SOL);
    if (all.length) {
      const start = (Math.floor(now / 60000) % Math.ceil(all.length / 30)) * 30;
      const rugBudget = { n: 8 };
      for (const [a, p] of Object.entries(await pairsFor(all.slice(start, start + 30)))) {
        if (now - (state.sent["buy" + a] || 0) < 21600000 || positions.some(x => x.addr === a)) continue;
        const score = await buyScore(p, rugBudget).catch(() => null);
        if (score) await once("buy" + a, 21600000, `Kaufzone: ${p.baseToken.symbol} (Score ${score})\nTippen und bestätigen:\n${inPhantom(env.SITE + "?buy=" + a)}`);
      }
    }
  } catch (e) {
    await once("error", 3600000, "Wächter-Fehler: " + e.message);
  }
  for (const [k, t] of Object.entries(state.sent)) if (now - t > 86400000) delete state.sent[k];
  for (const id of Object.keys(state.peaks)) if (!positions.some(p => p.id === id)) delete state.peaks[id];
  if (JSON.stringify(state) !== before) await env.KV.put("state", JSON.stringify(state));
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(run(env)); },
  async fetch(req, env) {
    const headers = { "access-control-allow-origin": new URL(env.SITE).origin, "access-control-allow-headers": "authorization", "access-control-allow-methods": "POST" };
    if (req.method === "OPTIONS") return new Response(null, { headers });
    if (req.method !== "POST" || !env.KEY || req.headers.get("authorization") !== "Bearer " + env.KEY)
      return new Response("nein", { status: 401, headers });
    const body = await req.json().catch(() => null);
    if (!Array.isArray(body) || body.length > 20 || !body.every(p => ADDR.test(p.addr) && p.entry > 0)) return new Response("ungültig", { status: 400, headers });
    await env.KV.put("pos", JSON.stringify(body));
    return new Response("ok", { headers });
  }
};
