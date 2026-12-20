// Loads api/.env when present (Node 21.7+), then reads settings from the environment.
try {
  process.loadEnvFile(new URL("../.env", import.meta.url).pathname);
} catch {
  // no .env file: use the environment and the defaults below
}

// Defaults point at the public testnet deployment (see DEPLOYMENTS.md).
export const config = {
  network: process.env.NETWORK ?? "testnet",
  registryId: process.env.REGISTRY_ID ?? "CB63QJOS42BMYZLEPVWKSZDGRCDAJIPT6EBEJ43MELFOD6UXXITZL3W6",
  vaultId: process.env.VAULT_ID ?? "CCVUJNIQICZWL6JJZQXZPCVEJQHUXB6OE3PZWDBZQS2HW3NRXN32DZZO",
  // Any funded account; used only as the source for read-only simulations.
  readAs: process.env.READ_AS ?? "GD2DLAR5YDGHXICUYEWM6GJMN3QLDYUIX6CCV545XCKQFJ7SZIKDGOU4",
  attesterSecret: process.env.ATTESTER_SECRET, // needed only to write verdicts
  payTo: process.env.PAY_TO, // Stellar address that receives x402 payments
  price: process.env.ATTEST_PRICE ?? "$0.01",
  facilitatorUrl: process.env.FACILITATOR_URL ?? "https://x402.org/facilitator",
  port: Number(process.env.PORT ?? 8787),
};
