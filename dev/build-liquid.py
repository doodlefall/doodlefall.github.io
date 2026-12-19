# Builds the particle liquid's solver: native/liquid/liquid.c -> vendor/liquid/liquid.wasm (docs/particle-liquids.md).
# The .wasm is checked in, so the game needs no build step; run this only after changing the C source, and commit
# the source and the .wasm together.
#
# Usage: python dev/build-liquid.py
# Needs LLVM's clang and wasm-ld: LLVM itself (winget install LLVM.LLVM, which asks for administrator rights), or
# wasi-sdk (github.com/WebAssembly/wasi-sdk/releases, LLVM built for WebAssembly) unpacked under ~/tools, which is
# what this PC has (~/tools/wasi-sdk-35.0-x86_64-windows). It looks in LLVM_BIN, WASI_SDK_PATH/bin, on PATH, in
# LLVM's install folder, then in ~/tools/wasi-sdk*. No C library and no Emscripten: the solver is freestanding wasm32.
#
# The flags that keep the result the same on every device: -ffp-contract=off (no fused multiply-adds) and no
# -ffast-math. Bulk memory and saturating float-to-int conversions are features every browser the game runs on has.
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, 'native', 'liquid', 'liquid.c')
OUT = os.path.join(ROOT, 'vendor', 'liquid', 'liquid.wasm')


def find_clang():
    # LLVM_BIN names a folder with clang and wasm-ld; WASI_SDK_PATH a wasi-sdk (LLVM built for WebAssembly)
    exe = 'clang.exe' if os.name == 'nt' else 'clang'
    places = []
    if os.environ.get('LLVM_BIN'):
        places.append(os.environ['LLVM_BIN'])
    if os.environ.get('WASI_SDK_PATH'):
        places.append(os.path.join(os.environ['WASI_SDK_PATH'], 'bin'))
    for place in places:
        if os.path.exists(os.path.join(place, exe)):
            return os.path.join(place, exe)
    found = shutil.which('clang')
    if found:
        return found
    tools = os.path.join(os.path.expanduser('~'), 'tools')
    candidates = [os.path.join(os.environ.get('ProgramFiles', r'C:\Program Files'), 'LLVM', 'bin', exe)]
    if os.path.isdir(tools):
        candidates += [os.path.join(tools, d, 'bin', exe) for d in sorted(os.listdir(tools), reverse=True) if d.startswith('wasi-sdk')]
    for candidate in candidates:
        if os.path.exists(candidate):
            return candidate
    sys.exit('clang not found: install LLVM (winget install LLVM.LLVM), or a wasi-sdk under ~/tools, or set LLVM_BIN')


def main():
    clang = find_clang()
    flags = [
        '--target=wasm32', '-O3', '-std=c11', '-Wall', '-Wextra', '-Werror',
        '-ffreestanding', '-nostdlib', '-ffp-contract=off',
        '-mbulk-memory', '-mnontrapping-fptoint', '-mno-simd128',
        '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,--stack-first', '-Wl,-z,stack-size=65536',
    ]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    cmd = [clang, *flags, '-o', OUT, SOURCE]
    print(' '.join(cmd))
    subprocess.run(cmd, check=True)
    print(f'{OUT}: {os.path.getsize(OUT)} bytes')


if __name__ == '__main__':
    main()
