// Thin wrapper around the deployed Radar Registry contract.
import { contract, Keypair, Networks, rpc } from "@stellar/stellar-sdk";

export const RPC = {
  testnet: "https://soroban-testnet.stellar.org",
  mainnet: process.env.MAINNET_RPC_URL,
};
export const PASSPHRASE = { testnet: Networks.TESTNET, mainnet: Networks.PUBLIC };
export const VERDICT_CODE = { LOW: 0, CAUTION: 1, DANGER: 2 };
export const VERDICT_NAME = ["LOW", "CAUTION", "DANGER"];

/**
 * With `secret`, the client can sign. Without it, it can only simulate reads; simulation still
 * needs an existing source account, so pass `readAs` (any funded address).
 */
export async function registryClient({ contractId, secret, readAs, network = "testnet" }) {
  const opts = { contractId, networkPassphrase: PASSPHRASE[network], rpcUrl: RPC[network] };
  if (!secret) return contract.Client.from({ ...opts, publicKey: readAs });
  const kp = Keypair.fromSecret(secret);
  return contract.Client.from({ ...opts, publicKey: kp.publicKey(), ...contract.basicNodeSigner(kp, PASSPHRASE[network]) });
}

/** Write a verdict on-chain. Returns the transaction hash. */
export async function attest(client, attesterPublicKey, assetContractId, result) {
  const tx = await client.attest({
    attester: attesterPublicKey,
    asset: assetContractId,
    control: result.control,
    trust: result.trust,
    flags: result.flags,
    verdict: VERDICT_CODE[result.verdict],
  });
  const simError = tx.simulation && "error" in tx.simulation ? String(tx.simulation.error) : null;
  if (simError) {
    const num = simError.match(/Error\(Contract, #(\d+)\)/)?.[1];
    const name = { 1: "NotAttester", 2: "ScoreOutOfRange" }[num];
    throw new Error(`registry rejected the verdict: ${name ?? simError.split("\n")[0]}`);
  }
  const sent = await tx.signAndSend();
  const hash = sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash;
  if (sent.result?.isErr?.()) throw new Error("registry rejected: " + JSON.stringify(sent.result.unwrapErr()));
  return hash;
}

/** Read the stored verdict, or null. Simulation only, no fee. */
export async function readReport(client, assetContractId) {
  const tx = await client.report({ asset: assetContractId });
  const r = tx.result;
  if (!r) return null;
  return {
    control: r.control,
    trust: r.trust,
    flags: r.flags,
    verdict: VERDICT_NAME[r.verdict] ?? String(r.verdict),
    ledger: r.ledger,
    attester: r.attester,
  };
}

export async function latestLedger(network = "testnet") {
  const server = new rpc.Server(RPC[network]);
  return (await server.getLatestLedger()).sequence;
}
