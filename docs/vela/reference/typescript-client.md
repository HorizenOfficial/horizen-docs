---
title: TypeScript Client
description: "Installation and usage for the @horizen/vela-common-ts TypeScript client. Includes the v0.2.0 package and class rename."
sidebar_position: 3
---

# TypeScript Client

The TypeScript client (`@horizen/vela-common-ts`) lets you build browser and frontend integrations on top of Vela without writing contract ABI calls directly.

## Installation

The published `@horizen/vela-common-ts` v0.2.0 package uses ethers v6 as a peer dependency.

```bash
npm install @horizen/vela-common-ts@0.2.0 ethers@6
```

Use TypeScript 5.7 or later when checking the package's declarations. They use `Uint8Array<ArrayBuffer>`, which requires [generic typed arrays introduced in TypeScript 5.7](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-7.html).

## Usage

Pass your connected ethers signer and the two contract addresses for its network. For a [local deployment](../getting-started/local-environment-setup.md), read the addresses from the running Manager in `vela-starterkit/dockerfiles`.

```bash
docker compose exec -T manager grep -E '^CHAIN_(PROCESSOR|TEEAUTHENTICATOR)_ADDRESS=' /deploy-data/deployed_addresses.env
```

Use `CHAIN_TEEAUTHENTICATOR_ADDRESS` for `teeAuthenticatorAddress` and `CHAIN_PROCESSOR_ADDRESS` for `processorEndpointAddress`. Match the names even if the command prints them in a different order.

```typescript
import { VelaClient } from "@horizen/vela-common-ts";
import type { Signer } from "ethers";

export function createVelaClient(
  signer: Signer,
  teeAuthenticatorAddress: string,
  processorEndpointAddress: string,
): VelaClient {
  return new VelaClient(
    signer,
    false, // useAlternativeSign
    teeAuthenticatorAddress,
    processorEndpointAddress,
  );
}
```

With `useAlternativeSign` set to `false`, the client uses `signMessage()`. In v0.2.0 the alternative `eth_sign` path requires both `true` and a signer backed by an ethers `JsonRpcProvider`.

:::note
The same client works against the local stack and a real enclave; there is no TEE-mode flag.
:::

## v0.2.0 Migration Note

The package and main class were both renamed in v0.2.0:

| Before (v0.1.x) | After (v0.2.0) |
|---|---|
| `horizen-cce-common-ts` | `@horizen/vela-common-ts` |
| `HorizenCCEClient` | `VelaClient` |

Update your `package.json` and any imports accordingly. The API surface is otherwise compatible with v0.1.x.
