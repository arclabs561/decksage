#!/usr/bin/env bash
# Compile ygopro-core into a shared library for local, private play.
#
#   build_ygopro.sh <core checkout> <output library>
#
# The core is AGPL-3 with a network clause. This builds it on your own machine;
# it does not settle whether decksage may offer it as a service (ADR-0004).
set -euo pipefail
core=$(cd "$1" && pwd)
out=$2
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
jobs=$(( $(getconf _NPROCESSORS_ONLN) / 2 ))
[ "$jobs" -ge 1 ] || jobs=1

# Lua is built as C++ with the core's own header forced in, minus the files its
# premake recipe removes (os, io loading, debug and coroutine libraries).
skip=' lbitlib lcorolib ldblib linit loadlib loslib ltests lua luac lutf8lib onelua '
for f in "$core"/lua/src/*.c; do
    name=$(basename "$f" .c)
    case "$skip" in *" $name "*) continue ;; esac
    printf '%s\0' "$f"
done | xargs -0 -P "$jobs" -I{} sh -c \
    'c++ -x c++ -std=c++17 -O2 -fPIC -w -I"$1" -I"$1/src" -include luaconf-customize.h -c "$2" -o "$3/lua_$(basename "$2").o"' \
    _ "$core/lua" {} "$work"

extra=''
[ "$(uname)" = Darwin ] && extra='-D_LIBCPP_NO_EXCEPTIONS'
for f in "$core"/*.cpp; do printf '%s\0' "$f"; done | xargs -0 -P "$jobs" -I{} sh -c \
    'x=""; [ "$(basename "$2")" = processor_visit.cpp ] && x=-fno-exceptions
     c++ -std=c++17 -O2 -fPIC -fno-rtti -fvisibility=hidden -w -DOCGCORE_EXPORT_FUNCTIONS $4 $x -I"$1/lua/src" -c "$2" -o "$3/$(basename "$2").o"' \
    _ "$core" {} "$work" "$extra"

c++ -shared -o "$out" "$work"/*.o
echo "built $out"
