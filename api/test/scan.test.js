import { test } from "node:test";
import assert from "node:assert/strict";
import { FLAG, isPrivateIp, isSafePublicHost, issuerLocked, issuerPowers, orgName, parseTomlCurrencies, scanAsset, score } from "../src/scan.js";

const base = { clawback: false, revocable: false, authRequired: false, immutable: false, locked: true,
  homeDomain: "example.com", listedInToml: true, holders: 5000, hasLiquidity: true, ageDays: 400 };

test("clean, well-backed asset is LOW", () => {
  const r = score(base);
  assert.equal(r.verdict, "LOW");
  assert.equal(r.control, 0);
  assert.equal(r.trust, 100);
  assert.equal(r.flags, 0);
});

test("clawback + revocable with no evidence is DANGER", () => {
  const r = score({ ...base, clawback: true, revocable: true, locked: false, homeDomain: null,
    listedInToml: false, holders: 1, hasLiquidity: false, ageDays: 0 });
  assert.equal(r.verdict, "DANGER");
  assert.equal(r.control, 90);
  assert.equal(r.trust, 0);
  for (const f of [FLAG.CLAWBACK, FLAG.REVOCABLE, FLAG.MUTABLE, FLAG.NO_HOME_DOMAIN, FLAG.NO_LIQUIDITY, FLAG.NEW_ISSUER, FLAG.FEW_HOLDERS])
    assert.ok(r.flags & f);
});

test("regulated issuer with powers but full evidence is CAUTION, not DANGER", () => {
  const r = score({ ...base, revocable: true, locked: false });
  assert.equal(r.verdict, "CAUTION");
  assert.match(r.summary, /publicly identified/);
});

test("domain that does not list the asset is flagged", () => {
  const r = score({ ...base, listedInToml: false });
  assert.ok(r.flags & FLAG.NOT_IN_TOML);
});

test("toml parser finds currencies", () => {
  const toml = `ORG_NAME="X"\n[[CURRENCIES]]\ncode="ABC"\nissuer="GAAA"\n[[CURRENCIES]]\ncode = "DEF"\nissuer = "GBBB"\n[DOCUMENTATION]\nORG_URL="x"`;
  assert.deepEqual(parseTomlCurrencies(toml), [{ code: "ABC", issuer: "GAAA" }, { code: "DEF", issuer: "GBBB" }]);
  assert.deepEqual(parseTomlCurrencies(null), []);
  assert.deepEqual(parseTomlCurrencies(`[[CURRENCIES]]\ncode='Q'\nissuer='GQ'`), [{ code: "Q", issuer: "GQ" }]);
  assert.deepEqual(parseTomlCurrencies(`[[ CURRENCIES ]]\ncode="S"\nissuer="GS"`), [{ code: "S", issuer: "GS" }]);
  assert.equal(orgName(`[DOCUMENTATION]\nORG_NAME="Acme Ltd"`), "Acme Ltd");
});

