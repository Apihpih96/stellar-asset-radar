// HTTP API + web UI.
//   GET /api/scan?code=&issuer=&network=   free: live issuer-risk scan
//   GET /api/report?code=&issuer=          free: verdict stored in the on-chain registry (testnet)
//   GET /api/attest?code=&issuer=          paid via x402 (USDC on Stellar testnet): scan and
//                                          write the verdict on-chain, returns the tx hash
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import express from "express";
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactStellarScheme } from "@x402/stellar/exact/server";
import { scanAsset } from "./scan.js";
import { attest, latestLedger, PASSPHRASE, readReport, registryClient } from "./registry.js";

const app = express();
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 0));
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

// Free endpoints: 30 requests a minute per IP, and identical scans cached for 60 seconds,
// so the public API can't be used to hammer Horizon or issuers' web servers.
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const h = hits.get(req.ip) ?? { start: now, n: 0 };
  if (now - h.start > 60_000) Object.assign(h, { start: now, n: 0 });
  h.n += 1;
  hits.set(req.ip, h);
  if (hits.size > 10_000) for (const [ip, v] of hits) if (now - v.start > 60_000) hits.delete(ip);
  if (h.n > 30) return res.status(429).json({ error: "too many requests, try again in a minute" });
  next();
}
const cache = new Map();
async function cachedScan(args) {
  const key = `${args.network}:${args.code}:${args.issuer}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const value = await scanAsset(args);
  if (cache.size > 1_000) for (const [k, v] of cache) if (Date.now() - v.at >= 60_000) cache.delete(k);
  if (cache.size > 1_000) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
  return value;
}

const explorer = (h) => `https://stellar.expert/explorer/${config.network === "mainnet" ? "public" : "testnet"}/tx/${h}`;
// Bad input is the caller's fault (400). Anything else is an upstream failure (502), reported
// without internal URLs or stack details.
class BadRequest extends Error {}
const INPUT_ERRORS = /^(bad asset code|bad issuer address|network must be|asset not found)/;
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    const msg = String(e?.message ?? e);
    if (e instanceof BadRequest || INPUT_ERRORS.test(msg)) return res.status(400).json({ error: msg });
    if (/^(registry rejected|scan was incomplete)/.test(msg)) return res.status(502).json({ error: msg });
    console.error(e);
    res.status(502).json({ error: "upstream error (Horizon or Soroban RPC), try again shortly" });
  });
function assetIdOf(code, issuer) {
  if (!/^[a-zA-Z0-9]{1,12}$/.test(code)) throw new BadRequest("bad asset code");
  if (!/^G[A-Z2-7]{55}$/.test(issuer)) throw new BadRequest("bad issuer address");
  try {
    return new Asset(code, issuer).contractId(PASSPHRASE[config.network]);
  } catch {
    throw new BadRequest("bad issuer address");
  }
}
const str = (v) => (typeof v === "string" ? v : "");

app.get("/api/scan", rateLimit, wrap(async (req, res) => {
  const code = str(req.query.code), issuer = str(req.query.issuer);
  const network = str(req.query.network) || "mainnet";
  res.json(await cachedScan({ code, issuer, network }));
}));

app.get("/api/report", rateLimit, wrap(async (req, res) => {
  const code = str(req.query.code), issuer = str(req.query.issuer);
  const assetId = assetIdOf(code, issuer);
  const client = await registryClient({ contractId: config.registryId, readAs: config.readAs, network: config.network });
  const report = await readReport(client, assetId);
  const ledger = await latestLedger(config.network);
  res.json({ asset: { code, issuer, contractId: assetId }, report, ageLedgers: report ? ledger - report.ledger : null });
}));

const paid = Boolean(config.payTo && config.attesterSecret);
if (paid && config.network !== "testnet") throw new Error("the paid x402 endpoint is testnet only (stellar:testnet)");

// One payment payload buys one write. The x402 middleware settles after the handler runs, so the
// same signed payment sent twice (or in parallel) is refused here before any work is done.
const seenPayments = new Map();
function oncePerPayment(req, res, next) {
  const header = req.get("payment-signature") ?? req.get("x-payment");
  if (!header) return next();
  const key = createHash("sha256").update(header).digest("hex");
  const now = Date.now();
  for (const [k, t] of seenPayments) if (now - t > 3_600_000) seenPayments.delete(k);
  if (seenPayments.has(key)) return res.status(409).json({ error: "this payment was already used" });
  seenPayments.set(key, now);
  next();
}

if (paid) {
  app.use("/api/attest", oncePerPayment);
  const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: config.facilitatorUrl }))
    .register("stellar:testnet", new ExactStellarScheme());
  app.use(paymentMiddleware({
    "GET /api/attest": {
      accepts: [{ scheme: "exact", price: config.price, network: "stellar:testnet", payTo: config.payTo }],
      description: "Scan a Stellar asset and record the issuer-risk verdict in the Radar Registry",
    },
  }, server));
}

app.get("/api/attest", wrap(async (req, res) => {
  if (!paid) return res.status(503).json({ error: "attest is off: set PAY_TO and ATTESTER_SECRET" });
  const code = str(req.query.code), issuer = str(req.query.issuer);
  const assetId = assetIdOf(code, issuer);
  const result = await scanAsset({ code, issuer, network: config.network });
  const client = await registryClient({ contractId: config.registryId, secret: config.attesterSecret, network: config.network });
  const hash = await attest(client, Keypair.fromSecret(config.attesterSecret).publicKey(), assetId, result);
  res.json({ ...result, onchain: { registry: config.registryId, assetContract: assetId, tx: hash, explorer: explorer(hash) } });
}));

app.get("/api/whoami-tmp", (req, res) => res.json({ ip: req.ip, ips: req.ips, xff: req.get("x-forwarded-for"), cf: req.get("cf-connecting-ip"), tci: req.get("true-client-ip") }));
app.get("/api/health", (_req, res) => res.json({ ok: true, network: config.network, registry: config.registryId, paidAttest: paid }));

// Express 5 passes listen errors (such as EADDRINUSE) to this callback.
app.listen(config.port, (err) => {
  if (err) {
    console.error(`could not start on port ${config.port}: ${err.code ?? err.message}`);
    process.exit(1);
  }
  console.log(`Stellar Asset Radar on http://localhost:${config.port} (paid attest: ${paid})`);
});
