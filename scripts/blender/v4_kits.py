"""Blender 5.3 V4 Phase P0 generator: Parkour, Security & House-Tier kit blockouts + style sheets.

Produces:
  - scratchpad/v4_kit_blockouts.glb (Draco GLB preview using v4_* / _col / _trg naming)
  - scratchpad/v4_parkour_sheet.png
  - scratchpad/v4_security_sheet.png
  - scratchpad/v4_house_tiers_sheet.png
"""
import math
import sys
from pathlib import Path

import bpy

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPTS_DIR.parent.parent
SCRATCHPAD_DIR = ROOT_DIR / "scratchpad"

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import build_assets as ba  # noqa: E402


def _add_tag(name, pos_three, size_three, swatch, mat, suffix="_col", extras=None):
    """Create a hidden wireframe helper proxy node (_col or _trg) matching K5/P0 naming."""
    obj = ba.mesh_node(
        name + suffix,
        pos_three,
        [ba.part_box(name + suffix + "_box", (0, 0, 0), size_three, swatch, mat, bevel=0.0)],
        extras or {"v4Helper": suffix[1:]},
    )
    obj.display_type = "WIRE"
    obj.hide_render = True
    return obj


# ---------------------------------------------------------------------------
# AG-5 Parkour Kit Blockouts (locked V4 jump/gap metrics + orange top trims)
# ---------------------------------------------------------------------------

def build_v4_parkour_platform(name, pos, width, depth, mat):
    """Jumpable platform top with bold orange edge trim + hidden _col box."""
    h = 0.36
    hw, hd = width * 0.5, depth * 0.5
    trim_t = 0.14
    parts = [
        ba.part_box(name + "_slab", (0, 0, 0), (width, h, depth), ba.SLATE_MID, mat, bevel=0.02),
        ba.part_box(name + "_top", (0, h * 0.5 + 0.01, 0), (width - 0.16, 0.04, depth - 0.16), ba.WHITE7, mat),
        # Orange route-readability border (all 4 edges above slab top)
        ba.part_box(name + "_trim_n", (0, h * 0.5 + 0.03, -hd + trim_t * 0.5), (width, 0.05, trim_t), ba.ORANGE, mat),
        ba.part_box(name + "_trim_s", (0, h * 0.5 + 0.03, hd - trim_t * 0.5), (width, 0.05, trim_t), ba.ORANGE, mat),
        ba.part_box(name + "_trim_w", (-hw + trim_t * 0.5, h * 0.5 + 0.03, 0), (trim_t, 0.05, depth - trim_t * 2), ba.ORANGE, mat),
        ba.part_box(name + "_trim_e", (hw - trim_t * 0.5, h * 0.5 + 0.03, 0), (trim_t, 0.05, depth - trim_t * 2), ba.ORANGE, mat),
    ]
    vis = ba.mesh_node(name, pos, parts, {"v4Kit": "parkour_platform"})
    col = _add_tag(name, pos, (width, h, depth), ba.CYAN, mat, "_col")
    return [vis, col]


def build_v4_balance_beam(name, pos, width, length, mat):
    """Narrow balance beam (0.5m or 0.7m wide) with orange center stripe + _col."""
    h = 0.28
    parts = [
        ba.part_box(name + "_beam", (0, 0, 0), (width, h, length), ba.SLATE_DARK, mat, bevel=0.015),
        ba.part_box(name + "_stripe", (0, h * 0.5 + 0.015, 0), (width * 0.52, 0.03, length - 0.1), ba.ORANGE, mat),
        ba.part_box(name + "_cap_a", (0, h * 0.5 + 0.025, -length * 0.5 + 0.08), (width + 0.08, 0.04, 0.14), ba.GOLD2, mat),
        ba.part_box(name + "_cap_b", (0, h * 0.5 + 0.025, length * 0.5 - 0.08), (width + 0.08, 0.04, 0.14), ba.GOLD2, mat),
    ]
    vis = ba.mesh_node(name, pos, parts, {"v4Kit": "balance_beam", "width": width})
    col = _add_tag(name, pos, (width, h, length), ba.CYAN, mat, "_col")
    return [vis, col]


