---
title: Local Environment Setup (Docker)
description: "Set up a local Vela development environment using Docker. Covers service dependencies, readiness checks, volume management, and troubleshooting shared volume issues."
sidebar_position: 2
---

The Vela local environment runs a complete stack on your machine via Docker Compose. It includes a local EVM chain, automatic smart contract deployment, a subgraph indexer, the TEE Executor, the Manager, and the Authority Service. Everything you need to develop and test a WASM application without touching a testnet.

The TEE is emulated in this environment using a software container. No real AWS Nitro Enclave is used. You can deploy several WASM applications to the same environment; each keeps its own isolated state and locked funds. Each deploy derives its own `applicationId` from the on-chain request ID, and the wallet writes it to `wallet.conf` automatically. `ProcessorEndpoint` allows 10 applications by default (`maxNumOfApplications`); an admin can raise this.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2+
- Git

No other local tooling is required to run the environment. You only need a language toolchain (Go + TinyGo) if you intend to build your own WASM module from source.

## Setup

**1. Clone the starter kit**

```bash
git clone https://github.com/HorizenOfficial/vela-starterkit
cd vela-starterkit/dockerfiles
```

**2. Create your environment file**

```bash
cp .env.dev .env
```

The Starter Kit provides defaults for local development. To follow [Your First Confidential App](./first-confidential-app.md) with Vela v0.4.0, add this line to `.env` before starting the stack. If the setting already exists, update it in place.

```ini
VELA_IMAGE_TAG=v0.4.0
```

Check the image tags before starting any services.

```bash
docker compose config --images
```

All six `horizen/cce-*` images should end in `:v0.4.0`. If you see another tag, check whether your shell sets `VELA_IMAGE_TAG` and overrides `.env`. Graph Node, PostgreSQL and IPFS use their own versions.

**3. Start the stack**

```bash
docker compose up
```

## Service Startup Sequence

Compose starts services in parallel as their dependencies are met. For example, `manager` can start before `subgraph-deployer` finishes.

| Service | Compose waits for | Role |
|---|---|---|
| `chain` | No dependencies | Runs Foundry Anvil on port 8545 by default |
| `subgraph-postgres` | No dependencies | Stores indexed data for Graph Node |
| `subgraph-ipfs` | No dependencies | Stores subgraph files for Graph Node |
| `deployer` | `chain` started | Deploys the Vela contracts, writes their addresses to a shared volume, then exits |
| `executor` | `chain` started | Runs WASM modules inside the emulated TEE |
| `manager` | `executor` started and `deployer` exited with code 0 | Completes the keyset handshake with the Executor, then polls the chain for requests |
| `subgraph-node` | `chain` started and both `subgraph-postgres` and `subgraph-ipfs` healthy | Indexes on-chain events |
| `subgraph-deployer` | `subgraph-node` healthy and `deployer` exited with code 0 | Reads contract addresses, generates the manifest, deploys the subgraph, then exits |
| `authorityservice` | `manager` started and both `deployer` and `subgraph-deployer` exited with code 0 | Connects to the subgraph and serves the compliance report API |

In a second terminal, run these commands from `vela-starterkit/dockerfiles`.

```bash
docker compose ps --all
docker compose logs manager
```

Before submitting requests, verify that the stack is ready.

- `deployer` and `subgraph-deployer` both exited with code 0.
- `subgraph-postgres`, `subgraph-ipfs` and `subgraph-node` are healthy.
- `chain`, `executor`, `manager` and `authorityservice` are running. These services have no Compose health checks.
- The Manager logs confirm that the keyset handshake with the Executor completed. The Manager needs this handshake to process requests.

## Connecting MetaMask

To interact with the local chain from a browser wallet:

| Field | Value |
|---|---|
| RPC URL | `http://localhost:8545` |
| Chain ID | `31337` |
| Currency | ETH |

Anvil pre-funds its default accounts. On a fresh Vela v0.4.0 chain, Account #0 starts with 10,000 test ETH before deployment costs. The `chain` service prints the default private keys on startup. Use these keys only on your local chain.

## Data Persistence and Volume Management

All state is persisted across restarts in Docker named volumes.

| Volume | Contents |
|---|---|
| `vela-skit-chain-data` | Foundry Anvil blockchain data (block history, state) |
| `vela-skit-manager-data` | Manager's LevelDB database (encrypted application state, WASM bytecode, keyset recovery data) |
| `vela-skit-deploy-data` | Deployed contract addresses shared across all services |
| `vela-skit-shared-data` | Shared directory written by the Manager and read by the Authority Service. A named volume is required here because the default image declares an anonymous per-container volume, which would be invisible to other containers. |
| `vela-skit-manager-reports` | Compliance reports stored by the Manager |
| `vela-skit-logs` | Centralized log files from all services |
| `vela-skit-subgraph-postgres` | Graph Node PostgreSQL database |
| `vela-skit-subgraph-ipfs` | Graph Node IPFS storage |

**Restart without data loss:**
```bash
docker compose down && docker compose up
```
The deployer detects existing contracts and skips redeployment.

**Full reset (start from scratch):**
```bash
docker compose down
docker volume rm \
  dockerfiles_vela-skit-chain-data \
  dockerfiles_vela-skit-deploy-data \
  dockerfiles_vela-skit-manager-data \
  dockerfiles_vela-skit-shared-data \
  dockerfiles_vela-skit-manager-reports \
  dockerfiles_vela-skit-subgraph-postgres \
  dockerfiles_vela-skit-subgraph-ipfs
docker compose up
```

**If you modify contracts,** rebuild the deployer image and delete both the chain and deploy volumes before restarting.

## Troubleshooting

**`wasm module is empty (code 11)` during `deployapp`**

This happens when the `manager` and `authorityservice` containers are not sharing a named volume, so the Manager cannot find the uploaded WASM artifact. This is usually caused by the `vela-skit-shared-data` volume not being declared correctly in your `docker-compose.yml`.

Fix: verify that `vela-skit-shared-data` is declared as a named volume in the `volumes:` section at the bottom of `docker-compose.yml`, and that both `manager` and `authorityservice` mount it at `/shared-data`. Then force-recreate both containers:

```bash
cd <repo-root>/dockerfiles
docker compose up -d --force-recreate manager authorityservice
```

Repeat the [startup checks](#service-startup-sequence) before retrying `deployapp`.

**Stack starts but no requests are processed**

Check `executor` logs first. The `manager` will not begin processing until the keyset handshake with the `executor` completes successfully. Look for handshake confirmation messages in both service logs before submitting requests.
