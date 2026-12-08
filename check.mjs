// Carte's uptime check (Ron, 8 Dec 2026: "uptime screens that fire an alert if Carte goes down"). GitHub runs it every
// five minutes from outside Carte's own hosts, so it still works when Vercel or Convex is down. It writes
// data/summary.json, which the status page (site/index.html, status.carte.brainy.ink) reads, and tells Ron's bot
// through Core when a check goes down (Core's carte_error webhook, the same one Carte's bug watch uses).
// Node 22, no packages.
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const STATUS = "https://status.carte.brainy.ink";
const CONVEX = "https://hallowed-woodpecker-952.convex.cloud";
// a public demo house, never a paying one (a client's name stays off a public page)
const DEMO = "atre";
const CHECKS = [
  { id: "site", name: "Carte website", url: "https://carte.brainy.ink/", ok: (r, b) => r.status === 200 && b.includes("Carte") },
  { id: "menus", name: "Guest menus and ordering", url: `https://carte.brainy.ink/${DEMO}`, ok: (r, b) => r.status === 200 && b.length > 20000 },
  { id: "staff", name: "Kitchen and staff app", url: `https://carte.brainy.ink/${DEMO}/staff`, ok: (r, b) => r.status === 200 && b.includes("Carte Staff") },
  {
    id: "backend", name: "Orders and menus backend", url: `${CONVEX}/api/query`,
    init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "menuLive:availability", args: { slug: DEMO }, format: "json" }) },
    ok: (r, b) => { try { const j = JSON.parse(b); return r.status === 200 && j.status === "success" && j.value && "v" in j.value; } catch { return false; } },
  },
  // payment and message hooks: the address answers 404 at its root when it is up; only a server error or no answer is down
  { id: "hooks", name: "Payment and message hooks", url: "https://hallowed-woodpecker-952.convex.site/", ok: (r) => r.status < 500 },
];
const TRIES = 3, GAP = 20000, TIMEOUT = 15000, DAYS = 90, RECENT = 60;

async function once(c) {
  const t = Date.now();
  try {
    const r = await fetch(c.url, { ...(c.init || {}), redirect: "follow", signal: AbortSignal.timeout(TIMEOUT), headers: { "user-agent": "CarteStatus/1.0", ...(c.init?.headers || {}) } });
    const b = await r.text();
    return { up: c.ok(r, b), code: r.status, ms: Date.now() - t };
  } catch (e) {
    return { up: false, code: 0, ms: Date.now() - t, err: e.name === "TimeoutError" ? "no answer in 15 s" : e.message };
  }
}
// down only when every try in this run fails (a single blip is not an outage)
async function probe(c) {
  let last;
  for (let i = 0; i < TRIES; i++) {
    last = await once(c);
    if (last.up) return last;
    if (i < TRIES - 1) await new Promise((s) => setTimeout(s, GAP));
  }
  return last;
}
const why = (p) => (p.code ? `answered ${p.code}` : p.err || "no answer");

async function tell(c, p, start) {
  const url = process.env.CORE_EAT_FUNNEL_URL, secret = process.env.CORE_EAT_FUNNEL_SECRET;
  if (!url || !secret) return "no secret";
  const at = new Date().toISOString();
  const body = JSON.stringify({
    event_id: `carte-uptime-${c.id}-${start}`, type: "carte_error", occurred_at: at, livemode: true,
    request: null, payment: null, menu: null,
    error: {
      fingerprint: `uptime-${c.id}-${start}`, kind: "break", why: "new", surface: "uptime", where: "Uptime check",
      name: `${c.name} is down`, message: `${c.name} ${why(p)}, three tries in a minute. Live status: ${STATUS}`,
      path: new URL(c.url).pathname, count: 1, first_seen: start, last_seen: at, release: "unknown",
      admin_link: STATUS, recordings: null,
    },
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", secret).update(`${ts}.POST.${new URL(url).pathname}.${body}`).digest("hex");
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "user-agent": "BrainyEat-Funnel/1.0", "x-eat-timestamp": ts, "x-eat-signature": sig }, body });
    return `core ${r.status}`;
  } catch (e) { return `core failed: ${e.message}`; }
}

const file = "data/summary.json";
const s = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { checks: {}, incidents: [] };
const now = new Date(), day = now.toISOString().slice(0, 10);
const results = await Promise.all(CHECKS.map(probe));
let failedTell = false;
for (const [i, c] of CHECKS.entries()) {
  const p = results[i];
  const k = (s.checks[c.id] ||= { name: c.name, days: {}, recent: [], down: null });
  k.name = c.name;
  const d = (k.days[day] ||= { up: 0, all: 0 });
  d.all++; if (p.up) d.up++;
  k.days = Object.fromEntries(Object.entries(k.days).sort().slice(-DAYS));
  k.recent = [...k.recent, { at: now.toISOString(), up: p.up, ms: p.ms, code: p.code }].slice(-RECENT);
  k.up = p.up; k.ms = p.ms; k.checked = now.toISOString();
  if (!p.up && !k.down) {
    k.down = { start: now.toISOString(), why: why(p) };
    s.incidents.unshift({ check: c.id, name: c.name, start: k.down.start, end: null, why: k.down.why });
    const told = await tell(c, p, k.down.start);
    console.log(`DOWN ${c.id}: ${why(p)} (${told})`);
    failedTell = true; // the run fails too, so GitHub's own email is a second way the news gets out
  } else if (p.up && k.down) {
    const inc = s.incidents.find((x) => x.check === c.id && !x.end);
    if (inc) inc.end = now.toISOString();
    console.log(`BACK UP ${c.id} after ${Math.round((now - new Date(k.down.start)) / 60000)} min`);
    k.down = null;
  } else console.log(`${p.up ? "up" : "still down"} ${c.id} ${p.code} ${p.ms} ms`);
}
s.incidents = s.incidents.slice(0, 30);
s.updated = now.toISOString();
writeFileSync(file, JSON.stringify(s, null, 1) + "\n");
if (failedTell) process.exitCode = 1;