def build_v4_mantle_ledge(name, pos, mat):
    """Vault step block with catchable projecting orange mantle lip."""
    parts = [
        ba.part_box(name + "_body", (0, 0.7, 0), (1.8, 1.4, 0.7), ba.SLATE_MID, mat, bevel=0.02),
        ba.part_box(name + "_lip", (0, 1.42, -0.40), (1.92, 0.16, 0.26), ba.ORANGE, mat, bevel=0.02),
        ba.part_box(name + "_grip_a", (-0.55, 1.52, -0.40), (0.28, 0.04, 0.18), ba.GOLD, mat),
        ba.part_box(name + "_grip_b", (0.55, 1.52, -0.40), (0.28, 0.04, 0.18), ba.GOLD, mat),
    ]
    vis = ba.mesh_node(name, pos, parts, {"v4Kit": "mantle_ledge"})
    col = _add_tag(name, (pos[0], pos[1] + 0.7, pos[2]), (1.8, 1.4, 0.7), ba.CYAN, mat, "_col")
    trg = _add_tag(name, (pos[0], pos[1] + 1.4, pos[2] - 0.45), (1.9, 0.45, 0.5), ba.GOLD, mat, "_trg")
    return [vis, col, trg]


def build_v4_crumble_tile(name, pos, mat):
    """Cracked mosaic crumble pad with orange warning frame."""
    parts = [
        ba.part_box(name + "_base", (0, 0, 0), (1.6, 0.22, 1.6), ba.ORANGE, mat, bevel=0.01),
    ]
    for ix, px in enumerate((-0.36, 0.36)):
        for iz, pz in enumerate((-0.36, 0.36)):
            parts.append(ba.part_box(f"{name}_slab_{ix}_{iz}", (px, 0.14, pz), (0.66, 0.08, 0.66), ba.CREAM, mat))
    parts.append(ba.part_box(name + "_crack_x", (0, 0.16, 0), (1.42, 0.06, 0.08), ba.INK, mat))
    parts.append(ba.part_box(name + "_crack_z", (0, 0.16, 0), (0.08, 0.06, 1.42), ba.INK, mat))
    vis = ba.mesh_node(name, pos, parts, {"v4Kit": "crumble_tile"})
    col = _add_tag(name, pos, (1.6, 0.25, 1.6), ba.CYAN, mat, "_col")
    return [vis, col]


def build_v4_bounce_and_rail(mat, base_pos):
    """Bounce launch pad + moving-platform rail assembly."""
    bx, by, bz = base_pos
    bounce_parts = [
        ba.part_box("bnc_frame", (0, 0.08, 0), (1.8, 0.16, 1.8), ba.SLATE_DARK, mat, bevel=0.02),
        ba.part_cyl("bnc_pad", (0, 0.22, 0), 0.68, 0.12, ba.CYAN, mat, segments=12, axis="y"),
        ba.part_cyl("bnc_core", (0, 0.30, 0), 0.42, 0.06, ba.GOLD, mat, segments=10, axis="y"),
    ]
    bnc_vis = ba.mesh_node("v4_course_bounce_sample", (bx, by, bz), bounce_parts, {"v4Kit": "bounce_pad"})
    bnc_trg = _add_tag("v4_course_bounce_sample", (bx, by + 0.4, bz), (1.6, 0.7, 1.6), ba.GOLD, mat, "_trg")

    rx, ry, rz = bx + 3.8, by, bz
    rail_parts = [
        ba.part_box("rail_track", (0, 0.12, 0), (4.0, 0.14, 0.42), ba.INK, mat),
        ba.part_box("rail_tie_l", (-1.8, 0.14, 0), (0.24, 0.28, 0.64), ba.SLATE_LIGHT, mat),
        ba.part_box("rail_tie_r", (1.8, 0.14, 0), (0.24, 0.28, 0.64), ba.SLATE_LIGHT, mat),
        ba.part_box("rail_deck", (0, 0.34, 0), (1.5, 0.18, 1.5), ba.Z2_WALL, mat, bevel=0.02),
        ba.part_box("rail_trim", (0, 0.45, 0), (1.36, 0.04, 1.36), ba.ORANGE, mat),
    ]
    rail_vis = ba.mesh_node("v4_course_rail_sample", (rx, ry, rz), rail_parts, {"v4Kit": "moving_rail"})
    rail_col = _add_tag("v4_course_rail_sample", (rx, ry + 0.34, rz), (1.5, 0.22, 1.5), ba.CYAN, mat, "_col")
    return [bnc_vis, bnc_trg, rail_vis, rail_col]


