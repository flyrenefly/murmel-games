import type { FastifyInstance, FastifyRequest } from 'fastify';
import { browserKategorie } from './browser.ts';
import { RateLimit } from './limit.ts';
import { berlinDay } from './stats.ts';

/**
 * Herkunft (docs/SPEC-herkunft.md): from which sites visitors came, per day. A page sends only the
 * domain of a foreign referrer and the campaign mark `?von=` of its address, once per browser tab session;
 * the API checks and normalizes both and adds one to the Berlin day's row, split by a coarse browser category
 * it derives from the User-Agent header (browser.ts). No IP address, user agent, path or single visit is stored;
 * the IP address is only held in memory for the request limit (limit.ts) and never logged, the user agent is
 * only read.
 */

export interface HerkunftRow {
  day: string;
  /** '' when only a campaign was sent. */
  domain: string;
  /** Campaign from `?von=`; '' when none. */
  von: string;
  /** Coarse category (browser.ts BROWSER); 'unbekannt' for rows counted before migration 019. */
  browser: string;
  anzahl: number;
}

export interface HerkunftStore {
  /** Adds one visit from `domain` and campaign `von` (normalized, '' when absent) with a browser category to
   * `day` (YYYY-MM-DD); at most MAX_DOMAINS_PER_DAY rows a day. The first entry of a new day deletes rows
   * older than 13 months. */
  record(day: string, domain: string, von: string, browser: string): Promise<void>;
  /** All rows since a day (YYYY-MM-DD), ordered by day, domain, campaign and browser. */
  rows(since: string): Promise<HerkunftRow[]>;
}

/** Longest host name (RFC 1035). */
export const MAX_DOMAIN = 253;
/** Distinct rows (domain, campaign and browser) a day: referrer spam cannot fill the table; known domains still count. */
export const MAX_DOMAINS_PER_DAY = 500;
/** Domains seen fewer times are only shown as a sum („andere“). */
export const MIN_SHOWN = 3;
/** Reports per IP address and window: one per tab session, so this leaves room for a school behind one address. */
export const HERKUNFT_PER_IP = 60;
export const HERKUNFT_WINDOW_MS = 15 * 60_000;
/** Rows are kept this many months. */
export const KEEP_MONTHS = 13;
/** Campaigns of our own links (ads, posts, newsletter); any other valid value counts as „sonstige“, so nobody
 * fills the table with free text. */
export const VON_ERLAUBT = ['google', 'reddit', 'mastodon', 'bluesky', 'hn', 'newsletter', 'presse'] as const;
export const VON_SONSTIGE = 'sonstige';
export const VON_MUSTER = /^[a-z0-9-]{1,32}$/;
/** Our own domain and its subdomains are no origin. */
const OWN = 'murmel.games';

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** The last label must start with a letter: no IPv4 address, no numeric top-level domain. */
const TLD = /^[a-z][a-z0-9-]*$/;

/**
 * The domain as counted: trimmed, lower case, without a final dot and a leading `www.`. null for anything
 * that is no plain host name with at least two labels (paths, ports, addresses, non-ASCII, …) and for
 * our own domain.
 */
export function normalizeDomain(raw: string): string | null {
  let d = raw.trim().toLowerCase();
  if (d.endsWith('.')) d = d.slice(0, -1);
  if (d.startsWith('www.')) d = d.slice(4);
  if (!d || d.length > MAX_DOMAIN) return null;
  const labels = d.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l)) || !TLD.test(labels[labels.length - 1])) return null;
  if (d === OWN || d.endsWith(`.${OWN}`)) return null;
  return d;
}

/** The campaign as counted: lower case; outside the allow list „sonstige“; null when it is no valid mark. */
export function normalizeVon(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (!VON_MUSTER.test(v)) return null;
  return (VON_ERLAUBT as readonly string[]).includes(v) ? v : VON_SONSTIGE;
}

/** The oldest day kept when `day` is today: the same day 13 months earlier, clamped to the month's end. */
export function oldestKept(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 - KEEP_MONTHS, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** Visits per browser category, most first. */
export type BrowserCount = { browser: string; anzahl: number }[];
export interface DomainCount {
  domain: string;
  anzahl: number;
  browser: BrowserCount;
}
export interface Zusammenfassung {
  besucher: number;
  /** All visits per browser category. */
  browser: BrowserCount;
  domains: DomainCount[];
  /** Domains below MIN_SHOWN: only how many and their sum, with the browsers of all of them together. */
  andere: { domains: number; anzahl: number; browser: BrowserCount };
  /** Visits with a campaign but without a foreign referrer. */
  ohneDomain: number;
  /** Per campaign (allow list and „sonstige“, so never personal), most first. */
  kampagnen: { von: string; anzahl: number; browser: BrowserCount }[];
}
export interface Bericht {
  /** Newest day first; only days with visits. */
  tage: (Zusammenfassung & { day: string })[];
  /** Summed over the period; a domain shown here may be below MIN_SHOWN on every single day. */
  gesamt: Zusammenfassung;
}

const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
const sorted = (m: Map<string, number>) => [...m].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));

