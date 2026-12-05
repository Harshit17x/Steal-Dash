"""Blender 5.3 generator for Steal & Dash V4 AG-3 modular Vault-House tiers.

Exports `public/assets/models/house_tiers.glb` with 160 merged low-poly nodes
strictly named against K3 (`src/data/baseTierConfig.ts`):
  `build_group_v4_base_f<floor>_r<room>_t<tier>`
where:
  - floor 1..5 = vertical tower floors on a 4 m grid (floor height 4.0 m)
  - floor 6..8 = 3 repeatable Wing annex variants
  - room 0 = earn:income (Display / Pedestal Wing)
  - room 1 = earn:deposit (Treasury / Display Cases)
  - room 2 = defend:lock (Security Hall / Laser Door / Stairs)
  - room 3 = defend:resist (Guard Post / Dog House / Lock-Shield Dome / Trophy)
  - tier 1..5 = Wood -> Brick -> Marble -> Gold -> Neon (palette swatches only)

Usage (via build_assets.py or directly):
  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/v4_house.py
"""
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import build_assets as ba

ROOT_DIR = ba.ROOT_DIR
SCRATCH_DIR = ROOT_DIR / "scratchpad"

# K1 (`layoutV4.HOUSE_TOWER`): 14m x 8m footprint, 4m per floor, centered at (0, 52.5).
# Front face (-Z) faces the pedestal yard & House terminal (0, 0, 47.6).
BAY_W = 7.0
BAY_D = 4.0
FLOOR_H = 4.0

# 4 room quadrant centers inside the 14m x 8m modular tower core per floor:
#   r0 (-3.5, +2.0): Pedestal Wing (back-left)   |  r1 (+3.5, +2.0): Display Treasury (back-right)
#   r2 (-3.5, -2.0): Security / Door (front-left) |  r3 (+3.5, -2.0): Guard Post / Kennel (front-right)
ROOM_OFFSETS = (
    (-3.5, +2.0),
    (+3.5, +2.0),
    (-3.5, -2.0),
    (+3.5, -2.0),
)

# Floor 6..8 Wing annex world-relative offsets flanking along X so they stay inside Home Plaza (in front of hub_south z=57.5).
WING_BASE_OFFSETS = {
    6: (-14.0, 0.0, 0.0),
    7: (+14.0, 0.0, 0.0),
    8: (-28.0, 0.0, 0.0),
}

# Material palette themes per tier (Wood -> Brick -> Marble -> Gold -> Neon)
TIER_THEMES = {
    1: {
        "wall": ba.WOOD,
        "pillar": ba.WOOD_DARK,
        "floor": ba.WOOD_DARK,
        "trim": ba.CREAM,
        "accent": ba.BROWN,
        "glass": ba.ICE_BLUE,
        "metal": ba.SLATE_MID,
    },
    2: {
        "wall": ba.RUST,
        "pillar": ba.SLATE_MID,
        "floor": ba.SLATE_DARK,
        "trim": ba.CREAM,
        "accent": ba.ORANGE,
        "glass": ba.SKY,
        "metal": ba.SLATE_LIGHT,
    },
    3: {
        "wall": ba.WHITE,
        "pillar": ba.ICE_BLUE,
        "floor": ba.CREAM,
        "trim": ba.TEAL,
        "accent": ba.SAPPHIRE,
        "glass": ba.AQUA,
        "metal": ba.SILVER,
    },
    4: {
        "wall": ba.GOLD2,
        "pillar": ba.GOLD,
        "floor": ba.WINE,
        "trim": ba.GOLD_WHITE,
        "accent": ba.GOLD,
        "glass": ba.ICE,
        "metal": ba.GOLDX,
    },
    5: {
        "wall": ba.SLATE_DARK,
        "pillar": ba.INK,
        "floor": ba.NAVY,
        "trim": ba.CYAN,
        "accent": ba.MAGENTA,
        "glass": ba.CYAN,
        "metal": ba.AQUA,
    },
}


