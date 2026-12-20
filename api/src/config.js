// Defaults point at the public testnet deployment (see DEPLOYMENTS.md).
export const config = {
  network: process.env.NETWORK ?? "testnet",
  registryId: process.env.REGISTRY_ID ?? "CDOKVOKB32CDUCLRZNW5BKEEQ2HTRY62KXP6L3SZPVH65T3UMQR6TV5F",
  vaultId: process.env.VAULT_ID ?? "CBRL25YW75H3WQDKWMXM4CWMNKCFTFDMNCMIR45TKV4HYLHWHOPRLCRL",
  // Any funded account; used only as the source for read-only simulations.
  readAs: process.env.READ_AS ?? "GD2DLAR5YDGHXICUYEWM6GJMN3QLDYUIX6CCV545XCKQFJ7SZIKDGOU4",
  attesterSecret: process.env.ATTESTER_SECRET, // needed only to write verdicts
  payTo: process.env.PAY_TO, // Stellar address that receives x402 payments
  price: process.env.ATTEST_PRICE ?? "$0.01",
  facilitatorUrl: process.env.FACILITATOR_URL ?? "https://x402.org/facilitator",
  port: Number(process.env.PORT ?? 8787),
};
