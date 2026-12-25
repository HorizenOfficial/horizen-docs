---
title: "Your First Confidential App"
description: "Step-by-step: deploy the Vela private transfer example app using Docker, deposit ETH into an encrypted TEE account, and verify your private balance. Requires local environment setup first."
sidebar_position: 3
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

This guide walks you through deploying the Vela example application - a private transfer app and running your first confidential transaction. By the end you will have deposited ETH into an encrypted account inside the TEE and verified your private balance.

> **Prerequisites:** Follow [Local Environment Setup](./local-environment-setup.md) with `VELA_IMAGE_TAG=v0.4.0` in the Starter Kit's `.env` file. Leave `docker compose up` running.

## What You're Deploying

The example application (`vela-nova`) runs a private ledger inside the TEE. Account balances and transfer history are part of the encrypted application state.

You can still follow a deposit through public events on-chain. `RequestSubmitted` includes the application ID, the request ID and the addresses of the sender and facilitator. Match the request ID to `RequestCompleted` to see the application fee, status and any error details.

The app's WASM operations are `deposit`, `privatetransfer`, `withdraw`, and `deanonymize`. A withdrawal takes two steps. After `withdraw` succeeds, `ProcessorEndpoint` credits the address specified by `--to`. Run `claimpendingpayments` from the wallet that controls that address, even when a different wallet submitted the withdrawal.

| Operation | What it does |
|---|---|
| `deposit` | Move ETH or ERC-20 tokens from your public address into your encrypted TEE account |
| `privatetransfer` | Transfer funds between private accounts inside the TEE |
| `withdraw` | Move funds from your TEE account to the pending balance of the address in `--to` |
| `claimpendingpayments` | Call `ProcessorEndpoint.claim()` to collect the pending funds for the current wallet |
| `deanonymize` | Authorized auditors only. Submits a request that calls `process_request(requestType=2)` in the WASM app, which returns an encrypted compliance report. The report is encrypted to the auditor's registered P-521 key and retrieved via the Authority Service API. |


## Step 1: Download the Artifacts

