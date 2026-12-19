export const FEDINVEST_URL = 'https://www.treasurydirect.gov/GA-FI/FedInvest/todaySecurityPriceDetail';
export const FEDINVEST_HISTORICAL_URL = 'https://www.treasurydirect.gov/GA-FI/FedInvest/selectSecurityPriceDate.htm';

const MONTHS: Record<string, number> = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
};

/** Extract the "Prices For:" date from FedInvest HTML as YYYY-MM-DD, or null if absent. */
export function extractFedInvestPriceDate(html: string): string | null {
  const m1 = html.match(/Prices For:\s+(\d{4})\s+([A-Za-z]{3})\s+(\d{1,2})/);
  if (m1) {
    const mon = MONTHS[m1[2]];
    if (!mon) return null;
    return `${m1[1]}-${String(mon).padStart(2, '0')}-${String(Number(m1[3])).padStart(2, '0')}`;
  }
  const m2 = html.match(/Prices For:\s+([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})/);
  if (m2) {
    const mon = MONTHS[m2[1]];
    if (!mon) return null;
    return `${m2[3]}-${String(mon).padStart(2, '0')}-${String(Number(m2[2])).padStart(2, '0')}`;
  }
  return null;
}

/** Extract a form's action URL and input name/value pairs (including _csrf) by id from FedInvest HTML. */
function extractFormById(html: string, formId: string, baseUrl: string): { url: string; body: URLSearchParams } | null {
  const formRegex = new RegExp(`<form([^>]*id="${formId}"[^>]*)>([\\s\\S]*?)<\\/form>`, 'i');
  const formMatch = html.match(formRegex);
  if (!formMatch) return null;
  const actionMatch = formMatch[1].match(/action="([^"]+)"/i);
  if (!actionMatch) return null;

  const body = new URLSearchParams();
  for (const inputTag of formMatch[2].matchAll(/<input[^>]*name="([^"]+)"[^>]*>/gi)) {
    const valueMatch = inputTag[0].match(/value="([^"]*)"/i);
    body.set(inputTag[1], valueMatch ? valueMatch[1] : '');
  }
  return { url: new URL(actionMatch[1], baseUrl).toString(), body };
}

/** Extract the CSVFormat form action URL and hidden inputs (including _csrf) from FedInvest HTML. */
export function extractCsvForm(html: string, baseUrl: string = FEDINVEST_URL): { url: string; body: URLSearchParams } | null {
  return extractFormById(html, 'CSVFormat', baseUrl);
}

/** Extract the Historical Prices date selection form (fromToDate) from FedInvest HTML. */
export function extractHistoricalDateForm(
  html: string,
  baseUrl: string = FEDINVEST_HISTORICAL_URL,
): { url: string; body: URLSearchParams } | null {
  return extractFormById(html, 'fromToDate', baseUrl);
}

export interface FedInvestPrice {
  bid_price: number | null;
  ask_price: number | null;
}

/**
 * Parse FedInvest CSV price rows and return a map of CUSIP -> { bid_price, ask_price } for TIPS.
 * Bid comes from BUY and Ask comes from SELL. If only one is present, the other is null.
 * If both BUY and SELL are missing/0, END OF DAY is used for both.
 */
export function parseFedInvestTipsPrices(csvText: string): Map<string, FedInvestPrice> {
  const prices = new Map<string, FedInvestPrice>();
  for (const rawLine of csvText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!/^[A-Z0-9]{9},/.test(line)) continue;
    const c = line.split(',').map((s) => s.trim());
    if (c[1] !== 'TIPS') continue;
    const buy = parseFloat(c[5]) || 0;
    const sell = parseFloat(c[6]) || 0;
    const eod = parseFloat(c[7]) || 0;
    let bid_price: number | null = buy > 0 && isFinite(buy) ? buy : null;
    let ask_price: number | null = sell > 0 && isFinite(sell) ? sell : null;
    if (bid_price === null && ask_price === null && eod > 0 && isFinite(eod)) {
      bid_price = eod;
      ask_price = eod;
    }
    if (bid_price !== null || ask_price !== null) {
      prices.set(c[0], { bid_price, ask_price });
    }
  }
  return prices;
}
