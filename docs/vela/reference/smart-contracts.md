---
title: Smart Contracts Reference
description: "ProcessorEndpoint request types, TokenAllowlist, meta-transactions, and contract-level access control for Vela v0.4.0."
sidebar_position: 1
---

# Smart Contracts Reference

Use the [Vela v0.4.0 `ProcessorEndpoint` ABI](https://github.com/HorizenOfficial/vela/blob/v0.4.0/subgraphs/hcce/abis/ProcessorEndpoint.json) at the **proxy address** for your deployment. The [implementation constructor](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/ProcessorEndpoint.sol#L55-L92) takes only `extensionAddress`. The proxy calls `initialize` once during deployment to set the contract addresses, roles, minimum fee and token allowlist.

## Submitting Requests

`ProcessorEndpoint` supports five request types. The entry point and caller requirements depend on the type.

| Request type | Value | Submitted via | Who can submit |
|---|---|---|---|
| `DEPLOYAPP` | `0` | `submitDeployRequest` or `submitDeployRequestWithTrigger` | Caller must hold `DEPLOYER_ROLE` on `ProcessorEndpoint` |
| `PROCESS` | `1` | `submitRequest` or `submitRequestFor` | Any address |
| `DEANONYMIZATION` | `2` | `submitRequest` | Addresses approved by `AuthorityRegistry` through the application's custom checker or the default checker |
| `ASSOCIATEKEY` | `3` | `submitRequest` or `submitRequestFor` | Any address |
| `TRUSTPROCESS` | `4` | Queued internally when the registered trigger returns a non-empty payload | No external caller |

`submitRequest` rejects `DEPLOYAPP` (`0`) and `TRUSTPROCESS` (`4`) with `InvalidRequestType`. `submitRequestFor` accepts only `PROCESS` and `ASSOCIATEKEY`.

### What each type does

**`PROCESS` (1):** The standard request type. If the request includes a deposit, the Executor calls `deposit` first, then `process_request(requestType=1)`.

**`DEANONYMIZATION` (2):** An audit request. The Executor calls `process_request(requestType=2)`. Your WASM application must detect this value and return a non-empty audit report in `ProcessResult.Report`. The Executor rejects a deanonymization result with an empty `Report`, and rejects a non-deanonymization result with a non-empty `Report`.

**`ASSOCIATEKEY` (3):** Registers the sender's P-521 public key for encrypted responses. The Executor handles registration without calling `process_request`. If the request includes a deposit, the Executor calls `deposit` before registering the key.

**`DEPLOYAPP` (0):** Deploys a new WASM application. The Executor checks the WASM's SHA-256 against the on-chain deploy descriptor, compiles and instantiates the module, and calls `deploy(appId, params)`. The state `deploy` returns becomes the app's initial encrypted state. `load_module` is not called at deploy time.

**`TRUSTPROCESS` (4):** After a successful state update, the endpoint queues a follow-up if the [trigger contract](./trigger-contracts.md) returns a non-empty payload from `getTrustProcessPayload`. The trigger queue takes priority over deploy and application queues. The request records the trigger as its sender. The WASM `trusted_request` export receives the plaintext payload without a sender argument. No user signature, application fee or minimum-fee check is required.

---

## `TokenAllowlist`

`TokenAllowlist` is a separate contract that lists the ERC-20 tokens the platform accepts for deposits. The endpoint stores the `_tokenAllowlist` argument of `initialize` and exposes it through `tokenAllowlist()`.

In the Solidity snippets below, `processorEndpoint` is an [`IProcessorEndpointState`](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/interfaces/IProcessorEndpointState.sol) instance at the proxy address. Check the platform allowlist before submitting a deposit. An application can further restrict the tokens it accepts.

```solidity
bool allowed = processorEndpoint.tokenAllowlist().isAllowedToken(tokenAddress);
```

`getAllowedTokens()` lists the allowed ERC-20 addresses. Native ETH (`address(0)`) is always allowed at the platform level and is omitted from this list.

`addAllowedToken` and `removeAllowedToken` require the `ADMIN` role on `TokenAllowlist`. The endpoint and the allowlist manage roles independently.

---

## Meta-Transactions (`submitRequestFor`)

A facilitator pays gas and the processing fee in ETH to submit a `PROCESS` or `ASSOCIATEKEY` request on behalf of a user. The user authorizes the request with an EIP-712 signature.

Read the [current nonce](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/interfaces/IProcessorEndpointState.sol#L50-L54) for the **user** before signing.

```solidity
uint256 nonce = processorEndpoint.facilitatorNonces(userAddress);
```

1. The user signs an authorization covering `sender`, protocol version, application ID, request type, payload hash, token address, asset amount, nonce and deadline.
2. The facilitator calls `submitRequestFor` with the signed request. The endpoint uses `msg.value` as the fee budget, which must be at least `minFeePerRequest()`. It credits any fee refund to the facilitator's pending ETH claims.
3. On a successful submission, the endpoint has verified the deadline and signature and incremented the user's nonce.
4. The resulting `PendingRequest` records both `sender` (the end user) and `facilitator` (the caller). Both addresses appear in the emitted `RequestSubmitted` event.

For a request without a deposit, set `tokenAddress` to `address(0)`, `assetAmount` to `0` and `depositPermit` to empty bytes. Use `submitRequest` for ETH deposits.

For an ERC-20 deposit, supply a positive `assetAmount` and encode the EIP-2612 permit as `abi.encode(v, r, s)` in `depositPermit`. The [endpoint](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/ProcessorEndpointExtension.sol#L203-L222) requires 96 bytes even if the existing allowance covers the deposit. It calls `permit` only when the allowance is insufficient.

---

## `adminReset` and `adminResetApps`

:::warning Testnet and development only
Both functions require `RESET_OPERATOR`. The [initializer](https://github.com/HorizenOfficial/vela/blob/v0.4.0/contracts/contracts/ProcessorEndpointExtension.sol#L95-L113) grants this role only if `resetOperator` is nonzero. Production deployments must set `resetOperator` to `address(0)`. The role cannot be granted later in v0.4.0.

- `adminReset()` clears all request queues and credits pending asset deposits to the senders' claims.
- `adminResetApps(appIds)` also clears **all queues**, even when you specify a subset of applications. It removes the selected applications, clears their state roots and triggers, and transfers their remaining ETH and allowlisted ERC-20 balances to the reset operator. An empty list selects **all deployed applications**.
:::
