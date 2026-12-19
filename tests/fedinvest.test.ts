import { describe, expect, it } from 'vitest';
import {
  extractCsvForm,
  extractFedInvestPriceDate,
  extractHistoricalDateForm,
  parseFedInvestTipsPrices,
} from '../src/lib/fedinvest';

describe('extractFedInvestPriceDate', () => {
  it('parses YYYY Mon D format', () => {
    expect(extractFedInvestPriceDate('<div>Prices For: 2026 Mar 23</div>')).toBe('2026-03-23');
  });

  it('parses Mon D, YYYY format', () => {
    expect(extractFedInvestPriceDate('<div>Prices For: Dec 5, 2026</div>')).toBe('2026-12-05');
  });

  it('returns null when Prices For: is absent', () => {
    expect(extractFedInvestPriceDate('<div>No prices published</div>')).toBeNull();
  });
});

describe('extractCsvForm', () => {
  it('extracts action URL and hidden inputs including _csrf', () => {
    const html = `
      <form id="CSVFormat" action="/GA-FI/FedInvest/todaySecurityPriceDetail.csv" method="post">
        <input type="hidden" name="_csrf" value="abc-123" />
        <input type="hidden" name="priceDate" value="2026-12-15" />
      </form>
    `;
    const form = extractCsvForm(html);
    expect(form).not.toBeNull();
    expect(form!.url).toBe('https://www.treasurydirect.gov/GA-FI/FedInvest/todaySecurityPriceDetail.csv');
    expect(form!.body.get('_csrf')).toBe('abc-123');
    expect(form!.body.get('priceDate')).toBe('2026-12-15');
  });
});

describe('extractHistoricalDateForm', () => {
  it('extracts action URL, pre-filled priceDate, and _csrf from fromToDate form', () => {
    const html = `
      <form id="fromToDate" action="/GA-FI/FedInvest/selectSecurityPriceDate" method="post">
        <input id="priceDate" name="priceDate" type="date" value="2026-12-18" required="required" />
        <input type="submit" value="Show Prices" class="action" name="submit" />
        <input type="hidden" name="_csrf" value="xyz-789" />
      </form>
    `;
    const form = extractHistoricalDateForm(html);
    expect(form).not.toBeNull();
    expect(form!.url).toBe('https://www.treasurydirect.gov/GA-FI/FedInvest/selectSecurityPriceDate');
    expect(form!.body.get('priceDate')).toBe('2026-12-18');
    expect(form!.body.get('submit')).toBe('Show Prices');
    expect(form!.body.get('_csrf')).toBe('xyz-789');
  });

  it('returns null when fromToDate form is absent', () => {
    expect(extractHistoricalDateForm('<form id="other"></form>')).toBeNull();
  });
});

describe('parseFedInvestTipsPrices', () => {
  const sampleCsv = [
    'CUSIP,SECURITY TYPE,RATE,MATURITY DATE,CALL DATE,BUY,SELL,END OF DAY',
    '912828V49,TIPS,0.375,01/15/2027,,99.125000,99.187500,99.156250',
    '91282CEJ6,TIPS,0.125,04/15/2027,,0,98.500000,98.400000',
    '9128282L3,TIPS,0.375,07/15/2027,,97.750000,0,97.800000',
    '91282CFR7,TIPS,1.625,10/15/2027,,,,100.250000',
    '912810PV4,TIPS,1.750,01/15/2028,,0,0,',
    '912828ZZ9,MARKET BASED NOTE,4.000,11/15/2028,,101.000,101.100,101.050',
    'Footer line',
  ].join('\n');

  it('keeps only TIPS rows and maps BUY/SELL with EOD fallback when both are missing', () => {
    const prices = parseFedInvestTipsPrices(sampleCsv);
    expect(prices.get('912828V49')).toEqual({ bid_price: 99.125, ask_price: 99.1875 });
    expect(prices.get('91282CEJ6')).toEqual({ bid_price: null, ask_price: 98.5 });
    expect(prices.get('9128282L3')).toEqual({ bid_price: 97.75, ask_price: null });
    expect(prices.get('91282CFR7')).toEqual({ bid_price: 100.25, ask_price: 100.25 });
    expect(prices.has('912810PV4')).toBe(false);
    expect(prices.has('912828ZZ9')).toBe(false);
    expect(prices.size).toBe(4);
  });
});
