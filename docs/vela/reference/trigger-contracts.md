---
title: Trigger Contracts
description: "How trigger contracts and the TRUSTPROCESS flow work in Vela. Covers deploying the Starter Kit Mixer with Nova, the stateUpdate callback sequence, and chaining guard patterns."
sidebar_position: 2
---

# Trigger Contracts

Vela supports an advanced pattern where an external smart contract (a "trigger") can automatically enqueue a follow-up request as a side effect of a normal request completing successfully. This enables use cases like anonymous execution pools, where processing a user's request causes an on-chain action to be taken from a shared pool address rather than from the user's own address.

## Deploying with a Trigger

Deploy the trigger contract first. Extend `AbstractTrigger` to inherit its endpoint-only callbacks and non-overridable `withdraw()` sweep. Implementing `ITrigger` directly is unsupported.

Pass the trigger address to `submitDeployRequestWithTrigger(protocolVersion, payload, trigger)`. The endpoint checks that a nonzero address has contract code and is not already registered to another app. It registers the trigger when the deploy request is submitted and clears the registration if the deploy fails during `stateUpdate`. At the contract level, the zero address means no trigger.

### Deploying the Starter Kit Mixer with Nova

The [Starter Kit Mixer](https://github.com/HorizenOfficial/vela-starterkit/blob/main/docs/4_trigger-contract-app.md#deploying-with-a-trigger) needs the **same nonzero trigger address in two places**.

- `--trigger` registers the contract on `ProcessorEndpoint`.
- `--deploy-payload` sets `triggerContract` in Mixer's constructor parameters. Mixer uses this address as the withdrawal destination. Registering the trigger alone leaves this field unset.

Use a wallet built from [Nova `dev` at `b4aefc9`](https://github.com/HorizenOfficial/vela-nova/blob/b4aefc99bddffd46168ac8410f48d0ab6f1ac84a/wallet/README.md#building). Nova v0.3.0 lacks `--trigger`. Check that `./novaw deployapp --help` lists both flags.

First deploy `MixerTrigger` with the `ProcessorEndpoint` proxy address. Use a wallet with `DEPLOYER_ROLE` on that endpoint. Replace `0x...` with the deployed **MixerTrigger** address. Run the example in Bash from the directory containing `novaw` and `wallet.conf`, adjusting the path to the Mixer WASM file as needed.

```bash
TRIGGER='0x...'
./novaw deployapp \
  --wasm ./build/mixer_app.wasm \
  --trigger "$TRIGGER" \
  --deploy-payload "$(printf '{"triggerContract":"%s"}' "$TRIGGER")"
```

Check for `Deploy app completed successfully` and `Trigger contract ... registered for ApplicationID ...` with the expected trigger address and matching application ID. To verify the registration on the endpoint, check that `triggerContracts(applicationId)` returns the trigger address and `triggersToAppIds(trigger)` returns the application ID.

## What Happens During `stateUpdate`

For a successful application result, `ProcessorEndpoint` delegates to [`ProcessorEndpointExtension.invokeTrigger`](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/ProcessorEndpointExtension.sol#L490-L575) before marking the request complete. A `FAILED` result skips the trigger.

| Step | Action | What happens |
|---|---|---|
| 1 | Transfer withdrawals | For each asset withdrawn to the registered trigger, the endpoint pays its pending balance in ETH or ERC-20 tokens. An ETH transfer failure reverts the update with `TransferFailed`. A failing ERC-20 `safeTransfer` also reverts the update. |
| 2 | `execute(appEventData)` | The trigger receives the plaintext application events. The endpoint emits `TriggerExecuted(applicationId, processedRequestId, success)` even if the call reverts. |
| 3 | `withdraw()` | [`AbstractTrigger`](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/trigger/AbstractTrigger.sol#L47-L110) attempts to return allowlisted ERC-20 balances and ETH. The endpoint credits the amounts in `returnedTokens` to application custody. |
| 4 | `getTrustProcessPayload(...)` | The trigger receives the application events, the outcomes of the previous two calls and both token lists. The endpoint emits `TriggerWithdraw` after this callback. It then queues a `TRUSTPROCESS` request (type `4`) only for a nonempty payload. |

The endpoint catches reverts in steps 2–4 separately. It still attempts the sweep if `execute` reverts and calls `getTrustProcessPayload` even if `withdraw` reverts.

### Reading the refund result

Match the endpoint's `TriggerExecuted` and `TriggerWithdraw` events by `applicationId` and `processedRequestId`. In `TriggerWithdraw`, `withdrawSuccess` reports whether the sweep call completed. An individual ERC-20 transfer can revert and appear in `failedTokens` even when `withdrawSuccess` is true. A completed sweep lists ETH last in `returnedTokens`, including a zero balance. `postWithdrawSuccess` reports whether the payload callback completed. It can be true for an empty payload.

For example, if Mixer locks 100 wei and the target returns 40 wei, the sweep restores 40 wei to application custody. The follow-up request credits those 40 wei to the lock owner's private balance. If the target reverts, Mixer's `execute` reverts too. A successful sweep and follow-up can then restore all 100 wei.

## The `TRUSTPROCESS` Request

- When selecting the next work, the endpoint returns the trigger queue head on its own, ahead of deploy and application requests.
- Routed to the WASM application's `trusted_request` export.
- The payload is plaintext. It originates from the on-chain trigger contract, not from a user, so ECDH decryption is not applied.
- No application fee is charged and the minimum-fee check is skipped.

## Avoiding Infinite Chains

A `TRUSTPROCESS` can itself invoke the trigger again (chaining). Every trigger implementation must include a termination condition. The standard pattern is for `getTrustProcessPayload` to return empty bytes when `appEventData.events.length == 0`, so a trusted request that emits no `AppEvent`s does not enqueue another.

For a fully worked example, see `docs/4_trigger-contract-app.md` in the [vela-starterkit](https://github.com/HorizenOfficial/vela-starterkit) repository.
