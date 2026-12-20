# Testnet deployments

| Item | Value |
| --- | --- |
| Network | Stellar testnet |
| Radar Registry | `CDOKVOKB32CDUCLRZNW5BKEEQ2HTRY62KXP6L3SZPVH65T3UMQR6TV5F` |
| Guarded Vault | `CBRL25YW75H3WQDKWMXM4CWMNKCFTFDMNCMIR45TKV4HYLHWHOPRLCRL` |
| Registry admin | `GD2DLAR5YDGHXICUYEWM6GJMN3QLDYUIX6CCV545XCKQFJ7SZIKDGOU4` |
| Approved attester | `GCHKEZHBUGRJ5AL4QF7WXRUFEG6SW6UYKYI6SS3J5MPCBPBEBCRY3F6G` |

| Step | Transaction |
| --- | --- |
| Deploy registry | [fb3d28be…](https://stellar.expert/explorer/testnet/tx/fb3d28beb1d4c216ced5d4a3d9b9db824f77432d2ca1668f3cf0587e42e8c003) |
| Deploy vault | [7c09c193…](https://stellar.expert/explorer/testnet/tx/7c09c1932881ff5dd8c1a57ecd58ec8a1d2a3b6502ac35b63200a671b498f99e) |
| Approve attester | [c8ab0e3e…](https://stellar.expert/explorer/testnet/tx/c8ab0e3e2c8e9a91401052bcbde3821c96c4423ce49ea6ddb3dd27b6ec287700) |
| Write GOOD verdict (CAUTION) | [90080b71…](https://stellar.expert/explorer/testnet/tx/90080b711dfbf313032eab2ce59ef7ed5f5e216d870448c71f8e9fcb6e1f093c) |
| Write RUG verdict (DANGER) | [40c77198…](https://stellar.expert/explorer/testnet/tx/40c77198433411702aaf361b6198077c75dd0366f2b75f9f5561d716871be1c3) |
| GOOD deposit into the vault | [a59f01d0…](https://stellar.expert/explorer/testnet/tx/a59f01d0985d4469eb93fc314a9d72ca3a34c61164b52b1b709d4af1cce17b3a) |
| RUG clawback of 500 from the user | [701a5462…](https://stellar.expert/explorer/testnet/tx/701a5462181e4437f1947a644921da96c31dd8e313365e247065532274a45848) |
| x402 payment, 0.01 USDC | [838807d5…](https://stellar.expert/explorer/testnet/tx/838807d5bd7a7af63bef19f08919f97dd904f85d733446f9a8f23ebc48e16950) |
| Verdict written after the x402 payment | [7c954dc1…](https://stellar.expert/explorer/testnet/tx/7c954dc148362d0e9b2f8233475b06d02dd78b4e2ac6efa5eeffb8a0ed849ede) |

## Demo assets

| Asset | Issuer | Asset contract (SAC) | Setup |
| --- | --- | --- | --- |
| GOOD | `GDEMMYA56ZIJMXHGDHUWDAXFZRIP7HXEZPGG5QJFXWZDZQUAX2YY5OZF` | `CABGVKV3SR3T2NSQUOTKEKR7WFJKALV5HFBRWBLFDDK5UYGHX5WO5MUI` | no flags, issuer locked ([4e8c2a52…](https://stellar.expert/explorer/testnet/tx/4e8c2a52bbff9b2f0492ca96e70b31dec090744b683fb753b8cf91a120638db7)) |
| RUG | `GDW7WKUHQFJX6V5OUXFNUEHPDGXLXHYLYYJZ2M3GTJEM6FH6RZITZLVS` | `CABLTX63PILS6ZXOEDEGNEN5E2EY2T5DFO3WWUQH3LQYMOSNTUPOW4JW` | revocable + clawback ([565aa50c…](https://stellar.expert/explorer/testnet/tx/565aa50cde2c4091d9d12beb68d1d386513963dbff0f487d0a75e160649dd485)) |
