---
title: Prerequisites & Installation
description: "What you need to start building on Vela. Docker and Git get you running the Vela Nova example. TinyGo is required if you want to write your own WASM application."
sidebar_position: 1
---

# Prerequisites & Installation

What you need depends on what you want to build. Start here to find the right setup for your goals.

## What Do You Want to Do?

| Goal | Tools Required |
|---|---|
| Run the Vela Nova example with a pre-built app | Docker, Git |
| Write your own WASM application | Docker, Git, TinyGo, Go |
| Build the `novaw` wallet CLI from source | Docker, Git, Go |
| Use the TypeScript client in a browser or frontend | Docker, Git, Node.js |


## Tool Reference

### Docker (local stack)

Vela's local stack runs entirely in Docker. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine with Compose v2 for your platform.

### Git

Use Git to clone the Starter Kit during local environment setup.

### TinyGo v0.39.0 (required for WASM development)

Install [TinyGo v0.39.0](https://github.com/tinygo-org/tinygo/releases/tag/v0.39.0) to compile the WASM app. See [WASM Application Development](../reference/wasm-development.md) for the build command.

You can skip this if you only want to run the pre-built `payment_app.wasm` from the Vela Nova guide.

### Go (building Nova from source)

For Vela v0.4.0, you can use the prebuilt wallet and WASM file from [Nova v0.3.0](https://github.com/HorizenOfficial/vela-nova/releases/tag/v0.3.0) without installing Go or TinyGo.

To build from source, check out [Nova revision `b4aefc9`](https://github.com/HorizenOfficial/vela-nova/tree/b4aefc99bddffd46168ac8410f48d0ab6f1ac84a). Its [wallet](https://github.com/HorizenOfficial/vela-nova/blob/b4aefc99bddffd46168ac8410f48d0ab6f1ac84a/wallet/go.mod) and [payment app](https://github.com/HorizenOfficial/vela-nova/blob/b4aefc99bddffd46168ac8410f48d0ab6f1ac84a/runtime/wasm-go/go.mod) require Go 1.24.0 or later and specify the Go 1.24.3 toolchain. Both depend on Vela v0.4.0, which avoids the [checksum mismatch](https://github.com/HorizenOfficial/vela/issues/173#issuecomment-7842891930) that can occur when Go downloads Vela v0.3.0 directly from GitHub.

### Node.js v18+ (optional)

Only needed if you plan to use the `@horizen/vela-common-ts` TypeScript client for browser or frontend integrations.


## Starting the Local Stack

1. Follow [Local Environment Setup](./local-environment-setup.md) to clone the Starter Kit, copy `.env.dev` to `.env` and start Docker Compose from `vela-starterkit/dockerfiles`. The Starter Kit starts the services and deploys the platform contracts.
2. With the stack running, follow [Your First Confidential App](./first-confidential-app.md) to deploy the Nova payment app and make a deposit.
