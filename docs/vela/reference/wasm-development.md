---
title: WASM Application Development
description: "Build a Vela WASM application with TinyGo and check its exports, state and fuel against the v0.4.0 host ABI."
sidebar_position: 4
---

# WASM Application Development

Vela applications are WebAssembly modules compiled from Go using TinyGo. Your module implements a small set of exported functions that the Executor calls at specific points in the request lifecycle.

## Required Exports

| Export | When called |
|---|---|
| `deploy` | Receives the constructor parameters once at deployment and returns the initial application state |
| `deposit` | When a request includes a token or ETH deposit — called before `process_request` to credit the user's account |
| `process_request` | For every `PROCESS` (requestType=1) and `DEANONYMIZATION` (requestType=2) request |
| `trusted_request` | For `TRUSTPROCESS` (requestType=4) requests enqueued by a trigger contract — optional, only needed for trigger-contract patterns |

Export `memory` and `allocate` so the Executor can pass data to the module. The `deallocate` function is optional. For exact signatures and the result format, see the [Vela v0.4.0 WASM host ABI](https://github.com/HorizenOfficial/vela/blob/v0.4.0/docs/design/WASM_HOST_ABI.md).

Your module never handles encryption directly. The Executor decrypts incoming payloads, calls your exported functions with plaintext data, then re-encrypts the results before posting them on-chain. All state is stored AES-256 encrypted between requests.

Common types (`Address`, `Uint256`, `Withdrawal`, `ProcessResult`) are provided by `vela-common-go/wasm/types`. You do not redefine them per application.

## State and fuel

Since v0.3.0, the Executor creates a fresh instance for each call. If you are updating an older module, remove the `load_module` export. Initialize state in `deploy`. On subsequent calls, read the state supplied by the Executor and return the updated state. Values stored in globals do not survive between calls.

In v0.4.0, every successful deploy, deposit or request result must include a non-negative `fuel` value. The Executor rejects a missing, null or negative value.

## Build Command

Standard `go build` will not work for Vela modules. The binary must be compiled with TinyGo targeting WASI:

```bash
tinygo build -target=wasi -o payment_app.wasm .
```

CI pins TinyGo v0.39.0. Using a different version may produce a module the Executor cannot load.

---

## v0.2.0 Breaking Change

**`generate_deanonymization_report` has been removed.**

In v0.2.0, deanonymization is handled through the existing `process_request` export. When the Executor receives a `DEANONYMIZATION` request, it calls `process_request` with `requestType=2`. Your module must check the value of `requestType` and, when it equals `2`, generate and return an audit report in the `Report` field of `ProcessResult`.

The Executor enforces these invariants on the result:
- A `DEANONYMIZATION` result with an empty `Report` field is rejected.
- A non-`DEANONYMIZATION` result with a non-empty `Report` field is also rejected.

The v0.2.0 Executor never calls `generate_deanonymization_report`, so reports from a module that still relies on it will not be produced. Remove that export and move the report generation logic into `process_request` (`requestType == 2`):

```go
func processRequest(requestType int32, state []byte, ...) types.ProcessResult {
    if requestType == 2 {
        report := generateReport(state)
        return types.ProcessResult{
            State:  state,  // return the current state unchanged alongside the report
            Report: report,
            Fuel:   types.NewUint256(20), // example cost for this operation
        }
    }
    // Handle normal process requests
    ...
}
```

Always return the application's current `State` alongside the `Report`; a report can only include data the app has already saved in state.

The example payment app (`vela-nova`) keeps only its last 50 transactions in private state (`MaxTransactions = 50`), so its `tx_history` report may be incomplete on busy apps. This is a choice in that app, not a Vela limit: your app decides what history to keep.
