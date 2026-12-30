// Minimal Node.js 18+ client example for a running RateMesh instance.
// Usage: node examples/node-client.js

const BASE_URL = process.env.RATEMESH_URL || 'http://localhost:3001';

async function getRates({ base = 'USD', symbols = ['EUR', 'GBP', 'INR'], amount = 100 } = {}) {
  const params = new URLSearchParams({
    base,
    symbols: symbols.join(','),
    amount: String(amount)
  });

  const res = await fetch(`${BASE_URL}/api/rates?${params}`);
  const payload = await res.json();

  if (!res.ok) {
    throw new Error(`${payload.code || res.status}: ${payload.error || 'Request failed'}`);
  }

  return payload;
}

const data = await getRates();
console.log(`Base: ${data.base} (status: ${data.meta.status}, sources: ${data.meta.sourcesOk.join(', ')})`);
for (const [currency, quote] of Object.entries(data.rates)) {
  const flag = quote.disputed ? ' [median consensus]' : '';
  console.log(`  1 ${data.base} = ${quote.rate.toFixed(4)} ${currency} (${data.amount} -> ${data.converted[currency]})${flag}`);
}