def _box(bm_list, pos, size, swatch, mat, yaw=0.0):
    bm_list.append(ba.part_box("p", pos, size, swatch, mat, bevel=0.0, yaw=yaw))


def _cyl(bm_list, pos, radius, height, swatch, mat, segs=6, radius_top=None):
    bm_list.append(ba.part_cyl("p", pos, radius, height, swatch, mat, segments=segs, radius_top=radius_top))


def _prism(bm_list, pos, size, swatch, mat, top_scale=(0.6, 0.6), yaw=0.0):
    bm_list.append(ba.part_prism("p", pos, size, swatch, mat, top_scale=top_scale, bevel=0.0, yaw=yaw))


def _build_bay_shell(parts, mat, floor, room, tier, rx, ry, rz, is_rooftop):
    """Build one 7m x 4m x 4m modular room bay shell (4m grid aligned inside K1 14m x 8m HOUSE_TOWER)."""
    th = TIER_THEMES[tier]
    sx = -1 if (room in (0, 2)) else 1
    sz = 1 if (room in (0, 1)) else -1
    hw = BAY_W * 0.5   # 3.5 m
    hd = BAY_D * 0.5   # 2.0 m

    # Floor slab slightly recessed to eliminate coplanar seams between adjacent bays
    _box(parts, (rx, ry + 0.08, rz), (BAY_W - 0.06, 0.16, BAY_D - 0.06), th["floor"], mat)

    # Outer corner structural post
    cx = rx + sx * (hw - 0.16)
    cz = rz + sz * (hd - 0.16)
    pillar_w = 0.30 + 0.025 * tier
    _box(parts, (cx, ry + 1.98, cz), (pillar_w, 3.84, pillar_w), th["pillar"], mat)

    # Outer side wall (X face, depth = 4.0m) sealed solidly around recessed window aperture
    wx = rx + sx * (hw - 0.12)
    _box(parts, (wx, ry + 0.54, rz), (0.20, 0.96, BAY_D - 0.16), th["wall"], mat)
    _box(parts, (wx, ry + 3.24, rz), (0.20, 1.32, BAY_D - 0.16), th["wall"], mat)
    for woff in (-1.40, 1.40):
        _box(parts, (wx, ry + 1.80, rz + woff), (0.20, 1.56, 1.04), th["wall"], mat)
    _box(parts, (wx, ry + 1.80, rz), (0.08, 1.48, 1.76), th["glass"], mat)
    _box(parts, (wx + sx * 0.04, ry + 1.04, rz), (0.26, 0.12, 2.00), th["trim"], mat)
    if tier >= 3:
        _box(parts, (wx + sx * 0.05, ry + 2.60, rz), (0.26, 0.12, 2.04), th["trim"], mat)
    if tier == 5:
        _box(parts, (wx + sx * 0.09, ry + 3.70, rz), (0.08, 0.12, BAY_D - 0.20), th["accent"], mat)

    # Primary North/South outer wall (Z face, width = 7.0m; Room 2 front edge keeps wide doorway opening facing -Z terminal)
    wz = rz + sz * (hd - 0.12)
    if room == 2 and sz < 0:
        _box(parts, (rx - 2.15, ry + 1.92, wz), (2.60, 3.68, 0.22), th["wall"], mat)
        _box(parts, (rx + 2.15, ry + 1.92, wz), (2.60, 3.68, 0.22), th["wall"], mat)
        _box(parts, (rx, ry + 3.36, wz), (1.84, 0.96, 0.24), th["wall"], mat)
        _box(parts, (rx, ry + 2.86, wz + sz * 0.05), (2.24, 0.14, 0.28), th["trim"], mat)
    else:
        _box(parts, (rx, ry + 0.54, wz), (BAY_W - 0.16, 0.96, 0.20), th["wall"], mat)
        _box(parts, (rx, ry + 3.24, wz), (BAY_W - 0.16, 1.32, 0.20), th["wall"], mat)
        for wx_p, pw in ((-2.40, 2.04), (0.00, 0.96), (2.40, 2.04)):
            _box(parts, (rx + wx_p, ry + 1.80, wz), (pw, 1.56, 0.20), th["wall"], mat)
        for wx_w in (-1.00, +1.00):
            _box(parts, (rx + wx_w, ry + 1.80, wz), (1.10, 1.48, 0.08), th["glass"], mat)
            _box(parts, (rx + wx_w, ry + 1.04, wz + sz * 0.04), (1.26, 0.12, 0.26), th["trim"], mat)
            if tier >= 3:
                _box(parts, (rx + wx_w, ry + 2.60, wz + sz * 0.05), (1.30, 0.12, 0.26), th["trim"], mat)
        if tier == 5:
            _box(parts, (rx, ry + 3.70, wz + sz * 0.09), (BAY_W - 0.20, 0.12, 0.08), th["accent"], mat)

    # Exterior cornice band per tier
    if tier >= 2:
        _box(parts, (wx + sx * 0.06, ry + 3.88, rz), (0.24, 0.16, BAY_D - 0.08), th["trim"], mat)
        _box(parts, (rx, ry + 3.88, wz + sz * 0.06), (BAY_W - 0.08, 0.16, 0.24), th["trim"], mat)

    # Rooftop cap on F5 and Wings (plus penthouse battlement crest & beacon finial)
    if is_rooftop:
        _box(parts, (rx, ry + 3.92, rz), (BAY_W, 0.18, BAY_D), th["pillar"], mat)
        _box(parts, (rx + sx * (hw - 0.26), ry + 4.22, rz + sz * (hd - 0.26)), (0.48, 0.44, 0.48), th["trim"], mat)
        if tier >= 4:
            _prism(parts, (rx, ry + 4.20, rz), (BAY_W - 1.20, 0.36, BAY_D - 1.00), th["wall"], mat, top_scale=(0.65, 0.65))
        if tier == 5:
            _box(parts, (rx, ry + 4.44, rz), (BAY_W - 2.20, 0.10, BAY_D - 1.80), th["accent"], mat)
        if floor == 5 and room == 3:
            _cyl(parts, (rx + 0.5, ry + 4.85, rz - 0.2), 0.18, 1.30, th["metal"], mat, segs=6, radius_top=0.06)
            _prism(parts, (rx + 0.5, ry + 5.65, rz - 0.2), (0.42, 0.42, 0.42), th["accent"], mat, top_scale=(0.15, 0.15))


