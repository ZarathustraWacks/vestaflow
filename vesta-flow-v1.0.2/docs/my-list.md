# My List

Brokers can save currently assigned customers from Customers, their action card,
or the searchable Add a customer panel inside My List. The left sidebar opens
saved customer cards; each card has a Remove button. Removal only removes the
membership. It does not delete the FUB customer.

Membership is stored on the existing Source PostgreSQL service, partitioned by
the existing Flow namespace and broker ID. This is separate from action events,
performance credit, cadence clocks, holds, prioritization, tasks and CRM writes.
No ranking behavior is introduced in this release.

The authenticated Flow route enforces broker identity. Managers can use the
existing broker selector to view a selected broker's list. Adding verifies current
FUB ownership. Removal remains possible after reassignment or deletion, without
exposing unavailable contact details. Failed or ambiguous writes require a list
refresh before retry; no local-only success is shown.

## Release order

1. Deploy the reviewed Source change based on live commit
   `8ada1f8f01d4fe57bef137a773f3d233c3210beb` to the existing vesta-learn-api
   service. Startup creates only the additive `flow_my_list` table.
2. Verify authenticated GET returns `ok`, `durable`, the selected `brokerId`
   and `items` at `/v1/flow-ledger/{existing namespace}/my-list/{brokerId}`.
3. Merge/deploy Flow. Existing ledger credentials and namespace are reused;
   no new environment settings or services are required.
4. Verify the UI with synthetic data, including refresh persistence, add/remove,
   broker switching and failed-save handling. Do not test real CRM actions.

Rollback: restore the previous Flow app. The new table may remain without affecting
any existing consumer; there is no need to delete saved memberships or downgrade
the Source publisher or worker services. Only the Source API needs the additive
endpoint; the hourly publisher, Flow worker and Cadence need no deployment.
