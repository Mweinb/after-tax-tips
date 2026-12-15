<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { fixed, formatMoney } from '../lib/format';
</script>

<div class="card">
  <div class="flex justify-between items-center mb-4">
    <h1>Outstanding TIPS</h1>
    <p class="text-secondary">TIPS Last Updated: {app.market?.tipsFetched}</p>
    {#if app.market?.pricesFetched}
      <p class="text-secondary">Prices approximate as of {app.market.pricesFetched}</p>
    {/if}
    <p class="text-secondary">Source: US Treasury Fiscal Data &amp; FedInvest</p>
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
  .price-cell {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