def build_v4_checkpoint_and_void(mat, base_pos):
    """Checkpoint pad (lit ring + pennant flag) and fogged void pit frame."""
    cx, cy, cz = base_pos
    cp_parts = [
        ba.part_box("cp_plinth", (0, 0.06, 0), (2.0, 0.12, 2.0), ba.SLATE_DARK, mat, bevel=0.015),
        *ba.part_ring("cp_ring", (0, 0.14, 0), 0.78, 0.12, 0.05, ba.GREEN2, mat, segments=12),
        ba.part_cyl("cp_pole", (0.78, 1.15, -0.78), 0.06, 2.2, ba.WHITE, mat, segments=8, axis="y"),
        ba.part_box("cp_flag", (1.16, 1.92, -0.78), (0.72, 0.44, 0.06), ba.GOLD, mat),
    ]
    cp_vis = ba.mesh_node("v4_course_checkpoint_sample", (cx, cy, cz), cp_parts, {"v4Kit": "checkpoint"})
    cp_trg = _add_tag("v4_course_checkpoint_sample", (cx, cy + 0.8, cz), (2.0, 1.6, 2.0), ba.GREEN2, mat, "_trg")

    vx, vy, vz = cx + 3.8, cy, cz
    void_parts = [
        ba.part_box("void_floor", (0, 0.02, 0), (3.4, 0.04, 3.4), ba.VOID, mat),
        ba.part_box("void_rim_n", (0, 0.12, -1.8), (3.8, 0.24, 0.2), ba.PURPLE, mat),
        ba.part_box("void_rim_s", (0, 0.12, 1.8), (3.8, 0.24, 0.2), ba.PURPLE, mat),
        ba.part_box("void_rim_w", (-1.8, 0.12, 0), (0.2, 0.24, 3.4), ba.PURPLE, mat),
        ba.part_box("void_rim_e", (1.8, 0.12, 0), (0.2, 0.24, 3.4), ba.PURPLE, mat),
    ]
    void_vis = ba.mesh_node("v4_course_void_sample", (vx, vy, vz), void_parts, {"v4Kit": "void_pit"})
    void_trg = _add_tag("v4_course_void_sample", (vx, vy + 0.15, vz), (3.4, 0.4, 3.4), ba.MAGENTA, mat, "_trg")
    return [cp_vis, cp_trg, void_vis, void_trg]


def build_v4_vault_shell_samples(mat, base_pos):
    """Plain architectural vault wall + roof bay on 4m grid (NO orange route trim)."""
    sx, sy, sz = base_pos
    wall_parts = [
        ba.part_box("ws_base", (0, 1.8, 0), (4.0, 3.6, 0.36), ba.SLATE_MID, mat),
        ba.part_box("ws_pilaster_l", (-1.82, 1.8, -0.22), (0.36, 3.6, 0.12), ba.SLATE_DARK, mat),
        ba.part_box("ws_pilaster_r", (1.82, 1.8, -0.22), (0.36, 3.6, 0.12), ba.SLATE_DARK, mat),
        ba.part_box("ws_top_cornice", (0, 3.55, -0.14), (4.0, 0.22, 0.48), ba.SLATE_DARK, mat),
    ]
    wall_vis = ba.mesh_node("v4_course_wall_4m_sample", (sx, sy, sz), wall_parts, {"v4Kit": "vault_wall"})
    wall_col = _add_tag("v4_course_wall_4m_sample", (sx, sy + 1.8, sz), (4.0, 3.6, 0.36), ba.CYAN, mat, "_col")

    roof_vis = ba.mesh_node(
        "v4_course_roof_4m_sample",
        (sx, sy + 3.85, sz + 1.8),
        [ba.part_box("roof_slab", (0, 0, 0), (4.0, 0.32, 3.6), ba.SLATE_DARK, mat)],
        {"v4Kit": "vault_roof"},
    )
    roof_col = _add_tag("v4_course_roof_4m_sample", (sx, sy + 3.85, sz + 1.8), (4.0, 0.32, 3.6), ba.CYAN, mat, "_col")
    return [wall_vis, wall_col, roof_vis, roof_col]


# ---------------------------------------------------------------------------
# AG-6 Security Prop Kit Blockouts (Calm Cyan -> Yellow -> Alarm Red)
# ---------------------------------------------------------------------------

