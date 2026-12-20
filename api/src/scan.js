// Stellar Asset Radar: score what an asset's issuer can do to holders (control)
// and how much public evidence backs the issuer (trust). Data comes from Horizon
// and the issuer's stellar.toml. No API keys needed.

export const HORIZON = {
  testnet: "https://horizon-testnet.stellar.org",
  mainnet: "https://horizon.stellar.org",
};

// Bit positions, shared with the on-chain registry (see README, "Flag bits").
export const FLAG = {
  CLAWBACK: 1,
  REVOCABLE: 2,
  AUTH_REQUIRED: 4,
  MUTABLE: 8,
  NO_HOME_DOMAIN: 16,
  NOT_IN_TOML: 32,
  NO_LIQUIDITY: 64,
  NEW_ISSUER: 128,
  FEW_HOLDERS: 256,
};

const DAY = 86_400_000;

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { accept: "application/json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

async function getText(url, fetchImpl, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Find [[CURRENCIES]] entries in a stellar.toml and return {code, issuer} pairs. */
export function parseTomlCurrencies(toml) {
  if (!toml) return [];
  const out = [];
  for (const block of toml.split(/^\s*\[\[CURRENCIES\]\]\s*$/m).slice(1)) {
    const body = block.split(/^\s*\[/m)[0];
    const code = body.match(/^\s*code\s*=\s*"([^"]+)"/m)?.[1];
    const issuer = body.match(/^\s*issuer\s*=\s*"([^"]+)"/m)?.[1];
    if (code && issuer) out.push({ code, issuer });
  }
  return out;
}

export function orgName(toml) {
  return toml?.match(/^\s*ORG_NAME\s*=\s*"([^"]+)"/m)?.[1] ?? null;
}

function assetParams(prefix, code, issuer) {
  const type = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
  return `${prefix}_asset_type=${type}&${prefix}_asset_code=${encodeURIComponent(code)}&${prefix}_asset_issuer=${issuer}`;
}

/** Is the issuer unable to sign anything (master key and signers below the medium threshold)? */
export function issuerLocked(account) {
  const med = account.thresholds?.med_threshold ?? 0;
  const total = (account.signers ?? []).reduce((s, x) => s + x.weight, 0);
  return total === 0 || (med > 0 && total < med);
}

/** Pure scoring step, kept separate so it can be unit tested without the network. */
export function score(f) {
  let control = 0;
  let trust = 0;
  let flags = 0;
  const reasons = [];

  if (f.clawback) {
    control += 45;
    flags |= FLAG.CLAWBACK;
    reasons.push("Clawback is on: the issuer can take tokens back out of holders' accounts.");
  }
  if (f.revocable) {
    control += 30;
    flags |= FLAG.REVOCABLE;
    reasons.push("Authorization is revocable: the issuer can freeze any holder's balance.");
  }
  if (f.authRequired) {
    control += 10;
    flags |= FLAG.AUTH_REQUIRED;
    reasons.push("Auth required: the issuer decides who may hold the asset.");
  }
  if (!f.immutable && !f.locked) {
    control += 15;
    flags |= FLAG.MUTABLE;
    reasons.push("Issuer is not locked and flags are not immutable: these powers can still change.");
  }

  if (f.homeDomain) trust += 15;
  else {
    flags |= FLAG.NO_HOME_DOMAIN;
    reasons.push("No home domain: nobody has publicly claimed this issuer.");
  }
  if (f.listedInToml) trust += 30;
  else if (f.homeDomain) {
    flags |= FLAG.NOT_IN_TOML;
    reasons.push(`${f.homeDomain} does not list this asset in its stellar.toml.`);
  }
  if (f.holders >= 100) trust += 15;
  else if (f.holders >= 10) trust += 7;
  else {
    flags |= FLAG.FEW_HOLDERS;
    reasons.push(`Only ${f.holders} account(s) hold it.`);
  }
  if (f.hasLiquidity) trust += 20;
  else {
    flags |= FLAG.NO_LIQUIDITY;
    reasons.push("No order book or pool liquidity: you may not be able to sell.");
  }
  if (f.ageDays != null && f.ageDays >= 90) trust += 20;
  else if (f.ageDays != null && f.ageDays >= 7) trust += 10;
  else {
    flags |= FLAG.NEW_ISSUER;
    reasons.push("Issuer account is less than a week old.");
  }

  control = Math.min(control, 100);
  trust = Math.min(trust, 100);

  let verdict = "LOW";
  if (control >= 40 && trust < 50) verdict = "DANGER";
  else if (control >= 40 || trust < 40) verdict = "CAUTION";

  let summary;
  if (verdict === "DANGER")
    summary = "Issuer can freeze or claw back your tokens and there is little public evidence behind it.";
  else if (verdict === "CAUTION" && control >= 40)
    summary = "Issuer keeps strong powers over balances, but is publicly identified. Typical for regulated assets.";
  else if (verdict === "CAUTION")
    summary = "Issuer has few powers over balances, but little public evidence. Check before you buy.";
  else summary = "Issuer has limited power over balances and solid public evidence.";

  return { control, trust, flags, verdict, summary, reasons };
}

/** Scan one asset. `fetchImpl` is injectable for tests. */
export async function scanAsset({ code, issuer, network = "mainnet", fetchImpl = fetch }) {
  if (!/^[a-zA-Z0-9]{1,12}$/.test(code ?? "")) throw new Error("bad asset code");
  if (!/^G[A-Z2-7]{55}$/.test(issuer ?? "")) throw new Error("bad issuer address");
  const base = HORIZON[network];
  if (!base) throw new Error("network must be testnet or mainnet");

  const [assets, account, firstOps, book] = await Promise.all([
    getJson(`${base}/assets?asset_code=${encodeURIComponent(code)}&asset_issuer=${issuer}`, fetchImpl),
    getJson(`${base}/accounts/${issuer}`, fetchImpl),
    getJson(`${base}/accounts/${issuer}/operations?order=asc&limit=1`, fetchImpl),
    getJson(`${base}/order_book?${assetParams("selling", code, issuer)}&buying_asset_type=native&limit=5`, fetchImpl),
  ]);
  const asset = assets?._embedded?.records?.[0];
  if (!asset || !account) throw new Error("asset not found on " + network);

  const homeDomain = account.home_domain || null;
  let toml = null;
  if (homeDomain) toml = await getText(`https://${homeDomain}/.well-known/stellar.toml`, fetchImpl);
  const currencies = parseTomlCurrencies(toml);
  const listedInToml = currencies.some((c) => c.code === code && c.issuer === issuer);

  const created = firstOps?._embedded?.records?.[0]?.created_at;
  const ageDays = created ? Math.floor((Date.now() - Date.parse(created)) / DAY) : null;
  const holders = asset.accounts?.authorized ?? asset.num_accounts ?? 0;
  const poolAmount = Number(asset.liquidity_pools_amount ?? 0);
  const hasLiquidity = poolAmount > 0 || ((book?.bids?.length ?? 0) > 0 && (book?.asks?.length ?? 0) > 0);

  const facts = {
    clawback: !!asset.flags?.auth_clawback_enabled,
    revocable: !!asset.flags?.auth_revocable,
    authRequired: !!asset.flags?.auth_required,
    immutable: !!asset.flags?.auth_immutable,
    locked: issuerLocked(account),
    homeDomain,
    listedInToml,
    orgName: listedInToml ? orgName(toml) : null,
    holders,
    hasLiquidity,
    ageDays,
  };
  return {
    asset: { code, issuer, network, contractId: asset.contract_id ?? null },
    facts,
    ...score(facts),
    scannedAt: new Date().toISOString(),
  };
}