test("private and loopback addresses are blocked", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "2002:a00::1", "fec0::1", "198.18.0.1", "192.0.0.1", "2001:db8::1"])
    assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["1.1.1.1", "104.16.0.1", "2606:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});

test("home_domain must be a public hostname", async () => {
  const pub = async () => [{ address: "93.184.216.34" }];
  const priv = async () => [{ address: "10.0.0.5" }];
  assert.equal(await isSafePublicHost("example.com", pub), true);
  assert.equal(await isSafePublicHost("internal.example.com", priv), false);
  assert.equal(await isSafePublicHost("localhost", pub), false);
  assert.equal(await isSafePublicHost("127.0.0.1", pub), false);
  assert.equal(await isSafePublicHost("a b.com", pub), false);
});

test("unreadable toml gets its own reason", () => {
  const r = score({ ...base, listedInToml: false, tomlFound: false });
  assert.ok(r.reasons.some((x) => /No readable stellar.toml/.test(x)));
});

test("issuer lock detection uses the MEDIUM threshold (set_options SetFlags)", () => {
  assert.equal(issuerLocked({ thresholds: { med_threshold: 0 }, signers: [{ weight: 0 }] }), true);
  assert.equal(issuerLocked({ thresholds: { med_threshold: 0 }, signers: [{ weight: 1 }] }), false);
  // A high threshold out of reach does not lock flags: set_options SetFlags only needs MEDIUM.
  assert.equal(issuerLocked({ thresholds: { med_threshold: 1, high_threshold: 255 }, signers: [{ weight: 1 }] }), false);
  assert.equal(issuerLocked({ thresholds: { med_threshold: 2 }, signers: [{ weight: 1 }] }), true);
  assert.equal(issuerLocked({ thresholds: { med_threshold: 5, high_threshold: 5 }, signers: [{ weight: 3 }, { weight: 2 }] }), false);
});

test("freeze needs LOW, clawback needs MEDIUM", () => {
  const p = issuerPowers({ thresholds: { low_threshold: 1, med_threshold: 2 }, signers: [{ weight: 1 }] });
  assert.deepEqual(p, { canFreeze: true, canClawback: false, canChangeFlags: false });
  const r = score({ ...base, clawback: true, revocable: true, ...p, locked: true });
  assert.equal(r.flags & FLAG.CLAWBACK, 0);
  assert.ok(r.flags & FLAG.REVOCABLE);
  assert.equal(r.control, 30);
});

test("clawback from an issuer that isn't established is DANGER even with bought trust points", () => {
  // Own domain + own toml + 100 trustlines + dust liquidity, but only 10 days old.
  const r = score({ ...base, clawback: true, revocable: true, locked: false, ageDays: 10, holders: 120 });
  assert.equal(r.verdict, "DANGER");
  assert.ok(r.trust >= 50);
  // The same powers from an established, listed issuer are CAUTION.
  assert.equal(score({ ...base, clawback: true, revocable: true, locked: false }).verdict, "CAUTION");
});

test("unknown age or liquidity is not scored as new or illiquid, and marks the scan incomplete", () => {
  const r = score({ ...base, ageDays: null, hasLiquidity: null });
  assert.equal(r.flags & (FLAG.NEW_ISSUER | FLAG.NO_LIQUIDITY), 0);
  assert.equal(r.incomplete, true);
  assert.ok(r.reasons.some((x) => /age unknown/.test(x)));
  assert.equal(score(base).incomplete, false);
});

test("scanAsset rejects bad input before any network call", async () => {
  await assert.rejects(scanAsset({ code: "BAD CODE", issuer: "G" }), /bad asset code/);
  await assert.rejects(scanAsset({ code: "ABC", issuer: "nope" }), /bad issuer/);
});

test("scanAsset end to end with a mocked Horizon", async () => {
  const issuer = "G" + "A".repeat(55);
  const routes = [
    [/\/assets\?/, { _embedded: { records: [{ flags: { auth_clawback_enabled: true, auth_revocable: true }, accounts: { authorized: 2 }, liquidity_pools_amount: "0", contract_id: "CXYZ" }] } }],
    [/\/order_book\?/, { bids: [{ amount: "0.0000100" }], asks: [{ amount: "1" }] }],
    [/\/ledgers\/1000$/, { closed_at: new Date(Date.now() - 2 * 86_400_000).toISOString() }],
    [/\/accounts\//, { home_domain: "evil.internal.example", sequence: String(1000n << 32n), thresholds: { med_threshold: 0 }, signers: [{ weight: 1 }] }],
    [/\.org\/$/, { history_latest_ledger: 5000, history_elder_ledger: 1 }],
  ];
  const fetched = [];
  const fetchImpl = async (url) => {
    fetched.push(url);
    const hit = routes.find(([re]) => re.test(url));
    return { ok: !!hit, status: hit ? 200 : 404, json: async () => hit[1], text: async () => "" };
  };
  // home_domain resolves to a private address, so its toml must never be fetched.
  const resolveHost = async () => [{ address: "10.0.0.5" }];
  const r = await scanAsset({ code: "RUG", issuer, network: "testnet", fetchImpl, resolveHost });
  assert.ok(!fetched.some((u) => u.includes("evil.internal.example")));
  assert.equal(r.facts.tomlFound, false);
  assert.equal(r.verdict, "DANGER");
  assert.equal(r.asset.contractId, "CXYZ");
  assert.equal(r.facts.holders, 2);
  assert.equal(r.facts.ageDays, 2); // creation ledger read from the sequence number
  assert.equal(r.facts.hasLiquidity, false); // dust bids are not liquidity
  assert.equal(r.incomplete, false);
});

test("network names are checked against own keys only", async () => {
  await assert.rejects(scanAsset({ code: "ABC", issuer: "G" + "A".repeat(55), network: "constructor" }), /network must be/);
});
