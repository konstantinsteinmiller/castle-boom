#!/usr/bin/env bash
# The dragon from nothing: the high-poly sculpt, the two the game draws, their painting.  bash tools/dragon/build.sh [work folder]
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"; W="${1:-art-3d/dragon}"
run() { "$B" --background --factory-startup --python "$1" -- "${@:2}" 2>&1 | grep -E "DRAGON (.*seed|.*triangles|.*charts|.*layout|.*covered)|Error|line |assert"; }
run tools/dragon/sculpt.py "$W/high" && run tools/dragon/low.py "$W/high" "$W/low" && node tools/dragon/pack.mjs "$W/low" "${2:-src/assets/models/dragon}"
run tools/dragon/egg.py "${2:-src/assets/models/dragon}/egg.glb"
