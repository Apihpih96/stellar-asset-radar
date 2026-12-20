// Gives a testnet account some test USDC by swapping 50 XLM on the testnet DEX,
// so it can pay for x402 calls. Usage: AGENT_SECRET=S... node scripts/get-test-usdc.js
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

if (!process.env.AGENT_SECRET) {
  console.error("set AGENT_SECRET to a funded testnet secret key (S...)");
  process.exit(1);
}

const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const kp = Keypair.fromSecret(process.env.AGENT_SECRET);
const acct = await horizon.loadAccount(kp.publicKey());
const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.changeTrust({ asset: USDC }))
  .addOperation(Operation.pathPaymentStrictSend({
    sendAsset: Asset.native(), sendAmount: "50", destination: kp.publicKey(), destAsset: USDC, destMin: "1",
  }))
  .setTimeout(60).build();
tx.sign(kp);
const res = await horizon.submitTransaction(tx);
console.log(`swapped 50 XLM for test USDC -> https://stellar.expert/explorer/testnet/tx/${res.hash}`);
