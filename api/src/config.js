// Loads api/.env when present, then reads settings from the environment.
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch (e) {
  if (e?.code !== "ENOENT") console.warn(`api/.env not loaded: ${e.message}`);
}

// An empty value in .env (PORT=) means "use the default", same as leaving it out.
const env = (k, d) => (process.env[k] ? process.env[k] : d);

// Defaults point at the public testnet deployment (see DEPLOYMENTS.md).
export const config = {
  network: env("NETWORK", "testnet"),
  registryId: env("REGISTRY_ID", "CA2EX33FGC4D55L4BKJLX7CH7GS5FDBCMQE3DJU5BICB3WBOSMGP3N2A"),
  vaultId: env("VAULT_ID", "CCIFRVEFT7IBDFCCDQCHV53W6ICYDSHZ6HAZMYSFDMTOLPNFGDS6HMWR"),
  // Any funded account; used only as the source for read-only simulations.
  readAs: env("READ_AS", "GD2DLAR5YDGHXICUYEWM6GJMN3QLDYUIX6CCV545XCKQFJ7SZIKDGOU4"),
  attesterSecret: env("ATTESTER_SECRET"), // needed only to write verdicts
  payTo: env("PAY_TO"), // Stellar address that receives x402 payments
  price: env("ATTEST_PRICE", "$0.01"),
  facilitatorUrl: env("FACILITATOR_URL", "https://x402.org/facilitator"),
  mainnetRpcUrl: env("MAINNET_RPC_URL"),
  port: Number(env("PORT", 8787)),
};

if (!["testnet", "mainnet"].includes(config.network)) throw new Error(`NETWORK must be testnet or mainnet, got "${config.network}"`);
if (config.network === "mainnet" && !config.mainnetRpcUrl) throw new Error("NETWORK=mainnet needs MAINNET_RPC_URL");
if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error(`bad PORT "${process.env.PORT}"`);
