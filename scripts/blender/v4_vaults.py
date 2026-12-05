"""Blender 5.3 generator for Steal & Dash V4 AG-4/5/6 Parkour Vaults, Landmarks & Security Kit.

Reads exact runtime blueprint data from `scratchpad/v4_courses.json` (generated from
`src/data/courseConfig.ts` & `src/data/layoutV4.ts`) so coordinates never drift from
K1/K2. Exports `public/assets/models/vaults_v4.glb` with strict K2/K5 node naming:
  - AG-4 Shells & Landmarks:
      v4_course_<id>_shell_walls[_col], v4_course_<id>_shell_roof[_col], v4_landmark_<id>
  - AG-5 Parkour Pieces:
      v4_course_<id>_p<i>[_col], v4_course_<id>_cp<i>[_trg], v4_course_<id>_void[_trg]
  - AG-6 Security Props (K5):
      v4_sec_<id>_laser_<n>[_trg], v4_sec_<id>_cam_<n>[_trg], v4_sec_<id>_spot_<n>[_trg],
      v4_sec_<id>_plate_<n>[_trg], v4_sec_<id>_cage[_col|_trg], v4_sec_<id>_alarm_<n>,
      v4_sec_<id>_shutter[_col], v4_sec_<id>_vent[_trg]
"""
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import build_assets as ba

ROOT_DIR = ba.ROOT_DIR
SCRATCH_DIR = ROOT_DIR / "scratchpad"
COURSES_JSON = SCRATCH_DIR / "v4_courses.json"

ZONE_THEME = {
    1: {"wall": ba.RUST, "trim": ba.ORANGE, "slab": ba.CREAM, "accent": ba.GOLD2},
    2: {"wall": ba.TEAL, "trim": ba.CYAN, "slab": ba.SLATE_MID, "accent": ba.ORANGE},
    3: {"wall": ba.Z3_WALL, "trim": ba.GOLD2, "slab": ba.SLATE_DARK, "accent": ba.MAGENTA},
}

ALERT_SLOT_COLORS = (
    ("calm", (0.18, 0.84, 1.0, 1.0), (0.05, 0.38, 0.55)),
    ("suspicious", (1.0, 0.82, 0.16, 1.0), (0.55, 0.40, 0.02)),
    ("alarm", (1.0, 0.16, 0.24, 1.0), (0.65, 0.05, 0.08)),
    ("lockdown", (1.0, 0.06, 0.14, 1.0), (0.90, 0.04, 0.10)),
)


def _ensure_slot_material(name, base_rgba, emit_rgb):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_rgba
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emit_rgb, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 0.8
    return mat


