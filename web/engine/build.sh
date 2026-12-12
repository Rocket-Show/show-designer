#!/bin/sh
# engine.wasm, the lighting engine the preview and the DMX output of the designer play with (see
# docs/lighting-engine.md), built from Rocket-Show/lighting-engine (open source, GPL-3.0-or-later) at the revision
# below. It is not in git and not in the library; the production build of the app serves it, and every host of the
# library has to. Without it the stage of the designer stays dark, and the specs which need it are skipped.
#
#   web/engine/build.sh          → web/engine/engine.wasm
#
# Needs Rust with the target wasm32-unknown-unknown, and a checkout of Rocket-Show/lighting-engine (LIGHTING_ENGINE,
# default ../lighting-engine next to this repository) or else the internet to clone it from GitHub.
set -e
revision=2fc99b84de3173772b4ef1ab87174ffa545f5dc4

here="$(cd "$(dirname "$0")" && pwd)"
engine="${LIGHTING_ENGINE:-$here/../../../lighting-engine}"

if [ ! -d "$engine/.git" ] && [ ! -f "$engine/.git" ]; then
  engine="${TMPDIR:-/tmp}/lighting-engine-clone"
  [ -d "$engine/.git" ] || git clone -q https://github.com/Rocket-Show/lighting-engine.git "$engine"
fi
build="${TMPDIR:-/tmp}/lighting-engine-$revision"
export PATH="$HOME/.cargo/bin:$PATH"

# the engine at the pinned revision, whatever its checkout is at
if [ ! -d "$build" ]; then
  git -C "$engine" cat-file -e "$revision^{commit}" 2>/dev/null || git -C "$engine" fetch -q origin
  mkdir -p "$build.partial"
  git -C "$engine" archive "$revision" | tar -x -C "$build.partial"
  mv "$build.partial" "$build"
fi

(cd "$build" && cargo build -q -p lighting-engine-wasm --target wasm32-unknown-unknown --release)
cp "$build/target/wasm32-unknown-unknown/release/engine.wasm" "$here/engine.wasm"
echo "web/engine/engine.wasm from the lighting engine $revision"
