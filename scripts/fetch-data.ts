/**
 * Fetch TIPS (US Treasury Fiscal Data) and CPI-U (FRED) data and write the
 * snapshots the static site loads at runtime:
 *
 *   public/data/tips.json   { fetched, data: TipsIssue[] }
 *   public/data/cpi.json    { fetched, data: CpiPoint[] }
 *
 * Requires FRED_API_KEY in the environment (or in a .env file).
 * Run with: npm run fetch-data
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { filterUnmaturedTips } from '../src/lib/data';
import {
  extractCsvForm,
  extractFedInvestPriceDate,
  extractHistoricalDateForm,
  FEDINVEST_HISTORICAL_URL,
  FEDINVEST_URL,
  parseFedInvestTipsPrices,
  type FedInvestPrice,
} from '../src/lib/fedinvest';

const TIPS_URL =
  'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/tips_cpi_data_summary';
const CPI_URL = 'https://api.stlouisfed.org/fred/series/observations';
const CPI_START = '1997-01-01';

// FRED has no October 2025 CPI (government shutdown). Use the value midway
// between September 2025 (324.800) and November 2025 (324.122).
const HARD_CODED_CPI: Record<string, number> = { '2025-10-01': 324.461 };

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/data');

function loadDotEnv() {
  const envPath = resolve(root, '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${url.replace(/api_key=[^&]+/, 'api_key=***')}`);
  return res.json();
}

async function fetchTips() {
  const records: any[] = [];
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({
      'page[size]': '100',
      'page[number]': String(page),
      sort: '-maturity_date',
    });
    const body = await getJson(`${TIPS_URL}?${params}`);
    records.push(...(body.data ?? []));
    const totalPages = Number(body.meta?.['total-pages'] ?? 1);
    if (page >= totalPages) break;
  }
  const byCusip = new Map<string, object>();
  for (const r of records) {
    if (!r.cusip || byCusip.has(r.cusip)) continue;
    byCusip.set(r.cusip, {
      cusip: r.cusip,
      dated_date: r.dated_date,
      maturity_date: r.maturity_date,
      coupon_rate: parseFloat(r.interest_rate),
      ref_cpi: parseFloat(r.ref_cpi_on_dated_date),
    });
  }
  const tips = [...byCusip.values()] as { maturity_date: string; coupon_rate: number; ref_cpi: number }[];
  const valid = tips.filter((t) => t.maturity_date && isFinite(t.coupon_rate) && isFinite(t.ref_cpi) && t.ref_cpi > 0);
  return filterUnmaturedTips(valid).sort((a, b) => a.maturity_date.localeCompare(b.maturity_date));
}

async function fetchCpi(apiKey: string) {
  const params = new URLSearchParams({
    series_id: 'CPIAUCNS',
    api_key: apiKey,
    file_type: 'json',
    sort_order: 'asc',
    observation_start: CPI_START,
  });
  const body = await getJson(`${CPI_URL}?${params}`);
  const cpi = new Map<string, number>();
  for (const obs of body.observations ?? []) {
    const value = parseFloat(obs.value);
    if (obs.date && isFinite(value)) cpi.set(obs.date, value);
  }
  for (const [date, value] of Object.entries(HARD_CODED_CPI)) if (!cpi.has(date)) cpi.set(date, value);
  return [...cpi.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([as_of_date, cpi_value]) => ({ as_of_date, cpi_value }));
}

function mergeCookies(existing: string, res: Response): string {
  const map = new Map<string, string>();
  for (const part of existing.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq > 0) map.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
  }
  for (const raw of res.headers.getSetCookie()) {
    const pair = raw.split(';')[0].trim();
    const eq = pair.indexOf('=');
    if (eq > 0) map.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

interface FedInvestResult {
  prices: Map<string, FedInvestPrice>;
  priceDate: string;
}

async function downloadCsvPrices(html: string, cookies: string, baseUrl: string): Promise<FedInvestResult | null> {
  const priceDate = extractFedInvestPriceDate(html);
  if (!priceDate) return null;

  const form = extractCsvForm(html, baseUrl);
  if (!form) throw new Error('Could not find CSVFormat form in FedInvest HTML');

  const csvRes = await fetch(form.url, {
    method: 'POST',
    headers: { Cookie: cookies, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.body,
    signal: AbortSignal.timeout(30_000),
  });
  if (!csvRes.ok) throw new Error(`CSV ${csvRes.status} ${csvRes.statusText}`);

  const prices = parseFedInvestTipsPrices(await csvRes.text());
  console.log(`Fetched ${prices.size} TIPS prices from FedInvest (for ${priceDate})`);
  return { prices, priceDate };
}

async function fetchFedInvestPrices(): Promise<FedInvestResult | null> {
  try {
    const htmlRes = await fetch(FEDINVEST_URL, { signal: AbortSignal.timeout(30_000) });
    if (!htmlRes.ok) throw new Error(`${htmlRes.status} ${htmlRes.statusText}`);
    const html = await htmlRes.text();
    const cookies = mergeCookies('', htmlRes);

    const todayResult = await downloadCsvPrices(html, cookies, FEDINVEST_URL);
    if (todayResult) return todayResult;

    console.warn('FedInvest current-day prices not published yet; falling back to latest historical price date');
    const histRes = await fetch(FEDINVEST_HISTORICAL_URL, { signal: AbortSignal.timeout(30_000) });
    if (!histRes.ok) throw new Error(`Historical page ${histRes.status} ${histRes.statusText}`);
    const histHtml = await histRes.text();
    const histCookies = mergeCookies('', histRes);

    const dateForm = extractHistoricalDateForm(histHtml, FEDINVEST_HISTORICAL_URL);
    if (!dateForm) throw new Error('Could not find fromToDate form in FedInvest historical HTML');

    const detailRes = await fetch(dateForm.url, {
      method: 'POST',
      headers: { Cookie: histCookies, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: dateForm.body,
      signal: AbortSignal.timeout(30_000),
    });
    if (!detailRes.ok) throw new Error(`Historical detail ${detailRes.status} ${detailRes.statusText}`);
    const detailHtml = await detailRes.text();
    const detailCookies = mergeCookies(histCookies, detailRes);

    const histResult = await downloadCsvPrices(detailHtml, detailCookies, FEDINVEST_HISTORICAL_URL);
    if (!histResult) {
      console.warn('FedInvest historical prices page did not contain a price date; skipping price update');
      return null;
    }
    return histResult;
  } catch (e) {
    console.warn(`FedInvest price fetch failed: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

function loadExistingPrices(): { prices: Map<string, FedInvestPrice>; pricesFetched: string | null } {
  const prices = new Map<string, FedInvestPrice>();
  let pricesFetched: string | null = null;
  const tipsPath = resolve(outDir, 'tips.json');
  if (!existsSync(tipsPath)) return { prices, pricesFetched };
  try {
    const existing = JSON.parse(readFileSync(tipsPath, 'utf8'));
    if (typeof existing.prices_fetched === 'string') pricesFetched = existing.prices_fetched;
    for (const t of existing.data ?? []) {
      const bid_price = typeof t?.bid_price === 'number' && isFinite(t.bid_price) ? t.bid_price : null;
      const ask_price = typeof t?.ask_price === 'number' && isFinite(t.ask_price) ? t.ask_price : null;
      if (t?.cusip && (bid_price !== null || ask_price !== null)) {
        prices.set(t.cusip, { bid_price, ask_price });
      }
    }
  } catch {
    // ignore corrupt existing snapshot
  }
  return { prices, pricesFetched };
}

async function main() {
  loadDotEnv();
  const apiKey = process.env.FRED_API_KEY;
  if (!apiKey) throw new Error('FRED_API_KEY is not set (environment or .env)');

  const [tips, cpi, fedInvestPrices] = await Promise.all([fetchTips(), fetchCpi(apiKey), fetchFedInvestPrices()]);
  if (tips.length === 0) throw new Error('No TIPS records returned');
  if (cpi.length === 0) throw new Error('No CPI observations returned');

  const fetched = new Date().toISOString().slice(0, 10);
  const hasFreshPrices = fedInvestPrices !== null && fedInvestPrices.prices.size > 0;
  const existing = hasFreshPrices ? null : loadExistingPrices();
  const prices = hasFreshPrices ? fedInvestPrices.prices : existing!.prices;
  const prices_fetched = hasFreshPrices ? fedInvestPrices.priceDate : existing!.pricesFetched;
  const tipsWithPrices = tips.map((t: any) => {
    const p = prices.get(t.cusip);
    return { ...t, bid_price: p?.bid_price ?? null, ask_price: p?.ask_price ?? null };
  });

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'tips.json'), JSON.stringify({ fetched, prices_fetched, data: tipsWithPrices }));
  writeFileSync(resolve(outDir, 'cpi.json'), JSON.stringify({ fetched, data: cpi }));
  console.log(`Wrote ${tipsWithPrices.length} TIPS and ${cpi.length} CPI observations to ${outDir}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