def _col_box(name, cx, cy, cz, w, h, d, extras=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = ba.to_blender_size((max(0.05, w), max(0.05, h), max(0.05, d)))
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()
    ba.set_swatch_uv(mesh, ba.SLATE[0], ba.SLATE[1])
    if ba.MAT:
        mesh.materials.append(ba.MAT)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = ba.to_blender_pos((cx, cy, cz))
    bpy.context.scene.collection.objects.link(obj)
    obj.display_type = "WIRE"
    ba.set_extras(obj, extras or {})
    return obj


def _part_box_local(pos, size, swatch, mat, yaw=0.0):
    return ba.part_box("p", pos, size, swatch, mat, bevel=0.0, yaw=yaw)


def _part_cyl_local(pos, radius, height, swatch, mat, segs=8, axis="y", radius_top=None):
    return ba.part_cyl("p", pos, radius, height, swatch, mat, segments=segs, axis=axis, radius_top=radius_top)


def _part_prism_local(pos, size, swatch, mat, top_scale=(0.6, 0.6), yaw=0.0):
    return ba.part_prism("p", pos, size, swatch, mat, top_scale=top_scale, bevel=0.0, yaw=yaw)


def _build_course_piece(cid, idx, p, zone_theme, mat):
    """Build AG-5 visual mesh centered on (x, y, z) plus exact hidden _col collider."""
    kind = p["kind"]
    w, h, d = float(p["w"]), float(p["h"]), float(p["d"])
    x, y, z = float(p["x"]), float(p["y"]), float(p["z"])
    vis_name = f"v4_course_{cid}_p{idx}"

    parts = []
    # Main structural slab sits below y=0 in local space so piece y is exact top surface.
    if kind == "beam":
        parts.append(_part_box_local((0, -h * 0.5, 0), (w, h, d), ba.SLATE_DARK, mat))
        # Orange top edge rails along the beam span
        long_x = w >= d
        if long_x:
            for sz in (-d * 0.42, d * 0.42):
                parts.append(_part_box_local((0, 0.025, sz), (w, 0.05, 0.08), ba.ORANGE, mat))
            parts.append(_part_box_local((0, 0.015, 0), (w - 0.1, 0.03, max(0.15, d * 0.6)), ba.SLATE_LIGHT, mat))
        else:
            for sx in (-w * 0.42, w * 0.42):
                parts.append(_part_box_local((sx, 0.025, 0), (0.08, 0.05, d), ba.ORANGE, mat))
            parts.append(_part_box_local((0, 0.015, 0), (max(0.15, w * 0.6), 0.03, d - 0.1), ba.SLATE_LIGHT, mat))
    elif kind == "crumble":
        parts.append(_part_box_local((0, -h * 0.5, 0), (w, h, d), ba.WOOD_DARK, mat))
        parts.append(_part_box_local((0, 0.02, 0), (w - 0.24, 0.04, d - 0.24), ba.WOOD, mat))
        # Diagonal crack lines so crumble tiles read instantly
        for a in (-0.65, 0.65):
            parts.append(_part_box_local((0, 0.045, 0), (min(w, d) * 0.75, 0.02, 0.09), ba.INK, mat, yaw=a))
    elif kind == "ledge":
        parts.append(_part_box_local((0, -h * 0.5, 0), (w, h, d), zone_theme["slab"], mat))
        parts.append(_part_box_local((0, 0.02, 0), (w - 0.24, 0.04, d - 0.24), ba.WHITE, mat))
        # Overhanging auto-mantle lip collar around top perimeter
        for sz in (-d * 0.5 - 0.04, d * 0.5 + 0.04):
            parts.append(_part_box_local((0, -0.05, sz), (w + 0.16, 0.14, 0.12), ba.GOLD, mat))
        for sx in (-w * 0.5 - 0.04, w * 0.5 + 0.04):
            parts.append(_part_box_local((sx, -0.05, 0), (0.12, 0.14, d + 0.04), ba.GOLD, mat))
    elif kind == "moving":
        parts.append(_part_box_local((0, -h * 0.5, 0), (w, h, d), ba.BLUE6, mat))
        parts.append(_part_box_local((0, 0.02, 0), (w - 0.24, 0.04, d - 0.24), ba.ICE_BLUE, mat))
        # Rail clamps underneath shuttle
        parts.append(_part_box_local((0, -h - 0.09, 0), (min(w * 0.6, 1.2), 0.18, min(d * 0.6, 1.2)), ba.SLATE_DARK, mat))
    elif kind == "bounce":
        parts.append(_part_box_local((0, -h * 0.5, 0), (w, h, d), ba.SLATE, mat))
        parts.append(_part_cyl_local((0, 0.06, 0), min(w, d) * 0.36, 0.12, ba.CYAN, mat, segs=10))
    else:
        body_col = ba.TEAL if kind == "start" else (ba.GOLD2 if kind == "cage" else (ba.GREEN2 if kind == "exit" else zone_theme["slab"]))
        top_col = ba.CREAM if kind in ("platform", "start", "cage") else ba.LIGHT
        parts.append(_part_box_local((0, -h * 0.5, 0), (w, h, d), body_col, mat))
        parts.append(_part_box_local((0, 0.02, 0), (max(0.1, w - 0.28), 0.04, max(0.1, d - 0.28)), top_col, mat))

    # AG-5 Readable route language: bold ORANGE edge trim on every jumpable top
    t = min(0.14, min(w, d) * 0.22)
    parts.append(_part_box_local((0, 0.03, -d * 0.5 + t * 0.5), (w, 0.06, t), ba.ORANGE, mat))
    parts.append(_part_box_local((0, 0.03, d * 0.5 - t * 0.5), (w, 0.06, t), ba.ORANGE, mat))
    parts.append(_part_box_local((-w * 0.5 + t * 0.5, 0.03, 0), (t, 0.06, max(0.05, d - 2 * t)), ba.ORANGE, mat))
    parts.append(_part_box_local((w * 0.5 - t * 0.5, 0.03, 0), (t, 0.06, max(0.05, d - 2 * t)), ba.ORANGE, mat))

    extras = {"courseId": cid, "pieceId": p["id"], "kind": kind, "isCollider": False}
    vis = ba.mesh_node(vis_name, (x, y, z), parts, extras)

    # Exact collider node
    col = _col_box(
        f"{vis_name}_col",
        x,
        y - h * 0.5,
        z,
        w,
        h,
        d,
        {"courseId": cid, "pieceId": p["id"], "isCollider": True},
    )
    return vis, col


def _build_checkpoint_and_plate(cid, idx, p, mat):
    """Build AG-5 checkpoint flag (`_cp<i>` + `_trg`) and AG-6 middle-ring pressure plate (`_plate_<idx>` + `_trg`)."""
    px, py, pz = float(p["x"]), float(p["y"]), float(p["z"])
    w, d = float(p["w"]), float(p["d"])
    fx, fz = px - w * 0.5 + 0.36, pz - d * 0.5 + 0.36

    cp_parts = [
        _part_cyl_local((0, 0.04, 0), 0.36, 0.08, ba.GREEN2, mat, segs=10),
        _part_cyl_local((0, 1.05, 0), 0.05, 2.10, ba.WHITE, mat, segs=6),
        _part_box_local((0.38, 1.82, 0), (0.72, 0.42, 0.06), ba.ORANGE, mat),
    ]
    cp = ba.mesh_node(f"v4_course_{cid}_cp{idx}", (fx, py, fz), cp_parts, {"courseId": cid, "pieceIdx": idx, "isTrigger": False})
    cp_trg = _col_box(f"v4_course_{cid}_cp{idx}_trg", px, py + 0.9, pz, w, 1.8, d, {"courseId": cid, "isTrigger": True, "triggerKind": "checkpoint"})

    # K5 Pressure Plate (`v4_sec_<id>_plate_<n>` + `_trg`) on checkpoint platform center
    plate_parts = [
        _part_box_local((0, 0.03, 0), (1.30, 0.06, 1.30), ba.SLATE_DARK, mat),
        _part_box_local((0, 0.075, 0), (1.02, 0.05, 1.02), ba.YELLOW, mat),
        _part_box_local((0, 0.105, 0), (0.64, 0.02, 0.64), ba.ORANGE, mat),
    ]
    plate = ba.mesh_node(f"v4_sec_{cid}_plate_{idx}", (px, py, pz), plate_parts, {"courseId": cid, "secKind": "plate"})
    plate_trg = _col_box(f"v4_sec_{cid}_plate_{idx}_trg", px, py + 0.35, pz, 1.15, 0.70, 1.15, {"courseId": cid, "isTrigger": True, "triggerKind": "plate"})
    return cp, cp_trg, plate, plate_trg


def _build_landmark(cid, course, zone_theme, mat):
    """Build AG-4 Landmark on vault roof (`v4_landmark_<id>`): Clock Tower, Crane Mast, Beacon Spire."""
    L = course["landmark"]
    kind = L["kind"]
    lx, lz, hgt = float(L["x"]), float(L["z"]), float(L["height"])
    base_y = float(course["shell"]["top"])
    span = max(8.0, hgt - base_y)
    parts = []

    if kind == "clock_tower":
        parts.append(_part_box_local((0, span * 0.42, 0), (3.4, span * 0.84, 3.4), zone_theme["wall"], mat))
        parts.append(_part_box_local((0, span * 0.86, 0), (3.9, 2.8, 3.9), ba.CREAM, mat))
        # 4 glowing clock dials facing all 4 cardinal axes so it reads from the hub
        for (dx, dz, rw, rd) in ((0, 1.98, 2.0, 0.12), (0, -1.98, 2.0, 0.12), (1.98, 0, 0.12, 2.0), (-1.98, 0, 0.12, 2.0)):
            parts.append(_part_box_local((dx, span * 0.86, dz), (rw, 2.0, rd), ba.WHITE, mat))
            parts.append(_part_box_local((dx * 1.03, span * 0.88, dz * 1.03), (rw * 0.12 + 0.08, 0.72, rd * 0.12 + 0.08), ba.INK, mat))
        parts.append(_part_prism_local((0, span + 1.4, 0), (4.1, 2.8, 4.1), zone_theme["trim"], mat, top_scale=(0.12, 0.12)))
    elif kind == "crane_mast":
        parts.append(_part_box_local((0, span * 0.5, 0), (1.35, span, 1.35), ba.GOLD2, mat))
        for k in range(3):
            ky = span * (0.25 + k * 0.25)
            parts.append(_part_box_local((0, ky, 0), (1.65, 0.30, 1.65), zone_theme["wall"], mat))
        # Cantilevered jib + counterweight + hanging hook cable + red aviation beacon
        parts.append(_part_box_local((-3.8, span - 0.6, 0), (13.6, 0.95, 0.95), ba.TEAL, mat))
        parts.append(_part_box_local((2.6, span - 0.5, 0), (2.4, 1.6, 1.5), ba.ORANGE, mat))
        parts.append(_part_cyl_local((-9.6, span - 4.0, 0), 0.10, 6.2, ba.SLATE_LIGHT, mat, segs=6))
        parts.append(_part_box_local((-9.6, span - 7.3, 0), (1.7, 1.1, 1.7), ba.GOLD, mat))
        parts.append(_part_prism_local((0, span + 0.8, 0), (0.9, 1.1, 0.9), ba.RED, mat, top_scale=(0.25, 0.25)))
    else:
        steps = 4
        sh = span / steps
        for i in range(steps):
            w = 3.6 - i * 0.68
            col = zone_theme["wall"] if i % 2 == 0 else ba.SLATE_DARK
            parts.append(_part_box_local((0, sh * (i + 0.5), 0), (w, sh, w), col, mat))
            parts.append(_part_box_local((0, sh * (i + 1.0) - 0.12, 0), (w + 0.26, 0.22, w + 0.26), ba.GOLD2, mat))
        parts.append(_part_cyl_local((0, span + 1.8, 0), 0.42, 3.6, ba.CYAN, mat, segs=6, radius_top=0.14))
        parts.append(ba.part_diamond("beacon_gem", (0, span + 3.9, 0), 0.95, 1.4, ba.MAGENTA, mat))

    return ba.mesh_node(f"v4_landmark_{cid}", (lx, base_y, lz), parts, {"courseId": cid, "kind": kind})


def _build_security_props(cid, course, mat):
    """Build all K5 Security Props for one vault (`v4_sec_<cid>_*`)."""
    pieces = course["pieces"]
    cage_p = next((p for p in pieces if p["kind"] == "cage"), pieces[-2])
    door = course["door"]
    exit_op = course["exit"]
    shell = course["shell"]

    objs = []

    # 1. Relic Cage (`v4_sec_<id>_cage` + `_col` + `_trg` crack radius 1.2 m)
    cx, cy, cz = float(cage_p["x"]), float(cage_p["y"]), float(cage_p["z"])
    r = 0.92
    ch = 2.05
    cage_parts = [
        _part_box_local((0, 0.08, 0), (2 * r + 0.35, 0.16, 2 * r + 0.35), ba.SLATE_DARK, mat),
        _part_box_local((0, ch, 0), (2 * r + 0.26, 0.16, 2 * r + 0.26), ba.GOLD2, mat),
    ]
    for sx in (-r, r):
        for sz in (-r, r):
            cage_parts.append(_part_cyl_local((sx, ch * 0.5, sz), 0.07, ch, ba.GOLD, mat, segs=6))
    for k in range(3):
        off = -0.5 + k * 0.5
        cage_parts.append(_part_cyl_local((off, ch * 0.5, -r), 0.04, ch - 0.16, ba.SLATE_LIGHT, mat, segs=6))
        cage_parts.append(_part_cyl_local((off, ch * 0.5, r), 0.04, ch - 0.16, ba.SLATE_LIGHT, mat, segs=6))
    # 4-segment crack progress halo + lock ring
    for i in range(4):
        ang = math.pi * 0.5 * i + math.pi * 0.25
        cage_parts.append(_part_box_local((math.cos(ang) * 1.18, ch + 0.24, math.sin(ang) * 1.18), (0.68, 0.10, 0.12), ba.CYAN, mat, yaw=-ang))
    objs.append(ba.mesh_node(f"v4_sec_{cid}_cage", (cx, cy, cz), cage_parts, {"courseId": cid, "secKind": "cage"}))
    objs.append(_col_box(f"v4_sec_{cid}_cage_col", cx, cy + ch * 0.5, cz, 2 * r, ch, 2 * r, {"courseId": cid, "isCollider": True}))
    objs.append(_col_box(f"v4_sec_{cid}_cage_trg", cx, cy + 1.0, cz, 2.4, 2.0, 2.4, {"courseId": cid, "isTrigger": True, "crackRadius": 1.2}))

    # 2. Laser Gates (`v4_sec_<id>_laser_<n>` + `_trg`) from `course.hazards` (+ entrance frame laser_0)
    hazards = list(course.get("hazards", []))
    if not hazards:
        p0 = pieces[0]
        # Place entrance timing laser just inside the start deck border
        axis = "z" if door["side"] in ("e", "w") else "x"
        hazards.append({"x": p0["x"], "y": p0["y"] + 0.9, "z": p0["z"], "axis": axis, "len": 2.4})
    for hi, hz in enumerate(hazards):
        hx, hy, hzz = float(hz["x"]), float(hz["y"]), float(hz["z"])
        hlen = float(hz["len"])
        haxis = hz["axis"]
        lx_size = (hlen, 0.10, 0.10) if haxis == "x" else (0.10, 0.10, hlen)
        post_off = (hlen * 0.5 + 0.14, 0.0, 0.0) if haxis == "x" else (0.0, 0.0, hlen * 0.5 + 0.14)
        l_parts = [
            _part_box_local((0, 0, 0), lx_size, ba.RED, mat),
            _part_box_local(post_off, (0.24, 1.85, 0.24), ba.SLATE_DARK, mat),
            _part_box_local((-post_off[0], 0.0, -post_off[2]), (0.24, 1.85, 0.24), ba.SLATE_DARK, mat),
        ]
        objs.append(ba.mesh_node(f"v4_sec_{cid}_laser_{hi}", (hx, hy, hzz), l_parts, {"courseId": cid, "secKind": "laser"}))
        objs.append(_col_box(f"v4_sec_{cid}_laser_{hi}_trg", hx, hy, hzz, lx_size[0], 0.28, lx_size[2], {"courseId": cid, "isTrigger": True, "triggerKind": "laser"}))

    # 3. Outer Zone Wall Camera + Spotlight Tower facing door
    dx = 0.0
    dz = 0.0
    if door["side"] == "n":
        dx, dz = float(door["center"]), float(shell["minZ"]) - 1.2
    elif door["side"] == "s":
        dx, dz = float(door["center"]), float(shell["maxZ"]) + 1.2
    elif door["side"] == "w":
        dx, dz = float(shell["minX"]) - 1.2, float(door["center"])
    else:
        dx, dz = float(shell["maxX"]) + 1.2, float(door["center"])

    cam_parts = [
        _part_box_local((0, 0, 0), (0.36, 0.28, 0.56), ba.WHITE, mat),
        _part_cyl_local((0, -0.02, 0.34), 0.11, 0.18, ba.RED, mat, segs=8, axis="z"),
    ]
    objs.append(ba.mesh_node(f"v4_sec_{cid}_cam_0", (dx, 3.3, dz), cam_parts, {"courseId": cid, "secKind": "cam"}))
    objs.append(_col_box(f"v4_sec_{cid}_cam_0_trg", dx, 1.5, dz, 3.6, 3.0, 3.6, {"courseId": cid, "isTrigger": True, "triggerKind": "camera"}))

    sx_off = 2.6 if door["side"] in ("n", "s") else 0.0
    sz_off = 2.6 if door["side"] in ("e", "w") else 0.0
    spot_parts = [
        _part_cyl_local((0, 1.8, 0), 0.14, 3.6, ba.SLATE_DARK, mat, segs=6),
        _part_box_local((0, 3.7, 0), (0.68, 0.45, 0.52), ba.YELLOW, mat),
    ]
    objs.append(ba.mesh_node(f"v4_sec_{cid}_spot_0", (dx + sx_off, 0.0, dz + sz_off), spot_parts, {"courseId": cid, "secKind": "spot"}))
    objs.append(_col_box(f"v4_sec_{cid}_spot_0_trg", dx + sx_off, 1.2, dz + sz_off, 4.2, 2.4, 4.2, {"courseId": cid, "isTrigger": True, "triggerKind": "spotlight"}))

    # 4. Alarm Lamp (`v4_sec_<id>_alarm_0`) with K5 4 named material slots (calm/suspicious/alarm/lockdown)
    # Assign 1 quadrant/face band per alert state so glTF preserves all 4 material slots on export.
    alarm_bm = bmesh.new()
    bmesh.ops.create_cone(
        alarm_bm,
        cap_ends=True,
        cap_tris=False,
        segments=8,
        radius1=0.22,
        radius2=0.18,
        depth=0.36,
    )
    alarm_bm.faces.ensure_lookup_table()
    for f in alarm_bm.faces:
        c = f.calc_center_median()
        if abs(c.z) > 0.14:
            f.material_index = 3 if c.z > 0 else 0
        else:
            ang = math.atan2(c.y, c.x) % math.tau
            f.material_index = min(3, int(ang / (math.tau / 4.0)))
    alarm_mesh = bpy.data.meshes.new(f"v4_sec_{cid}_alarm_0_mesh")
    alarm_bm.to_mesh(alarm_mesh)
    alarm_bm.free()
    for slot_name, rgba, emit in ALERT_SLOT_COLORS:
        alarm_mesh.materials.append(_ensure_slot_material(slot_name, rgba, emit))
    alarm_obj = bpy.data.objects.new(f"v4_sec_{cid}_alarm_0", alarm_mesh)
    alarm_obj.location = ba.to_blender_pos((dx, 3.65, dz))
    bpy.context.scene.collection.objects.link(alarm_obj)
    ba.set_extras(alarm_obj, {"courseId": cid, "secKind": "alarm"})
    objs.append(alarm_obj)

    # 5. Lockdown Shutter (`v4_sec_<id>_shutter` + `_col`) across Exit opening
    ex_w = float(exit_op["width"])
    ex_h = float(exit_op["height"])
    ex_b = float(exit_op["bottom"])
    ex_c = float(exit_op["center"])
    if exit_op["side"] in ("e", "w"):
        ex_x = float(shell["maxX"]) if exit_op["side"] == "e" else float(shell["minX"])
        ex_z = ex_c
        sh_size = (0.28, ex_h, ex_w)
    else:
        ex_x = ex_c
        ex_z = float(shell["maxZ"]) if exit_op["side"] == "s" else float(shell["minZ"])
        sh_size = (ex_w, ex_h, 0.28)
    shutter_parts = [
        _part_box_local((0, ex_h * 0.5, 0), sh_size, ba.SLATE_DARK, mat),
        _part_box_local((0, ex_h * 0.5, 0), (sh_size[0] + 0.06, 0.22, sh_size[2] + 0.06), ba.RED, mat),
    ]
    objs.append(ba.mesh_node(f"v4_sec_{cid}_shutter", (ex_x, ex_b, ex_z), shutter_parts, {"courseId": cid, "secKind": "shutter"}))
    objs.append(_col_box(f"v4_sec_{cid}_shutter_col", ex_x, ex_b + ex_h * 0.5, ex_z, sh_size[0], ex_h, sh_size[2], {"courseId": cid, "isCollider": True}))

    # 6. Escape Vent (`v4_sec_<id>_vent` + `_trg`) low in shell wall next to cage
    vx = max(float(shell["minX"]) + 0.6, min(float(shell["maxX"]) - 0.6, cx))
    vz = float(shell["maxZ"]) - 0.1
    vent_parts = [
        _part_box_local((0, 0.65, 0), (1.35, 1.30, 0.26), ba.SLATE_MID, mat),
        _part_box_local((0, 0.90, 0), (1.05, 0.14, 0.30), ba.CYAN, mat),
        _part_box_local((0, 0.45, 0), (1.05, 0.14, 0.30), ba.CYAN, mat),
    ]
    objs.append(ba.mesh_node(f"v4_sec_{cid}_vent", (vx, cy, vz), vent_parts, {"courseId": cid, "secKind": "vent"}))
    objs.append(_col_box(f"v4_sec_{cid}_vent_trg", vx, cy + 0.65, vz, 1.6, 1.4, 1.2, {"courseId": cid, "isTrigger": True, "triggerKind": "vent"}))

    return objs


def vaults_main():
    if not COURSES_JSON.exists():
        raise FileNotFoundError(f"Missing {COURSES_JSON}; run `node scripts/dump-v4-courses.mjs` first")
    courses = json.loads(COURSES_JSON.read_text(encoding="utf-8"))

    ba.clear_scene()
    mat = ba.get_or_create_palette_material()
    ba.MAT = mat

    for c in courses:
        cid = c["id"]
        th = ZONE_THEME[c["zone"]]
        boxes = c["shellBoxes"]
        wall_boxes = boxes[:-1]
        roof_box = boxes[-1]

        # Shell walls (single visual mesh + hidden wall collider mesh)
        wall_parts = []
        col_parts = []
        for wb in wall_boxes:
            wx = (wb["minX"] + wb["maxX"]) * 0.5
            wy = (wb["minY"] + wb["maxY"]) * 0.5
            wz = (wb["minZ"] + wb["maxZ"]) * 0.5
            ww = wb["maxX"] - wb["minX"]
            wh = wb["maxY"] - wb["minY"]
            wd = wb["maxZ"] - wb["minZ"]
            wall_parts.append(_part_box_local((wx, wy, wz), (ww, wh, wd), th["wall"], mat))
            wall_parts.append(_part_box_local((wx, wb["maxY"] - 0.18, wz), (ww + 0.08, 0.24, wd + 0.08), th["trim"], mat))
            col_parts.append(_part_box_local((wx, wy, wz), (ww, wh, wd), ba.SLATE, mat))

        ba.mesh_node(f"v4_course_{cid}_shell_walls", (0, 0, 0), wall_parts, {"courseId": cid, "isCollider": False})
        wc = ba.mesh_node(f"v4_course_{cid}_shell_walls_col", (0, 0, 0), col_parts, {"courseId": cid, "isCollider": True})
        wc.display_type = "WIRE"

        rx = (roof_box["minX"] + roof_box["maxX"]) * 0.5
        ry = (roof_box["minY"] + roof_box["maxY"]) * 0.5
        rz = (roof_box["minZ"] + roof_box["maxZ"]) * 0.5
        rw = roof_box["maxX"] - roof_box["minX"]
        rh = roof_box["maxY"] - roof_box["minY"]
        rd = roof_box["maxZ"] - roof_box["minZ"]
        ba.mesh_node(
            f"v4_course_{cid}_shell_roof",
            (rx, ry, rz),
            [_part_box_local((0, 0, 0), (rw, rh, rd), ba.SLATE_DARK, mat)],
            {"courseId": cid, "isCollider": False},
        )
        rc = _col_box(f"v4_course_{cid}_shell_roof_col", rx, ry, rz, rw, rh, rd, {"courseId": cid, "isCollider": True})
        void_cx = (c["shell"]["minX"] + c["shell"]["maxX"]) * 0.5
        void_cz = (c["shell"]["minZ"] + c["shell"]["maxZ"]) * 0.5
        void_w = c["shell"]["maxX"] - c["shell"]["minX"]
        void_d = c["shell"]["maxZ"] - c["shell"]["minZ"]
        void_y = float(c["shell"]["voidY"]) + 0.5
        ba.mesh_node(
            f"v4_course_{cid}_void",
            (void_cx, void_y, void_cz),
            [
                _part_box_local((0, -0.04, 0), (void_w, 0.08, void_d), ba.INK, mat),
                _part_box_local((0, 0.03, 0), (void_w - 0.6, 0.04, void_d - 0.6), th["accent"], mat),
            ],
            {"courseId": cid, "isTrigger": False},
        )
        _col_box(f"v4_course_{cid}_void_trg", void_cx, void_y - 0.5, void_cz, void_w, 1.0, void_d, {"courseId": cid, "isTrigger": True, "triggerKind": "void"})
        _ = rc

        # Parkour route pieces + checkpoints + pressure plates
        for i, p in enumerate(c["pieces"]):
            _build_course_piece(cid, i, p, th, mat)
            if p.get("checkpoint"):
                _build_checkpoint_and_plate(cid, i, p, mat)

        # Landmark + Security Props
        _build_landmark(cid, c, th, mat)
        _build_security_props(cid, c, mat)

    tris = sum(sum(max(0, len(poly.vertices) - 2) for poly in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    size_bytes = ba.export_glb("vaults_v4.glb")
    print(f"[v4_vaults] courses={len(courses)} nodes={len(bpy.data.objects)} tris={tris} bytes={size_bytes}")
    return tris, size_bytes


def render_overview_preview():
    vaults_main()
    # Hide opaque roofs & wireframes in cutaway render so interiors, orange route rims & security props are clear.
    for obj in list(bpy.data.objects):
        if obj.name.endswith("_shell_roof") or obj.name.endswith("_col") or obj.name.endswith("_trg"):
            obj.hide_render = True

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("VaultPreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.74, 0.87, 1.0, 1.0)

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 2.8
    sun_obj = bpy.data.objects.new("Sun", sun)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(48), 0.0, math.radians(32))

    # Render full map cutaway top view + close-up security & parkour isometric cutout (z1v1 + z3v1).
    cam = bpy.data.cameras.new("TopCam")
    cam.type = "ORTHO"
    cam.ortho_scale = 200.0
    cam_obj = bpy.data.objects.new("TopCam", cam)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    cam_obj.location = (-25.0, -4.0, 120.0)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)

    out_top = SCRATCH_DIR / "v4_vaults_top.png"
    scene.render.filepath = str(out_top)
    bpy.ops.render.render(write_still=True)

    # Close-up isometric cutaway of Z3 Beacon Vault (beams, timed lasers, moving, crumble, cage, shutter, vent, beacon spire)
    cam.ortho_scale = 52.0
    cam_obj.location = (55.0, -35.0, 56.0)
    cam_obj.rotation_euler = (math.radians(52), 0.0, math.radians(35))
    out_iso = SCRATCH_DIR / "v4_vaults_cutaway.png"
    scene.render.filepath = str(out_iso)
    bpy.ops.render.render(write_still=True)
    print(f"[v4_vaults] rendered {out_top} & {out_iso}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if "preview" in argv:
        render_overview_preview()
    else:
        vaults_main()
