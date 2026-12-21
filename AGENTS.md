# AGENTS.md

Instructions for AI agents and judges running this repo.

## Zero-install check

The scanner, UI and free API run at https://stellar-asset-radar.onrender.com (free host, may take ~1 minute to wake):

```bash
curl "https://stellar-asset-radar.onrender.com/api/report?code=RUG&issuer=GDW7WKUHQFJX6V5OUXFNUEHPDGXLXHYLYYJZ2M3GTJEM6FH6RZITZLVS"
```

The paid `/api/attest` endpoint is off on the hosted copy (no keys are stored there); run it locally as in the README.

## Fastest local check (no keys, about 1 minute)

```bash
cd api && npm install && npm test && npm start    # Node 22.12+
# in another shell:
curl "http://localhost:8787/api/scan?code=USDC&issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&network=mainnet"
curl "http://localhost:8787/api/report?code=RUG&issuer=GDW7WKUHQFJX6V5OUXFNUEHPDGXLXHYLYYJZ2M3GTJEM6FH6RZITZLVS"
```

The second call reads the verdict stored in the deployed testnet Radar Registry.

## Contracts

```bash
cargo test            # needs Rust; 14 tests
stellar contract build
```

## Environment variables (all optional; defaults point at the testnet deployment)

| Var | Purpose |
| --- | --- |
| `REGISTRY_ID`, `VAULT_ID` | Contract IDs (defaults in `api/src/config.js`) |
| `ATTESTER_SECRET` | Approved attester key; needed only to write verdicts |
| `PAY_TO` | Address that receives x402 payments; turns on `/api/attest` |
| `ATTEST_PRICE` | Default `$0.01` |
| `FACILITATOR_URL` | Default `https://x402.org/facilitator` |
| `PORT` | Default `8787` |
| `NETWORK` | `testnet` (default) or `mainnet` for the registry; the paid endpoint is testnet only |
| `MAINNET_RPC_URL` | Soroban RPC URL, required when `NETWORK=mainnet` |
| `READ_AS` | Any funded account, used as the source for read-only simulations |
| `TRUST_PROXY` | Express `trust proxy` hop count when running behind a proxy (default `0`), so rate limits see the real client IP |

Never commit secrets. `.env`, keys and `demo-assets.json` are gitignored.

## Using it as an agent tool

Call `GET /api/scan` before buying or accepting any Stellar asset. Treat `verdict: "DANGER"` as do-not-touch, and `CAUTION` with `control >= 40` as "issuer can freeze or claw back; acceptable only for identified, regulated issuers". To get a verdict that on-chain contracts can read, pay `GET /api/attest` over x402 (`stellar:testnet`, USDC).
