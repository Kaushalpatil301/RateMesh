# ratemesh-client

Zero-dependency JavaScript/TypeScript client for [RateMesh](https://github.com/Kaushalpatil301/RateMesh) servers. Works in Node.js 18+ and modern browsers.

## Usage

```js
import { RateMeshClient, RateMeshError } from 'ratemesh-client';

const client = new RateMeshClient({
  baseUrl: 'http://localhost:3001',
  timeoutMs: 5000
});

try {
  const data = await client.getRates({
    base: 'USD',
    symbols: ['EUR', 'GBP', 'INR'],
    amount: 250
  });
  console.log(data.rates, data.converted, data.meta.sourcesOk);
} catch (err) {
  if (err instanceof RateMeshError) {
    console.error(err.code, err.status, err.message);
  }
  throw err;
}
```

## API
- `new RateMeshClient({ baseUrl, timeoutMs, fetch })`
- `client.getRates({ base, symbols, amount, intent, signal })`
- `client.getHealth({ signal })`
- `client.getReadiness({ signal })`
- `client.getMetrics({ signal })`
- `createClient(options)`

## Tests
```bash
npm test
```

## License
MIT
