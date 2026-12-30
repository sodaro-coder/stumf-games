#!/bin/sh
# usage: sh tools/env/scans.sh <folder holding one sub-folder per downloaded Poly Haven set> [out dir]
# The scanned sets the original maps use and the colour adjustment each one got (see scan.py). Sources and licences:
# kysgo/models/CREDITS.txt. Each sub-folder holds the asset's 2K JPG maps: *_diff_2k, *_nor_gl_2k, *_arm_2k, *_disp_2k.
D=$1; T=${2:-kysgo/textures}; S=$(dirname "$0")/scan.py
python3 -I $S $D/concrete_wall_008 sc_concrete $T sat=0.6
python3 -I $S $D/painted_plaster_wall sc_plaster $T gain=1.17 tint=1,1,0.96
python3 -I $S $D/brick_wall_006 sc_brick $T gain=0.86
python3 -I $S $D/asphalt_02 sc_asphalt $T gain=0.92
python3 -I $S $D/corrugated_iron_02 sc_metal $T gain=1.3
python3 -I $S $D/weathered_brown_planks sc_planks $T
python3 -I $S $D/wood_floor sc_parquet $T
python3 -I $S $D/dark_wooden_planks sc_darkwood $T
python3 -I $S $D/dirt sc_dirt $T gain=1.1
python3 -I $S $D/snow_02 sc_snow $T gain=1.3 tint=0.985,1,1.03 lift=0.75
python3 -I $S $D/leafy_grass sc_grass $T gain=0.9 tint=0.8,1,0.75
python3 -I $S $D/rock_boulder_dry sc_rock $T gain=0.9 sat=0.6
python3 -I $S $D/roof_09 sc_roof $T
python3 -I $S $D/floor_tiles_02 sc_stone $T gain=1.1
python3 -I $S $D/terrazzo_tiles sc_terrazzo $T sat=0.25 gain=1.5 tint=0.97,1.02,0.97 rough=+0.14
