// HTTP API + web UI.
//   GET /api/scan?code=&issuer=&network=   free: live issuer-risk scan
//   GET /api/report?code=&issuer=          free: verdict stored in the on-chain registry (testnet)
//   GET /api/attest?code=&issuer=          paid via x402 (USDC on Stellar testnet): scan and
//                                          write the verdict on-chain, returns the tx hash
import express from "express";
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactStellarScheme } from "@x402/stellar/exact/server";
import { scanAsset } from "./scan.js";
import { attest, latestLedger, PASSPHRASE, readReport, registryClient } from "./registry.js";
import { config } from "./config.js";

const app = express();
app.use(express.static(new URL("../public", import.meta.url).pathname));

const explorer = (h) => `https://stellar.expert/explorer/${config.network === "mainnet" ? "public" : "testnet"}/tx/${h}`;
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => res.status(400).json({ error: String(e.message ?? e) }));

app.get("/api/scan", wrap(async (req, res) => {
  const { code, issuer, network = "mainnet" } = req.query;
  res.json(await scanAsset({ code, issuer, network }));
}));

app.get("/api/report", wrap(async (req, res) => {
  const { code, issuer } = req.query;
  const assetId = new Asset(code, issuer).contractId(PASSPHRASE[config.network]);
  const client = await registryClient({ contractId: config.registryId, readAs: config.readAs, network: config.network });
  const report = await readReport(client, assetId);
  const ledger = await latestLedger(config.network);
  res.json({ asset: { code, issuer, contractId: assetId }, report, ageLedgers: report ? ledger - report.ledger : null });
}));

const paid = Boolean(config.payTo && config.attesterSecret);
if (paid) {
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
  const { code, issuer } = req.query;
  const result = await scanAsset({ code, issuer, network: config.network });
  const assetId = new Asset(code, issuer).contractId(PASSPHRASE[config.network]);
  const client = await registryClient({ contractId: config.registryId, secret: config.attesterSecret, network: config.network });
  const hash = await attest(client, Keypair.fromSecret(config.attesterSecret).publicKey(), assetId, result);
  res.json({ ...result, onchain: { registry: config.registryId, assetContract: assetId, tx: hash, explorer: explorer(hash) } });
}));

app.get("/api/health", (_req, res) => res.json({ ok: true, network: config.network, registry: config.registryId, paidAttest: paid }));

app.listen(config.port, () => console.log(`Stellar Asset Radar on http://localhost:${config.port} (paid attest: ${paid})`));
