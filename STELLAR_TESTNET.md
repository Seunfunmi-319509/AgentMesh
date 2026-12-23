# Stellar Testnet runbook

AgentMesh was rebuilt for **Stellar Meridian 2026**.

## Bootstrap

```bash
pnpm stellar:bootstrap
```

This creates and Friendbot-funds an orchestrator plus three agent accounts, writes each agent&apos;s `manageData` registry, and saves testnet-only secrets in ignored `.env.local`.

## Verify identities

```bash
pnpm stellar:verify
```

The verifier loads all three accounts through Horizon and confirms that `agent.name` and `agent.role` are present.

## Preflight a settlement

```bash
pnpm stellar:preflight
```

This reports whether the executor can cover the payment, the audit entries, and the fee. It only reads from Horizon: nothing is signed or submitted. The execution path runs the same check before signing every settlement.

The defaults come from `.env.local`. Override them with `--source`, `--destination`, `--amount`, and `--task-id`. With `--source G...`, no secret seed is needed. Add `--json` for a report with amounts in stroops. The command exits with status 1 when a check fails.

```text
available = balance - selling liabilities
            - (2 + subentries + sponsoring - sponsored) * base reserve
required  = payment + new audit entries * base reserve + 4 * base fee
```

The settlement passes when `available >= required`.

| Failure code | Meaning |
| --- | --- |
| `invalid_source`, `invalid_destination` | Not a valid `G...` address |
| `invalid_amount` | Not a positive decimal with at most seven fractional digits, or too large |
| `source_not_found`, `destination_not_found` | The account is not funded on Testnet |
| `insufficient_funds` | `available` is less than `required` |
| `subentry_limit` | The new entries would exceed 1,000 subentries on the executor |
| `wrong_network` | Horizon does not report the Testnet passphrase |
| `horizon_unavailable` | Horizon failed, timed out after 15 seconds, or returned unexpected data |

Assumptions:

- The base reserve comes from the latest ledger, and the fee from the last ledger's base fee. The settlement is signed with that same fee. During surge pricing the network can still reject it as too low.
- Audit entries that already exist are overwritten and need no new reserve. Without `--task-id`, the command assumes all three are new.
- The executor pays for its own new entries; the transaction does not use sponsorship.
- A payment from the executor to itself moves no XLM, so only the fee and reserve count.
- The estimate is a snapshot, not a reservation. Another transaction can change the balance or sequence number before submission. Signer weights and thresholds are not checked.

## Verify an execution

After a task reaches `execution-complete`, open its transaction hash at:

```text
https://stellar.expert/explorer/testnet/tx/<transaction-hash>
```

The transaction contains the native payment plus the `audit.<task-id>.*` account data operations.

Verified Meridian smoke transaction:

```text
3892b4b5cc4f08d7c093a61ee5411e0712a3ea3a8725ba40ad85d78c7e2eb063
ledger 5973063 · 1 payment · 3 manageData operations
```

## Reset disposable testnet identities

Move the ignored `.env.local` out of the project, then run the bootstrap command again. Do not reuse any of these seeds on mainnet.
