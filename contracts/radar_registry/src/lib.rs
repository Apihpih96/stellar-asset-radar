#![no_std]
//! Radar Registry: an on-chain record of issuer-risk verdicts for Stellar assets.
//!
//! Off-chain scanners (attesters approved by the admin) write a verdict for an asset's
//! Stellar Asset Contract (SAC) address. Any other contract can call `is_safe` to gate
//! deposits, swaps or listings on a fresh, non-DANGER verdict.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, Env,
};

/// Keep the contract and its records alive for roughly 30 days of ledgers (5s each),
/// topping up whenever they drop below 7 days.
const TTL_THRESHOLD: u32 = 17_280 * 7;
const TTL_EXTEND: u32 = 17_280 * 30;

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Verdict {
    Low = 0,
    Caution = 1,
    Danger = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Report {
    /// 0-100: how much power the issuer keeps over holders' balances.
    pub control: u32,
    /// 0-100: how much public evidence backs the issuer (domain, listing, liquidity, age).
    pub trust: u32,
    /// Bitmask of raw findings, see README ("Flag bits").
    pub flags: u32,
    pub verdict: Verdict,
    pub ledger: u32,
    pub attester: Address,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Attester(Address),
    Report(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotAttester = 1,
    ScoreOutOfRange = 2,
}

/// Emitted when an attester is approved or removed.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AttesterSet {
    #[topic]
    pub attester: Address,
    pub enabled: bool,
}

/// Emitted for every new verdict, so indexers and wallets can follow risk changes.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Attested {
    #[topic]
    pub asset: Address,
    pub verdict: Verdict,
    pub control: u32,
    pub trust: u32,
}

#[contract]
pub struct RadarRegistry;

#[contractimpl]
impl RadarRegistry {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        bump_instance(&env);
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    /// Admin approves or removes a scanner key.
    pub fn set_attester(env: Env, attester: Address, enabled: bool) {
        Self::admin(env.clone()).require_auth();
        bump_instance(&env);
        let key = DataKey::Attester(attester.clone());
        if enabled {
            env.storage().persistent().set(&key, &true);
            env.storage()
                .persistent()
                .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        } else {
            env.storage().persistent().remove(&key);
        }
        AttesterSet { attester, enabled }.publish(&env);
    }

    pub fn is_attester(env: Env, attester: Address) -> bool {
        env.storage()
            .persistent()
            .get(&DataKey::Attester(attester))
            .unwrap_or(false)
    }

    /// An approved attester records a verdict for `asset` (its SAC contract address).
    pub fn attest(
        env: Env,
        attester: Address,
        asset: Address,
        control: u32,
        trust: u32,
        flags: u32,
        verdict: Verdict,
    ) -> Result<Report, Error> {
        attester.require_auth();
        if !Self::is_attester(env.clone(), attester.clone()) {
            return Err(Error::NotAttester);
        }
        if control > 100 || trust > 100 {
            return Err(Error::ScoreOutOfRange);
        }
        bump_instance(&env);
        // Keep the attester's approval alive too: is_safe reads it on every vault deposit.
        env.storage().persistent().extend_ttl(
            &DataKey::Attester(attester.clone()),
            TTL_THRESHOLD,
            TTL_EXTEND,
        );
        let report = Report {
            control,
            trust,
            flags,
            verdict,
            ledger: env.ledger().sequence(),
            attester,
        };
        let key = DataKey::Report(asset.clone());
        env.storage().persistent().set(&key, &report);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        Attested {
            asset,
            verdict,
            control,
            trust,
        }
        .publish(&env);
        Ok(report)
    }

    pub fn report(env: Env, asset: Address) -> Option<Report> {
        env.storage().persistent().get(&DataKey::Report(asset))
    }

    /// True when the asset has a verdict that is not DANGER, is at most `max_age` ledgers old,
    /// and was written by an attester that is still approved. Unknown assets are not safe, and
    /// removing a compromised attester voids every verdict it wrote.
    pub fn is_safe(env: Env, asset: Address, max_age: u32) -> bool {
        match Self::report(env.clone(), asset) {
            Some(r) => {
                r.verdict != Verdict::Danger
                    && env.ledger().sequence().saturating_sub(r.ledger) <= max_age
                    && Self::is_attester(env, r.attester)
            }
            None => false,
        }
    }
}

mod test;
