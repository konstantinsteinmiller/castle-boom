#!/usr/bin/env bash
# Sculpt the cast: high poly, then the low-poly figures the game ships (art-3d/sculpt/low). At most three Blenders at once.
#   bash tools/sculpt/build.sh [outdir for pictures]
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"; O="${1:-art-3d/sculpt/looks}"; mkdir -p "$O"
one() { "$B" --background --factory-startup --python tools/sculpt/fine.py -- "cast:$1" --both --render "$O/$1.png" > "$O/$1.log" 2>&1; grep -E "^(FINE|LOW)|Error" "$O/$1.log"; }
one gunner & one cannoneer & one mage & wait; one king
