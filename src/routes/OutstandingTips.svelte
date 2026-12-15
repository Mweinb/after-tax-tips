<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { fixed, formatMoney } from '../lib/format';
</script>

<div class="card">
  <div class="tips-header mb-4">
    <h1 style="margin-bottom: 0;">Outstanding TIPS</h1>
    <div class="tips-meta">
      <span class="meta-pill">
        <span class="text-secondary">TIPS Last Updated:</span>
        <strong>{app.market?.tipsFetched ?? '—'}</strong>
      </span>
      {#if app.market?.pricesFetched}
        <span class="meta-pill">
          <span class="text-secondary">Prices approximate as of:</span>
          <strong>{app.market.pricesFetched}</strong>
        </span>
      {/if}
      <span class="meta-pill">
        <span class="text-secondary">Source:</span>
        <strong>US Treasury Fiscal Data &amp; FedInvest</strong>
      </span>
    </div>
  </div>

  <div class="table-container" style="max-height: 600px;">
    <table id="tipsTable">
      <thead>
        <tr>
          <th>CUSIP</th>
          <th>Dated Date</th>
          <th>Maturity Date</th>
          <th>Coupon Rate (%)</th>
          <th>Ref CPI</th>
          <th>Index Ratio</th>
          <th class="text-right">Bid Price</th>
          <th class="text-right">Ask Price</th>
        </tr>
      </thead>
      <tbody>
        {#each app.tips as tip (tip.cusip)}
          <tr>
            <td>{tip.cusip}</td>
            <td>{tip.dated_date}</td>
            <td>{tip.maturity_date}</td>
            <td>{fixed(tip.coupon_rate, 3)}</td>
            <td>{fixed(tip.ref_cpi, 5)}</td>
            <td>{fixed(tip.index_ratio, 5)}</td>
            <td class="text-right price-cell">{tip.adjusted_bid_price != null ? `$${formatMoney(tip.adjusted_bid_price)}` : '---'}</td>
            <td class="text-right price-cell">{tip.adjusted_ask_price != null ? `$${formatMoney(tip.adjusted_ask_price)}` : '---'}</td>
          </tr>
        {:else}
          <tr><td colspan="8" class="text-center">No TIPS data available.</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>

<style>
  .tips-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem 1.5rem;
  }

  .tips-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }

  .meta-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.75rem;
    background-color: var(--bg-primary);
    border: 1px solid var(--border-color);
    border-radius: var(--radius-full);
    font-size: 0.85rem;
    color: var(--text-primary);
  }

  .price-cell {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