def build_v4_security_kit(mat, origin):
    ox, oy, oz = origin
    nodes = []

    # 1. Laser gate frame + beams
    lg_parts = [
        ba.part_box("lg_post_l", (-1.5, 1.4, 0), (0.28, 2.8, 0.32), ba.SLATE_DARK, mat, bevel=0.015),
        ba.part_box("lg_post_r", (1.5, 1.4, 0), (0.28, 2.8, 0.32), ba.SLATE_DARK, mat, bevel=0.015),
        ba.part_box("lg_lintel", (0, 2.75, 0), (3.4, 0.28, 0.38), ba.SLATE_MID, mat, bevel=0.015),
        ba.part_box("lg_lamp", (0, 2.98, -0.14), (0.55, 0.16, 0.16), ba.NEON_RED, mat),
        ba.part_box("lg_beam_1", (0, 0.85, 0), (2.78, 0.08, 0.08), ba.NEON_RED, mat),
        ba.part_box("lg_beam_2", (0, 1.55, 0), (2.78, 0.08, 0.08), ba.NEON_RED, mat),
        ba.part_box("lg_beam_3", (0, 2.25, 0), (2.78, 0.08, 0.08), ba.NEON_RED, mat),
    ]
    nodes.append(ba.mesh_node("v4_sec_laser_gate_sample", (ox - 6.0, oy, oz), lg_parts, {"v4Kit": "laser_gate"}))
    nodes.append(_add_tag("v4_sec_laser_gate_sample", (ox - 6.0, oy + 1.4, oz), (2.8, 2.4, 0.35), ba.RED, mat, "_trg"))

    # 2. Wall camera + cone mount
    cam_parts = [
        ba.part_box("cam_plate", (0, 2.2, 0.32), (0.48, 0.54, 0.10), ba.SLATE_DARK, mat),
        ba.part_box("cam_arm", (0, 2.2, 0.10), (0.14, 0.14, 0.42), ba.SLATE_LIGHT, mat),
        ba.part_box("cam_body", (0, 2.15, -0.18), (0.34, 0.26, 0.56), ba.WHITE7, mat, bevel=0.02, pitch=0.35),
        ba.part_cyl("cam_lens", (0, 2.02, -0.45), 0.11, 0.12, ba.INK, mat, segments=10, axis="z"),
        ba.part_cyl("cam_fov", (0, 1.10, -1.35), 0.95, 2.1, ba.CYAN, mat, segments=10, axis="z", radius_top=0.14),
    ]
    nodes.append(ba.mesh_node("v4_sec_wall_cam_sample", (ox - 2.4, oy, oz), cam_parts, {"v4Kit": "wall_cam"}))
    nodes.append(_add_tag("v4_sec_wall_cam_sample", (ox - 2.4, oy + 1.1, oz - 1.3), (1.9, 1.9, 2.2), ba.CYAN, mat, "_trg"))

    # 3. Pressure plates (UP & DOWN states)
    for tag, dy, sw, dx in (("up", 0.14, ba.YELLOW, -0.1), ("down", 0.05, ba.NEON_RED, 1.8)):
        pp = [
            ba.part_box("pp_rim", (0, 0.03, 0), (1.36, 0.06, 1.36), ba.SLATE_DARK, mat),
            ba.part_box("pp_pad", (0, dy, 0), (1.06, 0.10, 1.06), sw, mat, bevel=0.01),
        ]
        nodes.append(ba.mesh_node(f"v4_sec_plate_{tag}_sample", (ox + dx, oy, oz), pp, {"v4Kit": f"plate_{tag}"}))
        nodes.append(_add_tag(f"v4_sec_plate_{tag}_sample", (ox + dx, oy + 0.15, oz), (1.1, 0.3, 1.1), sw, mat, "_trg"))

    # 4. Relic cage (bars + lock ring + 4-segment crack progress ring)
    cage_parts = [
        ba.part_box("cg_plinth", (0, 0.12, 0), (1.65, 0.24, 1.65), ba.SLATE_DARK, mat, bevel=0.02),
        ba.part_box("cg_cap", (0, 1.82, 0), (1.65, 0.20, 1.65), ba.SLATE_DARK, mat, bevel=0.02),
        *ba.part_ring("cg_lock_ring", (0, 1.02, 0), 0.72, 0.10, 0.10, ba.GOLD, mat, segments=12),
    ]
    for cx in (-0.70, -0.24, 0.24, 0.70):
        cage_parts.append(ba.part_cyl(f"cg_bar_f_{cx:.2f}", (cx, 0.98, -0.70), 0.045, 1.50, ba.SILVER, mat, segments=6, axis="y"))
        cage_parts.append(ba.part_cyl(f"cg_bar_b_{cx:.2f}", (cx, 0.98, 0.70), 0.045, 1.50, ba.SILVER, mat, segments=6, axis="y"))
    # 4-segment crack progress ring at base
    for seg in range(4):
        sw = ba.GREEN2 if seg < 2 else ba.SLATE_MID
        cage_parts.extend(ba.part_ring(f"cg_prog_{seg}", (0, 0.04, 0), 1.05, 0.16, 0.06, sw, mat, segments=4, arc=math.tau / 4 - 0.15, start=seg * math.tau / 4 + 0.075))
    nodes.append(ba.mesh_node("v4_sec_cage_sample", (ox + 4.4, oy, oz), cage_parts, {"v4Kit": "relic_cage"}))
    nodes.append(_add_tag("v4_sec_cage_sample", (ox + 4.4, oy + 0.95, oz), (1.65, 1.9, 1.65), ba.GOLD, mat, "_col"))
    nodes.append(_add_tag("v4_sec_cage_sample", (ox + 4.4, oy + 0.95, oz), (2.4, 2.0, 2.4), ba.CYAN, mat, "_trg"))

    # 5. Alert lamps (calm Cyan / suspicious Yellow / alarm Red)
    for idx, (state, sw) in enumerate((("calm", ba.CYAN), ("suspicious", ba.YELLOW), ("alarm", ba.NEON_RED))):
        al = [
            ba.part_box("al_mount", (0, 0.10, 0), (0.42, 0.20, 0.42), ba.INK, mat),
            ba.part_cyl("al_bulb", (0, 0.34, 0), 0.18, 0.28, sw, mat, segments=10, axis="y"),
        ]
        nodes.append(ba.mesh_node(f"v4_sec_alarm_{state}_sample", (ox - 6.0 + idx * 1.1, oy, oz + 3.2), al, {"v4AlertState": state}))

    # 6. Lockdown shutter + Escape vent + Spotlight tower
    sh = [
        ba.part_box("sh_frame_l", (-1.7, 1.5, 0), (0.28, 3.0, 0.42), ba.SLATE_DARK, mat),
        ba.part_box("sh_frame_r", (1.7, 1.5, 0), (0.28, 3.0, 0.42), ba.SLATE_DARK, mat),
        ba.part_box("sh_door", (0, 1.6, 0), (3.15, 2.8, 0.22), ba.SLATE_MID, mat),
        ba.part_box("sh_warn", (0, 0.38, 0.14), (3.0, 0.34, 0.05), ba.ORANGE, mat),
        ba.part_box("sh_chevron", (0, 2.55, 0.14), (3.0, 0.28, 0.05), ba.NEON_RED, mat),
    ]
    nodes.append(ba.mesh_node("v4_sec_shutter_sample", (ox - 1.2, oy, oz + 3.6), sh, {"v4Kit": "lockdown_shutter"}))
    nodes.append(_add_tag("v4_sec_shutter_sample", (ox - 1.2, oy + 1.5, oz + 3.6), (3.2, 3.0, 0.35), ba.RED, mat, "_col"))

    vent = [
        ba.part_box("vt_rim", (0, 0.6, 0), (1.3, 1.1, 0.24), ba.CYAN, mat),
        ba.part_box("vt_hole", (0, 0.6, 0.02), (1.06, 0.86, 0.22), ba.INK, mat),
    ]
    for s in range(3):
        vent.append(ba.part_box(f"vt_slat_{s}", (0, 0.38 + s * 0.22, -0.09), (1.02, 0.07, 0.08), ba.SLATE_LIGHT, mat, pitch=0.45))
    nodes.append(ba.mesh_node("v4_sec_vent_sample", (ox + 2.2, oy, oz + 3.6), vent, {"v4Kit": "escape_vent"}))
    nodes.append(_add_tag("v4_sec_vent_sample", (ox + 2.2, oy + 0.6, oz + 3.6), (1.4, 1.2, 0.8), ba.CYAN, mat, "_trg"))

    spt = [
        ba.part_box("sp_base", (0, 0.14, 0), (1.1, 0.28, 1.1), ba.SLATE_DARK, mat),
        ba.part_cyl("sp_mast", (0, 2.1, 0), 0.14, 3.8, ba.SLATE_LIGHT, mat, segments=8, axis="y"),
        ba.part_box("sp_head", (0, 4.05, -0.18), (0.62, 0.44, 0.72), ba.GOLD2, mat, pitch=0.4),
        ba.part_cyl("sp_lens", (0, 3.86, -0.52), 0.22, 0.10, ba.YELLOW, mat, segments=10, axis="z"),
    ]
    nodes.append(ba.mesh_node("v4_sec_spotlight_sample", (ox + 5.2, oy, oz + 3.6), spt, {"v4Kit": "spotlight_tower"}))
    nodes.append(_add_tag("v4_sec_spotlight_sample", (ox + 5.2, oy + 0.1, oz + 1.8), (2.8, 0.3, 2.8), ba.YELLOW, mat, "_trg"))
    return nodes


