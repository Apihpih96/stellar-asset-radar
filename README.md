# Stellar Asset Radar

**Before you buy a Stellar token, see what its issuer can do to your balance.**

**Live demo:** https://stellar-asset-radar.onrender.com (free host: the first load after a quiet spell can take about a minute while it wakes up)

Demo video (1:49): https://youtu.be/ACPRvUOIido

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
| Radar Registry | [`CA2EX33FGC4D55L4BKJLX7CH7GS5FDBCMQE3DJU5BICB3WBOSMGP3N2A`](https://stellar.expert/explorer/testnet/contract/CA2EX33FGC4D55L4BKJLX7CH7GS5FDBCMQE3DJU5BICB3WBOSMGP3N2A) |
| Guarded Vault | [`CCIFRVEFT7IBDFCCDQCHV53W6ICYDSHZ6HAZMYSFDMTOLPNFGDS6HMWR`](https://stellar.expert/explorer/testnet/contract/CCIFRVEFT7IBDFCCDQCHV53W6ICYDSHZ6HAZMYSFDMTOLPNFGDS6HMWR) |
| GOOD verdict written (CAUTION) | [95758aaf…](https://stellar.expert/explorer/testnet/tx/95758aaf93d4c5606d301be7b8012cba67a13dd8279872863a82a91aa4d1f78c) |
| RUG verdict written (DANGER) | [85d45a3e…](https://stellar.expert/explorer/testnet/tx/85d45a3ee2ba6c248ab15b58c74c2437e00f3d924a0fb4698ef923ffd83d8b81) |
| GOOD deposit accepted by the vault | [fe36655c…](https://stellar.expert/explorer/testnet/tx/fe36655c203c2b4f2b0af7f568242a3a2adb8b22b78c80ba451b4333979331a0) |
| RUG deposit refused | `Error(Contract, #1) UnsafeAsset` during simulation, so it never reaches the ledger |
| RUG issuer claws back 200 RUG from the user | [689af8b1…](https://stellar.expert/explorer/testnet/tx/689af8b1db7753c458dd64a0c2cf608937efe4fb61284ec2bd0be5433efdd763) |
| Agent pays 0.01 USDC over x402 | [bcd53cfb…](https://stellar.expert/explorer/testnet/tx/bcd53cfbe9fc5260e019f4ce3a59dcca9340c862072b69069209a402600e05cf) |
| …and gets the verdict written on-chain | [e4e57ebd…](https://stellar.expert/explorer/testnet/tx/e4e57ebd0c479ea58089f2eca913f8719fbf8ca0c5f18317f985f642db52825c) |

## How to run

You need Node 22.12+ (the Stellar and x402 SDKs require it). For the contracts you also need Rust with the `wasm32v1-none` target and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) (v23+, 30.1.0 tested).

### 1. Scanner and web UI (no keys needed)

```bash
cd api
npm install
npm test                 # 15 scanner tests, no network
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
cargo test                       # 14 tests: registry (10) + guarded vault (4)
stellar contract build           # builds both .wasm files
```

To deploy your own copy:

```bash
stellar keys generate admin --network testnet --fund
stellar keys generate attester --network testnet --fund
REG=$(stellar contract deploy --wasm target/wasm32v1-none/release/radar_registry.wasm \
      --source admin --network testnet -- --admin $(stellar keys address admin))
stellar contract deploy --wasm target/wasm32v1-none/release/guarded_vault.wasm \
      --source admin --network testnet -- --registry $REG --max_age 518400   # verdicts stay valid ~30 days
stellar contract invoke --id $REG --source admin --network testnet -- \
      set_attester --attester $(stellar keys address attester) --enabled true
```

Then set `REGISTRY_ID` and `VAULT_ID` for the API (see `.env.example`).

### 3. Full demo: on-chain verdicts, guarded vault, clawback, x402

Writing verdicts needs an attester your registry approves, so this part runs against **your own deployment from step 2**. Put its `REGISTRY_ID` and `VAULT_ID` in `api/.env` first (copy `.env.example`). The deployed demo's results are linked in the table above, and `/api/report` reads its verdicts without any keys.

```bash
cd api
export DEMO_USER_SECRET=S...       # a funded testnet account
npm run demo:setup                 # creates GOOD (no powers, locked issuer) and RUG (revocable + clawback), writes demo-assets.json
# each asset has its own issuer, so read both from demo-assets.json
for a in $(node -e 'const d=require("./demo-assets.json");for(const[c,v]of Object.entries(d.assets))console.log(c+":"+v.issuer)'); do
  stellar contract asset deploy --asset $a --source admin --network testnet
done

export ATTESTER_SECRET=S...        # the attester you approved in step 2
for c in GOOD RUG; do node src/cli.js $c $(node -p "require('./demo-assets.json').assets.$c.issuer") testnet --attest; done
npm run demo:vault                 # GOOD accepted, RUG refused, then RUG is clawed back

export PAY_TO=G...                 # receives x402 payments, needs a USDC trustline
npm start &
export AGENT_SECRET=S...           # the paying agent
node scripts/get-test-usdc.js      # swaps 50 test XLM for test USDC
npm run agent -- RUG $(node -p "require('./demo-assets.json').assets.RUG.issuer")   # HTTP 402, pays 0.01 USDC, HTTP 200 + on-chain verdict
```

Expected `demo:vault` output (balances are in stroops, so 100 tokens shows as 1000000000):

```
GOOD: deposited, vault balance 1000000000 -> https://stellar.expert/explorer/testnet/tx/…
RUG: vault refused the deposit -> Error(Contract, #1) UnsafeAsset
RUG issuer clawed back 200 RUG from the user -> https://stellar.expert/explorer/testnet/tx/…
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
fn is_safe(asset: Address, max_age: u32) -> bool               // false if unknown, DANGER, stale,
                                                               // or written by a removed attester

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
| 64 | No real liquidity: no pool and under 100 XLM of bids on the XLM book |
| 128 | Issuer account less than 7 days old (age comes from the account's sequence number; if Horizon can't be read the flag is left off and the scan is marked incomplete) |
| 256 | Fewer than 10 holders |

## Security and robustness

- **Removing an attester voids its verdicts.** `is_safe` checks that the verdict's attester is still approved, so a leaked scanner key can be shut off in one call.
- **Withdrawals never depend on the registry.** A token that turns DANGER stops new deposits but never traps funds.
- **Storage stays alive.** The contract instances, verdicts, attester approvals and vault balances extend their TTL on every write. Empty vault balances are removed.
- **No SSRF through `home_domain`.** The issuer controls that field, so the server only fetches `stellar.toml` from public hostnames (no IP literals, no names that resolve to private or loopback addresses, redirects re-checked, 100 KB cap).
- **You don't pay for failures.** If a paid `/api/attest` call fails (unknown asset, registry error), the x402 payment is not settled.
- **One payment, one write.** A signed x402 payment can't be replayed: the server refuses a payment payload it has already seen, and on-chain writes are queued so parallel calls don't collide on the attester's sequence number.
- **No half-scans on-chain.** If Horizon fails mid-scan, age and liquidity are reported as unknown instead of guessed, and such a scan is never written to the registry.
- **Thresholds match Stellar's rules.** Freezing needs the issuer's LOW threshold, clawback and flag changes need MEDIUM. A power only counts if the issuer can still sign it.
- **Free endpoints are rate-limited** (30 a minute per IP) and identical scans are cached for 60 seconds.

## Honest limits

- **Testnet only on-chain.** The scanner reads mainnet fine, but the registry, vault and x402 endpoint are deployed on testnet.
- **One trusted attester.** The admin approves scanner keys. A production version would use several independent attesters and a quorum.
- **Clawback nuance.** Clawback only applies to trustlines created while the flag was on. Radar reports the issuer's current flags and doesn't check each holder's trustline yet.
- **Holder concentration isn't scored yet.** Horizon has no "top holders" endpoint, so it needs an indexer.
- **Trust signals can be staged by a patient issuer.** A domain, a toml and trustlines are cheap, so clawback is DANGER unless the issuer is also listed in its own toml, at least 90 days old and has 100+ holders. Holder counts include zero-balance trustlines, and a pool the issuer seeded itself still counts as liquidity.
- **The scoring weights are hand-set** and documented in `score()`. They're a starting point, not a model.
- **x402 settles after the write.** The facilitator settles once the verdict is on-chain; if settlement then fails, that one write was free. Replays are refused, so it can't be repeated.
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
