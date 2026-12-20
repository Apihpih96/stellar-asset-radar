# Testnet deployments

Current deployment (2026-12-21, after the audit fixes: TTL extension, attester revocation voids verdicts). An earlier deployment from the same day is superseded.

| Item | Value |
| --- | --- |
| Network | Stellar testnet |
| Radar Registry | `CB63QJOS42BMYZLEPVWKSZDGRCDAJIPT6EBEJ43MELFOD6UXXITZL3W6` |
| Guarded Vault | `CCVUJNIQICZWL6JJZQXZPCVEJQHUXB6OE3PZWDBZQS2HW3NRXN32DZZO` |
| Registry admin | `GD2DLAR5YDGHXICUYEWM6GJMN3QLDYUIX6CCV545XCKQFJ7SZIKDGOU4` |
| Approved attester | `GCHKEZHBUGRJ5AL4QF7WXRUFEG6SW6UYKYI6SS3J5MPCBPBEBCRY3F6G` |

| Step | Transaction |
| --- | --- |
| Deploy registry (create contract) | [1426bad8…](https://stellar.expert/explorer/testnet/tx/1426bad8ed80a43b8983562da0f69b5e78b67b56c6d02cdb9fc06c2704da776d) |
| Deploy vault | [e5cecb50…](https://stellar.expert/explorer/testnet/tx/e5cecb504532e2df88dd36533224f59a40d183614acdb4e224a7c7809970cfc9) |
| Approve attester | [4c4d0c60…](https://stellar.expert/explorer/testnet/tx/4c4d0c604646e0a474df2fcbacb00f2a2e13f56b3dd1f61917cd8e184f21fe5f) |
| Write GOOD verdict (CAUTION) | [47e8c925…](https://stellar.expert/explorer/testnet/tx/47e8c92500d20fc75d80e4e12089119e7f16f4b88756bd4ceba5265af4ac6343) |
| Write RUG verdict (DANGER) | [a3c0710c…](https://stellar.expert/explorer/testnet/tx/a3c0710cb2537fbab2320fa33b43149e8775509214d97aa9039975e834a5e7fe) |
| GOOD deposit into the vault | [b1e2428b…](https://stellar.expert/explorer/testnet/tx/b1e2428b3934c1a4369aea89b3d5ee605ca4aff24807fede253fd4b7b6438208) |
| RUG clawback of 200 from the user | [40a56183…](https://stellar.expert/explorer/testnet/tx/40a561836943fa9a3afc0f45f46ad3f02d3e637d4af3a2c47d0e0167ed243389) |
| x402 payment, 0.01 USDC | [0b864e7a…](https://stellar.expert/explorer/testnet/tx/0b864e7afbe9fa100e59eb968a5bebeab2493c19a1a1f5480cb0e3f22fdbab92) |
| Verdict written after the x402 payment | [8022cc7f…](https://stellar.expert/explorer/testnet/tx/8022cc7f2d9eae0bd54280bd54118e2d0456b37c5db2150df02da6b73a685c62) |

## Demo assets

| Asset | Issuer | Asset contract (SAC) | Setup |
| --- | --- | --- | --- |
| GOOD | `GDEMMYA56ZIJMXHGDHUWDAXFZRIP7HXEZPGG5QJFXWZDZQUAX2YY5OZF` | `CABGVKV3SR3T2NSQUOTKEKR7WFJKALV5HFBRWBLFDDK5UYGHX5WO5MUI` | no flags, issuer locked ([4e8c2a52…](https://stellar.expert/explorer/testnet/tx/4e8c2a52bbff9b2f0492ca96e70b31dec090744b683fb753b8cf91a120638db7)) |
| RUG | `GDW7WKUHQFJX6V5OUXFNUEHPDGXLXHYLYYJZ2M3GTJEM6FH6RZITZLVS` | `CABLTX63PILS6ZXOEDEGNEN5E2EY2T5DFO3WWUQH3LQYMOSNTUPOW4JW` | revocable + clawback ([565aa50c…](https://stellar.expert/explorer/testnet/tx/565aa50cde2c4091d9d12beb68d1d386513963dbff0f487d0a75e160649dd485)) |
