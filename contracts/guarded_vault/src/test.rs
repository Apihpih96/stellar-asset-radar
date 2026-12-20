#![cfg(test)]
use super::*;
use radar_registry::{RadarRegistry, RadarRegistryClient, Verdict};
use soroban_sdk::testutils::Address as _;
use soroban_sdk::token::{StellarAssetClient, TokenClient};

struct Setup {
    env: Env,
    vault: GuardedVaultClient<'static>,
    registry: RadarRegistryClient<'static>,
    attester: Address,
    user: Address,
    token: Address,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let reg_id = env.register(RadarRegistry, (&admin,));
    let registry = RadarRegistryClient::new(&env, &reg_id);
    let attester = Address::generate(&env);
    registry.set_attester(&attester, &true);
    let vault_id = env.register(GuardedVault, (&reg_id, &17_280u32));
    let vault = GuardedVaultClient::new(&env, &vault_id);
    let issuer = Address::generate(&env);
    let token = env.register_stellar_asset_contract_v2(issuer).address();
    let user = Address::generate(&env);
    StellarAssetClient::new(&env, &token).mint(&user, &1_000);
    Setup {
        env,
        vault,
        registry,
        attester,
        user,
        token,
    }
}

#[test]
fn unrated_token_rejected() {
    let s = setup();
    let res = s.vault.try_deposit(&s.user, &s.token, &100);
    assert_eq!(res, Err(Ok(Error::UnsafeAsset)));
}

#[test]
fn danger_token_rejected() {
    let s = setup();
    s.registry
        .attest(&s.attester, &s.token, &90, &5, &7, &Verdict::Danger);
    let res = s.vault.try_deposit(&s.user, &s.token, &100);
    assert_eq!(res, Err(Ok(Error::UnsafeAsset)));
}

#[test]
fn safe_token_deposit_and_withdraw() {
    let s = setup();
    s.registry
        .attest(&s.attester, &s.token, &10, &80, &0, &Verdict::Low);
    assert_eq!(s.vault.deposit(&s.user, &s.token, &300), 300);
    assert_eq!(TokenClient::new(&s.env, &s.token).balance(&s.user), 700);
    // Token turns dangerous: new deposits stop, but the user can still leave.
    s.registry
        .attest(&s.attester, &s.token, &90, &5, &7, &Verdict::Danger);
    assert_eq!(
        s.vault.try_deposit(&s.user, &s.token, &1),
        Err(Ok(Error::UnsafeAsset))
    );
    assert_eq!(s.vault.withdraw(&s.user, &s.token, &300), 0);
    assert_eq!(TokenClient::new(&s.env, &s.token).balance(&s.user), 1_000);
}

#[test]
fn overdraw_rejected() {
    let s = setup();
    s.registry
        .attest(&s.attester, &s.token, &10, &80, &0, &Verdict::Low);
    s.vault.deposit(&s.user, &s.token, &50);
    assert_eq!(
        s.vault.try_withdraw(&s.user, &s.token, &51),
        Err(Ok(Error::InsufficientBalance))
    );
}
