// Creates two demo assets on testnet and hands 1,000 of each to the demo user:
//   GOOD: no issuer powers, issuer locked after minting.
//   RUG:  revocable + clawback, issuer keeps its keys.
// Then wraps both in Stellar Asset Contracts so Soroban contracts can use them.
// Usage: DEMO_USER_SECRET=S... node scripts/demo-setup.js   (writes demo-assets.json)
import { writeFileSync } from "node:fs";
import {
  Asset, AuthClawbackEnabledFlag, AuthRevocableFlag, Horizon, Keypair, Networks, Operation,
  TransactionBuilder, BASE_FEE,
} from "@stellar/stellar-sdk";

if (!process.env.DEMO_USER_SECRET) {
  console.error("set DEMO_USER_SECRET to a funded testnet secret key (S...)");
  process.exit(1);
}

const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const user = Keypair.fromSecret(process.env.DEMO_USER_SECRET);

async function friendbot(pk) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${pk}`);
  if (!r.ok) throw new Error("friendbot failed");
}

async function submit(source, ops, signers) {
  const acct = await horizon.loadAccount(source.publicKey());
  let b = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  ops.forEach((op) => (b = b.addOperation(op)));
  const tx = b.setTimeout(60).build();
  signers.forEach((s) => tx.sign(s));
  const res = await horizon.submitTransaction(tx);
  return res.hash;
}

const out = { user: user.publicKey(), assets: {} };
for (const [code, risky] of [["GOOD", false], ["RUG", true]]) {
  const issuer = Keypair.random();
  await friendbot(issuer.publicKey());
  const asset = new Asset(code, issuer.publicKey());
  const txs = {};
  if (risky) {
    txs.setFlags = await submit(issuer, [
      Operation.setOptions({ setFlags: AuthRevocableFlag | AuthClawbackEnabledFlag }),
    ], [issuer]);
  }
  txs.trustline = await submit(user, [Operation.changeTrust({ asset })], [user]);
  txs.mint = await submit(issuer, [
    Operation.payment({ destination: user.publicKey(), asset, amount: "1000" }),
  ], [issuer]);
  if (!risky) {
    txs.lockIssuer = await submit(issuer, [Operation.setOptions({ masterWeight: 0 })], [issuer]);
  }
  out.assets[code] = {
    code, issuer: issuer.publicKey(),
    // RUG's issuer secret is kept so the clawback can be demonstrated. Testnet only.
    issuerSecret: risky ? issuer.secret() : undefined,
    txs,
  };
  console.log(code, issuer.publicKey(), txs);
}
writeFileSync(new URL("../demo-assets.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("wrote demo-assets.json; next deploy SACs with `stellar contract asset deploy`");
