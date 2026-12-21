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
const MIN_BID_DEPTH_XLM = 100;
// Ledgers close every 5 to 6 seconds; 5 s makes an estimated age err on the young (cautious) side.
const LEDGER_SECONDS_LOW = 5;

/**
 * An account's starting sequence number is (creation ledger << 32), so the creation ledger can be
 * read from the account itself, with no dependence on how much history Horizon keeps.
 * bump_sequence can only move it forward, which makes the account look younger (cautious).
 */
async function issuerAgeDays(base, account, root, fetchImpl) {
  if (!root?.history_latest_ledger || account.sequence == null) return null;
  const createdLedger = Number(BigInt(account.sequence) >> 32n);
  const latest = Number(root.history_latest_ledger);
  if (createdLedger >= latest) return 0;
  if (createdLedger >= Number(root.history_elder_ledger ?? Infinity)) {
    const ledger = await getJsonOptional(`${base}/ledgers/${createdLedger}`, fetchImpl);
    if (ledger?.closed_at) return Math.max(0, Math.floor((Date.now() - Date.parse(ledger.closed_at)) / DAY));
  }
  return Math.floor(((latest - createdLedger) * LEDGER_SECONDS_LOW * 1000) / DAY);
}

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

/** True for any address that is not public unicast (loopback, private, link-local, CGNAT, docs, NAT64...). */
export function isPrivateIp(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    // Only global unicast (2000::/3) is public, minus 6to4, Teredo, documentation and NAT64 ranges.
    const first = parseInt(v.split(":")[0] || "0", 16);
    if (first < 0x2000 || first > 0x3fff) return true;
    return /^(2002:|2001:db8:|2001:0?:|2001::)/.test(v);
  }
  if (isIP(ip) !== 4) return true;
  const [a, b, c] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224 ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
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