def _add_room_props(parts, mat, floor, room, tier, rx, ry, rz):
    """Build distinct interior + silhouette props for each of the 4 rooms per floor."""
    th = TIER_THEMES[tier]
    y0 = ry + 0.16

    if room == 0:
        # Room 0 (Earn: Income) — Pedestal Wing: velvet/neon runner + paired pedestal plinths + centerpiece crest
        _box(parts, (rx, y0 + 0.03, rz), (2.40, 0.06, 2.40), th["accent"], mat)
        for px in (-0.85, +0.85):
            _box(parts, (rx + px, y0 + 0.28, rz - 0.35), (0.90, 0.56, 0.90), th["pillar"], mat)
            _box(parts, (rx + px, y0 + 0.60, rz - 0.35), (1.02, 0.10, 1.02), th["trim"], mat)
            if tier >= 2:
                _cyl(parts, (rx + px, y0 + 0.88, rz - 0.35), 0.24, 0.46, th["glass"], mat, segs=6, radius_top=0.18)
            if tier >= 4:
                _prism(parts, (rx + px, y0 + 1.24, rz - 0.35), (0.36, 0.28, 0.36), ba.GOLD if tier == 4 else ba.CYAN, mat, top_scale=(0.15, 0.15))

    elif room == 1:
        # Room 1 (Earn: Deposit) — Treasury / Display Cases: teller counter + glass vault display cases + gold bars
        _box(parts, (rx + 0.15, y0 + 0.42, rz - 0.45), (2.30, 0.84, 0.86), th["pillar"], mat)
        _box(parts, (rx + 0.15, y0 + 0.88, rz - 0.45), (2.44, 0.10, 0.98), th["trim"], mat)
        for dx in (-0.70, 0.15, 1.00):
            _box(parts, (rx + dx, y0 + 1.32, rz - 0.45), (0.64, 0.78, 0.64), th["glass"], mat)
            _box(parts, (rx + dx, y0 + 1.76, rz - 0.45), (0.70, 0.10, 0.70), th["metal"], mat)
        if tier >= 3:
            _box(parts, (rx + 0.20, y0 + 0.22, rz + 0.65), (1.20, 0.44, 0.68), ba.GOLD2, mat)
            _box(parts, (rx + 0.20, y0 + 0.52, rz + 0.65), (0.84, 0.22, 0.44), ba.GOLD, mat)

    elif room == 2:
        # Room 2 (Defend: Lock) — Security Door Hallway + Laser Gate on North (-Z) doorway + Upward Stairs
        door_z = rz - (BAY_D * 0.5 - 0.16)
        for side in (-0.82, +0.82):
            _box(parts, (rx + side, y0 + 1.25, door_z), (0.20, 2.50, 0.24), th["metal"], mat)
            if tier >= 2:
                _box(parts, (rx + side, y0 + 1.95, door_z - 0.12), (0.14, 0.26, 0.12), th["accent"], mat)
        beam_count = 1 if tier == 1 else (2 if tier <= 3 else 3)
        beam_col = ba.WOOD_DARK if tier == 1 else (ba.CYAN if tier == 3 else (ba.GOLD if tier == 4 else ba.RED))
        for b in range(beam_count):
            by = y0 + 0.65 + b * 0.70
            _box(parts, (rx, by, door_z), (1.46, 0.08 if tier > 1 else 0.12, 0.08 if tier > 1 else 0.12), beam_col, mat)

        # Modular flight of 4 chunky stairs ascending toward upper level on floors 1..4
        if floor <= 4:
            for st in range(4):
                sy = y0 + (st + 0.5) * 0.42
                sz_st = rz + 0.20 + st * 0.48
                _box(parts, (rx - 1.50, sy, sz_st), (1.10, 0.42, 0.50), th["floor"], mat)
                _box(parts, (rx - 1.50, sy + 0.22, sz_st), (1.14, 0.06, 0.52), th["trim"], mat)
        else:
            # Strongroom desk console on F5 / Wings
            _box(parts, (rx - 0.90, y0 + 0.48, rz + 0.20), (1.40, 0.96, 0.76), th["pillar"], mat)
            _box(parts, (rx - 0.90, y0 + 1.22, rz + 0.40), (1.10, 0.56, 0.12), ba.CYAN, mat)

    else:
        # Room 3 (Defend: Resist) — Guard Post + Dog House Kennel + Trophy Hall + Lock-Shield Dome
        # Kennel / Dog House silhouette on the corner
        kx, kz = rx + 1.20, rz - 0.35
        _box(parts, (kx, y0 + 0.34, kz), (1.04, 0.68, 1.12), th["wall"], mat)
        _prism(parts, (kx, y0 + 0.84, kz), (1.22, 0.40, 1.26), th["accent"], mat, top_scale=(0.25, 0.92))
        _box(parts, (kx, y0 + 0.28, kz - 0.56), (0.48, 0.52, 0.08), ba.INK, mat)

        # Trophy / Shield Pedestal + Lock-Shield Dome (scaled up by tier)
        tx, tz = rx - 0.95, rz + 0.25
        _cyl(parts, (tx, y0 + 0.40, tz), 0.54, 0.80, th["pillar"], mat, segs=8, radius_top=0.44)
        _cyl(parts, (tx, y0 + 0.86, tz), 0.60, 0.12, th["trim"], mat, segs=8)
        dome_col = th["glass"] if tier < 5 else ba.CYAN
        dome_r = 0.36 + 0.06 * tier
        _cyl(parts, (tx, y0 + 1.10 + 0.06 * tier, tz), dome_r, 0.34 + 0.10 * tier, dome_col, mat, segs=8, radius_top=dome_r * 0.45)
        if tier >= 3:
            _prism(parts, (tx, y0 + 1.56, tz), (0.34, 0.36, 0.34), th["accent"], mat, top_scale=(0.15, 0.15))


