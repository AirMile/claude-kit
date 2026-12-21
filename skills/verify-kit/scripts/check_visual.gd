## Visual scenarios: loads the main scene with real drawing, plays one named scenario (state set up
## in code, input through Godot's Input singleton, never the OS), freezes the game and saves
## .playtest/<name>.png plus .txt with the state the picture must agree with.
## Started by check-godot.cjs visual. Adding a scenario: write `_scenario_<name>()` and an EXPECT
## line that says what the picture must show.
extends SceneTree

const OUT_DIR := "res://.playtest"
## Seconds; a scenario that waits for something that never comes must still end.
const TIME_LIMIT := 30.0

## Scenario name (a-z, 0-9, _) -> what the picture must show. Also the list of scenarios.
const EXPECT := {
	"start": "TODO: what the first screen shows",
}

var main: Node
var _name := ""
var _failed := false
var _held: Array[Key] = []


func _initialize() -> void:
	var problem := _list_problem()
	if problem != "":
		printerr("check_visual: " + problem)
		quit(2)
		return
	var args := OS.get_cmdline_user_args()
	if args.has("--list"):
		for scenario: String in EXPECT:
			print(scenario)
		quit(0)
		return
	if args.size() != 1 or not EXPECT.has(args[0]):
		printerr("check_visual: give one scenario out of %s" % [EXPECT.keys()])
		quit(2)
		return
	_name = args[0]
	# Real seconds, also when a scenario pauses or slows the game.
	create_timer(TIME_LIMIT, true, false, true).timeout.connect(_on_time_limit)
	_run.call_deferred()


## A scenario that is in only one of the two places would be skipped without a word.
func _list_problem() -> String:
	var valid := RegEx.create_from_string("^[a-z0-9_]+$")
	for scenario: String in EXPECT:
		if valid.search(scenario) == null:
			return "name '%s' is not a-z, 0-9, _" % scenario
		if not has_method("_scenario_" + scenario):
			return "no method _scenario_%s" % scenario
	for method in get_method_list():
		var method_name: String = method["name"]
		if method_name.begins_with("_scenario_") and not EXPECT.has(method_name.trim_prefix("_scenario_")):
			return "%s has no line in EXPECT" % method_name
	return ""


func _on_time_limit() -> void:
	printerr("check_visual: %s took longer than %d s" % [_name, TIME_LIMIT])
	quit(1)


func _run() -> void:
	await _fit()
	var path: String = ProjectSettings.get_setting("application/run/main_scene")
	main = (load(path) as PackedScene).instantiate()
	root.add_child(main)
	current_scene = main
	await frames(3)
	await call("_scenario_" + _name)
	release_all()
	if EXPECT[_name].begins_with("TODO"):
		fail("write in EXPECT what the picture must show")
	if _failed:
		quit(1)
		return
	# Freeze the moment, then let the renderer catch up.
	paused = true
	for i in 3:
		await RenderingServer.frame_post_draw
	_capture()


## Without a window (--embedded) OpenGL never gets a size, and every picture would be 64 pixels.
## After the first frame, because opening resets it.
func _fit() -> void:
	var size := OS.get_environment("CHECK_SIZE").split("x", false)
	if DisplayServer.get_name() != "embedded" or size.size() != 2:
		return
	await process_frame
	root.size = Vector2i(int(size[0]), int(size[1]))


# ---------- scenarios: this part is the game's ----------

func _scenario_start() -> void:
	await physics(30)


## The numbers the picture must agree with, one per line. Scenes can change during a scenario, so
## read from current_scene rather than main then.
func _state() -> PackedStringArray:
	return ["scene: %s" % [current_scene.scene_file_path if current_scene else "none"]]


# ---------- waiting and input ----------

func fail(message: String) -> void:
	printerr("check_visual: %s: %s" % [_name, message])
	_failed = true


func frames(count: int) -> void:
	for i in count:
		await process_frame


func physics(count: int) -> void:
	for i in count:
		await physics_frame


func hold(code: Key) -> void:
	_held.append(code)
	_send_key(code, true)


func tap(code: Key) -> void:
	_send_key(code, true)
	await physics(2)
	_send_key(code, false)
	await physics(2)


func release_all() -> void:
	for code in _held:
		_send_key(code, false)
	_held.clear()


func _send_key(code: Key, pressed: bool) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = pressed
	Input.parse_input_event(event)
	# Faked events are buffered: without this the game sees them a frame late.
	Input.flush_buffered_events()


# ---------- capture ----------

func _capture() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT_DIR))
	var image := root.get_texture().get_image()
	if image == null or image.is_empty():
		fail("no picture")
	elif _is_one_colour(image):
		fail("the picture is one colour: nothing was drawn")
	elif image.save_png("%s/%s.png" % [OUT_DIR, _name]) != OK:
		fail("the picture could not be saved")
	if _failed:
		quit(1)
		return
	var lines := PackedStringArray(["scenario: " + _name, "expect: " + EXPECT[_name],
			"size: %dx%d" % [image.get_width(), image.get_height()]])
	lines.append_array(_state())
	var file := FileAccess.open("%s/%s.txt" % [OUT_DIR, _name], FileAccess.WRITE)
	file.store_string("\n".join(lines) + "\n")
	file.close()
	quit(0)


func _is_one_colour(image: Image) -> bool:
	var first := image.get_pixel(0, 0)
	for y in range(0, image.get_height(), 4):
		for x in range(0, image.get_width(), 4):
			if image.get_pixel(x, y) != first:
				return false
	return true