Vela service images and Nova artifacts are versioned separately. For Vela v0.4.0, download all three files below from [Nova v0.3.0](https://github.com/HorizenOfficial/vela-nova/releases/tag/v0.3.0).

- `payment_app.wasm` — the compiled WASM module you'll deploy into the TEE
- `novaw-linux` — the CLI wallet for interacting with the app
- `wallet.conf.template` — the wallet configuration template

Place all three files in a `wallet/` folder. Run the wallet commands from that folder in a Bash shell. First, make `novaw-linux` executable.

```bash
chmod +x novaw-linux
```

> **Mac users:** `novaw-linux` is a Linux x86-64 binary and cannot run directly on Mac (neither Intel nor Apple Silicon). All wallet commands must be run inside a Docker container — see the Mac tabs in each step below. Running the binary directly will give `exec format error`.


## Step 2: Configure the Wallet

Copy the wallet config template:

```bash
cp wallet.conf.template wallet.conf
```

Contract addresses can change between deployments. In a separate terminal, read the addresses used by the running Manager from `vela-starterkit/dockerfiles`.

```bash
docker compose exec -T manager grep -E '^CHAIN_(PROCESSOR|TEEAUTHENTICATOR)_ADDRESS=' /deploy-data/deployed_addresses.env
```

In `wallet.conf`, set `ProcessorAddress` to the value of `CHAIN_PROCESSOR_ADDRESS` and `TeeAuthenticatorAddress` to the value of `CHAIN_TEEAUTHENTICATOR_ADDRESS`. Then set the URLs based on where you run the wallet:

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

When `novaw-linux` runs inside Docker, `localhost` resolves to the container itself, not your host machine. Use `host.docker.internal` to reach services on your host machine:

```ini
rpcUrl=http://host.docker.internal:8545
AuthorityServiceURL=http://host.docker.internal:8081
SubgraphURL=http://host.docker.internal:8000/subgraphs/name/hcce
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```ini
rpcUrl=http://localhost:8545
AuthorityServiceURL=http://localhost:8081
SubgraphURL=http://localhost:8000/subgraphs/name/hcce
```

</TabItem>
</Tabs>

### Wallet commands for tokens and reports

The [ERC-20](#erc-20-tokens) and [compliance report](#compliance-reports) examples use the same Bash function. Define `run_nova` for your platform in the shell where you'll run those commands. It reads `wallet.conf` from the current directory.

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
run_nova() {
  docker run --rm --platform linux/amd64 -v "$(pwd):/wallet" -w /wallet \
    ubuntu:22.04 /wallet/novaw-linux "$@"
}
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
run_nova() {
  ./novaw-linux "$@"
}
```

</TabItem>
</Tabs>

## Step 3: Set Your Keys

You need two keys: a secp256k1 key for signing on-chain transactions, and a P-521 key for private communication with the TEE.

### secp256k1 key

Use the pre-funded Anvil Account #0 for this walkthrough. Its private key is public. Use it only on your local chain.

> **Important for `deployapp`:** The account must have `DEPLOYER_ROLE` on `ProcessorEndpoint`. In the local dev environment, only **Anvil Account #0** has this role pre-granted. Use Account #0's key when running `deployapp` — any other key will fail with a role error. You can use other Anvil accounts for `registeruser`, `deposit`, and other operations.

Anvil Account #0 (required for `deployapp`):
```
ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```

Add it to `wallet.conf`:
```ini
keySecp256k1=ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```

### P-521 key

Run `generatekeys` to print two new private keys, labeled `P521` and `secp`. Do not share either value.

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
docker run --rm --platform linux/amd64 \
  -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux generatekeys
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
./novaw-linux generatekeys
```

</TabItem>
</Tabs>

For this walkthrough, copy only the `P521` value into `wallet.conf`. Leave `keySecp256k1` set to the Anvil Account #0 key from the previous step.

```ini
keyP521=<generated-p521-key>
```

The P-521 key is used for ECDH-encrypted communication between your client and the TEE. The TEE uses your registered public key to encrypt all events it sends back to you — only your private key can decrypt them.


## Step 4: Deploy the WASM Application

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
docker run --rm --platform linux/amd64 \
  -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux deployapp \
  --wasm /wallet/payment_app.wasm --max-value-fee "100 wei"
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
./novaw-linux deployapp \
  --wasm ./payment_app.wasm --max-value-fee "100 wei"
```

</TabItem>
</Tabs>

On success you will see:
```
Deploy app completed successfully. ApplicationID: <number>
```

With the Nova v0.3.0 wallet and Vela v0.4.0, check the deployment result before proceeding to Step 5.

- **Success.** The wallet saves the new `ApplicationID` in `wallet.conf` automatically.
- **Confirmation timeout.** The wallet also saves the new ID when it times out. Check the `DeployRequestCompleted` event for this application in the subgraph or on-chain before registering a user or retrying the deployment.
- **Explicit rejection.** The wallet leaves any previous `ApplicationID` in `wallet.conf` unchanged.

The deployment proceeds in this order.

1. The wallet uploads `payment_app.wasm` to the Authority Service (`POST /deploy/upload`)
2. The wallet submits an on-chain deploy request to `ProcessorEndpoint` and receives an `ApplicationID`
3. The Processor Manager picks up the request and forwards the WASM artifact to the Executor inside the TEE
4. The TEE verifies the WASM fingerprint (SHA-256) against the on-chain descriptor before loading the module
5. The wallet checks the subgraph for the deployment result


## Step 5: Register Your User

Before you can interact with the app, register your P-521 public key on-chain. This tells the TEE which key to use when encrypting events back to you:

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
docker run --rm --platform linux/amd64 -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux registeruser
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
./novaw-linux registeruser
```

</TabItem>
</Tabs>


## Step 6: Run Your First Private Transaction

Check the public ETH balance of Anvil Account #0. It should still have enough ETH for the deposit and gas. Your new private account starts empty.

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
docker run --rm --platform linux/amd64 -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux getpublicbalance
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
./novaw-linux getpublicbalance
```

</TabItem>
</Tabs>

Deposit 1 ETH into your private account inside the TEE:

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
docker run --rm --platform linux/amd64 -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux deposit -a "1 ETH"
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
./novaw-linux deposit -a "1 ETH"
```

</TabItem>
</Tabs>

The deposit is submitted as an on-chain transaction. The Processor Manager detects it, routes it to the Executor, which credits your encrypted account inside the TEE and emits an encrypted event confirming the operation. Only your P-521 key can decrypt it.

Verify your private balance:

<Tabs>
<TabItem value="docker" label="Docker (Mac / Windows)">

```bash
docker run --rm --platform linux/amd64 -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux getprivatebalance
```

</TabItem>
<TabItem value="linux" label="Linux (native)">

```bash
./novaw-linux getprivatebalance
```

</TabItem>
</Tabs>

If you see `1 ETH` reflected in your private balance, the full stack is working correctly.

:::tip Missing a token balance?
`getprivatebalance` looks for the latest balance of the selected token in your wallet's events. In Nova v0.3.0, repeated scans can read the same first 100 balance events, starting with the newest. Even though `PrivateBalanceScanDepth` defaults to 200, increasing it can still miss a token whose latest update is older than those 100 events.

A missing result does not establish a zero balance. An authorized wallet can check the current balance for your address using a [transaction history report](#compliance-reports).
:::


## Troubleshooting

**`wasm module is empty (code 11)`**

The `manager` and `authorityservice` containers are not sharing a named volume, so the manager cannot find the uploaded WASM artifact. Apply the shared volume fix described in [Local Environment Setup](./local-environment-setup.md), then force-recreate both containers:

```bash
cd <repo-root>/dockerfiles
docker compose up -d --force-recreate manager authorityservice
```

Then retry the `deployapp` command.


**`Insufficient funds for gas * price + value`**

The secp256k1 key in `wallet.conf` is not an Anvil pre-funded account. Switch to Anvil Account #0's key (see Step 3). Freshly generated keys have 0 ETH and every on-chain transaction will fail.


## ERC-20 Tokens

ETH is always available. An ERC-20 deposit requires the token to be allowed by both the payment app and the processor. Before you start, check that `isAllowedToken(tokenAddress)` returns `true` on the `TokenAllowlist` contract returned by `ProcessorEndpoint.tokenAllowlist()`.

> **Local Anvil:** The Starter Kit does not predeploy ERC-20 tokens. For this example, deploy a mock token with six decimals and fund the depositing account with at least 100 test tokens. The local allowlist administrator must call `addAllowedToken(tokenAddress)` on the processor's `TokenAllowlist`. The wallet's `--allowed-tokens` flag only configures the payment app.

**1. Set up the recipient's wallet**

Keep using `wallet/` as Alice (Anvil Account #0, the depositor). Run this example in the Bash session where you [defined `run_nova`](#wallet-commands-for-tokens-and-reports).

Create a fresh directory for Bob from the template. Copying Alice's `wallet.conf` would give Bob the same keys and address.

```bash
umask 077
mkdir ../bob &&
  cp novaw-linux ../bob/ &&
  cp wallet.conf.template ../bob/wallet.conf &&
  (cd ../bob && run_nova generatekeys)
```

In `../bob/wallet.conf`, use the same service URLs and contract addresses as Alice in Step 2. Set `keyP521` to Bob's new `P521` output. For `keySecp256k1`, use the prefunded Anvil Account #1 key from the local `chain` startup logs without the `0x` prefix. The generated `secp` key has no funds. Keep these keys local and leave Bob's `ApplicationID` blank for now.

Check that the two addresses are distinct. Both accounts need public ETH for gas and fees.

```bash
run_nova getaddress
BOB_ADDRESS=$(cd ../bob && run_nova getaddress)
printf 'Bob: %s\n' "$BOB_ADDRESS"
```

**2. Deploy once and register both wallets**

Add the same test token to **both** `wallet.conf` files.

```ini
token.USDC.address=<your-token-contract-address>
token.USDC.decimals=6
```

Deploy from Alice's wallet only. Both `--allowed-tokens` and `--token` accept a registered symbol or its contract address. Each wallet needs the token's address and decimals in its configuration either way.

```bash
run_nova deployapp \
  --wasm ./payment_app.wasm \
  --allowed-tokens USDC \
  --max-value-fee "100 wei"
```

Confirm deployment as in Step 4. Copy only the new `ApplicationID` from Alice's `wallet.conf` to `../bob/wallet.conf`. This is a different app from the ETH example. Register each wallet in the new app.

```bash
run_nova registeruser
(cd ../bob && run_nova registeruser)
```

Wait for `Public key registered successfully` from both wallets. Nova v0.3.0 can print an error and still exit with code 0.

**3. Approve, then deposit**

Before each deposit, check Alice's token allowance for `ProcessorEndpoint` as the spender. If it is insufficient, use the token contract's `approve` function from Alice's account. For 100 USDC with six decimals, the required allowance is `100000000` base units. The wallet command takes the amount in USDC.

```bash
run_nova deposit --amount 100 --token USDC
```

**4. Transfer, withdraw and claim**

After Alice's deposit succeeds, send 50 USDC to Bob.

```bash
run_nova privatetransfer --to "$BOB_ADDRESS" --amount 50 --token USDC
```

Once the transfer completes, Bob can withdraw the 50 USDC to his own address. Wait for the withdrawal to succeed before claiming. If you choose a different `--to` address, use the wallet controlling that address for `claimpendingpayments --token USDC`. Any unused fee goes to the pending ETH balance of the wallet that submitted the withdrawal.

```bash
(cd ../bob && run_nova withdraw --to "$BOB_ADDRESS" --amount 50 --token USDC)
(cd ../bob && run_nova claimpendingpayments --token USDC)
```

## Invoice IDs

Private transfers support an optional `--invoice-id` flag. The limit is 100 UTF-8 bytes. For example, 100 ASCII letters fit, while some characters take more than one byte.

Continue in the same shell and app as the [ERC-20 example](#erc-20-tokens). Alice has 50 USDC left and Bob has withdrawn the first 50 USDC. Send 1 USDC from Alice to Bob with an invoice ID.

```bash
run_nova privatetransfer \
  --to "$BOB_ADDRESS" --amount 1 --token USDC \
  --invoice-id "INV-2026-001"
```

After the transfer completes, verify that Alice's private balance is 49 USDC and Bob's is 1 USDC.

```bash
run_nova getprivatebalance --token USDC
(cd ../bob && run_nova getprivatebalance --token USDC)
```

When you include an invoice ID, the WASM app publishes a hash of it on-chain alongside the transfer. The hash is computed from the invoice ID, sender address, token, amount, and recipient. It is public and verifiable by anyone, but it reveals nothing about the transfer details themselves. Any third party can use it as a proof of payment without needing access to your private account data.


## Compliance Reports

Use a wallet registered in this application and [authorized to request reports](../introduction.md#regulatory-compliance-and-authorization). Registration alone does not grant this permission.

From that wallet's directory, use [`run_nova` from Step 2](#wallet-commands-for-tokens-and-reports) for Docker or native Linux. You can skip the ERC-20 example. With Docker, the current directory is mounted at `/wallet`, so both download options below save the file on the host.

```bash
run_nova requestreport --report-type balances
```

Nova's default `balances` report includes **all accounts in the application**. For one address, use `run_nova requestreport --report-type tx_history --address 0xAddress` with the actual address. This report includes current balances and retained transactions involving that address, including counterparties.

Nova v0.3.0 keeps the last 50 transactions across the entire application. It filters those records by address and then by the optional `--from-timestamp` and `--to-timestamp` bounds, both inclusive Unix seconds. If other users made the last 50 transactions, your report can show an empty history alongside a nonzero balance. Changing `PrivateBalanceScanDepth` only affects the wallet's event scan and cannot restore older transactions in a report.

Copy the full `Report id` from the successful request, including the application ID prefix. Keep the same wallet and `ApplicationID` for the download. Choose how to store the report.

**Decrypted JSON (default)**

`downloadreport` decrypts the report before writing it. In `report.json`, look under `reportData` for the Nova report. The fields `applicationId`, `requestId` and `authority` identify the application, request and auditor. Keep this file private.

```bash
REPORT_ID='<applicationID>_<hex>'
run_nova downloadreport --report-id "$REPORT_ID" --dest report.json
```

**Encrypted file**

To keep the file encrypted, pass `--decrypt=false`. When you need to read it, `decryptreport` prints the decrypted contents to the terminal. It leaves the encrypted file unchanged.

```bash
REPORT_ID='<applicationID>_<hex>'
run_nova downloadreport --report-id "$REPORT_ID" --decrypt=false --dest report.enc.json
run_nova decryptreport --path report.enc.json
```

## Full Command Reference

```bash
# Mac — replace <cmd> with any command below
docker run --rm --platform linux/amd64 -v "$(pwd):/wallet" -w /wallet \
  ubuntu:22.04 /wallet/novaw-linux <cmd>

# Linux — run directly
./novaw-linux <cmd>
```

| Command | Description |
|---|---|
| `generatekeys` | Generate and print P-521 and secp256k1 private keys |
| `deployapp` | Deploy a WASM application into the TEE |
| `registeruser` | Register your P-521 public key on-chain |
| `getaddress` | Print your EVM address |
| `listpubkeys` | Show the public keys derived from the private keys in `wallet.conf` |
| `getpublicbalance` | Query your on-chain (public) token balance |
| `deposit -a "1 ETH"` | Deposit ETH or ERC-20 tokens into your private TEE account |
| `getprivatebalance` | Query your encrypted TEE balance |
| `privatetransfer` | Transfer funds between private accounts inside the TEE |
| `withdraw` | Move funds from your TEE account to the pending balance of the address in `--to` |
| `getpendingpayments` | Show funds awaiting claim at `ProcessorEndpoint` |
| `claimpendingpayments` | Call `ProcessorEndpoint.claim()` to pull pending funds to your public address |
| `requestreport` | Submit a compliance report request (authorized auditors only) |
| `downloadreport` | Save decrypted JSON by default or use `--decrypt=false` to save the encrypted report |
| `decryptreport` | Print the contents of an encrypted report file supplied with `--path` |
| `help` | Full command reference |