const summe = (rows: HerkunftRow[]) => rows.reduce((n, r) => n + r.anzahl, 0);

function browserListe(rows: HerkunftRow[]): BrowserCount {
  const m = new Map<string, number>();
  for (const r of rows) add(m, r.browser, r.anzahl);
  return sorted(m).map(([browser, anzahl]) => ({ browser, anzahl }));
}

/** Rows grouped by a key ('' is left out), the largest sum first. */
function gruppen(rows: HerkunftRow[], key: (r: HerkunftRow) => string): { key: string; anzahl: number; rows: HerkunftRow[] }[] {
  const m = new Map<string, HerkunftRow[]>();
  for (const r of rows) if (key(r)) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m]
    .map(([k, rs]) => ({ key: k, anzahl: summe(rs), rows: rs }))
    .sort((a, b) => b.anzahl - a.anzahl || (a.key < b.key ? -1 : 1));
}

function zusammenfassen(rows: HerkunftRow[], min: number): Zusammenfassung {
  const all = gruppen(rows, (r) => r.domain);
  const klein = all.filter((g) => g.anzahl < min);
  return {
    besucher: summe(rows),
    browser: browserListe(rows),
    domains: all.filter((g) => g.anzahl >= min).map((g) => ({ domain: g.key, anzahl: g.anzahl, browser: browserListe(g.rows) })),
    andere: { domains: klein.length, anzahl: klein.reduce((n, g) => n + g.anzahl, 0), browser: browserListe(klein.flatMap((g) => g.rows)) },
    ohneDomain: summe(rows.filter((r) => !r.domain)),
    kampagnen: gruppen(rows, (r) => r.von).map((g) => ({ von: g.key, anzahl: g.anzahl, browser: browserListe(g.rows) })),
  };
}

/** The report of the admin statistics: per day and summed, rare domains only as a sum. */
export function bericht(rows: HerkunftRow[], min = MIN_SHOWN): Bericht {
  const days = new Map<string, HerkunftRow[]>();
  for (const r of rows) days.set(r.day, [...(days.get(r.day) ?? []), r]);
  return {
    tage: [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([day, r]) => ({ day, ...zusammenfassen(r, min) })),
    gesamt: zusammenfassen(rows, min),
  };
}

export function herkunftRoutes(
  app: FastifyInstance,
  opts: { store: HerkunftStore; mayRead: (req: FastifyRequest) => boolean; now: () => Date },
): void {
  const { store, mayRead, now } = opts;
  const ipLimit = new RateLimit(HERKUNFT_PER_IP, HERKUNFT_WINDOW_MS);

  app.post<{ Body: { domain?: string; von?: string } }>(
    '/api/herkunft',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          minProperties: 1,
          properties: { domain: { type: 'string', minLength: 1, maxLength: MAX_DOMAIN + 1 }, von: { type: 'string', minLength: 1, maxLength: 40 } },
        },
      },
    },
    async (req, reply) => {
      // at least one of the two; each one sent must be valid
      const { domain: d, von: v } = req.body;
      const domain = d === undefined ? '' : normalizeDomain(d);
      const von = v === undefined ? '' : normalizeVon(v);
      if (domain === null || von === null || (!domain && !von)) return reply.code(400).send({ error: 'ungültige Domain' });
      // too many reports from one address: dropped without a log line (the page ignores the answer)
      if (!ipLimit.take(req.ip, now().getTime())) return reply.code(429).send({ error: 'Zu viele Anfragen. Bitte warte ein paar Minuten.' });
      try {
        // only the category is passed on; the header itself is neither stored nor logged
        await store.record(berlinDay(now()), domain, von, browserKategorie(req.headers['user-agent']));
      } catch (err) {
        // The page never waits for the answer; a lost count is no error for the visitor.
        req.log.error({ err }, 'herkunft failed');
      }
      return reply.code(204).send();
    },
  );

  // Reading: signed-in admins or the STATS_TOKEN, like /api/statistik.
  app.get<{ Querystring: { tage?: string } }>('/api/statistik/herkunft', async (req, reply) => {
    if (!mayRead(req)) return reply.code(401).send({ error: 'nicht berechtigt' });
    const days = Math.min(Math.max(Math.trunc(Number(req.query.tage ?? 30)) || 30, 1), 366);
    const since = berlinDay(new Date(now().getTime() - (days - 1) * 86_400_000));
    reply.header('Cache-Control', 'no-store');
    return bericht(await store.rows(since));
  });
}
