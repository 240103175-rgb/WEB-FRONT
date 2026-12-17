# payment-invariants-reviewer on #44 (base `feat/42-storefront-redesign`)

Raw output: [payment-invariants-44.txt](payment-invariants-44.txt). Each flagged item was checked by hand:

| Flag | Where | Verdict |
| --- | --- | --- |
| I5 | `jobs/handlers.ts:57` email download link, TTL 24 h | OK: `send_receipt` is only enqueued on the `paid` transition (`services/orders.ts` `afterTransition`). The 24 h email TTL is from #15 and is documented. |
| I5 | `routes/public.ts:93` | OK: issued only when `status ∈ {paid, fulfilled}`, digital and file present. |
| I5 | `services/orders.ts:251` `signedDownloadUrl` | OK: now delegates to the storage gateway (S3 SigV4 presign or HMAC mock), default TTL 900 s. |
| IDEMP | `PUT /me/products/order` | OK without a key: PUT with the full id list is idempotent by construction. |
| IDEMP | `POST /me/uploads` | OK without a key: each call mints a fresh key. An unused presign expires in 10 min and creates nothing. |
| I4 | `routes/me.ts:349` reorder | OK: `invalidatePage()` is called after the transaction (integration test asserts the public page order). |
