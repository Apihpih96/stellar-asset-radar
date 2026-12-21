// An AI agent (or any script) pays 0.01 test USDC over x402 to get an asset scanned and the
// verdict written on-chain. Usage:
//   AGENT_SECRET=S... node scripts/agent-pay.js <CODE> <ISSUER> [http://localhost:8787]
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/client";

if (!process.env.AGENT_SECRET) {
  console.error("set AGENT_SECRET to a funded testnet secret key (S...)");
  process.exit(1);
}

const [code, issuer, base = "http://localhost:8787"] = process.argv.slice(2);
if (!code || !issuer) {
  console.error("usage: node scripts/agent-pay.js <CODE> <ISSUER> [server url]");
  process.exit(1);
}
const signer = createEd25519Signer(process.env.AGENT_SECRET, "stellar:testnet");
const payFetch = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: "stellar:testnet", client: new ExactStellarScheme(signer) }],
});

const url = `${base}/api/attest?code=${encodeURIComponent(code)}&issuer=${encodeURIComponent(issuer)}`;
const unpaid = await fetch(url);
console.log(`without payment: HTTP ${unpaid.status}`);
const res = await payFetch(url);
const body = await res.json();
console.log(`with x402 payment: HTTP ${res.status}`);
if (!res.ok) {
  console.log(`not charged: the server failed (${body.error}), so the payment was not settled`);
  process.exit(1);
}
const receipt = res.headers.get("payment-response") ?? res.headers.get("x-payment-response");
if (receipt) {
  const r = JSON.parse(Buffer.from(receipt, "base64").toString());
  console.log(`payment settled: https://stellar.expert/explorer/testnet/tx/${r.transaction}`);
}
console.log(`verdict ${body.verdict} (control ${body.control}, trust ${body.trust})`);
console.log(`on-chain verdict: ${body.onchain?.explorer ?? JSON.stringify(body)}`);
