# Testnet deployments

Current deployment (2026-12-21, after the second audit: attester entry TTL kept alive, empty vault balances removed, vault `max_age` 518400 ledgers, about 30 days, so the demo verdicts stay valid through judging). Earlier deployments are superseded.

| Item | Value |
| --- | --- |
| Network | Stellar testnet |
| Radar Registry | `CA2EX33FGC4D55L4BKJLX7CH7GS5FDBCMQE3DJU5BICB3WBOSMGP3N2A` |
| Guarded Vault | `CCIFRVEFT7IBDFCCDQCHV53W6ICYDSHZ6HAZMYSFDMTOLPNFGDS6HMWR` |
| Registry admin | `GD2DLAR5YDGHXICUYEWM6GJMN3QLDYUIX6CCV545XCKQFJ7SZIKDGOU4` |
| Approved attester | `GCHKEZHBUGRJ5AL4QF7WXRUFEG6SW6UYKYI6SS3J5MPCBPBEBCRY3F6G` |

| Step | Transaction |
| --- | --- |
| Deploy registry (create contract) | [8ec6126c…](https://stellar.expert/explorer/testnet/tx/8ec6126c1883c993aa420eb2980b050722dede69b6c2df058837b34b1c262f6e) |
| Deploy vault | [69d61ee3…](https://stellar.expert/explorer/testnet/tx/69d61ee36f7bcc233eb934c051d0ed830cd76404afa4320d6c4a2dbddb38389c) |
| Approve attester | [2d6502a9…](https://stellar.expert/explorer/testnet/tx/2d6502a919a6a80678308c6d876e07946813c072bd628f14edd1e349c37f6352) |
| Write GOOD verdict (CAUTION) | [95758aaf…](https://stellar.expert/explorer/testnet/tx/95758aaf93d4c5606d301be7b8012cba67a13dd8279872863a82a91aa4d1f78c) |
| Write RUG verdict (DANGER) | [85d45a3e…](https://stellar.expert/explorer/testnet/tx/85d45a3ee2ba6c248ab15b58c74c2437e00f3d924a0fb4698ef923ffd83d8b81) |
| GOOD deposit into the vault | [fe36655c…](https://stellar.expert/explorer/testnet/tx/fe36655c203c2b4f2b0af7f568242a3a2adb8b22b78c80ba451b4333979331a0) |
| RUG clawback of 200 from the user | [689af8b1…](https://stellar.expert/explorer/testnet/tx/689af8b1db7753c458dd64a0c2cf608937efe4fb61284ec2bd0be5433efdd763) |
| x402 payment, 0.01 USDC | [bcd53cfb…](https://stellar.expert/explorer/testnet/tx/bcd53cfbe9fc5260e019f4ce3a59dcca9340c862072b69069209a402600e05cf) |
| Verdict written after the x402 payment | [e4e57ebd…](https://stellar.expert/explorer/testnet/tx/e4e57ebd0c479ea58089f2eca913f8719fbf8ca0c5f18317f985f642db52825c) |

## Demo assets

| Asset | Issuer | Asset contract (SAC) | Setup |
| --- | --- | --- | --- |
| GOOD | `GDEMMYA56ZIJMXHGDHUWDAXFZRIP7HXEZPGG5QJFXWZDZQUAX2YY5OZF` | `CABGVKV3SR3T2NSQUOTKEKR7WFJKALV5HFBRWBLFDDK5UYGHX5WO5MUI` | no flags, issuer locked ([4e8c2a52…](https://stellar.expert/explorer/testnet/tx/4e8c2a52bbff9b2f0492ca96e70b31dec090744b683fb753b8cf91a120638db7)) |
| RUG | `GDW7WKUHQFJX6V5OUXFNUEHPDGXLXHYLYYJZ2M3GTJEM6FH6RZITZLVS` | `CABLTX63PILS6ZXOEDEGNEN5E2EY2T5DFO3WWUQH3LQYMOSNTUPOW4JW` | revocable + clawback ([565aa50c…](https://stellar.expert/explorer/testnet/tx/565aa50cde2c4091d9d12beb68d1d386513963dbff0f487d0a75e160649dd485)) |