def build_house_room_tier(floor, room, tier, mat):
    """Build a single merged palette node: build_group_v4_base_f<floor>_r<room>_t<tier>."""
    name = f"build_group_v4_base_f{floor}_r{room}_t{tier}"
    is_wing = floor >= 6
    is_rooftop = (floor == 5) or is_wing
    if is_wing:
        wx, wy, wz = WING_BASE_OFFSETS[floor]
        ry = wy
        qx, qz = ROOM_OFFSETS[room]
        rx = wx + qx
        rz = wz + qz
    else:
        ry = (floor - 1) * FLOOR_H
        rx, rz = ROOM_OFFSETS[room]

    parts = []
    _build_bay_shell(parts, mat, floor, room, tier, rx, ry, rz, is_rooftop)
    _add_room_props(parts, mat, floor, room, tier, rx, ry, rz)

    extras = {
        "buildId": f"v4_base_f{floor}_r{room}_t{tier}",
        "floor": floor,
        "room": room,
        "tier": tier,
        "isCollider": False,
        "zone": "hub",
    }
    return ba.mesh_node(name, (0.0, 0.0, 0.0), parts, extras)


def build_all_house_nodes():
    mat = ba.get_or_create_palette_material()
    ba.MAT = mat
    nodes = []
    for floor in range(1, 9):  # F1..F5 tower + F6..F8 Wing variants
        for room in range(4):
            for tier in range(1, 6):
                nodes.append(build_house_room_tier(floor, room, tier, mat))
    return nodes