/** Read a response body, giving up (null) once it passes `max` bytes instead of buffering it all. */
async function readCapped(res, max) {
  const reader = res.body?.getReader?.();
  if (!reader) {
    const text = await res.text();
    return text.length > max ? null : text;
  }
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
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
      return await readCapped(res, MAX_TOML_BYTES);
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
  for (const block of toml.split(/^\s*\[\[\s*CURRENCIES\s*\]\]\s*$/m).slice(1)) {
    const body = block.split(/^\s*\[/m)[0];
    const code = tomlValue(body, "code");
    const issuer = tomlValue(body, "issuer");
    if (code && issuer) out.push({ code, issuer });
  }
  return out;
}

export function orgName(toml) {
  if (!toml) return null;
  const doc = toml.split(/^\s*\[\s*DOCUMENTATION\s*\]\s*$/m)[1]?.split(/^\s*\[/m)[0] ?? toml;
  return tomlValue(doc, "ORG_NAME") ?? null;
}

function assetParams(prefix, code, issuer) {
  const type = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
  return `${prefix}_asset_type=${type}&${prefix}_asset_code=${encodeURIComponent(code)}&${prefix}_asset_issuer=${issuer}`;
}

/**
 * What can the issuer account still sign? Thresholds per Stellar's operation table:
 *  - freezing a holder (set_trust_line_flags, allow_trust) needs LOW
 *  - clawback and changing the asset flags (set_options SetFlags) need MEDIUM
 * An issuer whose total signer weight is below a threshold can no longer do those operations.
 */
export function issuerPowers(account) {
  const t = account.thresholds ?? {};
  const total = (account.signers ?? []).reduce((s, x) => s + x.weight, 0);
  const low = Math.max(t.low_threshold ?? 0, 1);
  const med = Math.max(t.med_threshold ?? 0, 1);
  return { canFreeze: total >= low, canClawback: total >= med, canChangeFlags: total >= med };
}

/** True when the issuer can no longer change its flags (signer weight below the MEDIUM threshold). */
export function issuerLocked(account) {
  return !issuerPowers(account).canChangeFlags;
}

/** Pure scoring step, kept separate so it can be unit tested without the network. */
export function score(f) {
  let control = 0;
  let trust = 0;
  let flags = 0;
  const reasons = [];

  // A flag only counts when the issuer can still sign the operation that uses it.
  const clawback = f.clawback && f.canClawback !== false;
  const revocable = f.revocable && f.canFreeze !== false;
  if (clawback) {
    control += 45;
    flags |= FLAG.CLAWBACK;
    reasons.push("Clawback is on: the issuer can take tokens back out of holders' accounts.");
  } else if (f.clawback) reasons.push("Clawback flag is on, but the issuer account can no longer sign a clawback.");
  if (revocable) {
    control += 30;
    flags |= FLAG.REVOCABLE;
    reasons.push("Authorization is revocable: the issuer can freeze any holder's balance.");
  } else if (f.revocable) reasons.push("Revocable flag is on, but the issuer account can no longer sign a freeze.");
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
  if (f.hasLiquidity === true) trust += 20;
  else if (f.hasLiquidity == null) reasons.push("Liquidity unknown: Horizon's order book could not be read.");
  else {
    flags |= FLAG.NO_LIQUIDITY;
    reasons.push("No real order book or pool liquidity: you may not be able to sell.");
  }
  if (f.ageDays != null && f.ageDays >= 90) trust += 20;
  else if (f.ageDays != null && f.ageDays >= 7) trust += 10;
  else if (f.ageDays == null) reasons.push("Issuer age unknown: Horizon could not be read.");
  else {
    flags |= FLAG.NEW_ISSUER;
    reasons.push("Issuer account is less than a week old.");
  }

  control = Math.min(control, 100);
  trust = Math.min(trust, 100);

  // Clawback is the one power that takes tokens you already hold. Trust points alone can be bought
  // cheaply (a domain, a toml, a few trustlines), so clawback needs the slow, costly evidence too:
  // listed in its own toml, at least 90 days old and at least 100 holders.
  const establishedIssuer = f.listedInToml && f.ageDays != null && f.ageDays >= 90 && f.holders >= 100;

  let verdict = "LOW";
  if ((control >= 40 && trust < 50) || (clawback && !establishedIssuer)) verdict = "DANGER";
  else if (control >= 40 || trust < 40) verdict = "CAUTION";

  let summary;
  if (verdict === "DANGER" && trust >= 50)
    summary = "Issuer can claw back your tokens and isn't an established, publicly listed issuer yet.";
  else if (verdict === "DANGER")
    summary = "Issuer can freeze or claw back your tokens and there is little public evidence behind it.";
  else if (verdict === "CAUTION" && control >= 40)
    summary = "Issuer keeps strong powers over balances, but is publicly identified. Typical for regulated assets.";
  else if (verdict === "CAUTION")
    summary = "Issuer has few powers over balances, but little public evidence. Check before you buy.";
  else summary = "Issuer has limited power over balances and solid public evidence.";

  const incomplete = f.hasLiquidity == null || f.ageDays == null;
  return { control, trust, flags, verdict, summary, reasons, incomplete };
}

/** Scan one asset. `fetchImpl` is injectable for tests. */
export async function scanAsset({ code, issuer, network = "mainnet", fetchImpl = fetch, resolveHost }) {
  if (!/^[a-zA-Z0-9]{1,12}$/.test(code ?? "")) throw new Error("bad asset code");
  if (!/^G[A-Z2-7]{55}$/.test(issuer ?? "")) throw new Error("bad issuer address");
  if (!Object.hasOwn(HORIZON, network)) throw new Error("network must be testnet or mainnet");
  const base = HORIZON[network];

  const [assets, account, root, book] = await Promise.all([
    getJson(`${base}/assets?asset_code=${encodeURIComponent(code)}&asset_issuer=${issuer}`, fetchImpl),
    getJson(`${base}/accounts/${issuer}`, fetchImpl),
    getJsonOptional(`${base}/`, fetchImpl),
    getJsonOptional(`${base}/order_book?${assetParams("selling", code, issuer)}&buying_asset_type=native&limit=20`, fetchImpl),
  ]);
  const asset = assets?._embedded?.records?.[0];
  if (!asset || !account) throw new Error("asset not found on " + network);

  const homeDomain = account.home_domain || null;
  let toml = null;
  if (homeDomain) toml = await getToml(homeDomain, fetchImpl, resolveHost);
  const currencies = parseTomlCurrencies(toml);
  const listedInToml = currencies.some((c) => c.code === code && c.issuer === issuer);

  const ageDays = await issuerAgeDays(base, account, root, fetchImpl);
  const holders = asset.accounts?.authorized ?? asset.num_accounts ?? 0;
  const poolAmount = Number(asset.liquidity_pools_amount ?? 0);
  // Bids on the asset/XLM book are quoted in XLM. A few stroops of bids is dust, not a market.
  const bidDepthXlm = (book?.bids ?? []).reduce((s, b) => s + Number(b.amount || 0), 0);
  const hasLiquidity = book == null && poolAmount <= 0
    ? null
    : poolAmount > 0 || (bidDepthXlm >= MIN_BID_DEPTH_XLM && (book?.asks?.length ?? 0) > 0);

  const facts = {
    clawback: !!asset.flags?.auth_clawback_enabled,
    revocable: !!asset.flags?.auth_revocable,
    authRequired: !!asset.flags?.auth_required,
    immutable: !!asset.flags?.auth_immutable,
    locked: issuerLocked(account),
    ...issuerPowers(account),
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
