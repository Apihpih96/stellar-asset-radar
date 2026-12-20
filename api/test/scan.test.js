import { test } from "node:test";
import assert from "node:assert/strict";
import { FLAG, issuerLocked, parseTomlCurrencies, scanAsset, score } from "../src/scan.js";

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
});

test("issuer lock detection", () => {
  assert.equal(issuerLocked({ thresholds: { med_threshold: 0 }, signers: [{ weight: 0 }] }), true);
  assert.equal(issuerLocked({ thresholds: { med_threshold: 0 }, signers: [{ weight: 1 }] }), false);
  assert.equal(issuerLocked({ thresholds: { med_threshold: 5 }, signers: [{ weight: 1 }] }), true);
});

test("scanAsset rejects bad input before any network call", async () => {
  await assert.rejects(scanAsset({ code: "BAD CODE", issuer: "G" }), /bad asset code/);
  await assert.rejects(scanAsset({ code: "ABC", issuer: "nope" }), /bad issuer/);
});

test("scanAsset end to end with a mocked Horizon", async () => {
  const issuer = "G" + "A".repeat(55);
  const routes = [
    [/\/assets\?/, { _embedded: { records: [{ flags: { auth_clawback_enabled: true, auth_revocable: true }, accounts: { authorized: 2 }, liquidity_pools_amount: "0", contract_id: "CXYZ" }] } }],
    [/\/operations\?/, { _embedded: { records: [{ created_at: new Date().toISOString() }] } }],
    [/\/order_book\?/, { bids: [], asks: [] }],
    [/\/accounts\//, { home_domain: "", thresholds: { med_threshold: 0 }, signers: [{ weight: 1 }] }],
  ];
  const fetchImpl = async (url) => {
    const hit = routes.find(([re]) => re.test(url));
    return { ok: !!hit, status: hit ? 200 : 404, json: async () => hit[1], text: async () => "" };
  };
  const r = await scanAsset({ code: "RUG", issuer, network: "testnet", fetchImpl });
  assert.equal(r.verdict, "DANGER");
  assert.equal(r.asset.contractId, "CXYZ");
  assert.equal(r.facts.holders, 2);
});