def house_main():
    ba.clear_scene()
    nodes = build_all_house_nodes()

    # Check K3 budget: fully upgraded F1..F5 (t5) <= 12k tris, <= 8 draw calls per floor
    upgraded_f1_f5_tris = 0
    for floor in range(1, 6):
        floor_tris = 0
        for room in range(4):
            obj = bpy.data.objects[f"build_group_v4_base_f{floor}_r{room}_t5"]
            floor_tris += sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
        upgraded_f1_f5_tris += floor_tris
        if floor_tris > 3200:
            raise RuntimeError(f"Floor {floor} t5 exceeds per-floor budget: {floor_tris} tris")

    if upgraded_f1_f5_tris > 12_000:
        raise RuntimeError(f"Upgraded F1-F5 house exceeds 12k tris: {upgraded_f1_f5_tris}")

    total_tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in nodes)
    size_bytes = ba.export_glb("house_tiers.glb")
    print(
        f"[v4_house] nodes={len(nodes)} f1_f5_t5_tris={upgraded_f1_f5_tris} "
        f"all_nodes_tris={total_tris} bytes={size_bytes}"
    )
    return upgraded_f1_f5_tris, size_bytes


def render_showcase_preview():
    """Render F1..F5 tiered tower + Wings showcase sheet into scratchpad/v4_house_live.png."""
    ba.clear_scene()
    mat = ba.get_or_create_palette_material()
    ba.MAT = mat
    # Build progressive F1=t1, F2=t2, F3=t3, F4=t4, F5=t5 + W1=t3, W2=t5 showcase
    showcase_objs = []
    for floor in range(1, 6):
        for room in range(4):
            showcase_objs.append(build_house_room_tier(floor, room, floor, mat))
    for room in range(4):
        showcase_objs.append(build_house_room_tier(6, room, 2, mat))
        showcase_objs.append(build_house_room_tier(7, room, 5, mat))

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.72, 0.87, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0

    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.0
    sun_obj = bpy.data.objects.new("Sun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(48), math.radians(15), math.radians(32))

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 54.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    cam_obj.location = (0.0, 42.0, 26.0)
    cam_obj.rotation_euler = (math.radians(60), 0.0, math.radians(180))

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    out = SCRATCH_DIR / "v4_house_live.png"
    scene.render.filepath = str(out)
    bpy.ops.render.render(write_still=True)
    print(f"[v4_house] rendered preview -> {out}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if "preview" in argv:
        render_showcase_preview()
    else:
        house_main()
