# Stellar Asset Radar

**Before you buy a Stellar token, see what its issuer can do to your balance.**

Every Stellar asset carries issuer flags. With `AUTH_REVOCABLE` the issuer can freeze any holder. With `AUTH_CLAWBACK_ENABLED` it can pull tokens straight out of your wallet. Wallets and DEX screens rarely show this. Price charts never do.

Stellar Asset Radar turns those facts into a verdict that people, AI agents and smart contracts can use:

| Part | What it does |
| --- | --- |
| **Scanner** (`api/src/scan.js`) | Reads Horizon and the issuer's `stellar.toml` and gives two scores: **control** (0-100, the issuer's power over holders) and **trust** (0-100, the public evidence behind the issuer: domain, toml listing, holders, liquidity, age). The verdict is `LOW`, `CAUTION` or `DANGER`. |
| **Radar Registry** (Soroban contract) | An on-chain record of verdicts keyed by the asset's Stellar Asset Contract address. Approved attesters write. Anyone can read `report(asset)` or call `is_safe(asset, max_age)`. |
| **Guarded Vault** (Soroban contract) | A minimal vault that refuses deposits of any token the registry does not hold a fresh, non-DANGER verdict for. It shows that one cross-contract call adds issuer-risk checks to any protocol. Withdrawals never check, so users can always leave. |
| **x402 paid API** | `GET /api/attest` costs $0.01 in test USDC over [x402](https://x402.org) on Stellar. An agent pays, the asset is scanned, and the verdict is written on-chain. No account, no API key. |
| **Web UI + CLI** | Scan any mainnet or testnet asset in the browser or the terminal. |

**Who it's for:** wallet and DEX builders who want a risk badge, protocols that list long-tail assets (vaults, lending, launchpads), AI trading agents that need a machine-readable "is this token a trap?" check, and everyday holders.

### Why two scores and not one

A single "risk score" flags USDC as dangerous, because Circle can freeze balances. That is true, but it's not a rug. Radar separates **what the issuer can do** from **how much we know about the issuer**:

- High control + low trust = `DANGER` (anonymous issuer that can freeze or claw back)
- High control + high trust = `CAUTION` (regulated asset, for example USDC)
- Low control + low trust = `CAUTION` (harmless but unknown)
- Low control + high trust = `LOW`

Real mainnet results, from `node src/cli.js <CODE> <ISSUER> mainnet`:

| Asset | Control | Trust | Verdict |
| --- | --- | --- | --- |
| USDC (Circle) | 45 | 100 | CAUTION: revocable, but publicly identified |
| AQUA (Aquarius) | 0 | 100 | LOW |
| yXLM (Ultra Capital) | 15 | 100 | LOW |
| RUG (testnet demo) | 90 | 0 | DANGER |

## It runs on Stellar testnet

Everything below is live and verifiable. Full list in [DEPLOYMENTS.md](DEPLOYMENTS.md).

| Item | Address or transaction |
| --- | --- |
| Radar Registry | [`CDOKVOKB32CDUCLRZNW5BKEEQ2HTRY62KXP6L3SZPVH65T3UMQR6TV5F`](https://stellar.expert/explorer/testnet/contract/CDOKVOKB32CDUCLRZNW5BKEEQ2HTRY62KXP6L3SZPVH65T3UMQR6TV5F) |
| Guarded Vault | [`CBRL25YW75H3WQDKWMXM4CWMNKCFTFDMNCMIR45TKV4HYLHWHOPRLCRL`](https://stellar.expert/explorer/testnet/contract/CBRL25YW75H3WQDKWMXM4CWMNKCFTFDMNCMIR45TKV4HYLHWHOPRLCRL) |
| GOOD verdict written (CAUTION) | [90080b71…](https://stellar.expert/explorer/testnet/tx/90080b711dfbf313032eab2ce59ef7ed5f5e216d870448c71f8e9fcb6e1f093c) |
| RUG verdict written (DANGER) | [40c77198…](https://stellar.expert/explorer/testnet/tx/40c77198433411702aaf361b6198077c75dd0366f2b75f9f5561d716871be1c3) |
| GOOD deposit accepted by the vault | [a59f01d0…](https://stellar.expert/explorer/testnet/tx/a59f01d0985d4469eb93fc314a9d72ca3a34c61164b52b1b709d4af1cce17b3a) |
| RUG deposit refused | `Error(Contract, #1) UnsafeAsset` during simulation, so it never reaches the ledger |
| RUG issuer claws back 500 RUG from the user | [701a5462…](https://stellar.expert/explorer/testnet/tx/701a5462181e4437f1947a644921da96c31dd8e313365e247065532274a45848) |
| Agent pays 0.01 USDC over x402 | [838807d5…](https://stellar.expert/explorer/testnet/tx/838807d5bd7a7af63bef19f08919f97dd904f85d733446f9a8f23ebc48e16950) |
| …and gets the verdict written on-chain | [7c954dc1…](https://stellar.expert/explorer/testnet/tx/7c954dc148362d0e9b2f8233475b06d02dd78b4e2ac6efa5eeffb8a0ed849ede) |

## How to run

You need Node 20+ (22 tested). For the contracts you also need Rust with the `wasm32v1-none` target and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) (v23+, 30.1.0 tested).

### 1. Scanner and web UI (no keys needed)

```bash
cd api
npm install
npm test                 # 8 scanner tests, no network
npm start                # http://localhost:8787
```

Open http://localhost:8787 and click an example, or use the CLI:

```bash
node src/cli.js USDC GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN mainnet
node src/cli.js RUG GDW7WKUHQFJX6V5OUXFNUEHPDGXLXHYLYYJZ2M3GTJEM6FH6RZITZLVS testnet
```

The free endpoints read the deployed testnet registry, so `GET /api/report?code=RUG&issuer=GDW7…` works out of the box.

### 2. Contracts

```bash
cargo test                       # 10 tests: registry (6) + guarded vault (4)
stellar contract build           # builds both .wasm files
```

To deploy your own copy:

```bash
stellar keys generate admin --network testnet --fund
stellar keys generate attester --network testnet --fund
REG=$(stellar contract deploy --wasm target/wasm32v1-none/release/radar_registry.wasm \
      --source admin --network testnet -- --admin $(stellar keys address admin))
stellar contract deploy --wasm target/wasm32v1-none/release/guarded_vault.wasm \
      --source admin --network testnet -- --registry $REG --max_age 17280
stellar contract invoke --id $REG --source admin --network testnet -- \
      set_attester --attester $(stellar keys address attester) --enabled true
```

Then set `REGISTRY_ID` and `VAULT_ID` for the API (see `.env.example`).

### 3. Full demo: on-chain verdicts, guarded vault, clawback, x402

```bash
cd api
export DEMO_USER_SECRET=S...       # a funded testnet account
npm run demo:setup                 # creates GOOD (no powers, locked issuer) and RUG (revocable + clawback)
for c in GOOD RUG; do stellar contract asset deploy --asset $c:<ISSUER> --source admin --network testnet; done

export ATTESTER_SECRET=S...        # an approved attester
node src/cli.js GOOD <ISSUER> testnet --attest
node src/cli.js RUG  <ISSUER> testnet --attest
npm run demo:vault                 # GOOD accepted, RUG refused, then RUG is clawed back

export PAY_TO=G...                 # receives x402 payments, needs a USDC trustline
npm start &
export AGENT_SECRET=S...           # the paying agent
node scripts/get-test-usdc.js      # swaps 50 test XLM for test USDC
npm run agent -- RUG <ISSUER>      # HTTP 402, pays 0.01 USDC, HTTP 200 + on-chain verdict
```

Expected `demo:vault` output:

```
GOOD: deposited, vault balance 1000000000 -> https://stellar.expert/explorer/testnet/tx/…
RUG: vault refused the deposit -> Error(Contract, #1) UnsafeAsset
RUG issuer clawed back 500 RUG from the user -> https://stellar.expert/explorer/testnet/tx/…
```

## API

| Endpoint | Cost | Returns |
| --- | --- | --- |
| `GET /api/scan?code=&issuer=&network=mainnet\|testnet` | free | `{ verdict, control, trust, flags, summary, reasons[], facts }` |
| `GET /api/report?code=&issuer=` | free | Verdict stored in the registry and its age in ledgers |
| `GET /api/attest?code=&issuer=` | $0.01 USDC via x402 (testnet) | Scan result + `onchain.tx` |
| `GET /api/health` | free | Network, registry, whether paid attest is on |

### Contract interface

```rust
// Radar Registry
fn set_attester(attester: Address, enabled: bool)            // admin only
fn attest(attester: Address, asset: Address, control: u32, trust: u32,
          flags: u32, verdict: Verdict) -> Result<Report, Error> // approved attesters only
fn report(asset: Address) -> Option<Report>
fn is_safe(asset: Address, max_age: u32) -> bool               // false if unknown, DANGER or stale

// Guarded Vault
fn deposit(user: Address, token: Address, amount: i128) -> Result<i128, Error> // UnsafeAsset = #1
fn withdraw(user: Address, token: Address, amount: i128) -> Result<i128, Error>
fn balance(user: Address, token: Address) -> i128
```

Events: `Attested { asset, verdict, control, trust }`, `AttesterSet`, `Deposited`, `Withdrawn`.

### Flag bits

| Bit | Meaning |
| --- | --- |
| 1 | Clawback enabled |
| 2 | Authorization revocable (freeze) |
| 4 | Authorization required |
| 8 | Issuer not locked and flags not immutable |
| 16 | No home domain |
| 32 | Home domain's stellar.toml does not list the asset |
| 64 | No order book or pool liquidity |
| 128 | Issuer account less than 7 days old |
| 256 | Fewer than 10 holders |

## Honest limits

- **Testnet only on-chain.** The scanner reads mainnet fine, but the registry, vault and x402 endpoint are deployed on testnet.
- **One trusted attester.** The admin approves scanner keys. A production version would use several independent attesters and a quorum.
- **Clawback nuance.** Clawback only applies to trustlines created while the flag was on. Radar reports the issuer's current flags and doesn't check each holder's trustline yet.
- **Holder concentration isn't scored yet.** Horizon has no "top holders" endpoint, so it needs an indexer.
- **The scoring weights are hand-set** and documented in `score()`. They're a starting point, not a model.
- The x402 payment goes through the public x402.org facilitator, which supports `stellar:testnet` with sponsored fees.

## Repo layout

```
contracts/radar_registry   Soroban verdict registry + tests
contracts/guarded_vault    Soroban vault gated by the registry + tests
api/src                    scanner, registry client, CLI, HTTP server with x402
api/scripts                testnet demo scripts (assets, vault, x402 agent, test USDC)
api/public                 web UI
```

## License

MIT
