#!/bin/bash
# Stands in for swiftc when Tarteesh's Web/build.sh runs: the same compiler, from Swift's own container.
exec docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$GITHUB_WORKSPACE:$GITHUB_WORKSPACE" -v "$WASM_SDK:$WASM_SDK" -w "$PWD" "swift:$SWIFT" swiftc "$@"
