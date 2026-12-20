#![cfg(test)]
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};

fn setup() -> (Env, RadarRegistryClient<'static>, Address, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let id = env.register(RadarRegistry, (&admin,));
    let client = RadarRegistryClient::new(&env, &id);
    let attester = Address::generate(&env);
    client.set_attester(&attester, &true);
    (env, client, admin, attester)
}

#[test]
fn attest_and_read() {
    let (env, client, _admin, attester) = setup();
    let asset = Address::generate(&env);
    assert!(!client.is_safe(&asset, &100));
    let r = client.attest(&attester, &asset, &10, &80, &0, &Verdict::Low);
    assert_eq!(r.verdict, Verdict::Low);
    assert_eq!(client.report(&asset).unwrap().trust, 80);
    assert!(client.is_safe(&asset, &100));
}

#[test]
fn danger_is_not_safe() {
    let (env, client, _admin, attester) = setup();
    let asset = Address::generate(&env);
    client.attest(&attester, &asset, &90, &5, &7, &Verdict::Danger);
    assert!(!client.is_safe(&asset, &100));
}

#[test]
fn stale_verdict_is_not_safe() {
    let (env, client, _admin, attester) = setup();
    let asset = Address::generate(&env);
    client.attest(&attester, &asset, &10, &80, &0, &Verdict::Low);
    env.ledger().with_mut(|l| l.sequence_number += 500);
    assert!(!client.is_safe(&asset, &100));
    assert!(client.is_safe(&asset, &1000));
}

#[test]
fn unknown_attester_rejected() {
    let (env, client, _admin, _attester) = setup();
    let stranger = Address::generate(&env);
    let asset = Address::generate(&env);
    let res = client.try_attest(&stranger, &asset, &10, &80, &0, &Verdict::Low);
    assert_eq!(res, Err(Ok(Error::NotAttester)));
}

#[test]
fn score_range_checked() {
    let (env, client, _admin, attester) = setup();
    let asset = Address::generate(&env);
    let res = client.try_attest(&attester, &asset, &101, &80, &0, &Verdict::Low);
    assert_eq!(res, Err(Ok(Error::ScoreOutOfRange)));
}

#[test]
fn removed_attester_rejected() {
    let (env, client, _admin, attester) = setup();
    client.set_attester(&attester, &false);
    let asset = Address::generate(&env);
    let res = client.try_attest(&attester, &asset, &10, &80, &0, &Verdict::Low);
    assert_eq!(res, Err(Ok(Error::NotAttester)));
}

#[test]
fn removing_attester_voids_its_verdicts() {
    let (env, client, _admin, attester) = setup();
    let asset = Address::generate(&env);
    client.attest(&attester, &asset, &10, &80, &0, &Verdict::Low);
    assert!(client.is_safe(&asset, &100));
    client.set_attester(&attester, &false);
    assert!(!client.is_safe(&asset, &100));
}

#[test]
fn only_admin_can_set_attester() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(RadarRegistry, (&admin,));
    let client = RadarRegistryClient::new(&env, &id);
    // No auth mocked: the admin signature is missing, so this must fail.
    assert!(client
        .try_set_attester(&Address::generate(&env), &true)
        .is_err());
}
