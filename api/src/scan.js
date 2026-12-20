// Stellar Asset Radar: score what an asset's issuer can do to holders (control)
// and how much public evidence backs the issuer (trust). Data comes from Horizon
// and the issuer's stellar.toml. No API keys needed.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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

/** Like getJson, but a failure of an optional source becomes null instead of failing the scan. */
async function getJsonOptional(url, fetchImpl) {
  try {
    return await getJson(url, fetchImpl);
  } catch {
    return null;
  }
}

const MAX_TOML_BYTES = 100_000;

/** True for loopback, private, link-local, CGNAT and other non-public addresses. */
export function isPrivateIp(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
    return v === "::1" || v === "::" || /^(fc|fd|fe8|fe9|fea|feb)/.test(v);
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/**
 * home_domain is set by the issuer, so it is untrusted input. Only fetch real public hostnames,
 * never IP literals or names that resolve to private addresses (prevents SSRF from the server).
 */
export async function isSafePublicHost(host, resolve = lookup) {
  if (!/^(?=.{1,253}$)([a-z0-9](-?[a-z0-9])*\.)+[a-z]{2,63}$/i.test(host)) return false;
  try {
    const addrs = await resolve(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

/** Fetch the toml, following at most 2 redirects and re-checking each hop's host. */
async function getToml(domain, fetchImpl, resolveHost, timeoutMs = 6000) {
  let url = `https://${domain}/.well-known/stellar.toml`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= 2; hop++) {
      const u = new URL(url);
      if (u.protocol !== "https:" || !(await isSafePublicHost(u.hostname, resolveHost))) return null;
      const res = await fetchImpl(url, { signal: ctrl.signal, redirect: "manual" });
      if (res.status >= 300 && res.status < 400 && res.headers?.get?.("location")) {
        url = new URL(res.headers.get("location"), url).href;
        continue;
      }
      if (!res.ok) return null;
      const text = await res.text();
      return text.length > MAX_TOML_BYTES ? null : text;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const tomlValue = (body, key) =>
  body.match(new RegExp(`^\\s*${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "m"))?.slice(1).find((x) => x != null);

/** Find [[CURRENCIES]] entries in a stellar.toml and return {code, issuer} pairs. */
export function parseTomlCurrencies(toml) {
  if (!toml) return [];
  const out = [];
  for (const block of toml.split(/^\s*\[\[CURRENCIES\]\]\s*$/m).slice(1)) {
    const body = block.split(/^\s*\[/m)[0];
    const code = tomlValue(body, "code");
    const issuer = tomlValue(body, "issuer");
    if (code && issuer) out.push({ code, issuer });
  }
  return out;
}

export function orgName(toml) {
  if (!toml) return null;
  const doc = toml.split(/^\s*\[DOCUMENTATION\]\s*$/m)[1]?.split(/^\s*\[/m)[0] ?? toml;
  return tomlValue(doc, "ORG_NAME") ?? null;
}

function assetParams(prefix, code, issuer) {
  const type = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
  return `${prefix}_asset_type=${type}&${prefix}_asset_code=${encodeURIComponent(code)}&${prefix}_asset_issuer=${issuer}`;
}

/**
 * Can the issuer no longer change its flags? Changing flags needs a set_options operation, which
 * needs the HIGH threshold, so the issuer is locked when all its signer weight is below it.
 */
export function issuerLocked(account) {
  const high = Math.max(account.thresholds?.high_threshold ?? 0, 1);
  const total = (account.signers ?? []).reduce((s, x) => s + x.weight, 0);
  return total < high;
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
    reasons.push(f.tomlFound === false
      ? `No readable stellar.toml at ${f.homeDomain}, so the issuer's claim can't be checked.`
      : `${f.homeDomain} does not list this asset in its stellar.toml.`);
  }
  if (f.holders >= 100) trust += 15;
  else if (f.holders >= 10) trust += 7;
  else {
    flags |= FLAG.FEW_HOLDERS;
    reasons.push(f.holders === 1 ? "Only 1 account holds it." : `Only ${f.holders} accounts hold it.`);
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
export async function scanAsset({ code, issuer, network = "mainnet", fetchImpl = fetch, resolveHost }) {
  if (!/^[a-zA-Z0-9]{1,12}$/.test(code ?? "")) throw new Error("bad asset code");
  if (!/^G[A-Z2-7]{55}$/.test(issuer ?? "")) throw new Error("bad issuer address");
  const base = HORIZON[network];
  if (!base) throw new Error("network must be testnet or mainnet");

  const [assets, account, firstOps, book] = await Promise.all([
    getJson(`${base}/assets?asset_code=${encodeURIComponent(code)}&asset_issuer=${issuer}`, fetchImpl),
    getJson(`${base}/accounts/${issuer}`, fetchImpl),
    getJsonOptional(`${base}/accounts/${issuer}/operations?order=asc&limit=1`, fetchImpl),
    getJsonOptional(`${base}/order_book?${assetParams("selling", code, issuer)}&buying_asset_type=native&limit=5`, fetchImpl),
  ]);
  const asset = assets?._embedded?.records?.[0];
  if (!asset || !account) throw new Error("asset not found on " + network);

  const homeDomain = account.home_domain || null;
  let toml = null;
  if (homeDomain) toml = await getToml(homeDomain, fetchImpl, resolveHost);
  const currencies = parseTomlCurrencies(toml);
  const listedInToml = currencies.some((c) => c.code === code && c.issuer === issuer);

  // Public Horizon keeps about a year of history, so very old issuers show as roughly a year old.
  // That is fine for scoring (anything past 90 days gets full marks).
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
    tomlFound: toml != null,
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
