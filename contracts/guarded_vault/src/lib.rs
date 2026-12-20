#![no_std]
//! Guarded Vault: a minimal savings vault that only accepts tokens the Radar Registry
//! currently rates as not-DANGER. It shows how any Soroban protocol can plug in issuer-risk
//! checks with one cross-contract call.
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, token,
    Address, Env,
};

/// The one Radar Registry function the vault needs.
#[contractclient(name = "RegistryClient")]
pub trait RegistryApi {
    fn is_safe(env: Env, asset: Address, max_age: u32) -> bool;
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Registry,
    MaxAge,
    Balance(Address, Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    UnsafeAsset = 1,
    InvalidAmount = 2,
    InsufficientBalance = 3,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deposited {
    #[topic]
    pub user: Address,
    #[topic]
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdrawn {
    #[topic]
    pub user: Address,
    #[topic]
    pub token: Address,
    pub amount: i128,
}

#[contract]
pub struct GuardedVault;

#[contractimpl]
impl GuardedVault {
    /// `max_age` is how many ledgers old a verdict may be (17280 = about one day).
    pub fn __constructor(env: Env, registry: Address, max_age: u32) {
        env.storage().instance().set(&DataKey::Registry, &registry);
        env.storage().instance().set(&DataKey::MaxAge, &max_age);
    }

    pub fn registry(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Registry).unwrap()
    }

    /// Deposit `amount` of `token`. Fails with UnsafeAsset unless the registry holds a fresh,
    /// non-DANGER verdict for the token.
    pub fn deposit(env: Env, user: Address, token: Address, amount: i128) -> Result<i128, Error> {
        user.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let max_age: u32 = env.storage().instance().get(&DataKey::MaxAge).unwrap();
        let registry = RegistryClient::new(&env, &Self::registry(env.clone()));
        if !registry.is_safe(&token, &max_age) {
            return Err(Error::UnsafeAsset);
        }
        token::Client::new(&env, &token).transfer(&user, env.current_contract_address(), &amount);
        let key = DataKey::Balance(user.clone(), token.clone());
        let bal: i128 = env.storage().persistent().get(&key).unwrap_or(0) + amount;
        env.storage().persistent().set(&key, &bal);
        Deposited {
            user,
            token,
            amount,
        }
        .publish(&env);
        Ok(bal)
    }

    /// Withdrawals never check the registry: users can always leave, even if a token turns risky.
    pub fn withdraw(env: Env, user: Address, token: Address, amount: i128) -> Result<i128, Error> {
        user.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let key = DataKey::Balance(user.clone(), token.clone());
        let bal: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if bal < amount {
            return Err(Error::InsufficientBalance);
        }
        let left = bal - amount;
        env.storage().persistent().set(&key, &left);
        token::Client::new(&env, &token).transfer(&env.current_contract_address(), &user, &amount);
        Withdrawn {
            user,
            token,
            amount,
        }
        .publish(&env);
        Ok(left)
    }

    pub fn balance(env: Env, user: Address, token: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Balance(user, token))
            .unwrap_or(0)
    }
}

mod test;
