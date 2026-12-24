#!/bin/sh
# Builds js/figuresearch.wasm from figuresearch.c. Needs clang and wasm-ld (LLVM 18 was used), nothing else.
set -e
cd "$(dirname "$0")"
clang --target=wasm32 -std=c17 -O3 -msimd128 -ffreestanding -fno-builtin -nostdlib -mbulk-memory -Wall -Wextra -Wno-unused-parameter \
  -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -Wl,--max-memory=2147483648 -o ../../js/figuresearch.wasm figuresearch.c
# test/figurefast.test.mjs checks these, so a changed source can't be committed without its build
sha256sum figuresearch.c ../../js/figuresearch.wasm > built.sha256
ls -l ../../js/figuresearch.wasm