# ---------------------------------------------------------------------------
# AG-3 Vault-House 4m Modular Grid & 5 Material Tiers Blockout
# ---------------------------------------------------------------------------

def build_v4_house_tier_samples(mat, origin):
    """5 House Material Tiers (wood->brick->marble->gold->neon) + room props on 4m grid."""
    tiers = [
        ("t1_wood", ba.WOOD_DARK, ba.BROWN, ba.CREAM, ba.BROWN),
        ("t2_brick", ba.CORAL, ba.ORANGE, ba.WHITE7, ba.SLATE_DARK),
        ("t3_marble", ba.WHITE, ba.CREAM, ba.GOLD2, ba.SLATE_MID),
        ("t4_gold", ba.GOLD, ba.GOLD2, ba.WHITE, ba.Z3_WALL),
        ("t5_neon", ba.Z3_WALL, ba.MAGENTA, ba.CYAN, ba.INK),
    ]
    ox, oy, oz = origin
    nodes = []
    for i, (tag, wall_sw, trim_sw, win_sw, base_sw) in enumerate(tiers):
        px = ox + (i - 2) * 4.6
        parts = [
            ba.part_box("hs_slab", (0, 0.14, 0), (4.0, 0.28, 4.0), base_sw, mat),
            ba.part_box("hs_wall_back", (0, 1.84, 1.82), (4.0, 3.12, 0.32), wall_sw, mat),
            ba.part_box("hs_pillar_l", (-1.82, 1.84, -1.82), (0.36, 3.12, 0.36), trim_sw, mat),
            ba.part_box("hs_pillar_r", (1.82, 1.84, -1.82), (0.36, 3.12, 0.36), trim_sw, mat),
            ba.part_box("hs_window", (0, 1.95, 1.62), (1.6, 1.1, 0.08), win_sw, mat),
            ba.part_box("hs_roof", (0, 3.54, 0), (4.16, 0.28, 4.16), trim_sw, mat),
        ]
        # Distinct room prop silhouette per bay showcase
        if i == 0:
            parts.append(ba.part_cyl("prop_pedestal", (0, 0.72, 0), 0.55, 0.9, ba.CREAM, mat, segments=8, axis="y"))
        elif i == 1:
            parts.append(ba.part_box("prop_case_base", (0, 0.55, 0), (1.1, 0.54, 0.75), trim_sw, mat))
            parts.append(ba.part_box("prop_case_top", (0, 1.05, 0), (0.95, 0.45, 0.60), ba.ICE_BLUE, mat))
        elif i == 2:
            parts.append(ba.part_box("prop_sec_desk", (0, 0.65, 0), (1.4, 0.74, 0.75), ba.SLATE_DARK, mat))
            parts.append(ba.part_box("prop_sec_screen", (0, 1.25, 0.18), (1.0, 0.48, 0.12), ba.CYAN, mat))
        elif i == 3:
            parts.append(ba.part_box("prop_trophy_plinth", (0, 0.55, 0), (1.2, 0.54, 1.2), ba.GOLD2, mat))
            parts.append(ba.part_diamond("prop_trophy_cup", (0, 1.25, 0), 0.38, 0.62, ba.GOLD, mat))
        else:
            parts.extend(ba.part_ring("prop_shield_dome", (0, 0.42, 0), 1.3, 0.14, 0.14, ba.CYAN, mat, segments=12))
            parts.append(ba.part_box("prop_doghouse", (0, 0.62, 0), (0.95, 0.68, 1.05), trim_sw, mat))
        nodes.append(ba.mesh_node(f"v4_base_{tag}_sample", (px, oy, oz), parts, {"v4Tier": i + 1}))
    return nodes


