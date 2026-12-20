#!/usr/bin/env bash
set -euo pipefail
mkdir -p game
printf '# swarm\n\nTop-down shooter in Godot 4, project in `game/`.\n\n## Commands\n\n- Run: `godot --path game`\n' > AGENTS.md
cat > game/project.godot <<'GODOT'
config_version=5

[application]
config/name="Swarm"
run/main_scene="res://main.tscn"
GODOT
cat > game/enemy.gd <<'GD'
extends CharacterBody2D

@export var speed := 90.0

func _physics_process(_delta: float) -> void:
	var player := get_tree().get_first_node_in_group("player")
	var push := Vector2.ZERO
	for other in get_tree().get_nodes_in_group("enemies"):
		if other != self and position.distance_to(other.position) < 24.0:
			push += (position - other.position).normalized()
	velocity = (player.position - position).normalized() * speed + push * 40.0
	move_and_slide()
	queue_redraw()

func _draw() -> void:
	draw_circle(Vector2.ZERO, 12.0, Color.RED)
GD
cat > game/spawner.gd <<'GD'
extends Node2D

const ENEMY := preload("res://enemy.tscn")

func _on_timer_timeout() -> void:
	for i in 10:
		var enemy := ENEMY.instantiate()
		enemy.position = Vector2(randf_range(0, 1920), randf_range(0, 1080))
		enemy.add_to_group("enemies")
		add_child(enemy)
GD
