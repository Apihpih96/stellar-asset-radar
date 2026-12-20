#!/usr/bin/env node
// Usage: node src/cli.js <CODE> <ISSUER> [--network testnet|mainnet] [--attest]
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { scanAsset } from "./scan.js";
import { attest, PASSPHRASE, registryClient } from "./registry.js";
import { config } from "./config.js";

const args = process.argv.slice(2);
const [code, issuer] = args.filter((a) => !a.startsWith("--") && !["testnet", "mainnet"].includes(a));
const network = args.includes("mainnet") ? "mainnet" : args.includes("testnet") ? "testnet" : "mainnet";
if (!code || !issuer) {
  console.error("usage: node src/cli.js <CODE> <ISSUER> [--network testnet|mainnet] [--attest]");
  process.exit(1);
}
const r = await scanAsset({ code, issuer, network });
console.log(`${code}:${issuer.slice(0, 6)}… on ${network}`);
console.log(`  verdict  ${r.verdict}   control ${r.control}/100   trust ${r.trust}/100   flags ${r.flags}`);
console.log(`  ${r.summary}`);
r.reasons.forEach((x) => console.log("  - " + x));

if (args.includes("--attest")) {
  if (!config.attesterSecret) throw new Error("set ATTESTER_SECRET to write verdicts");
  if (network !== config.network) throw new Error(`registry is on ${config.network}`);
  const assetId = new Asset(code, issuer).contractId(PASSPHRASE[network]);
  const client = await registryClient({ contractId: config.registryId, secret: config.attesterSecret, network });
  const hash = await attest(client, Keypair.fromSecret(config.attesterSecret).publicKey(), assetId, r);
  console.log(`  on-chain verdict written: https://stellar.expert/explorer/testnet/tx/${hash}`);
}
