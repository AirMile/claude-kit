#!/usr/bin/env bash
set -euo pipefail
printf '# swarm\n\nTop-down shooter in Godot 4.\n\n## Commands\n\n- Run: `godot --path .`\n' > AGENTS.md
cat > project.godot <<'GODOT'
config_version=5

[application]
config/name="Swarm"
run/main_scene="res://main.tscn"
GODOT
cat > main.gd <<'GD'
extends Node2D

var health := 3

func hit() -> void:
	health = maxi(health - 1, 0)
GD
cat > main.tscn <<'TSCN'
[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1"]

[node name="Main" type="Node2D"]
script = ExtResource("1")
TSCN