def _setup_lighting():
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("SheetWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.76, 0.88, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    sun_data = bpy.data.lights.new("SheetSun", type="SUN")
    sun_data.energy = 2.4
    sun_obj = bpy.data.objects.new("SheetSun", sun_data)
    bpy.context.scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(48), math.radians(-18), math.radians(32))


def _render_sheet(cam_pos, look_at, out_name, ortho_scale=16.0):
    """Render clean bright cartoon P0 sketch sheet PNG via Cycles CPU (works headless)."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = False

    cam_data = bpy.data.cameras.new("SheetCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_obj = bpy.data.objects.new("SheetCam", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.location = ba.to_blender_pos(cam_pos)

    direction = (
        ba.to_blender_pos(look_at)[0] - cam_obj.location.x,
        ba.to_blender_pos(look_at)[1] - cam_obj.location.y,
        ba.to_blender_pos(look_at)[2] - cam_obj.location.z,
    )
    from mathutils import Vector
    rot_quat = Vector(direction).to_track_quat("-Z", "Y")
    cam_obj.rotation_euler = rot_quat.to_euler()
    scene.camera = cam_obj

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    out_path = SCRATCHPAD_DIR / out_name
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.cameras.remove(cam_data, do_unlink=True)
    return out_path


def run_p0():
    SCRATCHPAD_DIR.mkdir(parents=True, exist_ok=True)
    ba.MIN_BEVEL = 0.0
    ba.clear_scene()
    mat = ba.get_or_create_palette_material()

    # Build 3 clearly separated bays in world space so each orthographic sheet frames one kit cleanly
    parkour_nodes = []
    parkour_nodes.extend(build_v4_vault_shell_samples(mat, (-5.5, 0, -6.2)))
    parkour_nodes.extend(build_v4_parkour_platform("v4_course_plat_2x2", (-0.5, 0, -4.2), 2.0, 2.0, mat))
    parkour_nodes.extend(build_v4_parkour_platform("v4_course_plat_15", (2.4, 0.3, -4.2), 1.5, 1.5, mat))
    parkour_nodes.extend(build_v4_parkour_platform("v4_course_plat_1x1", (4.8, 0.6, -4.2), 1.0, 1.0, mat))
    parkour_nodes.extend(build_v4_balance_beam("v4_course_beam_05", (2.4, 0.6, 0.2), 0.5, 3.2, mat))
    parkour_nodes.extend(build_v4_balance_beam("v4_course_beam_07", (4.4, 0.6, 0.2), 0.7, 3.2, mat))
    parkour_nodes.extend(build_v4_mantle_ledge("v4_course_mantle", (-5.5, 0, 0.2), mat))
    parkour_nodes.extend(build_v4_crumble_tile("v4_course_crumble", (-2.2, 0.4, 0.2), mat))
    parkour_nodes.extend(build_v4_bounce_and_rail(mat, (1.8, 0, 4.2)))
    parkour_nodes.extend(build_v4_checkpoint_and_void(mat, (-5.8, 0, 4.2)))

    security_nodes = build_v4_security_kit(mat, (40.0, 0, 0))
    house_nodes = build_v4_house_tier_samples(mat, (-40.0, 0, 0))

    # Export combined Draco GLB preview in scratchpad/
    out_glb = SCRATCHPAD_DIR / "v4_kit_blockouts.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

    bpy.context.view_layer.update()
    total_tris = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            total_tris += len(o.data.loop_triangles)
    print(f"[v4_p0] kit_nodes={len(bpy.data.objects)} total_tris={total_tris} glb_bytes={out_glb.stat().st_size}")

    # Render style sheets cleanly (after GLB export so lights are excluded from GLB)
    _setup_lighting()
    p1 = _render_sheet((8.8, 11.2, 12.2), (-0.4, 1.2, -0.8), "v4_parkour_sheet.png", ortho_scale=19.5)
    p2 = _render_sheet((49.0, 10.0, 12.5), (40.0, 1.4, 1.5), "v4_security_sheet.png", ortho_scale=17.0)
    p3 = _render_sheet((-31.5, 9.2, -14.0), (-40.0, 1.7, 0.0), "v4_house_tiers_sheet.png", ortho_scale=23.0)
    print(f"[v4_p0] sheets rendered: {p1.name}, {p2.name}, {p3.name}")


if __name__ == "__main__":
    run_p0()
