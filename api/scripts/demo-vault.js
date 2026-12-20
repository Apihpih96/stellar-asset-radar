// End-to-end demo on testnet:
//  1. deposit 100 GOOD into the Guarded Vault  -> accepted (registry verdict is not DANGER)
//  2. deposit 100 RUG into the Guarded Vault   -> rejected with UnsafeAsset (verdict DANGER)
//  3. the RUG issuer claws back 200 RUG from the user's wallet, showing the risk is real
// Usage: DEMO_USER_SECRET=S... node scripts/demo-vault.js
import { readFileSync } from "node:fs";
import {
  Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, contract,
} from "@stellar/stellar-sdk";
import { config } from "../src/config.js";

if (!process.env.DEMO_USER_SECRET) {
  console.error("set DEMO_USER_SECRET to a funded testnet secret key (S...)");
  process.exit(1);
}

const demo = JSON.parse(readFileSync(new URL("../demo-assets.json", import.meta.url)));
const user = Keypair.fromSecret(process.env.DEMO_USER_SECRET);
const sac = (c) => new Asset(c, demo.assets[c].issuer).contractId(Networks.TESTNET);
const explorer = (h) => `https://stellar.expert/explorer/testnet/tx/${h}`;

const vault = await contract.Client.from({
  contractId: config.vaultId,
  networkPassphrase: Networks.TESTNET,
  rpcUrl: "https://soroban-testnet.stellar.org",
  publicKey: user.publicKey(),
  ...contract.basicNodeSigner(user, Networks.TESTNET),
});

for (const code of ["GOOD", "RUG"]) {
  try {
    const tx = await vault.deposit({ user: user.publicKey(), token: sac(code), amount: 100n * 10_000_000n });
    if (tx.result?.isErr?.()) {
      const num = Number(String(tx.simulation?.error).match(/Error\(Contract, #(\d+)\)/)?.[1]);
      const name = { 1: "UnsafeAsset", 2: "InvalidAmount", 3: "InsufficientBalance" }[num] ?? "unknown";
      console.log(`${code}: vault refused the deposit -> Error(Contract, #${num}) ${name}`);
      continue;
    }
    const sent = await tx.signAndSend();
    console.log(`${code}: deposited, vault balance ${sent.result?.unwrap?.() ?? sent.result} -> ${explorer(sent.sendTransactionResponse.hash)}`);
  } catch (e) {
    console.log(`${code}: vault refused the deposit -> ${String(e.message ?? e).split("\n")[0]}`);
  }
}

// Clawback: what the scanner warned about.
const issuer = Keypair.fromSecret(demo.assets.RUG.issuerSecret);
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const acct = await horizon.loadAccount(issuer.publicKey());
const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.clawback({ asset: new Asset("RUG", issuer.publicKey()), from: user.publicKey(), amount: "200" }))
  .setTimeout(60).build();
tx.sign(issuer);
const res = await horizon.submitTransaction(tx);
console.log(`RUG issuer clawed back 200 RUG from the user -> ${explorer(res.hash)}`);
