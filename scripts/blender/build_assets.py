"""Blender 5.3 generator for Steal & Dash's Draco-exported .glb assets.

The pipeline keeps a strict contract with src/world/LevelLoader.ts:
  * every gameplay node is a single mesh (or empty) with the exact node name
  * all meshes share the palette material and carry swatch UVs
  * characters/relics are centred on their animation pivots
"""
import json
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix

ROOT_DIR = Path(r"/Users/harshitbisht/Desktop/Steal & Dash")
PALETTE_PATH = ROOT_DIR / "public/assets/textures/palette.png"
MODELS_DIR = ROOT_DIR / "public/assets/models"
MAT = None
# Bevels smaller than this are dropped (a 1-segment bevel turns a 12-tri box into
# 44 tris). arena_main raises it: 2-2.5cm bevels on walls are invisible at camera
# distance but cost ~5k triangles across the arena. Characters/relics keep theirs.
# V2 Phase 2 Zone Palette Swatches (exact coords mirrored in generate_palette.py & tokens.css)
HUB_FLOOR = (5, 2)    # #f4efe6
HUB_WALL = (7, 2)     # #e8d8b8
HUB_ACCENT = (7, 1)   # #5bd16a
Z1_FLOOR = (2, 7)     # #dff1ff
Z1_WALL = (3, 7)      # #9fd2ff
Z1_ACCENT = (2, 3)    # #2fd6ff
Z2_FLOOR = (4, 7)     # #fbe6f0
Z2_WALL = (5, 7)      # #b9a2ff
Z2_ACCENT = (5, 6)    # #ff3d9a
Z3_FLOOR = (7, 4)     # #f6e7c1
Z3_WALL = (6, 6)      # #2b3a67
Z3_ACCENT = (5, 0)    # #ffc531

MIN_BEVEL = 0.0
DECAL_LIFT = 0.02
CHECK_COPLANAR = False

# Palette atlas swatches, addressed as (column, row) from the top of palette.png.
TEAL = (0, 0)
SLATE = (1, 0)
WHITE = (2, 0)
SKY = (3, 0)
BLUE = (4, 0)
GOLD = (5, 0)
BROWN = (6, 0)
WINE = (7, 0)

RED = (0, 1)
NEON_RED = (1, 1)
SILVER = (2, 1)
ORANGE = (3, 1)
YELLOW = (4, 1)
CYAN = (5, 1)
LIME = (6, 1)
GREEN = (7, 1)

GREEN2 = (0, 2)
LIGHT = (1, 2)
GOLD2 = (2, 2)
PALE_GOLD = (3, 2)
MAGENTA = (4, 2)
SLATE2 = (5, 2)
YELLOW2 = (6, 2)
CORAL = (7, 2)

GOLDX = (0, 3)
JADE = (1, 3)
SAPPHIRE = (2, 3)
AMETHYST = (3, 3)
RUBY = (4, 3)
AQUA = (5, 3)
ICE = (6, 3)
PINK = (7, 3)

PLAYER_BLUE = (0, 4)
NAVY = (1, 4)
SKIN = (2, 4)
INK = (3, 4)
PURPLE = (4, 4)
CRIMSON = (5, 4)
AMBER = (6, 4)
ORANGE4 = (7, 4)

BOT_TEAL = (0, 5)
BOT_PURPLE = (1, 5)
BOT_LIME = (2, 5)
BOT_ORANGE = (3, 5)
BOT_CYAN = (4, 5)
BOT_RED = (5, 5)
BOT_MAGENTA = (6, 5)
BOT_YELLOW = (7, 5)

SLATE_DARK = (0, 6)
SLATE_MID = (1, 6)
SLATE_LIGHT = (2, 6)
BLUE6 = (3, 6)
RUST = (4, 6)
ROSE = (5, 6)
INDIGO = (6, 6)
FOREST = (7, 6)

WHITE7 = (0, 7)
CREAM = (1, 7)
ICE_BLUE = (2, 7)
LAVENDER = (3, 7)
PINK_WHITE = (4, 7)
MINT = (5, 7)
GOLD_WHITE = (6, 7)
VOID = (7, 7)


def to_blender_pos(pos):
    tx, ty, tz = pos
    return (tx, -tz, ty)


def to_blender_size(size):
    sx, sy, sz = size
    return (sx, sz, sy)


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh, do_unlink=True)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col, do_unlink=True)


def get_or_create_palette_material():
    name = "PaletteMat"
    if name in bpy.data.materials:
        return bpy.data.materials[name]

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex = nt.nodes.new("ShaderNodeTexImage")

    img = bpy.data.images.load(str(PALETTE_PATH), check_existing=True)
    tex.image = img
    tex.interpolation = "Closest"

    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = 0.78
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.2

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def set_swatch_uv(mesh, col, row):
    uv_layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    u = (col + 0.5) / 8.0
    v = 1.0 - (row + 0.5) / 8.0
    for loop in uv_layer.data:
        loop.uv = (u, v)


def set_extras(obj, extras):
    if not extras:
        return
    for key, value in extras.items():
        obj[key] = value


def _finish_part(bm, name, swatch, mat, bevel=0.0, bevel_segments=1):
    if bevel > 0 and bevel < MIN_BEVEL:
        bevel = 0.0
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges) + list(bm.verts),
            offset=bevel,
            offset_type='OFFSET',
            segments=bevel_segments,
            profile=0.72,
            affect='EDGES',
            clamp_overlap=True,
        )
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()
    set_swatch_uv(mesh, swatch[0], swatch[1])
    if mat:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def part_box(name, pos, size, swatch, mat, bevel=0.0, yaw=0.0, pitch=0.0, roll=0.0):
    """Axis-aligned/rotated box; pos is local to the compound pivot (Three coords)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = to_blender_size(size)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if pitch:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-pitch, 3, 'X'))
    if roll:
        # Rotation in the Three X-Y plane (Blender's Y axis).
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-roll, 3, 'Y'))
    if yaw:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(yaw, 3, 'Z'))
    bm.transform(Matrix.Translation(to_blender_pos(pos)))
    return _finish_part(bm, name, swatch, mat, bevel)


def part_cyl(name, pos, radius, height, swatch, mat, segments=12, axis="y", bevel=0.0, yaw=0.0, radius_top=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius if radius_top is None else radius_top,
        depth=height,
    )
    if axis == "x":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    elif axis == "z":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    if yaw:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(yaw, 3, 'Z'))
    bm.transform(Matrix.Translation(to_blender_pos(pos)))
    return _finish_part(bm, name, swatch, mat, bevel)


def part_sphere(name, pos, radius, swatch, mat, subdivisions=1, scale=(1, 1, 1), yaw=0.0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    sx, sy, sz = to_blender_size(scale)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if yaw:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(yaw, 3, 'Z'))
    bm.transform(Matrix.Translation(to_blender_pos(pos)))
    return _finish_part(bm, name, swatch, mat)


def part_diamond(name, pos, radius, height, swatch, mat, yaw=0.0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=0, radius=radius)
    for v in bm.verts:
        v.co.z *= height / max(radius, 0.01)
    if yaw:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(yaw, 3, 'Z'))
    bm.transform(Matrix.Translation(to_blender_pos(pos)))
    return _finish_part(bm, name, swatch, mat)


def part_ring(name, center, radius, thickness, height, swatch, mat, segments=12, bevel=0.0, arc=math.tau, start=0.0):
    """A low-poly flat ring made from tangent blocks; centred at center (x, y, z)."""
    objs = []
    count = max(4, segments)
    step = arc / count
    for i in range(count):
        angle = start + (i + 0.5) * step
        x = center[0] + math.cos(angle) * radius
        z = center[2] + math.sin(angle) * radius
        length = 2.0 * radius * math.sin(step * 0.5) * 1.12
        objs.append(
            part_box(
                f"{name}_{i}",
                (x, center[1], z),
                (thickness, height, length),
                swatch,
                mat,
                bevel=bevel,
                yaw=-angle,
            )
        )
    return objs


def _world_bounds_three(obj):
    xs, ys, zs = [], [], []
    mw = obj.matrix_world
    for v in obj.data.vertices:
        w = mw @ v.co
        xs.append(w.x)
        ys.append(w.z)
        zs.append(-w.y)
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def assert_no_coplanar(objs, label="", tol_y=0.005, tol_xz=0.002):
    """Fail export if any two mesh objects share top faces within 5mm and overlap in XZ."""
    records = []
    for o in objs:
        if o is None or o.type != "MESH" or not o.data.vertices:
            continue
        b = _world_bounds_three(o)
        records.append((o.name, b))

    for i in range(len(records)):
        name_a, a = records[i]
        for j in range(i + 1, len(records)):
            name_b, b = records[j]
            ox = min(a[1], b[1]) - max(a[0], b[0])
            oz = min(a[5], b[5]) - max(a[4], b[4])
            if ox > tol_xz and oz > tol_xz and abs(a[3] - b[3]) < tol_y:
                raise RuntimeError(
                    f"Coplanar top faces ({label}): '{name_a}' (top={a[3]:.4f}) and "
                    f"'{name_b}' (top={b[3]:.4f}) overlap XZ by ({ox:.3f}m, {oz:.3f}m)"
                )


def compound(name, pivot, parts, extras=None):
    if not parts:
        raise ValueError(f"no parts for {name}")
    parts = [p for p in parts if p is not None and p.type == "MESH" and len(p.data.vertices) > 0]
    if not parts:
        raise ValueError(f"all parts empty for {name}")
    if CHECK_COPLANAR and len(parts) > 1:
        assert_no_coplanar(parts, label=name)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name + "_mesh"
    obj.location = to_blender_pos(pivot)
    set_extras(obj, extras)
    return obj


def add_empty(name, pos_three, extras=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.6
    obj.location = to_blender_pos(pos_three)
    bpy.context.scene.collection.objects.link(obj)
    set_extras(obj, extras)
    return obj


def export_glb(filename):
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    out = MODELS_DIR / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out),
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
    return out.stat().st_size


# ---------------------------------------------------------------------------
# Reusable architectural language
# ---------------------------------------------------------------------------


def part_prism(
    name,
    pos,
    size,
    swatch,
    mat,
    top_scale=(1.0, 1.0),
    bevel=0.0,
    yaw=0.0,
):
    """Frustum/wedge - useful for roofs, ramps, podiums and tapered armour."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = to_blender_size(size)
    tx, tz = top_scale
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
        if v.co.z > 0:
            v.co.x *= tx
            v.co.y *= tz
    if yaw:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(yaw, 3, 'Z'))
    bm.transform(Matrix.Translation(to_blender_pos(pos)))
    safe = max(0.0, min(bevel, min(sx, sy, sz) * 0.18))
    return _finish_part(bm, name, swatch, mat, safe)


def part_annulus(
    name,
    center,
    inner,
    outer,
    thickness,
    swatch,
    mat,
    segments=20,
    arc=math.tau,
    start=0.0,
    plane="xz",
    scale=(1.0, 1.0),
):
    """Closed low-poly ring/arc with real walls and caps (no floating boxes)."""
    bm = bmesh.new()
    n = max(4, segments)
    full = abs(arc - math.tau) < 1e-6
    count = n if full else n + 1
    cx, cy, cz = center
    t = thickness * 0.5
    scale_x, scale_y = scale

    def point(radius, angle, offset):
        if plane == "xz":
            return (cx + math.cos(angle) * radius * scale_x, cy + offset, cz + math.sin(angle) * radius * scale_y)
        if plane == "xy":
            return (cx + math.cos(angle) * radius * scale_x, cy + math.sin(angle) * radius * scale_y, cz + offset)
        return (cx + offset, cy + math.sin(angle) * radius * scale_x, cz + math.cos(angle) * radius * scale_y)

    ot, ob, it, ib = [], [], [], []
    for i in range(count):
        angle = start + arc * (i / n if full else i / n)
        for radius, top_list, bot_list in ((outer, ot, ob), (inner, it, ib)):
            top_list.append(bm.verts.new(to_blender_pos(point(radius, angle, t))))
            bot_list.append(bm.verts.new(to_blender_pos(point(radius, angle, -t))))

    span = count if full else count - 1
    for i in range(span):
        j = (i + 1) % count
        bm.faces.new((ot[i], ot[j], it[j], it[i]))
        bm.faces.new((ob[j], ob[i], ib[i], ib[j]))
        bm.faces.new((ot[i], ob[i], ob[j], ot[j]))
        bm.faces.new((it[j], ib[j], ib[i], it[i]))
    if not full:
        bm.faces.new((ot[0], it[0], ib[0], ob[0]))
        bm.faces.new((it[-1], ot[-1], ob[-1], ib[-1]))

    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finish_part(bm, name, swatch, mat)


def mesh_node(name, pos, parts, extras=None):
    """Join local pieces into one gameplay node and place its origin at pos."""
    return compound(name, pos, parts, extras)


def deco_node(name, pos, parts):
    return compound(name, pos, parts)


def box_piece(name, pos, size, swatch, mat, bevel=0.03, yaw=0.0, pitch=0.0):
    return part_box(name, pos, size, swatch, mat, bevel=bevel, yaw=yaw, pitch=pitch)


def detailed_floor(name, pos, size, extras=None):
    """Structural floor whose exact bounding box stays the collision surface."""
    return mesh_node(
        name,
        pos,
        [part_box(name + "_slab", (0, 0, 0), size, SLATE_DARK, MAT, bevel=0.0)],
        extras,
    )


def floor_grid(prefix, top_y, x0, x1, z0, z1, spacing=4.0, swatch=SLATE_LIGHT, thickness=0.05):
    """Panel seams laid cleanly DECAL_LIFT above a floor as one non-collider deco node."""
    parts = []
    y_vx = top_y + DECAL_LIFT + 0.006
    y_hz = top_y + DECAL_LIFT + 0.020
    cx = (x0 + x1) * 0.5
    cz = (z0 + z1) * 0.5
    length_x = max(0.2, x1 - x0 - 0.5)
    length_z = max(0.2, z1 - z0 - 0.5)

    x = x0 + spacing
    idx = 0
    while x < x1 - 0.4:
        parts.append(
            part_box(
                f"{prefix}_vx_{idx}",
                (x - cx, y_vx, 0.0),
                (thickness, 0.012, length_z),
                swatch,
                MAT,
                bevel=0.0,
            )
        )
        x += spacing
        idx += 1

    z = z0 + spacing
    idx = 0
    while z < z1 - 0.4:
        parts.append(
            part_box(
                f"{prefix}_hz_{idx}",
                (0.0, y_hz, z - cz),
                (length_x, 0.012, thickness),
                swatch,
                MAT,
                bevel=0.0,
            )
        )
        z += spacing
        idx += 1

    if parts:
        deco_node(prefix, (cx, 0, cz), parts)


def wall_dress(name, pos, size, normal, accent=TEAL, panels=5):
    """Paneling, rails and buttresses attached to a structural wall as deco."""
    sx, sy, sz = size
    nx, nz = normal
    off = 0.03
    if nx:
        face = nx * (sx * 0.5 + off)
        long = sz
        parts = [
            part_box(name + "_rail_lo", (face, -sy * 0.5 + 0.32, 0), (0.14, 0.16, long - 0.5), SLATE_LIGHT, MAT, bevel=0.02),
            part_box(name + "_rail_hi", (face, sy * 0.5 - 0.24, 0), (0.16, 0.14, long - 0.4), GOLD2, MAT, bevel=0.02),
            part_box(name + "_strip", (face + nx * 0.02, sy * 0.5 - 0.55, 0), (0.06, 0.07, long - 1.0), accent, MAT, bevel=0.0),
        ]
        n = max(2, panels)
        for i in range(n):
            t = (i + 0.5) / n
            cz = (t - 0.5) * (long - 1.3)
            parts.append(
                part_box(
                    f"{name}_panel_{i}",
                    (face, 0.05, cz),
                    (0.10, sy * 0.52, (long - 1.3) / n * 0.74),
                    SLATE_MID if i % 2 == 0 else SLATE,
                    MAT,
                    bevel=0.035,
                )
            )
        for i in range(n + 1):
            t = i / n
            cz = (t - 0.5) * (long - 0.6)
            parts.append(
                part_box(
                    f"{name}_rib_{i}",
                    (face + nx * 0.02, -0.2, cz),
                    (0.22, sy - 0.55, 0.22),
                    SLATE_LIGHT,
                    MAT,
                    bevel=0.035,
                )
            )
    else:
        face = nz * (sz * 0.5 + off)
        long = sx
        parts = [
            part_box(name + "_rail_lo", (0, -sy * 0.5 + 0.32, face), (long - 0.5, 0.16, 0.14), SLATE_LIGHT, MAT, bevel=0.02),
            part_box(name + "_rail_hi", (0, sy * 0.5 - 0.24, face), (long - 0.4, 0.14, 0.16), GOLD2, MAT, bevel=0.02),
            part_box(name + "_strip", (0, sy * 0.5 - 0.55, face + nz * 0.02), (long - 1.0, 0.07, 0.06), accent, MAT, bevel=0.0),
        ]
        n = max(2, panels)
        for i in range(n):
            t = (i + 0.5) / n
            cx = (t - 0.5) * (long - 1.3)
            parts.append(
                part_box(
                    f"{name}_panel_{i}",
                    (cx, 0.05, face),
                    ((long - 1.3) / n * 0.74, sy * 0.52, 0.10),
                    SLATE_MID if i % 2 == 0 else SLATE,
                    MAT,
                    bevel=0.035,
                )
            )
        for i in range(n + 1):
            t = i / n
            cx = (t - 0.5) * (long - 0.6)
            parts.append(
                part_box(
                    f"{name}_rib_{i}",
                    (cx, -0.2, face + nz * 0.02),
                    (0.22, sy - 0.55, 0.22),
                    SLATE_LIGHT,
                    MAT,
                    bevel=0.035,
                )
            )
    deco_node(name, pos, parts)


def add_waypoint(name, pos, extras=None):
    return add_empty(name, pos, extras)


def hazard_beam(name, base, size, axis_swatch=NEON_RED):
    """Laser core with end caps, kept inside the legacy collision box."""
    sx, sy, sz = size
    long = max(sx, sz)
    horizontal = sx >= sz
    parts = []
    if horizontal:
        parts.append(part_box(name + "_core", (0, 0, 0), (sx, sy * 0.55, sz * 0.55), axis_swatch, MAT, bevel=min(0.08, sy * 0.2)))
        for sign in (-1, 1):
            parts.append(part_cyl(name + f"_cap_{sign}", (sign * (sx * 0.5 - 0.09), 0, 0), sy * 0.5, 0.14, axis_swatch, MAT, segments=8, axis="x"))
            parts.append(part_box(name + f"_fan_{sign}", (sign * sx * 0.32, 0, 0), (0.1, sy * 0.95, sz * 0.95), axis_swatch, MAT, bevel=0.0))
    else:
        parts.append(part_box(name + "_core", (0, 0, 0), (sx * 0.55, sy * 0.55, sz), axis_swatch, MAT, bevel=min(0.08, sx * 0.2)))
        for sign in (-1, 1):
            parts.append(part_cyl(name + f"_cap_{sign}", (0, 0, sign * (sz * 0.5 - 0.07)), sx * 0.5, 0.14, axis_swatch, MAT, segments=8, axis="z"))
            parts.append(part_box(name + f"_fan_{sign}", (0, 0, sign * sz * 0.32), (sx * 0.95, sy * 0.95, 0.1), axis_swatch, MAT, bevel=0.0))
    return mesh_node(name, base, parts)


def part_gear(name, pos, radius, thickness, swatch, mat, teeth=12, tooth_depth=0.78):
    """Extruded gear disc lying in the Three XY plane (normal +Z).

    Built directly in Blender's XZ plane so the legacy 1.8 x 1.8 x 0.3 saw
    bounding box is preserved exactly.
    """
    bm = bmesh.new()
    seg = max(12, teeth * 4)
    half = thickness * 0.5
    front, back = [], []
    for i in range(seg):
        angle = math.tau * i / seg
        # Keep full-radius vertices on the four cardinal axes so the blade
        # fills its 1.8 x 1.8 contract box exactly on X and Y.
        cardinal = (i % (seg // 4)) == 0
        r = radius if cardinal or (i % 4) in (0, 1) else radius * tooth_depth
        x = math.cos(angle) * r
        z = math.sin(angle) * r
        front.append(bm.verts.new((x, -half, z)))
        back.append(bm.verts.new((x, half, z)))
    cf = bm.verts.new((0, -half, 0))
    cb = bm.verts.new((0, half, 0))
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((front[i], front[j], cf))
        bm.faces.new((back[j], back[i], cb))
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.transform(Matrix.Translation(to_blender_pos(pos)))
    return _finish_part(bm, name, swatch, mat)


def hazard_saw(name, base, radius, thickness, axis="x"):
    """Toothy blade; local bbox matches the legacy saw so collision is unchanged."""
    parts = [
        part_gear(name + "_ring", (0, 0, 0), radius, thickness, NEON_RED, MAT, teeth=10, tooth_depth=0.8),
        part_cyl(name + "_disc", (0, 0, 0), radius * 0.72, thickness * 0.96, SILVER, MAT, segments=12, axis="z"),
        part_cyl(name + "_hub", (0, 0, 0), radius * 0.28, thickness * 0.98, GOLD2, MAT, segments=8, axis="z"),
    ]
    for i in range(3):
        a = math.tau * i / 3
        parts.append(
            part_box(
                name + f"_slot_{i}",
                (math.cos(a) * radius * 0.48, math.sin(a) * radius * 0.48, 0),
                (radius * 0.5, radius * 0.16, thickness * 0.99),
                INK,
                MAT,
                bevel=0.0,
                roll=a,
            )
        )
    if axis == "z":
        # Rotate the disc into the YZ plane so the local bbox is thin on X,
        # matching the legacy saw descriptor while the runtime spins it on X.
        spin = Matrix.Rotation(math.pi * 0.5, 4, 'Z')
        for obj in parts:
            obj.data.transform(spin)
    return mesh_node(name, base, parts)


def hazard_spotlight(name, base, size):
    """Projected searchlight disc whose bbox exactly matches the legacy pool."""
    sx, height, sz = size
    rx = sx * 0.5
    rz = sz * 0.5
    parts = [
        part_ellipse_disc(name + "_pool", (0, -height * 0.35, 0), rx, rz, height * 0.30, SLATE, MAT, segments=16),
        part_ellipse_disc(name + "_inner", (0, -height * 0.10, 0), rx * 0.94, rz * 0.94, height * 0.20, SLATE_DARK, MAT, segments=16),
    ]
    # Concentric warning rings and cross hair stepped > 6mm vertically per layer
    for i, (scale, cy, ch) in enumerate(((0.94, height * 0.07, height * 0.14), (0.46, height * 0.19, height * 0.10))):
        parts.append(
            part_annulus(
                name + f"_ring_{i}",
                (0, cy, 0),
                max(0.02, scale - 0.045),
                scale,
                ch,
                YELLOW if i == 0 else GOLD2,
                MAT,
                segments=12,
                plane="xz",
                scale=(rx, rz),
            )
        )
    for i in range(2):
        a = math.pi * 0.5 * i
        parts.append(
            part_box(
                name + f"_spoke_{i}",
                (0, height * (0.28 + i * 0.08), 0),
                (rx * 1.86, height * 0.08, rz * 0.06),
                PALE_GOLD,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    parts.append(part_cyl(name + "_lamp", (0, height * 0.45, 0), min(rx, rz) * 0.16, height * 0.10, YELLOW2, MAT, segments=8, axis="y"))
    return mesh_node(name, base, parts)


def hazard_crumble(name, base, size, swatch=LIGHT):
    sx, sy, sz = size
    top = sy * 0.5
    parts = [
        part_box(name + "_tile", (0, -0.025, 0), (sx, sy - 0.05, sz), swatch, MAT, bevel=0.03),
        part_box(name + "_top", (0, top - 0.04, 0), (sx * 0.72, 0.02, sz * 0.72), CREAM, MAT, bevel=0.0),
    ]
    # Amber warning corners sit strictly outside _top footprint
    for i, (x, z) in enumerate(
        (
            (-sx * 0.44, -sz * 0.44),
            (sx * 0.44, -sz * 0.44),
            (-sx * 0.44, sz * 0.44),
            (sx * 0.44, sz * 0.44),
        )
    ):
        parts.append(
            part_box(
                name + f"_corner_{i}",
                (x, top - 0.03, z),
                (sx * 0.08, 0.02, sz * 0.08),
                AMBER,
                MAT,
                bevel=0.0,
            )
        )
    # Raised cracks sit above _top with >= 6mm vertical stepping
    cracks = (
        (-0.22, 0.10, 0.50, 0.45),
        (0.24, -0.16, 0.40, -0.6),
        (0.02, 0.24, 0.30, 1.2),
    )
    for i, (nx, nz, length, yaw) in enumerate(cracks):
        h = 0.016
        cy = top - 0.008 - i * 0.007
        parts.append(
            part_box(
                name + f"_crack_{i}",
                (nx * sx, cy, nz * sz),
                (min(0.05, sx * 0.03), h, min(length * sz, sz * 0.48)),
                INK,
                MAT,
                bevel=0.0,
                yaw=yaw,
            )
        )
    return mesh_node(name, base, parts)


def part_ellipsoid(name, center, radii, swatch, mat, segments=12, rings=4):
    """Closed ellipsoid whose bbox is exactly +/- radii on every axis."""
    bm = bmesh.new()
    rx, ry, rz = radii
    cx, cy, cz = center
    top = bm.verts.new(to_blender_pos((cx, cy + ry, cz)))
    bot = bm.verts.new(to_blender_pos((cx, cy - ry, cz)))
    loops = []
    for ring in range(1, rings):
        theta = math.pi * ring / rings
        rr = math.sin(theta)
        y = cy + math.cos(theta) * ry
        loop = []
        for seg in range(segments):
            phi = math.tau * seg / segments
            x = cx + math.cos(phi) * rx * rr
            z = cz + math.sin(phi) * rz * rr
            loop.append(bm.verts.new(to_blender_pos((x, y, z))))
        loops.append(loop)

    for seg in range(segments):
        nxt = (seg + 1) % segments
        bm.faces.new((top, loops[0][seg], loops[0][nxt]))
        bm.faces.new((bot, loops[-1][nxt], loops[-1][seg]))
    for ring in range(len(loops) - 1):
        a, b = loops[ring], loops[ring + 1]
        for seg in range(segments):
            nxt = (seg + 1) % segments
            bm.faces.new((a[seg], b[seg], b[nxt], a[nxt]))

    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finish_part(bm, name, swatch, mat)


def part_ellipse_disc(name, center, radius_x, radius_z, height, swatch, mat, segments=32):
    """Solid elliptical plate in the Three XZ plane with a real side wall."""
    bm = bmesh.new()
    top_y = center[1] + height * 0.5
    bot_y = center[1] - height * 0.5
    top, bot = [], []
    for i in range(segments):
        a = math.tau * i / segments
        x = center[0] + math.cos(a) * radius_x
        z = center[2] + math.sin(a) * radius_z
        top.append(bm.verts.new(to_blender_pos((x, top_y, z))))
        bot.append(bm.verts.new(to_blender_pos((x, bot_y, z))))
    ct = bm.verts.new(to_blender_pos((center[0], top_y, center[2])))
    cb = bm.verts.new(to_blender_pos((center[0], bot_y, center[2])))
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((top[i], top[j], ct))
        bm.faces.new((bot[j], bot[i], cb))
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finish_part(bm, name, swatch, mat)


# ---------------------------------------------------------------------------
# Arena kit: every collider-critical node stays inside its exact contract box
# ---------------------------------------------------------------------------


def zone_of_node(name, pos=(0.0, 0.0, 0.0)):
    if "_z1_" in name or name.endswith("_z1") or "bridge_z1" in name:
        return "z1"
    if "_z2_" in name or name.endswith("_z2") or name == "col_wall_bridge_z2_floor":
        return "z2"
    if "_z3_" in name or name.endswith("_z3") or "bridge_z3" in name or "bridge_z2_to_spine" in name or "rebirth_shortcut" in name or "vault" in name:
        return "z3"
    x, _y, z = pos
    if x < -59.0 and z > 1.0:
        return "z1"
    if x < -35.0 and z <= -15.0:
        return "z2"
    if x >= -31.0 and z <= -29.0:
        return "z3"
    return "hub"


def accent_for(name):
    if "_z1_" in name or "bridge_z1" in name:
        return Z1_ACCENT
    if "_z2_" in name or "bridge_z2" in name or name.startswith("plat_move_z2"):
        return Z2_ACCENT
    if "_z3_" in name or "bridge_z3" in name or "bridge_z2_to_spine" in name or "rebirth_shortcut" in name:
        return Z3_ACCENT
    return HUB_ACCENT


def zone_floor_swatch(name):
    if "_z1_" in name or "bridge_z1" in name:
        return Z1_FLOOR
    if "_z2_" in name or "bridge_z2" in name or name.startswith("plat_move_z2"):
        return Z2_FLOOR
    if "_z3_" in name or "bridge_z3" in name or "bridge_z2_to_spine" in name:
        return Z3_FLOOR
    return HUB_FLOOR


def zone_wall_swatch(name):
    if "_z1_" in name or "bridge_z1" in name:
        return Z1_WALL
    if "_z2_" in name or "bridge_z2" in name or name.startswith("plat_move_z2"):
        return Z2_WALL
    if "_z3_" in name or "bridge_z3" in name or "bridge_z2_to_spine" in name:
        return Z3_WALL
    return HUB_WALL


def build_floor(name, pos, size):
    """Structural slab: exact bbox, zone-coded bright toy floor with recessed grout tiles."""
    sx, sy, sz = size
    accent = accent_for(name)
    top_swatch = zone_floor_swatch(name)
    deck_swatch = HUB_WALL if "_hub_" in name else SLATE_LIGHT
    trim_w = min(0.34, sx * 0.05)
    parts = [
        part_box(name + "_base", (0, -sy * 0.16, 0), (sx * 0.985, sy * 0.68, sz * 0.985), SLATE_MID, MAT, bevel=0.05),
        part_box(name + "_deck", (0, sy * 0.32, 0), (sx, sy * 0.28, sz), deck_swatch, MAT, bevel=0.035),
        part_box(name + "_trim_n", (0, sy * 0.48, -sz * 0.5 + trim_w * 0.5), (sx * 0.98, sy * 0.04, trim_w), accent, MAT, bevel=0.0),
        part_box(name + "_trim_s", (0, sy * 0.48, sz * 0.5 - trim_w * 0.5), (sx * 0.98, sy * 0.04, trim_w), accent, MAT, bevel=0.0),
        part_box(name + "_trim_w", (-sx * 0.5 + trim_w * 0.5, sy * 0.48, 0), (trim_w, sy * 0.04, sz - trim_w * 2.2), accent, MAT, bevel=0.0),
        part_box(name + "_trim_e", (sx * 0.5 - trim_w * 0.5, sy * 0.48, 0), (trim_w, sy * 0.04, sz - trim_w * 2.2), accent, MAT, bevel=0.0),
    ]
    # Separate tiled surface strips sit 4cm atop _deck and inside _trim_* so grout lines never coplanar-fight.
    plate_x = min(sx * 0.68, sx - trim_w * 2.4)
    plate_z = min(sz * 0.68, sz - trim_w * 2.4)
    cols, rows = 4, 3
    grout = 0.08
    tile_w = (plate_x - grout * (cols - 1)) / cols
    tile_d = (plate_z - grout * (rows - 1)) / rows
    for ix in range(cols):
        tx = -plate_x * 0.5 + tile_w * 0.5 + ix * (tile_w + grout)
        for iz in range(rows):
            tz = -plate_z * 0.5 + tile_d * 0.5 + iz * (tile_d + grout)
            parts.append(
                part_box(
                    name + f"_tile_{ix}_{iz}",
                    (tx, sy * 0.48, tz),
                    (tile_w, sy * 0.04, tile_d),
                    top_swatch,
                    MAT,
                    bevel=0.0,
                )
            )
    return mesh_node(name, pos, parts)


def build_wall(name, pos, size, merlons=False):
    """Dressed zone-colored wall whose plinth, cornice and end ribs hit the exact bbox without coplanar tops."""
    sx, sy, sz = size
    accent = accent_for(name)
    wall_main = zone_wall_swatch(name)
    wall_trim = zone_floor_swatch(name)
    along_x = sx >= sz
    long = max(sx, sz)
    short = min(sx, sz)
    core_long = long * 0.90
    core_short = short * 0.62
    count = max(2, min(4, int(long / 6.0)))
    rib_t = min(0.30, long * 0.06)
    parts = []

    def dims(dx, dy, dz):
        return (dx, dy, dz) if along_x else (dz, dy, dx)

    def put(tag, local_long, y, local_short, dl, dy, ds, swatch, bevel=0.0, yaw=0.0):
        p = (local_long, y, local_short) if along_x else (local_short, y, local_long)
        return part_box(name + "_" + tag, p, dims(dl, dy, ds), swatch, MAT, bevel=bevel, yaw=yaw)

    parts.append(put("core", 0, -sy * 0.04, 0, core_long, sy * 0.72, core_short, wall_main, 0.05))
    parts.append(put("plinth", 0, -sy * 0.43, 0, long, sy * 0.14, short, SLATE_MID if "_z3_" not in name else wall_main, 0.035))
    parts.append(put("plinth_cap", 0, -sy * 0.34, 0, long * 0.97, sy * 0.04, short * 0.97, accent, 0.0))
    parts.append(put("cornice", 0, sy * 0.41, 0, long, sy * 0.08, short, wall_trim, 0.035))
    parts.append(put("cornice_trim", 0, sy * 0.475, 0, long * 0.985, sy * 0.05, short * 1.0, accent, 0.0))

    offsets = []
    for i in range(count + 1):
        t = i / count
        offsets.append(-(long - rib_t) * 0.5 + t * (long - rib_t))
    for i, lo in enumerate(offsets):
        parts.append(put(f"rib_{i}", lo, -sy * 0.03, 0, rib_t, sy * 0.76, short, wall_trim, 0.025))

    span = long - rib_t * 2
    bay = span / count
    panel_w = max(0.25, bay * 0.70)
    for i in range(count):
        lo = offsets[i] + rib_t * 0.5 + bay * 0.5
        parts.append(put(f"panel_a_{i}", lo, sy * 0.04, 0, panel_w, sy * 0.40, short * 0.80, wall_main if i % 2 == 0 else wall_trim, 0.03))
        parts.append(put(f"lite_{i}", lo, sy * 0.28, 0, panel_w * 0.46, sy * 0.035, short * 0.91, accent, 0.0))
    parts.append(put("shadow", 0, -sy * 0.235, 0, long * 0.94, sy * 0.14, short * 0.86, wall_main, 0.02))

    lamp_n = 3 if long >= 24 else 2
    for i in range(lamp_n):
        t = (i + 0.5) / lamp_n
        lo = -(long * 0.5) + t * long
        parts.append(put(f"lamp_{i}", lo, sy * 0.325, short * 0.44, 0.16, 0.12, short * 0.08, GOLD2, 0.02))
        parts.append(put(f"lamp_glow_{i}", lo, sy * 0.325, short * 0.465, 0.10, 0.06, short * 0.04, PALE_GOLD, 0.0))

    if merlons:
        mcount = max(3, int(long / 3.0))
        for i in range(mcount):
            t = (i + 0.5) / mcount
            lo = -(long * 0.5) + t * long
            parts.append(put(f"merlon_{i}", lo, sy * 0.37, 0, long * 0.022, sy * 0.14, short * 0.94, SLATE_MID, 0.0))
    return mesh_node(name, pos, parts)


def build_pillar(name, pos, size, style="square"):
    sx, sy, sz = size
    accent = accent_for(name)
    wall_main = zone_wall_swatch(name)
    wall_trim = zone_floor_swatch(name)
    parts = [
        part_box(name + "_plinth", (0, -sy * 0.42, 0), (sx, sy * 0.16, sz), wall_main, MAT, bevel=0.04),
        part_box(name + "_plinth_cap", (0, -sy * 0.325, 0), (sx * 0.95, sy * 0.05, sz * 0.95), accent, MAT, bevel=0.0),
        part_box(name + "_capital", (0, sy * 0.39, 0), (sx, sy * 0.10, sz), wall_trim, MAT, bevel=0.04),
        part_box(name + "_capital_cap", (0, sy * 0.455, 0), (sx * 0.94, sy * 0.03, sz * 0.94), accent, MAT, bevel=0.0),
        part_box(name + "_band_lo", (0, -sy * 0.24, 0), (sx * 0.86, sy * 0.045, sz * 0.86), accent, MAT, bevel=0.0),
        part_box(name + "_band_hi", (0, sy * 0.24, 0), (sx * 0.86, sy * 0.045, sz * 0.86), accent, MAT, bevel=0.0),
    ]
    if style == "octagon":
        parts.append(part_cyl(name + "_shaft", (0, 0, 0), sx * 0.41, sy * 0.62, wall_main, MAT, segments=8))
        for i in range(4):
            a = math.tau * i / 4 + math.pi * 0.25
            parts.append(
                part_box(
                    name + f"_flute_{i}",
                    (math.cos(a) * sx * 0.33, 0, math.sin(a) * sx * 0.33),
                    (sx * 0.11, sy * 0.5, sz * 0.11),
                    wall_trim,
                    MAT,
                    bevel=0.0,
                    yaw=-a,
                )
            )
    else:
        parts.append(part_box(name + "_shaft", (0, 0, 0), (sx * 0.68, sy * 0.62, sz * 0.68), wall_main, MAT, bevel=0.04))
        for x in (-1, 1):
            for z in (-1, 1):
                parts.append(
                    part_box(
                        name + f"_edge_{x}_{z}",
                        (x * sx * 0.41, 0, z * sz * 0.41),
                        (sx * 0.16, sy * 0.58, sz * 0.16),
                        wall_trim,
                        MAT,
                        bevel=0.02,
                    )
                )
        parts.append(part_box(name + "_core_light", (0, 0, 0), (sx * 0.10, sy * 0.50, sz * 0.74), accent, MAT, bevel=0.0))
    parts.append(part_box(name + "_finial", (0, sy * 0.485, 0), (sx * 0.32, sy * 0.03, sz * 0.32), accent, MAT, bevel=0.0))
    return mesh_node(name, pos, parts)


def build_pedestal(name, pos, size, slot):
    sx, sy, sz = size
    accent = GOLD2 if slot % 2 == 0 else TEAL
    parts = [
        part_box(name + "_base", (0, -sy * 0.425, 0), (sx, sy * 0.15, sz), SLATE_MID, MAT, bevel=0.04),
        part_box(name + "_base_trim", (0, -sy * 0.345, 0), (sx * 0.93, sy * 0.035, sz * 0.93), GOLDX, MAT, bevel=0.0),
        part_box(name + "_shaft", (0, -sy * 0.06, 0), (sx * 0.70, sy * 0.56, sz * 0.70), SLATE, MAT, bevel=0.04),
        part_box(name + "_shaft_light", (0, -sy * 0.06, 0), (sx * 0.73, sy * 0.12, sz * 0.73), accent, MAT, bevel=0.0),
        part_box(name + "_top", (0, sy * 0.38, 0), (sx, sy * 0.12, sz), SLATE_LIGHT, MAT, bevel=0.035),
        part_box(name + "_top_trim", (0, sy * 0.455, 0), (sx * 0.88, sy * 0.03, sz * 0.88), GOLDX, MAT, bevel=0.0),
        part_box(name + "_top_glass", (0, sy * 0.485, 0), (sx * 0.62, sy * 0.03, sz * 0.62), accent, MAT, bevel=0.0),
        part_box(name + "_plaque", (0, sy * 0.06, -sz * 0.35), (sx * 0.42, sy * 0.18, sz * 0.035), GOLD2, MAT, bevel=0.0),
    ]
    for i in range(4):
        a = math.tau * i / 4 + math.pi * 0.25
        parts.append(
            part_box(
                name + f"_corner_{i}",
                (math.cos(a) * sx * 0.38, -sy * 0.04, math.sin(a) * sz * 0.38),
                (sx * 0.09, sy * 0.50, sz * 0.09),
                SLATE_LIGHT,
                MAT,
                bevel=0.0,
            )
        )
    return mesh_node(name, pos, parts, {"slotIndex": slot})


def build_pad_node(name, pos, size):
    """Pads are rendered by TycoonSystem; keep an exact proxy for layout tests."""
    sx, sy, sz = size
    return mesh_node(name, pos, [part_box(name + "_proxy", (0, 0, 0), (sx, sy, sz), TEAL, MAT, bevel=0.0)])


def build_egg(name, pos, size, tier):
    sx, sy, sz = size
    shell = {"common": GOLD, "rare": BLUE, "mythic": MAGENTA}.get(tier, GOLD)
    glow = {"common": YELLOW, "rare": CYAN, "mythic": PINK}.get(tier, YELLOW)
    parts = [
        part_annulus(name + "_nest", (0, -sy * 0.32, 0), 0.72, 1.10, sy * 0.18, SLATE_DARK, MAT, segments=16),
        part_annulus(name + "_nest_top", (0, -sy * 0.19, 0), 0.62, 0.96, sy * 0.06, BROWN, MAT, segments=16),
        part_sphere(name + "_egg", (0, -sy * 0.01, 0), 0.48, shell, MAT, subdivisions=1, scale=(0.60, 0.80, 0.60)),
        part_annulus(name + "_egg_band", (0, sy * 0.08, 0), 0.20, 0.27, 0.035, glow, MAT, segments=10),
    ]
    for i in range(6):
        a = math.tau * i / 6
        parts.append(
            part_prism(
                name + f"_spike_{i}",
                (math.cos(a) * 0.82, -sy * 0.18, math.sin(a) * 0.82),
                (0.18, sy * 0.34, 0.18),
                SLATE_LIGHT,
                MAT,
                top_scale=(0.1, 0.1),
                bevel=0.0,
                yaw=-a,
            )
        )
    for i in range(3):
        a = math.tau * i / 3 + 0.4
        parts.append(
            part_box(
                name + f"_rune_{i}",
                (math.cos(a) * 0.55, sy * 0.33, math.sin(a) * 0.55),
                (0.10, 0.02, 0.22),
                glow,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    return mesh_node(name, pos, parts, {"tier": tier})


def build_booth(name, pos, size, action):
    sx, sy, sz = size
    accent = CYAN if action == "ad_vip" else (MAGENTA if action == "black_market" else ORANGE)
    roof_swatch = Z3_WALL if action == "black_market" else SLATE_MID
    back_swatch = GOLD2 if action == "black_market" else (WINE if action == "ad_vip" else SLATE)
    parts = [
        part_box(name + "_base", (0, -sy * 0.46, 0), (sx * 0.92, sy * 0.08, sz * 0.92), SLATE_DARK, MAT, bevel=0.02),
        part_box(name + "_post_l", (-sx * 0.40, -sy * 0.04, 0), (sx * 0.09, sy * 0.78, sz * 0.55), SLATE_LIGHT, MAT, bevel=0.025),
        part_box(name + "_post_r", (sx * 0.40, -sy * 0.04, 0), (sx * 0.09, sy * 0.78, sz * 0.55), SLATE_LIGHT, MAT, bevel=0.025),
        part_box(name + "_top", (0, sy * 0.40, 0), (sx * 0.94, sy * 0.14, sz * 0.80), roof_swatch, MAT, bevel=0.03),
        part_box(name + "_screen", (0, sy * 0.04, -sz * 0.42), (sx * 0.64, sy * 0.50, sz * 0.09), INK, MAT, bevel=0.02),
        part_box(name + "_screen_glow", (0, sy * 0.04, -sz * 0.46), (sx * 0.55, sy * 0.38, sz * 0.03), accent, MAT, bevel=0.0),
        part_box(name + "_screen_bar", (0, sy * 0.16, -sz * 0.49), (sx * 0.48, sy * 0.05, sz * 0.02), WHITE, MAT, bevel=0.0),
        part_box(name + "_back", (0, sy * 0.02, sz * 0.40), (sx * 0.80, sy * 0.64, sz * 0.08), back_swatch, MAT, bevel=0.03),
        part_box(name + "_crown", (0, sy * 0.485, -sz * 0.20), (sx * 0.30, sy * 0.03, sz * 0.24), GOLD2, MAT, bevel=0.0),
    ]
    for i in range(2):
        parts.append(
            part_box(
                name + f"_foot_{i}",
                ((i * 2 - 1) * sx * 0.32, -sy * 0.40, -sz * 0.30),
                (sx * 0.16, sy * 0.08, sz * 0.26),
                GOLDX,
                MAT,
                bevel=0.01,
            )
        )
    return mesh_node(name, pos, parts, {"action": action})


def build_moving_platform(name, pos, size, extras):
    sx, sy, sz = size
    parts = [
        part_box(name + "_deck", (0, 0.0, 0), (sx, sy * 0.72, sz), Z2_WALL, MAT, bevel=0.025),
        part_box(name + "_plate", (0, sy * 0.41, 0), (sx * 0.86, sy * 0.16, sz * 0.86), Z2_FLOOR, MAT, bevel=0.0),
        part_box(name + "_trim_n", (0, sy * 0.42, -sz * 0.46), (sx * 0.94, sy * 0.14, 0.12), Z2_ACCENT, MAT, bevel=0.0),
        part_box(name + "_trim_s", (0, sy * 0.42, sz * 0.46), (sx * 0.94, sy * 0.14, 0.12), Z2_ACCENT, MAT, bevel=0.0),
        part_box(name + "_thruster", (0, -sy * 0.43, 0), (sx * 0.52, sy * 0.14, sz * 0.52), CYAN, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, extras)


def build_rebirth_gate(name, pos, size, extras):
    sx, sy, sz = size
    parts = [
        part_box(name + "_post_l", (-sx * 0.45, 0, 0), (0.65, sy, sz), Z3_WALL, MAT, bevel=0.02),
        part_box(name + "_post_r", (sx * 0.45, 0, 0), (0.65, sy, sz), Z3_WALL, MAT, bevel=0.02),
        part_box(name + "_lintel", (0, sy * 0.42, 0), (sx * 0.98, 0.52, sz * 0.9), Z3_ACCENT, MAT, bevel=0.02),
        part_box(name + "_bar_hi", (0, sy * 0.14, 0), (sx * 0.78, 0.28, sz * 0.35), MAGENTA, MAT, bevel=0.0),
        part_box(name + "_bar_mid", (0, -sy * 0.06, 0), (sx * 0.78, 0.28, sz * 0.35), Z3_ACCENT, MAT, bevel=0.0),
        part_box(name + "_bar_lo", (0, -sy * 0.26, 0), (sx * 0.78, 0.28, sz * 0.35), MAGENTA, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, extras)


def build_plaza_fountain(name, pos, size):
    """Exact-box central plaza water fountain basin + tiered water bowl."""
    sx, sy, sz = size
    r_out = sx * 0.5
    parts = [
        part_box(name + "_foot_box", (0, -sy * 0.42, 0), (sx, sy * 0.16, sz), HUB_WALL, MAT, bevel=0.0),
        part_cyl(name + "_basin_wall", (0, -sy * 0.08, 0), r_out * 0.96, sy * 0.68, HUB_FLOOR, MAT, segments=16, axis="y"),
        part_cyl(name + "_basin_rim", (0, sy * 0.22, 0), r_out * 0.99, sy * 0.14, HUB_ACCENT, MAT, segments=16, axis="y"),
        part_cyl(name + "_water", (0, sy * 0.21, 0), r_out * 0.84, sy * 0.06, Z1_ACCENT, MAT, segments=16, axis="y"),
        part_cyl(name + "_core", (0, sy * 0.05, 0), r_out * 0.28, sy * 0.66, HUB_WALL, MAT, segments=12, axis="y"),
        part_cyl(name + "_top_bowl", (0, sy * 0.40, 0), r_out * 0.46, sy * 0.14, HUB_FLOOR, MAT, segments=14, axis="y"),
        part_cyl(name + "_top_water", (0, sy * 0.47, 0), r_out * 0.36, sy * 0.06, CYAN, MAT, segments=14, axis="y"),
    ]
    return mesh_node(name, pos, parts, {"zone": "hub"})


def build_portal(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_box(name + "_plinth", (0, -sy * 0.46, 0), (sx, sy * 0.08, sz), SLATE_MID, MAT, bevel=0.03),
        part_box(name + "_plinth_glow", (0, -sy * 0.46, -sz * 0.34), (sx * 0.82, sy * 0.03, sz * 0.10), CYAN, MAT, bevel=0.0),
        part_box(name + "_post_l", (-sx * 0.39, -sy * 0.04, 0), (sx * 0.20, sy * 0.78, sz * 0.78), SLATE_DARK, MAT, bevel=0.04),
        part_box(name + "_post_r", (sx * 0.39, -sy * 0.04, 0), (sx * 0.20, sy * 0.78, sz * 0.78), SLATE_DARK, MAT, bevel=0.04),
        part_box(name + "_lintel", (0, sy * 0.38, 0), (sx * 0.98, sy * 0.14, sz * 0.80), SLATE_DARK, MAT, bevel=0.04),
        part_box(name + "_lintel_trim", (0, sy * 0.465, -sz * 0.36), (sx * 0.80, sy * 0.03, sz * 0.10), GOLD2, MAT, bevel=0.0),
        part_cyl(name + "_portal_core", (0, -sy * 0.02, 0.02), 1.02, sz * 0.42, PURPLE, MAT, segments=16, axis="z"),
        part_annulus(name + "_portal_ring_a", (0, -sy * 0.02, -sz * 0.19), 0.72, 0.82, 0.05, CYAN, MAT, segments=14, plane="xy"),
        part_annulus(name + "_portal_ring_b", (0, -sy * 0.02, sz * 0.02), 0.44, 0.54, 0.05, AQUA, MAT, segments=12, plane="xy"),
    ]
    for i in range(3):
        y = -sy * 0.22 + i * sy * 0.15
        parts.append(part_box(name + f"_rune_{i}", (-sx * 0.39, y, -sz * 0.42), (sx * 0.06, sy * 0.06, sz * 0.03), GOLD2, MAT, bevel=0.0))
        parts.append(part_box(name + f"_rune_r_{i}", (sx * 0.39, y, -sz * 0.42), (sx * 0.06, sy * 0.06, sz * 0.03), GOLD2, MAT, bevel=0.0))
    for sign in (-1, 1):
        parts.append(
            part_prism(
                name + f"_fin_{sign}",
                (sign * sx * 0.43, sy * 0.47, 0),
                (sx * 0.10, sy * 0.06, sz * 0.55),
                GOLDX if sign < 0 else GOLD2,
                MAT,
                top_scale=(0.2, 0.6),
                bevel=0.0,
            )
        )
    return mesh_node(name, pos, parts, {"action": "rebirth"})


def build_rival_base(name, pos, size, color, is_vip=False):
    sx, sy, sz = size
    parts = [
        part_box(name + "_slab", (0, -sy * 0.18, 0), (sx, sy * 0.64, sz), SLATE_DARK, MAT, bevel=0.04),
        part_box(name + "_top", (0, sy * 0.25, 0), (sx * 0.92, sy * 0.16, sz * 0.92), SLATE, MAT, bevel=0.03),
        part_annulus(name + "_emblem", (0, sy * 0.39, 0), sx * 0.20, sx * 0.32, sy * 0.06, color, MAT, segments=12),
        part_annulus(name + "_emblem_in", (0, sy * 0.46, 0), sx * 0.13, sx * 0.18, sy * 0.06, GOLD2 if is_vip else SLATE_LIGHT, MAT, segments=10),
    ]
    for i in range(4):
        a = math.tau * i / 4 + math.pi * 0.25
        parts.append(
            part_box(
                name + f"_corner_{i}",
                (math.cos(a) * sx * 0.42, -sy * 0.22, math.sin(a) * sz * 0.42),
                (sx * 0.10, sy * 0.40, sz * 0.10),
                GOLDX if is_vip else color,
                MAT,
                bevel=0.0,
            )
        )
    for i in range(4):
        a = math.tau * i / 4
        parts.append(
            part_box(
                name + f"_stud_{i}",
                (math.cos(a) * sx * 0.38, sy * 0.41, math.sin(a) * sz * 0.38),
                (sx * 0.06, sy * 0.06, sz * 0.06),
                color,
                MAT,
                bevel=0.0,
            )
        )
    extras = {"rivalBase": name, "isVip": True} if is_vip else {"rivalBase": name}
    return mesh_node(name, pos, parts, extras)


def build_rival_pillar(name, pos, size, color):
    sx, sy, sz = size
    parts = [
        part_box(name + "_base", (0, -sy * 0.44, 0), (sx, sy * 0.12, sz), SLATE_MID, MAT, bevel=0.02),
        part_box(name + "_shaft", (0, -sy * 0.02, 0), (sx * 0.62, sy * 0.76, sz * 0.62), SLATE, MAT, bevel=0.03),
        part_box(name + "_shaft_glow", (0, 0, -sz * 0.32), (sx * 0.20, sy * 0.56, sz * 0.03), color, MAT, bevel=0.0),
        part_box(name + "_cap", (0, sy * 0.42, 0), (sx * 0.92, sy * 0.08, sz * 0.92), GOLDX, MAT, bevel=0.02),
        part_diamond(name + "_gem", (0, sy * 0.48, 0), sx * 0.16, sy * 0.04, color, MAT),
    ]
    return mesh_node(name, pos, parts)


def build_grapple(name, pos, size, grapple_range=18.0):
    sx, sy, sz = size
    ry = min(sx, sz) * 0.5 - 0.02
    ring = part_annulus(
        name + "_ring",
        (0, 0, 0),
        ry * 0.62,
        ry,
        sy * 0.10,
        TEAL,
        MAT,
        segments=12,
        plane="xz",
        scale=(1.0, (sz * 0.5 - 0.01) / ry),
    )
    parts = [
        ring,
        part_cyl(name + "_mast", (0, 0, 0), sx * 0.09, sy * 0.90, SLATE_LIGHT, MAT, segments=6),
        part_sphere(name + "_core", (0, 0, 0), sx * 0.16, CYAN, MAT, subdivisions=1),
        part_cyl(name + "_top", (0, sy * 0.475, 0), sx * 0.14, sy * 0.05, GOLD2, MAT, segments=6),
        part_cyl(name + "_bottom", (0, -sy * 0.475, 0), sx * 0.12, sy * 0.05, GOLD2, MAT, segments=6),
    ]
    for i in range(3):
        a = math.tau * i / 3
        parts.append(
            part_box(
                name + f"_clamp_{i}",
                (math.cos(a) * ry * 0.86, 0, math.sin(a) * ry * 0.80),
                (sx * 0.10, sy * 0.22, sz * 0.10),
                SLATE,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    for sign in (-1, 1):
        parts.append(
            part_prism(
                name + f"_hook_{sign}",
                (sign * sx * 0.36, -sy * 0.32, 0),
                (sx * 0.12, sy * 0.16, sz * 0.12),
                TEAL,
                MAT,
                top_scale=(0.2, 0.2),
                bevel=0.0,
            )
        )
    return mesh_node(name, pos, parts, {"grappleRange": grapple_range})


def build_safe_strip(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_box(name + "_base", (0, -sy * 0.25, 0), (sx, sy * 0.50, sz), SLATE_DARK, MAT, bevel=0.01),
        part_box(name + "_glow", (0, sy * 0.125, 0), (sx * 0.985, sy * 0.25, sz * 0.38), TEAL, MAT, bevel=0.0),
        part_box(name + "_inner", (0, sy * 0.375, 0), (sx * 0.96, sy * 0.25, sz * 0.16), ICE, MAT, bevel=0.0),
    ]
    for i in range(20):
        x = -sx * 0.46 + (i + 0.5) * (sx * 0.92 / 20)
        parts.append(part_box(name + f"_chevron_n_{i}", (x, sy * 0.125, -sz * 0.34), (0.30, sy * 0.25, sz * 0.18), GOLD2 if i % 2 == 0 else AMBER, MAT, bevel=0.0))
        parts.append(part_box(name + f"_chevron_s_{i}", (x, sy * 0.125, sz * 0.34), (0.30, sy * 0.25, sz * 0.18), GOLD2 if i % 2 == 0 else AMBER, MAT, bevel=0.0))
    return mesh_node(name, pos, parts)


def build_hub_dais(name, pos, size):
    """Inlaid landing circle lifted clearly above floor top to prevent z-fighting."""
    _sx, sy, _sz = size
    base = DECAL_LIFT + sy * 0.40
    parts = [
        part_cyl(name + "_pad", (0, base, 0), 1.15, 0.020, SLATE_DARK, MAT, segments=28, axis="y", bevel=0.0),
        part_annulus(name + "_ring_mid", (0, base + 0.010, 0), 2.38, 2.56, 0.020, SLATE_LIGHT, MAT, segments=32),
        part_annulus(name + "_ring_outer", (0, base + 0.020, 0), 3.18, 3.42, 0.020, GOLD2, MAT, segments=36),
        part_annulus(name + "_ring_inner", (0, base + 0.030, 0), 1.34, 1.48, 0.020, TEAL, MAT, segments=24),
        part_box(name + "_glyph", (0, base + 0.042, 0), (0.72, 0.020, 0.72), TEAL, MAT, bevel=0.0, yaw=math.pi / 4.0),
        part_box(name + "_glyph_core", (0, base + 0.060, 0), (0.34, 0.020, 0.34), ICE, MAT, bevel=0.0, yaw=math.pi / 4.0),
    ]
    for i in range(8):
        a = math.tau * i / 8.0
        parts.append(
            part_box(
                name + f"_tick_{i}",
                (math.cos(a) * 2.86, base + 0.052, math.sin(a) * 2.86),
                (0.16, 0.018, 0.44),
                ICE,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    return mesh_node(name, pos, parts)


def build_hub_runner(name, pos, size):
    """Illuminated guide lane lifted cleanly above floor top."""
    sx, sy, sz = size
    base_y = DECAL_LIFT + 0.01
    lift = base_y + 0.022
    parts = [
        part_box(name + "_base", (0, base_y, 0), (sx * 0.94, 0.020, sz), SLATE_DARK, MAT, bevel=0.0),
        part_box(name + "_rail_l", (-sx * 0.42, lift, 0), (0.09, 0.024, sz * 0.94), GOLD2, MAT, bevel=0.0),
        part_box(name + "_rail_r", (sx * 0.42, lift, 0), (0.09, 0.024, sz * 0.94), GOLD2, MAT, bevel=0.0),
    ]
    for i, z in enumerate((-sz * 0.28, 0.0, sz * 0.28)):
        parts.append(
            part_box(
                name + f"_panel_{i}",
                (0, lift, z),
                (sx * 0.40, 0.024, sz * 0.16),
                TEAL if i % 2 == 0 else ICE,
                MAT,
                bevel=0.0,
            )
        )
    return mesh_node(name, pos, parts)


def build_vip_deck(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_box(name + "_slab", (0, -sy * 0.08, 0), (sx, sy * 0.84, sz), SLATE_DARK, MAT, bevel=0.03),
        part_box(name + "_top", (0, sy * 0.39, 0), (sx * 0.84, sy * 0.10, sz * 0.82), SLATE_MID, MAT, bevel=0.02),
        part_box(name + "_edge_n", (0, sy * 0.43, -sz * 0.46), (sx * 0.96, sy * 0.08, sz * 0.04), GOLD2, MAT, bevel=0.0),
        part_box(name + "_edge_s", (0, sy * 0.43, sz * 0.46), (sx * 0.96, sy * 0.08, sz * 0.04), GOLD2, MAT, bevel=0.0),
        part_box(name + "_edge_w", (-sx * 0.46, sy * 0.43, 0), (sx * 0.04, sy * 0.08, sz * 0.82), GOLD2, MAT, bevel=0.0),
        part_box(name + "_edge_e", (sx * 0.46, sy * 0.43, 0), (sx * 0.04, sy * 0.08, sz * 0.82), GOLD2, MAT, bevel=0.0),
        part_box(name + "_carpet", (0, sy * 0.47, 0), (sx * 0.50, sy * 0.06, sz * 0.62), WINE, MAT, bevel=0.0),
    ]
    for i in range(4):
        a = math.tau * i / 4 + math.pi * 0.25
        parts.append(
            part_box(
                name + f"_sconce_{i}",
                (math.cos(a) * sx * 0.40, sy * 0.05, math.sin(a) * sz * 0.40),
                (sx * 0.06, sy * 0.50, sz * 0.06),
                GOLD2,
                MAT,
                bevel=0.0,
            )
        )
    return mesh_node(name, pos, parts)


def build_vip_column(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_box(name + "_base", (0, -sy * 0.44, 0), (sx, sy * 0.10, sz), SLATE_MID, MAT, bevel=0.02),
        part_box(name + "_shaft", (0, 0, 0), (sx * 0.52, sy * 0.80, sz * 0.52), SLATE, MAT, bevel=0.025),
        part_box(name + "_cap", (0, sy * 0.44, 0), (sx, sy * 0.10, sz), SLATE_LIGHT, MAT, bevel=0.02),
        part_box(name + "_light", (0, 0, -sz * 0.27), (sx * 0.16, sy * 0.52, sz * 0.03), WINE, MAT, bevel=0.0),
        part_annulus(name + "_ring", (0, sy * 0.10, 0), sx * 0.22, sx * 0.32, sy * 0.035, GOLD2, MAT, segments=12),
    ]
    return mesh_node(name, pos, parts)


def build_deck(name, pos, size, extras=None):
    if extras is None:
        extras = {"buildId": "pad_floor2", "isCollider": True}
    sx, sy, sz = size
    parts = [
        part_box(name + "_slab", (0, -sy * 0.06, 0), (sx, sy * 0.88, sz), SLATE_DARK, MAT, bevel=0.04),
        part_box(name + "_top", (0, sy * 0.415, 0), (sx * 0.98, sy * 0.07, sz * 0.88), SLATE_MID, MAT, bevel=0.02),
        part_box(name + "_lip_n", (0, sy * 0.475, -sz * 0.47), (sx, sy * 0.05, 0.18), GOLD2, MAT, bevel=0.0),
        part_box(name + "_lip_s", (0, sy * 0.475, sz * 0.47), (sx, sy * 0.05, 0.18), GOLD2, MAT, bevel=0.0),
        part_box(name + "_girder_a", (0, -sy * 0.30, 0), (sx * 0.94, sy * 0.32, 0.34), SLATE_LIGHT, MAT, bevel=0.0),
        part_box(name + "_girder_b", (-sx * 0.32, -sy * 0.34, 0), (0.30, sy * 0.28, sz * 0.86), SLATE, MAT, bevel=0.0),
        part_box(name + "_girder_c", (sx * 0.32, -sy * 0.34, 0), (0.30, sy * 0.28, sz * 0.86), SLATE, MAT, bevel=0.0),
    ]
    for i in range(4):
        parts.append(
            part_box(name + f"_panel_{i}", (-sx * 0.36 + i * sx * 0.24, -sy * 0.16, -sz * 0.5 + 0.03), (sx * 0.17, sy * 0.42, 0.045), SLATE_MID if i % 2 == 0 else TEAL, MAT, bevel=0.0)
        )
    return mesh_node(name, pos, parts, extras)


def build_stair(name, pos, size, extras=None):
    if extras is None:
        extras = {"buildId": "pad_floor2", "isCollider": True}
    sx, sy, sz = size
    parts = [
        part_box(name + "_riser", (0, -0.02, 0), (sx * 0.88, sy - 0.04, sz), SLATE_DARK, MAT, bevel=0.02),
        part_box(name + "_tread", (0, sy * 0.5 - 0.02, -sz * 0.04), (sx, 0.020, sz * 0.88), SLATE_LIGHT, MAT, bevel=0.0),
        part_box(name + "_nosing", (0, sy * 0.5 - 0.01, sz * 0.45), (sx * 0.92, 0.020, sz * 0.06), GOLD2, MAT, bevel=0.0),
        part_box(name + "_string_l", (-sx * 0.47, -0.03, -sz * 0.02), (sx * 0.05, sy - 0.06, sz * 0.90), SLATE, MAT, bevel=0.0),
        part_box(name + "_string_r", (sx * 0.47, -0.03, -sz * 0.02), (sx * 0.05, sy - 0.06, sz * 0.90), SLATE, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, extras)


def build_step_node(name, pos, size):
    """Hub ramp riser from the z2 catwalk to the z2 deck, with clean height layers."""
    sx, sy, sz = size
    parts = [
        part_box(name + "_body", (0, -0.02, 0), (sx, sy - 0.04, sz), SLATE_MID, MAT, bevel=0.02),
        part_box(name + "_tread", (0, sy * 0.5 - 0.02, -0.03), (sx * 1.0, 0.020, sz * 0.82), SLATE_LIGHT, MAT, bevel=0.0),
        part_box(name + "_face", (0, -0.02, -sz * 0.5 + 0.02), (sx * 0.84, sy * 0.72, sz * 0.04), SLATE, MAT, bevel=0.0),
        part_box(name + "_light", (0, sy * 0.5 - 0.01, sz * 0.42), (sx * 0.88, 0.020, 0.045), MAGENTA, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_gate_wall(name, pos, size, side):
    sx, sy, sz = size
    parts = [
        part_box(name + "_base", (0, -sy * 0.43, 0), (sx, sy * 0.14, sz), SLATE_MID, MAT, bevel=0.03),
        part_box(name + "_body", (0, -sy * 0.02, 0), (sx * 0.96, sy * 0.72, sz * 0.68), SLATE_DARK, MAT, bevel=0.04),
        part_box(name + "_top", (0, sy * 0.40, 0), (sx, sy * 0.10, sz), SLATE_LIGHT, MAT, bevel=0.03),
        part_box(name + "_trim", (0, sy * 0.475, 0), (sx * 0.98, sy * 0.05, sz * 0.82), GOLD2, MAT, bevel=0.0),
        part_box(name + "_pylon", (0, -sy * 0.05, 0), (0.34, sy * 0.86, sz * 1.0), SLATE, MAT, bevel=0.03),
        part_box(name + "_pylon_glow", (0, sy * 0.18, 0), (0.38, sy * 0.07, sz * 0.72), TEAL, MAT, bevel=0.0),
    ]
    for i in range(4):
        off = (-1.5 + i) * sx * 0.20
        parts.append(part_box(name + f"_merlon_{i}", (off, sy * 0.34, 0), (sx * 0.09, sy * 0.16, sz * 0.92), SLATE_MID, MAT, bevel=0.0))
    inner = 1 if side > 0 else -1
    parts.append(part_box(name + "_inner_lamp", (inner * sx * 0.44, sy * 0.10, 0), (sx * 0.03, sy * 0.30, sz * 0.10), ORANGE, MAT, bevel=0.0))
    return mesh_node(name, pos, parts, {"buildId": "pad_walls", "isCollider": True})


def build_plain_wall(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_box(name + "_body", (0, -sy * 0.08, 0), (sx, sy * 0.84, sz), SLATE_DARK, MAT, bevel=0.03),
        part_box(name + "_top", (0, sy * 0.40, 0), (sx * 0.98, sy * 0.12, sz * 0.94), SLATE_MID, MAT, bevel=0.02),
        part_box(name + "_trim", (0, sy * 0.48, 0), (sx * 0.80, sy * 0.04, sz * 0.92), TEAL, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, {"buildId": "pad_walls", "isCollider": True})


def build_carry(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_box(name + "_base", (0, -sy * 0.46, 0), (sx, sy * 0.08, sz), SLATE_DARK, MAT, bevel=0.02),
        part_box(name + "_post", (0, 0, 0), (sx * 0.26, sy * 0.78, sz * 0.26), SLATE_LIGHT, MAT, bevel=0.02),
        part_box(name + "_panel", (0, sy * 0.16, -sz * 0.30), (sx * 0.82, sy * 0.26, sz * 0.06), INK, MAT, bevel=0.02),
        part_box(name + "_panel_light", (0, sy * 0.16, -sz * 0.33), (sx * 0.62, sy * 0.12, sz * 0.02), TEAL, MAT, bevel=0.0),
        part_box(name + "_cap", (0, sy * 0.43, 0), (sx * 0.90, sy * 0.08, sz * 0.90), GOLD2, MAT, bevel=0.02),
        part_box(name + "_flag", (0, sy * 0.30, 0), (sx * 0.90, sy * 0.16, sz * 0.06), WINE, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, {"buildId": name.replace("build_", "pad_"), "isCollider": False})


def build_launch_base(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_ellipse_disc(name + "_plate", (0, -sy * 0.15, 0), sx * 0.495, sz * 0.495, sy * 0.70, SLATE_DARK, MAT, segments=16),
        part_annulus(name + "_ring_a", (0, sy * 0.26, 0), 0.72, 0.86, sy * 0.12, TEAL, MAT, segments=12, plane="xz", scale=(sx / max(sz, 0.01), 1.0)),
        part_annulus(name + "_ring_b", (0, sy * 0.32, 0), 0.36, 0.46, sy * 0.12, CYAN, MAT, segments=10, plane="xz", scale=(sx / max(sz, 0.01), 1.0)),
        part_cyl(name + "_core", (0, sy * 0.36, 0), 0.44, sy * 0.14, PURPLE, MAT, segments=10, axis="y"),
    ]
    for i in range(2):
        parts.append(
            part_box(
                name + f"_arrow_{i}",
                (0, sy * 0.46, -0.88 + i * 0.94),
                (0.62, sy * 0.08, 0.48),
                GOLD2,
                MAT,
                bevel=0.0,
                yaw=math.pi * 0.25,
            )
        )
    return mesh_node(name, pos, parts, {"buildId": "pad_launch", "isCollider": False})


def build_ring(name, pos, size):
    sx, sy, sz = size
    parts = [
        part_annulus(name + "_ring", (0, 0, 0), sx * 0.38, sx * 0.50, sy, GOLD2, MAT, segments=12),
        part_annulus(name + "_inner", (0, sy * 0.30, 0), sx * 0.22, sx * 0.31, sy * 0.24, TEAL, MAT, segments=10),
    ]
    for i in range(3):
        a = math.tau * i / 3
        parts.append(
            part_box(
                name + f"_lug_{i}",
                (math.cos(a) * sx * 0.43, -sy * 0.05, math.sin(a) * sx * 0.43),
                (sx * 0.10, sy * 0.78, sz * 0.10),
                SLATE_LIGHT,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    return mesh_node(name, pos, parts)


# ---------------------------------------------------------------------------
# Arena contract: exact node names, pivots, extras and sizes from the original
# arena.glb. Visual geometry is rebuilt, but every gameplay-relevant bounding
# box and pivot is preserved.
# ---------------------------------------------------------------------------

ARENA_CONTRACT = [
    # Explicit zone bounding anchors (read by LevelLoader for static chunking & >70m dynamic culling)
    ('zone_bounds_hub', [0, 4, 23], {'zone': 'hub', 'halfX': 45, 'halfY': 12, 'halfZ': 35}, None),
    ('zone_bounds_z1', [-85, 4, 20], {'zone': 'z1', 'halfX': 25, 'halfY': 12, 'halfZ': 18}, None),
    ('zone_bounds_z2', [-64, 4, -36], {'zone': 'z2', 'halfX': 28, 'halfY': 12, 'halfZ': 20}, None),
    ('zone_bounds_z3', [0, 6, -52], {'zone': 'z3', 'halfX': 30, 'halfY': 32, 'halfZ': 22}, None),

    # Home Plaza Kiosks (West) & Black Market + Rebirth (East)
    ('egg_common', [-34, 0, 8], {'tier': 'common', 'zone': 'hub'}, [2.2, 0.8, 2.2]),
    ('egg_rare', [-34, 0, 12.5], {'tier': 'rare', 'zone': 'hub'}, [2.2, 0.8, 2.2]),
    ('egg_mythic', [-34, 0, 32], {'tier': 'mythic', 'zone': 'hub'}, [2.2, 0.8, 2.2]),
    ('ad_booth_2x', [-34, 1.1, 38.5], {'action': 'ad_2x', 'zone': 'hub'}, [2.2, 2.2, 1.4]),
    ('ad_booth_vip', [-34, 1.1, 44.5], {'action': 'ad_vip', 'zone': 'hub'}, [2.2, 2.2, 1.4]),
    ('black_market_kiosk', [18, 1.2, 12], {'action': 'black_market', 'zone': 'hub'}, [2.6, 2.4, 1.8]),
    ('rebirth_portal', [18, 1.8, 22], {'action': 'rebirth', 'zone': 'hub'}, [2.8, 3.6, 0.8]),

    # AI Bot patrol loop spanning Hub -> Lobby -> Laser Hall -> Crossroads -> Deep Vault
    ('bot_wp_1', [-38, 0, 20], {'zone': 'hub'}, None),
    ('bot_wp_2', [-62, 0, 20], {'zone': 'z1'}, None),
    ('bot_wp_3', [-80, 0, 10], {'zone': 'z1'}, None),
    ('bot_wp_4', [-100, 0, 20], {'zone': 'z1'}, None),
    ('bot_wp_5', [-78, 0, 6], {'zone': 'z1'}, None),
    ('bot_wp_6', [-78, 0, -20], {'zone': 'z2'}, None),
    ('bot_wp_7', [-60, 0, -28], {'zone': 'z2'}, None),
    ('bot_wp_8', [-44, 0, -21], {'zone': 'z2'}, None),
    ('bot_wp_9', [0, 0, -21], {'zone': 'z3'}, None),
    ('bot_wp_10', [-10, 0, -40], {'zone': 'z3'}, None),
    ('bot_wp_11', [0, 0.5, -55], {'zone': 'z3'}, None),
    ('bot_wp_12', [10, 0, -40], {'zone': 'z3'}, None),

    # Player Base (South of Home Plaza, facing Deep Vault Gold Tower)
    ('build_carry1', [-9.8, 0.9, 28], {'buildId': 'pad_carry1', 'isCollider': False, 'zone': 'hub'}, [0.9, 1.8, 1.2]),
    ('build_carry2', [9.8, 0.9, 28], {'buildId': 'pad_carry2', 'isCollider': False, 'zone': 'hub'}, [0.9, 1.8, 1.2]),
    ('build_floor2_deck', [0, 3.75, 41.2], {'buildId': 'pad_floor2', 'isCollider': True, 'zone': 'hub'}, [14, 0.5, 6.4]),
    *[
        (f'build_floor2_step_{i}', [0, 0.125 * (i + 1), round(34.59 + i * 0.22, 3)], {'buildId': 'pad_floor2', 'isCollider': True, 'zone': 'hub'}, [2.8, round(0.25 * (i + 1), 3), 0.22])
        for i in range(16)
    ],
    ('build_launch', [-9.5, 0, 21.2], {'buildId': 'pad_launch', 'isCollider': False, 'zone': 'hub'}, [2.47, 0.35, 2.6]),
    ('build_ped2_ring', [-2, 0.02, 30], {'buildId': 'pad_ped2', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_ped3_ring', [2, 0.02, 30], {'buildId': 'pad_ped3', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_ped4_ring', [6, 0.02, 30], {'buildId': 'pad_ped4', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_ped5_ring', [-6, 0.02, 35], {'buildId': 'pad_ped5', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_ped6_ring', [6, 0.02, 35], {'buildId': 'pad_ped6', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_ped7_ring', [-3.5, 4.02, 41.5], {'buildId': 'pad_ped7', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_ped8_ring', [3.5, 4.02, 41.5], {'buildId': 'pad_ped8', 'isCollider': False, 'zone': 'hub'}, [2.2, 0.12, 2.2]),
    ('build_walls_e', [10.5, 1.25, 34.0], {'buildId': 'pad_walls', 'isCollider': True, 'zone': 'hub'}, [0.6, 2.5, 17]),
    ('build_walls_w', [-10.5, 1.25, 34.0], {'buildId': 'pad_walls', 'isCollider': True, 'zone': 'hub'}, [0.6, 2.5, 17]),
    ('build_walls_s', [0, 1.25, 43.0], {'buildId': 'pad_walls', 'isCollider': True, 'zone': 'hub'}, [20.4, 2.5, 0.6]),
    ('build_walls_gate_l', [-6.5, 1.6, 25.0], {'buildId': 'pad_walls', 'isCollider': True, 'zone': 'hub'}, [7.4, 3.2, 0.6]),
    ('build_walls_gate_r', [6.5, 1.6, 25.0], {'buildId': 'pad_walls', 'isCollider': True, 'zone': 'hub'}, [7.4, 3.2, 0.6]),

    # Home Plaza (90x70: X -45..45, Z -12..58) & Central Fountain
    ('col_wall_hub_floor', [0, -0.5, 23], {'zone': 'hub'}, [90, 1, 70]),
    ('col_wall_hub_south', [0, 1.5, 57.5], {'zone': 'hub'}, [90, 3, 1]),
    ('col_wall_hub_east', [44.5, 1.5, 23], {'zone': 'hub'}, [1, 3, 68]),
    ('col_wall_hub_west_n', [-44.5, 1.5, 2.0], {'zone': 'hub'}, [1, 3, 28]),
    ('col_wall_hub_west_s', [-44.5, 1.5, 40.5], {'zone': 'hub'}, [1, 3, 33]),
    ('col_wall_hub_north_w', [-24, 1.5, -11.5], {'zone': 'hub'}, [40, 3, 1]),
    ('col_wall_hub_north_e', [24, 1.5, -11.5], {'zone': 'hub'}, [40, 3, 1]),
    ('col_wall_plaza_fountain', [0, 1.1, 12], {'zone': 'hub'}, [6.2, 2.2, 6.2]),

    # Bridges (flush y = -0.5, height 1, 8 m wide)
    ('col_wall_bridge_z1_floor', [-52.5, -0.5, 20], {'zone': 'z1'}, [15, 1, 8]),
    ('col_wall_bridge_z2_floor', [-78, -0.5, -7], {'zone': 'z2'}, [8, 1, 18]),
    ('col_wall_bridge_z2_to_spine_floor', [-20, -0.5, -21], {'zone': 'z3'}, [32, 1, 8]),
    ('col_wall_bridge_z3_floor', [0, -0.5, -21], {'zone': 'z3'}, [8, 1, 18]),

    # The Lobby / Z1 (50x36: X -110..-60, Z 2..38)
    ('col_wall_z1_floor', [-85, -0.5, 20], {'zone': 'z1'}, [50, 1, 36]),
    ('col_wall_z1_west', [-109.5, 2, 20], {'zone': 'z1'}, [1, 4, 36]),
    ('col_wall_z1_south', [-84.5, 2, 37.5], {'zone': 'z1'}, [49, 4, 1]),
    ('col_wall_z1_east_n', [-60.5, 2, 9.5], {'zone': 'z1'}, [1, 4, 13]),
    ('col_wall_z1_east_s', [-60.5, 2, 30.5], {'zone': 'z1'}, [1, 4, 13]),
    ('col_wall_z1_north_w', [-95.5, 2, 2.5], {'zone': 'z1'}, [27, 4, 1]),
    ('col_wall_z1_north_e', [-67, 2, 2.5], {'zone': 'z1'}, [14, 4, 1]),
    ('col_wall_z1_pillar_1', [-72, 1.5, 12], {'zone': 'z1'}, [2.2, 3, 2.2]),
    ('col_wall_z1_pillar_2', [-72, 1.5, 28], {'zone': 'z1'}, [2.2, 3, 2.2]),
    ('col_wall_z1_pillar_3', [-96, 1.5, 12], {'zone': 'z1'}, [2.2, 3, 2.2]),
    ('col_wall_z1_pillar_4', [-96, 1.5, 28], {'zone': 'z1'}, [2.2, 3, 2.2]),

    # Laser Hall / Z2 (56x40: X -92..-36, Z -56..-16)
    ('col_wall_z2_floor', [-64, -0.5, -36], {'zone': 'z2'}, [56, 1, 40]),
    ('col_wall_z2_west', [-91.5, 2.2, -36], {'zone': 'z2'}, [1, 4.4, 40]),
    ('col_wall_z2_north', [-63.5, 2.2, -55.5], {'zone': 'z2'}, [55, 4.4, 1]),
    ('col_wall_z2_south_w', [-86.5, 2.2, -16.5], {'zone': 'z2'}, [9, 4.4, 1]),
    ('col_wall_z2_south_e', [-55, 2.2, -16.5], {'zone': 'z2'}, [38, 4.4, 1]),
    ('col_wall_z2_east_n', [-36.5, 2.2, -40], {'zone': 'z2'}, [1, 4.4, 30]),
    ('col_wall_z2_catwalk', [-56, 2.75, -38], {'zone': 'z2'}, [6.5, 0.5, 13]),
    *[
        (f'col_wall_z2_ramp_{i}', [-56, 0.125 * (i + 1), round(-27.4 - i * 0.35, 3)], {'zone': 'z2'}, [3, round(0.25 * (i + 1), 3), 0.35])
        for i in range(12)
    ],
    ('plat_move_z2_1', [-63.0, 2.75, -38], {'axis': 'z', 'range': 5, 'speed': 1.6, 'phase': 0, 'zone': 'z2'}, [4.4, 0.5, 4.4]),
    ('plat_move_z2_2', [-48.5, 2.75, -38], {'axis': 'z', 'range': 5, 'speed': 1.8, 'phase': 1.5, 'zone': 'z2'}, [4.4, 0.5, 4.4]),

    # Deep Vault / Z3 (60x44: X -30..30, Z -74..-30)
    ('col_wall_z3_floor', [0, -0.5, -52], {'zone': 'z3'}, [60, 1, 44]),
    ('col_wall_z3_north', [0, 2.5, -73.5], {'zone': 'z3'}, [60, 5, 1]),
    ('col_wall_z3_west', [-29.5, 2.5, -52], {'zone': 'z3'}, [1, 5, 42]),
    ('col_wall_z3_east', [29.5, 2.5, -52], {'zone': 'z3'}, [1, 5, 42]),
    ('col_wall_z3_south_w', [-17, 2.5, -30.5], {'zone': 'z3'}, [26, 5, 1]),
    ('col_wall_z3_south_e', [17, 2.5, -30.5], {'zone': 'z3'}, [26, 5, 1]),
    ('col_wall_z3_dais', [0, 0.25, -54], {'zone': 'z3'}, [10, 0.5, 10]),
    ('col_wall_z3_pillar_1', [-14, 2.2, -43], {'zone': 'z3'}, [2.6, 4.4, 2.6]),
    ('col_wall_z3_pillar_2', [14, 2.2, -43], {'zone': 'z3'}, [2.6, 4.4, 2.6]),
    ('col_wall_z3_pillar_3', [-14, 2.2, -62], {'zone': 'z3'}, [2.6, 4.4, 2.6]),
    ('col_wall_z3_pillar_4', [14, 2.2, -62], {'zone': 'z3'}, [2.6, 4.4, 2.6]),
    ('rebirth_shortcut_gate', [0, 1.7, -12.6], {'isRebirthGate': True, 'requiredRebirths': 1, 'zone': 'z3'}, [7.6, 3.4, 0.8]),

    # Hub Base Visual Trim
    ('deco_home_plot', [0, 0, 33], {'zone': 'hub'}, [7.2, 0.04, 7.2]),
    ('deco_hub_dais', [0, 0, 33], {'zone': 'hub'}, [7.2, 0.04, 7.2]),
    ('deco_hub_runner', [0, 0, 23.2], {'zone': 'hub'}, [3.0, 0.04, 3.2]),
    ('deco_safe_strip', [0, 0.04, -11.6], {'zone': 'hub'}, [8.0, 0.08, 0.5]),

    # Grapple anchors
    ('grapple_z1_1', [-85, 4.8, 12], {'grappleRange': 18, 'zone': 'z1'}, [0.98, 1.1, 0.94]),
    ('grapple_z2_1', [-76, 5, -38], {'grappleRange': 18, 'zone': 'z2'}, [0.98, 1.1, 0.94]),
    ('grapple_z2_2', [-44, 5.2, -26], {'grappleRange': 18, 'zone': 'z2'}, [0.98, 1.1, 0.94]),
    ('grapple_z3_1', [-18, 5.5, -50], {'grappleRange': 19, 'zone': 'z3'}, [0.98, 1.1, 0.94]),
    ('grapple_z3_2', [18, 5.5, -56], {'grappleRange': 19, 'zone': 'z3'}, [0.98, 1.1, 0.94]),

    # Safe Zone Box & Launch Pads
    ('hub_safe_zone', [0, 4, 23], {'halfX': 45, 'halfY': 12, 'halfZ': 35, 'zone': 'hub'}, None),
    ('launch_hub', [-9.5, 0.5, 21.2], {'padId': 'pad_launch', 'radius': 1.4, 'velX': -18.5, 'velY': 16.5, 'velZ': -1.0, 'zone': 'hub'}, None),
    ('launch_vault', [20, 0.5, -55], {'padId': '', 'radius': 1.5, 'velX': -9.0, 'velY': 15.0, 'velZ': 14.0, 'zone': 'z3'}, None),

    # Hazards: Lasers (9 total, bar top <= 1.1m to match 1.8m jump arc)
    ('laser_move_z1_1', [-76, 0.9, 30], {'axis': 'x', 'range': 3, 'speed': 0.0, 'phase': 0, 'zone': 'z1'}, [0.25, 0.25, 10]),
    ('laser_move_z1_2', [-90, 0.9, 30], {'axis': 'x', 'range': 3, 'speed': 1.4, 'phase': 1.2, 'zone': 'z1'}, [0.25, 0.25, 10]),
    ('laser_move_z2_1', [-78, 0.9, -30], {'axis': 'z', 'range': 3.5, 'speed': 2.0, 'phase': 0, 'zone': 'z2'}, [14, 0.25, 0.25]),
    ('laser_move_z2_2', [-66, 1.45, -49], {'axis': 'y', 'range': 1.0, 'speed': 2.3, 'phase': 0.7, 'zone': 'z2'}, [16, 0.25, 0.25]),
    ('laser_move_z2_3', [-48, 0.9, -30], {'axis': 'z', 'range': 3.5, 'speed': 2.4, 'phase': 1.3, 'zone': 'z2'}, [10, 0.25, 0.25]),
    ('laser_move_z2_4', [-48, 0.9, -46], {'axis': 'z', 'range': 3.5, 'speed': 2.4, 'phase': 2.8, 'zone': 'z2'}, [10, 0.25, 0.25]),
    ('laser_move_z3_1', [0, 0.9, -40], {'axis': 'x', 'range': 6.0, 'speed': 2.6, 'phase': 0, 'isGrid': True, 'zone': 'z3'}, [16, 0.25, 0.25]),
    ('laser_move_z3_2', [0, 0.9, -46], {'axis': 'x', 'range': 7.5, 'speed': 2.8, 'phase': 1.1, 'isGrid': True, 'zone': 'z3'}, [18, 0.25, 0.25]),
    ('laser_move_z3_3', [0, 1.45, -62], {'axis': 'y', 'range': 1.0, 'speed': 3.0, 'phase': 2.1, 'isGrid': True, 'zone': 'z3'}, [18, 0.25, 0.25]),

    # Tycoon Pads & Pedestals
    ('pad_carry1', [-9, 0.07, 28], {'padId': 'pad_carry1', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_carry2', [9, 0.07, 28], {'padId': 'pad_carry2', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_floor2', [0, 0.07, 32], {'padId': 'pad_floor2', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_launch', [-9.5, 0.07, 23.6], {'padId': 'pad_launch', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped2', [-2, 0.07, 27.3], {'padId': 'pad_ped2', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped3', [2, 0.07, 27.3], {'padId': 'pad_ped3', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped4', [6, 0.07, 27.3], {'padId': 'pad_ped4', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped5', [-6, 0.07, 32.5], {'padId': 'pad_ped5', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped6', [6, 0.07, 32.5], {'padId': 'pad_ped6', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped7', [-3.5, 4.07, 39.2], {'padId': 'pad_ped7', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_ped8', [3.5, 4.07, 39.2], {'padId': 'pad_ped8', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pad_walls', [0, 0.07, 22.4], {'padId': 'pad_walls', 'zone': 'hub'}, [1.8, 0.14, 1.8]),
    ('pedestal_1', [-6, 0.475, 30], {'slotIndex': 0, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_2', [-2, 0.475, 30], {'slotIndex': 1, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_3', [2, 0.475, 30], {'slotIndex': 2, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_4', [6, 0.475, 30], {'slotIndex': 3, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_5', [-6, 0.475, 35], {'slotIndex': 4, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_6', [6, 0.475, 35], {'slotIndex': 5, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_7', [-3.5, 4.475, 41.5], {'slotIndex': 6, 'zone': 'hub'}, [1.7, 0.95, 1.7]),
    ('pedestal_8', [3.5, 4.475, 41.5], {'slotIndex': 7, 'zone': 'hub'}, [1.7, 0.95, 1.7]),

    # 4 Rival Base Plots (>= 22m spacing on East Plaza arc)
    ('rival_base_1', [20, 0.15, -3], {'rivalBase': 'rival_base_1', 'zone': 'hub'}, [5, 0.3, 5]),
    ('rival_base_1_pillar_l', [17.8, 1.8, -5.2], {'zone': 'hub'}, [0.5, 3, 0.5]),
    ('rival_base_1_pillar_r', [22.2, 1.8, -5.2], {'zone': 'hub'}, [0.5, 3, 0.5]),
    ('rival_base_vip', [36, 0.2, 14], {'rivalBase': 'rival_base_vip', 'isVip': True, 'zone': 'hub'}, [6.5, 0.4, 5.5]),
    ('deco_vip_col_2.7_2.2', [38.7, 1.8, 16.2], {'zone': 'hub'}, [0.45, 3.2, 0.45]),
    ('deco_vip_col_2.7_-2.2', [38.7, 1.8, 11.8], {'zone': 'hub'}, [0.45, 3.2, 0.45]),
    ('deco_vip_col_-2.7_2.2', [33.3, 1.8, 16.2], {'zone': 'hub'}, [0.45, 3.2, 0.45]),
    ('deco_vip_col_-2.7_-2.2', [33.3, 1.8, 11.8], {'zone': 'hub'}, [0.45, 3.2, 0.45]),
    ('deco_vip_deck2', [36, 3.4, 14], {'zone': 'hub'}, [6, 0.4, 5]),
    ('rival_base_2', [36, 0.15, 38], {'rivalBase': 'rival_base_2', 'zone': 'hub'}, [5, 0.3, 5]),
    ('rival_base_2_pillar_l', [33.8, 1.8, 35.8], {'zone': 'hub'}, [0.5, 3, 0.5]),
    ('rival_base_2_pillar_r', [38.2, 1.8, 35.8], {'zone': 'hub'}, [0.5, 3, 0.5]),
    ('rival_base_3', [18, 0.15, 52], {'rivalBase': 'rival_base_3', 'zone': 'hub'}, [5, 0.3, 5]),
    ('rival_base_3_pillar_l', [15.8, 1.8, 49.8], {'zone': 'hub'}, [0.5, 3, 0.5]),
    ('rival_base_3_pillar_r', [20.2, 1.8, 49.8], {'zone': 'hub'}, [0.5, 3, 0.5]),

    # Rolling Saws (4 total)
    ('saw_roll_z2_1', [-55, 0.85, -24], {'axis': 'x', 'range': 8, 'speed': 2, 'radius': 0.9, 'phase': 0, 'zone': 'z2'}, [1.8, 1.8, 0.3]),
    ('saw_roll_z2_2', [-76, 0.85, -48], {'axis': 'x', 'range': 6, 'speed': 2.2, 'radius': 0.9, 'phase': 1.6, 'zone': 'z2'}, [1.8, 1.8, 0.3]),
    ('saw_roll_z3_1', [-18, 0.9, -52], {'axis': 'z', 'range': 6, 'speed': 2.7, 'radius': 1, 'phase': 0.4, 'zone': 'z3'}, [0.3, 2, 2]),
    ('saw_roll_z3_2', [18, 0.9, -52], {'axis': 'z', 'range': 6, 'speed': 2.7, 'radius': 1, 'phase': 2.0, 'zone': 'z3'}, [0.3, 2, 2]),

    # Player Spawn (NW Plaza promenade facing East across plaza toward Vault Tower & Player Base)
    ('spawn_player', [-38, 0.8, -4], {'yaw': -1.5, 'zone': 'hub'}, None),

    # Loot Spawns (Z1=6, Z2=6, Z3=5)
    ('spawn_z1_1', [-66, 0.5, 20], {'zone': 'z1'}, None),
    ('spawn_z1_2', [-88, 0.5, 8], {'zone': 'z1'}, None),
    ('spawn_z1_3', [-103, 0.5, 9], {'zone': 'z1'}, None),
    ('spawn_z1_4', [-83, 0.5, 31], {'zone': 'z1'}, None),
    ('spawn_z1_5', [-103, 0.5, 20], {'zone': 'z1'}, None),
    ('spawn_z1_6', [-103, 0.5, 31], {'zone': 'z1'}, None),
    ('spawn_z2_1', [-84, 0.5, -23], {'zone': 'z2'}, None),
    ('spawn_z2_2', [-44, 0.5, -23], {'zone': 'z2'}, None),
    ('spawn_z2_3', [-85, 0.5, -38], {'zone': 'z2'}, None),
    ('spawn_z2_4', [-56, 3.5, -38], {'zone': 'z2'}, None),
    ('spawn_z2_5', [-84, 0.5, -50], {'zone': 'z2'}, None),
    ('spawn_z2_6', [-44, 0.5, -50], {'zone': 'z2'}, None),
    ('spawn_z3_1', [0, 1.0, -54], {'zone': 'z3'}, None),
    ('spawn_z3_2', [-22, 0.5, -38], {'zone': 'z3'}, None),
    ('spawn_z3_3', [22, 0.5, -38], {'zone': 'z3'}, None),
    ('spawn_z3_4', [-22, 0.5, -65], {'zone': 'z3'}, None),
    ('spawn_z3_5', [22, 0.5, -65], {'zone': 'z3'}, None),

    # Spotlights (5 total)
    ('spotlight_z1_1', [-74, 0.05, 20], {'axis': 'z', 'range': 4.5, 'speed': 1.1, 'radius': 3.2, 'zone': 'z1'}, [6.24, 0.08, 6.4]),
    ('spotlight_z2_1', [-66, 0.05, -22], {'axis': 'x', 'range': 4.5, 'speed': 1.4, 'radius': 3.6, 'zone': 'z2'}, [7.02, 0.08, 7.2]),
    ('spotlight_z2_2', [-56, 0.05, -48], {'axis': 'x', 'range': 4.5, 'speed': 1.5, 'radius': 3.6, 'zone': 'z2'}, [7.02, 0.08, 7.2]),
    ('spotlight_z3_1', [-8, 0.05, -42], {'axis': 'x', 'range': 6, 'speed': 1.6, 'radius': 3.8, 'zone': 'z3'}, [7.41, 0.08, 7.6]),
    ('spotlight_z3_2', [8, 0.05, -65], {'axis': 'x', 'range': 6, 'speed': 1.7, 'radius': 3.8, 'zone': 'z3'}, [7.41, 0.08, 7.6]),

    # Crumble Tiles (8 total: 0.4s shake warning, 3.0s respawn with pop)
    ('tile_crumble_z1_1', [-81.0, 0.25, 20], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z1'}, [1.8, 0.25, 2.4]),
    ('tile_crumble_z1_2', [-83.2, 0.25, 20], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z1'}, [1.8, 0.25, 2.4]),
    ('tile_crumble_z1_3', [-85.4, 0.25, 20], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z1'}, [1.8, 0.25, 2.4]),
    ('tile_crumble_z1_4', [-87.6, 0.25, 20], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z1'}, [1.8, 0.25, 2.4]),
    ('tile_crumble_z2_1', [-78.0, 0.3, -38.0], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z2'}, [2.3, 0.25, 1.8]),
    ('tile_crumble_z2_2', [-78.0, 0.3, -40.2], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z2'}, [2.3, 0.25, 1.8]),
    ('tile_crumble_z2_3', [-78.0, 0.3, -42.4], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z2'}, [2.3, 0.25, 1.8]),
    ('tile_crumble_z2_4', [-78.0, 0.3, -44.6], {'warningDuration': 0.4, 'respawnDuration': 3.0, 'zone': 'z2'}, [2.3, 0.25, 1.8]),

    # Warden Patrol Waypoints
    ('warden_wp_1', [-16, 0, -40], {'zone': 'z3'}, None),
    ('warden_wp_2', [16, 0, -40], {'zone': 'z3'}, None),
    ('warden_wp_3', [20, 0, -52], {'zone': 'z3'}, None),
    ('warden_wp_4', [16, 0, -64], {'zone': 'z3'}, None),
    ('warden_wp_5', [-16, 0, -64], {'zone': 'z3'}, None),
    ('warden_wp_6', [-20, 0, -52], {'zone': 'z3'}, None),
]

RIVAL_COLORS = [TEAL, CYAN, BLUE, ORANGE, MAGENTA, LIME, PURPLE, CRIMSON]


def rival_color(name):
    if "vip" in name:
        return GOLD
    digits = ""
    for ch in name.replace("rival_base_", ""):
        if ch.isdigit():
            digits += ch
        else:
            break
    idx = int(digits) - 1 if digits else 0
    return RIVAL_COLORS[idx % len(RIVAL_COLORS)]


def build_zone_gate(name, pos, width, height, accent, trim, yaw=0.0):
    """Tall readable entrance arch marking a zone transition."""
    hw = width * 0.5
    parts = [
        part_box(name + "_post_l", (-hw, height * 0.5, 0), (0.9, height, 0.9), SLATE_LIGHT, MAT, bevel=0.0),
        part_box(name + "_post_r", (hw, height * 0.5, 0), (0.9, height, 0.9), SLATE_LIGHT, MAT, bevel=0.0),
        part_box(name + "_stripe_l", (-hw, height * 0.5, -0.47), (0.4, height * 0.82, 0.05), accent, MAT, bevel=0.0),
        part_box(name + "_stripe_r", (hw, height * 0.5, -0.47), (0.4, height * 0.82, 0.05), accent, MAT, bevel=0.0),
        part_box(name + "_beam", (0, height - 0.35, 0), (width + 1.2, 0.9, 1.0), accent, MAT, bevel=0.0),
        part_box(name + "_signboard", (0, height + 0.65, 0), (width * 0.72, 1.35, 0.36), INK, MAT, bevel=0.0),
        part_box(name + "_sign_face", (0, height + 0.65, 0), (width * 0.66, 1.12, 0.40), trim, MAT, bevel=0.0),
    ]
    obj = mesh_node(name, pos, parts, {"zone": zone_of_node(name, pos)})
    if yaw != 0.0:
        obj.rotation_euler = (0.0, 0.0, yaw)
    return obj


def build_vault_landmark(name, pos):
    """30 m tall gold & navy Deep Vault landmark tower visible from every island."""
    parts = [
        part_box(name + "_tower_base", (0, 10.0, 0), (13.0, 20.0, 2.8), Z3_WALL, MAT, bevel=0.0),
        part_box(name + "_tower_pillar_l", (-5.8, 11.0, -0.6), (2.0, 22.0, 2.8), Z3_ACCENT, MAT, bevel=0.0),
        part_box(name + "_tower_pillar_r", (5.8, 11.0, -0.6), (2.0, 22.0, 2.8), Z3_ACCENT, MAT, bevel=0.0),
        part_box(name + "_crown_beam", (0, 22.0, -0.2), (14.6, 2.2, 3.0), GOLD2, MAT, bevel=0.0),
        part_box(name + "_spire", (0, 25.0, 0), (6.0, 4.2, 2.2), Z3_ACCENT, MAT, bevel=0.0),
        part_box(name + "_needle", (0, 28.5, 0), (1.8, 3.0, 1.8), GOLD2, MAT, bevel=0.0),
        part_cyl(name + "_door_ring", (0, 6.2, 1.55), 5.0, 0.8, Z3_ACCENT, MAT, segments=14, axis="z"),
        part_cyl(name + "_door_core", (0, 6.2, 1.65), 3.9, 0.7, GOLD2, MAT, segments=12, axis="z"),
        part_cyl(name + "_door_hub", (0, 6.2, 1.98), 1.3, 0.6, Z3_WALL, MAT, segments=10, axis="z"),
        part_box(name + "_spoke_h", (0, 6.2, 2.02), (7.0, 0.55, 0.25), INK, MAT, bevel=0.0),
        part_box(name + "_spoke_v", (0, 6.2, 2.02), (0.55, 7.0, 0.25), INK, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, {"zone": "z3"})


def build_home_plot_border(name, pos):
    """Raised warm-white & green plot frame lifted cleanly with zero corner overlap."""
    parts = [
        part_box(name + "_plinth", (0, 0.04, 0), (17.6, 0.08, 15.6), HUB_FLOOR, MAT, bevel=0.0),
        part_box(name + "_edge_n", (0, 0.06, -8.1), (18.4, 0.12, 0.35), HUB_ACCENT, MAT, bevel=0.0),
        part_box(name + "_edge_s", (0, 0.06, 8.1), (18.4, 0.12, 0.35), HUB_ACCENT, MAT, bevel=0.0),
        part_box(name + "_edge_w", (-9.1, 0.06, 0), (0.35, 0.12, 15.6), HUB_ACCENT, MAT, bevel=0.0),
        part_box(name + "_edge_e", (9.1, 0.06, 0), (0.35, 0.12, 15.6), HUB_ACCENT, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts, {"zone": "hub"})


def build_map_dressing():
    """Hub-and-Spokes zone gates, 30 m Gold Tower + beacon, plaza fountain, home arrows, and zone props."""
    # 1. Towering 30 m Deep Vault landmark behind z3 north wall + beacon crest
    build_vault_landmark("deco_vault_landmark", (0, 0, -70.0))
    mesh_node(
        "deco_vault_beacon",
        (0, 29.0, -70.0),
        [
            part_diamond("beacon_core", (0, 0, 0), 1.6, 1.9, GOLD, MAT),
            part_box("beacon_arm_e", (1.6, 0, 0), (1.4, 0.45, 0.45), Z3_ACCENT, MAT, bevel=0.0),
            part_box("beacon_arm_w", (-1.6, 0, 0), (1.4, 0.45, 0.45), Z3_ACCENT, MAT, bevel=0.0),
            part_box("beacon_arm_n", (0, 0, -1.6), (0.45, 0.45, 1.4), MAGENTA, MAT, bevel=0.0),
            part_box("beacon_arm_s", (0, 0, 1.6), (0.45, 0.45, 1.4), MAGENTA, MAT, bevel=0.0),
        ],
        {"zone": "z3"},
    )

    # 2. Central Plaza Fountain Spire Crest atop col_wall_plaza_fountain (basin height 2.2m)
    mesh_node(
        "deco_plaza_fountain",
        (0, 2.2, 12.0),
        [
            part_cyl("fountain_spire", (0, 0.75, 0), 0.38, 1.5, Z3_ACCENT, MAT, segments=8, axis="y"),
            part_diamond("fountain_crest", (0, 1.85, 0), 0.72, 0.85, HUB_ACCENT, MAT),
        ],
        {"zone": "hub"},
    )

    # 3. Zone entrance gates
    build_zone_gate("deco_gate_z1", (-60.0, 0, 20.0), 7.6, 5.4, Z1_ACCENT, Z1_FLOOR, yaw=math.pi * 0.5)
    build_zone_gate("deco_gate_z2", (-78.0, 0, -16.0), 8.2, 5.6, Z2_ACCENT, Z2_FLOOR, yaw=0.0)
    build_zone_gate("deco_gate_z3", (0, 0, -30.0), 8.8, 6.0, Z3_ACCENT, Z3_WALL, yaw=0.0)

    # 4. Floor language: green homeward arrows (on bridges leading back toward Home Plaza)
    arrow_parts = []
    # Bridge 1 (Lobby -> Hub, pointing +X)
    for i, x in enumerate((-57.5, -51.0)):
        arrow_parts.append(part_box(f"arr_b1_u_{i}", (x, DECAL_LIFT + 0.02, 19.45), (0.90, 0.04, 0.26), HUB_ACCENT, MAT, bevel=0.0, yaw=0.58))
        arrow_parts.append(part_box(f"arr_b1_d_{i}", (x, DECAL_LIFT + 0.02, 20.55), (0.90, 0.04, 0.26), HUB_ACCENT, MAT, bevel=0.0, yaw=-0.58))
    # Bridge 2 (Laser Hall -> Lobby, pointing +Z)
    for i, z in enumerate((-11.0, -3.0)):
        arrow_parts.append(part_box(f"arr_b2_l_{i}", (-78.52, DECAL_LIFT + 0.02, z), (0.26, 0.04, 0.90), HUB_ACCENT, MAT, bevel=0.0, yaw=0.58))
        arrow_parts.append(part_box(f"arr_b2_r_{i}", (-77.48, DECAL_LIFT + 0.02, z), (0.26, 0.04, 0.90), HUB_ACCENT, MAT, bevel=0.0, yaw=-0.58))
    # Bridge 3 Spine (Vault -> Hub, pointing +Z)
    for i, z in enumerate((-26.0, -18.0)):
        arrow_parts.append(part_box(f"arr_b3_l_{i}", (-0.52, DECAL_LIFT + 0.02, z), (0.26, 0.04, 0.90), HUB_ACCENT, MAT, bevel=0.0, yaw=0.58))
        arrow_parts.append(part_box(f"arr_b3_r_{i}", (0.52, DECAL_LIFT + 0.02, z), (0.26, 0.04, 0.90), HUB_ACCENT, MAT, bevel=0.0, yaw=-0.58))
    mesh_node("deco_home_arrows", (0, 0, 0), arrow_parts, {"zone": "hub"})

    # 5. Floor hazard chevrons under major laser lanes (lifted DECAL_LIFT >= 2cm)
    chev_parts = []
    for idx, (cx, cz) in enumerate(((-76, 30), (-90, 30), (-78, -30), (-66, -49), (0, -40), (0, -46))):
        for k in range(-2, 3):
            sw = YELLOW if k % 2 == 0 else INK
            chev_parts.append(part_box(f"chev_{idx}_{k}", (cx + k * 1.8, DECAL_LIFT + 0.015, cz), (1.2, 0.03, 0.55), sw, MAT, bevel=0.0))
    mesh_node("deco_hazard_chevrons", (0, 0, 0), chev_parts, {"zone": "z2"})

    # 6. Zone 1 dressing: velvet stanchions + potted plants along Lobby edges
    z1_props = []
    for idx, (x, z) in enumerate(((-64, 5), (-64, 35), (-106, 5), (-106, 35))):
        z1_props.append(part_box(f"pot_{idx}", (x, 0.32, z), (0.75, 0.64, 0.75), BROWN, MAT, bevel=0.0))
        z1_props.append(part_box(f"leaf_{idx}", (x, 0.92, z), (1.05, 0.72, 1.05), GREEN2, MAT, bevel=0.0))
    for idx, z in enumerate((15.0, 25.0)):
        for j, x in enumerate((-64.0, -70.0)):
            z1_props.append(part_cyl(f"stanchion_{idx}_{j}", (x, 0.5, z), 0.10, 1.0, GOLD, MAT, segments=6, axis="y"))
        z1_props.append(part_box(f"rope_{idx}", (-67.0, 0.85, z), (6.0, 0.12, 0.12), CRIMSON, MAT, bevel=0.0))
    mesh_node("deco_z1_props", (0, 0, 0), z1_props, {"zone": "z1"})

    # 7. Zone 2 dressing: catwalk railings along col_wall_z2_catwalk (-56, 2.75, -38) [6.5, 0.5, 13]
    z2_rails = [
        part_box("rail_w", (-59.15, 3.45, -38.0), (0.16, 0.9, 12.6), Z2_ACCENT, MAT, bevel=0.0),
        part_box("rail_e", (-52.85, 3.45, -38.0), (0.16, 0.9, 12.6), Z2_ACCENT, MAT, bevel=0.0),
        part_box("rail_n", (-56.0, 3.45, -44.35), (6.10, 0.9, 0.16), Z2_ACCENT, MAT, bevel=0.0),
    ]
    mesh_node("deco_z2_railings", (0, 0, 0), z2_rails, {"zone": "z2"})


def arena_main():
    global MIN_BEVEL, CHECK_COPLANAR
    MIN_BEVEL = 0.03
    CHECK_COPLANAR = True
    clear_scene()
    get_or_create_palette_material()

    for name, pos, extras, size in ARENA_CONTRACT:
        obj = None

        if name.startswith("spawn_") or name.startswith("warden_wp_") or name.startswith("bot_wp_") or name.startswith("zone_bounds_"):
            add_waypoint(name, pos, extras)
            continue

        if name in ("hub_safe_zone", "launch_hub", "launch_vault"):
            add_empty(name, pos, extras)
            continue

        if name.startswith("col_wall_"):
            if name.endswith("_floor"):
                obj = build_floor(name, pos, size)
            elif name == "col_wall_plaza_fountain":
                obj = build_plaza_fountain(name, pos, size)
            elif "_pillar_" in name:
                style = "octagon" if "_z3_" in name or "fountain" in name else "square"
                obj = build_pillar(name, pos, size, style=style)
            elif "catwalk" in name or "dais" in name:
                obj = build_deck(name, pos, size, extras={})
            elif "_ramp_" in name:
                obj = build_step_node(name, pos, size)
            else:
                obj = build_wall(name, pos, size, merlons=("div" in name or "north" in name))
            set_extras(obj, extras)
            continue

        if name.startswith("plat_move_"):
            obj = build_moving_platform(name, pos, size, extras)
            continue

        if name == "rebirth_shortcut_gate":
            obj = build_rebirth_gate(name, pos, size, extras)
            continue

        if name == "black_market_kiosk":
            obj = build_booth(name, pos, size, "black_market")
            set_extras(obj, extras)
            continue

        if name.startswith("build_"):
            if name.startswith("build_carry"):
                obj = build_carry(name, pos, size)
            elif name == "build_floor2_deck":
                obj = build_deck(name, pos, size)
            elif name.startswith("build_floor2_step_"):
                obj = build_stair(name, pos, size)
            elif name == "build_launch":
                obj = build_launch_base(name, pos, size)
            elif "_ring" in name:
                obj = build_ring(name, pos, size)
            elif name.startswith("build_walls_gate_"):
                obj = build_gate_wall(name, pos, size, -1 if name.endswith("_r") else 1)
            else:
                obj = build_plain_wall(name, pos, size)
            set_extras(obj, extras)
            continue

        if name.startswith("pad_"):
            obj = build_pad_node(name, pos, size)
            set_extras(obj, extras)
            continue

        if name.startswith("pedestal_"):
            slot = int(extras.get("slotIndex", 0))
            obj = build_pedestal(name, pos, size, slot)
            set_extras(obj, extras)
            continue

        if name.startswith("rival_base_"):
            color = rival_color(name)
            if "_pillar_" in name:
                obj = build_rival_pillar(name, pos, size, color)
            else:
                obj = build_rival_base(name, pos, size, color, is_vip=("vip" in name))
            set_extras(obj, extras)
            continue

        if name.startswith("deco_"):
            if name == "deco_hub_dais":
                obj = build_hub_dais(name, pos, size)
            elif name == "deco_hub_runner":
                obj = build_hub_runner(name, pos, size)
            elif name == "deco_safe_strip":
                obj = build_safe_strip(name, pos, size)
            elif name == "deco_home_plot":
                obj = build_home_plot_border(name, pos)
            elif name.startswith("deco_vip_col"):
                obj = build_vip_column(name, pos, size)
            else:
                obj = build_vip_deck(name, pos, size)
            set_extras(obj, extras)
            continue

        if name.startswith("egg_"):
            obj = build_egg(name, pos, size, str(extras.get("tier", "common")))
            set_extras(obj, extras)
            continue

        if name.startswith("grapple_"):
            obj = build_grapple(name, pos, size, float(extras.get("grappleRange", 18.0)))
            set_extras(obj, extras)
            continue

        if name.startswith("laser_move_"):
            obj = hazard_beam(name, pos, size)
            set_extras(obj, extras)
            continue

        if name.startswith("saw_roll_"):
            axis = str(extras.get("axis", "x"))
            radius = float(extras["radius"]) if "radius" in extras else (size[1] * 0.5 if axis == "z" else size[0] * 0.5)
            thickness = size[2] if axis == "x" else size[0]
            obj = hazard_saw(name, pos, radius, thickness, axis=axis)
            set_extras(obj, extras)
            continue

        if name.startswith("spotlight_"):
            obj = hazard_spotlight(name, pos, size)
            set_extras(obj, extras)
            continue

        if name.startswith("tile_crumble_"):
            obj = hazard_crumble(name, pos, size, swatch=CREAM if "_z2_" in name else LIGHT)
            set_extras(obj, extras)
            continue

        if name.startswith("ad_booth_"):
            obj = build_booth(name, pos, size, str(extras.get("action", "ad_2x")))
            set_extras(obj, extras)
            continue

        if name == "rebirth_portal":
            obj = build_portal(name, pos, size)
            set_extras(obj, extras)
            continue

        raise ValueError(f"arena_main has no builder for {name}")

    build_map_dressing()

    names = {o.name for o in bpy.data.objects}
    missing = [entry[0] for entry in ARENA_CONTRACT if entry[0] not in names]
    if missing:
        raise RuntimeError(f"arena contract nodes missing: {missing}")

    # Runtime bounds must land exactly on the contract world box. The loader
    # derives collider, pad, pedestal and hazard bounds from these meshes.
    bpy.context.view_layer.update()
    def runtime_critical(entry):
        node_name, _node_pos, extras, _node_size = entry
        if node_name.startswith(("col_wall_", "pad_", "pedestal_")):
            return True
        if node_name.startswith(("laser_move_", "saw_roll_", "spotlight_", "tile_crumble_")):
            return True
        if node_name.startswith("build_"):
            return bool(extras.get("isCollider"))
        return False

    for entry in ARENA_CONTRACT:
        node_name, node_pos, extras, node_size = entry
        if not runtime_critical(entry):
            continue
        obj = bpy.data.objects.get(node_name)
        if obj is None or obj.type != "MESH" or node_size is None:
            continue
        xs = []
        ys = []
        zs = []
        for v in obj.data.vertices:
            world = obj.matrix_world @ v.co
            xs.append(world.x)
            ys.append(world.z)
            zs.append(-world.y)
        got = (min(xs), min(ys), min(zs), max(xs), max(ys), max(zs))
        expected = (
            node_pos[0] - node_size[0] * 0.5,
            node_pos[1] - node_size[1] * 0.5,
            node_pos[2] - node_size[2] * 0.5,
            node_pos[0] + node_size[0] * 0.5,
            node_pos[1] + node_size[1] * 0.5,
            node_pos[2] + node_size[2] * 0.5,
        )
        delta = max(abs(g - e) for g, e in zip(got, expected))
        if delta > 0.004:
            print(f"[debug] {node_name} loc={tuple(round(v, 3) for v in obj.location)} "
                  f"scale={tuple(round(v, 3) for v in obj.scale)} parent={obj.parent}")
            raise RuntimeError(
                f"{node_name} world bbox {tuple(round(v, 3) for v in got)} "
                f"does not match contract {tuple(round(v, 3) for v in expected)} (delta {delta:.3f})"
            )

    # Enforce zero coplanar top faces across all top-level floor slabs and ground decals
    bpy.context.view_layer.update()
    floor_and_decal_objs = [
        o for o in bpy.data.objects
        if o.type == "MESH" and (o.name.endswith("_floor") or o.name.startswith("deco_"))
    ]
    assert_no_coplanar(floor_and_decal_objs, label="arena_floors_and_decals")

    # Enforce zero non-floor collider / pad / obstacle AABB overlaps
    bpy.context.view_layer.update()
    non_floor_boxes = []
    for o in bpy.data.objects:
        if o.type != "MESH" or not o.data.vertices:
            continue
        if o.name.endswith("_floor") or o.name.startswith(("deco_", "bot_", "spawn_", "warden_wp_")):
            continue
        if o.name.startswith("build_") and not o.get("isCollider"):
            continue
        b = _world_bounds_three(o)
        non_floor_boxes.append((o.name, b))

    for i in range(len(non_floor_boxes)):
        na, a = non_floor_boxes[i]
        for j in range(i + 1, len(non_floor_boxes)):
            nb, b = non_floor_boxes[j]
            ox = min(a[1], b[1]) - max(a[0], b[0])
            oy = min(a[3], b[3]) - max(a[2], b[2])
            oz = min(a[5], b[5]) - max(a[4], b[4])
            if ox > 0.02 and oy > 0.02 and oz > 0.02:
                raise RuntimeError(
                    f"Non-floor AABB overlap between '{na}' and '{nb}': ({ox:.3f}, {oy:.3f}, {oz:.3f})"
                )

    size_bytes = export_glb("arena.glb")
    tris = sum(len(o.data.loop_triangles) if hasattr(o.data, "loop_triangles") else 0 for o in bpy.data.objects if o.type == "MESH")
    print(f"[arena] nodes={len(bpy.data.objects)} tris≈{tris} bytes={size_bytes}")
    MIN_BEVEL = 0.0
    CHECK_COPLANAR = False
    heavy = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        o.data.calc_loop_triangles()
        heavy.append((len(o.data.loop_triangles), o.name))
    heavy.sort(reverse=True)
    print("[arena] heaviest meshes:")
    for count, name in heavy[:30]:
        print(f"  {count:5d}  {name}")


# ---------------------------------------------------------------------------
# Characters: root meshes whose origin is the animation pivot
# ---------------------------------------------------------------------------

CHAR_LOCAL_BBOX = {
    "player_torso": (-0.36, -0.35, -0.19, 0.36, 0.35, 0.19),
    "player_head": (-0.24, -0.215, -0.24, 0.24, 0.215, 0.24),
    "player_arm_l": (-0.165, -0.70, -0.165, 0.165, 0.0, 0.165),
    "player_arm_r": (-0.165, -0.70, -0.165, 0.165, 0.0, 0.165),
    "player_leg_l": (-0.175, -0.72, -0.175, 0.175, 0.0, 0.175),
    "player_leg_r": (-0.175, -0.72, -0.175, 0.175, 0.0, 0.175),
    "player_backpack": (-0.23, -0.26, 0.0, 0.23, 0.26, 0.26),
    "warden_torso": (-0.48, -0.45, -0.26, 0.48, 0.45, 0.26),
    "warden_head": (-0.30, -0.28, -0.39, 0.30, 0.44, 0.30),
    "warden_arm_l": (-0.17, -0.86, -0.17, 0.17, 0.0, 0.17),
    "warden_arm_r": (-0.17, -0.86, -0.17, 0.17, 0.0, 0.17),
    "warden_leg_l": (-0.18, -0.88, -0.18, 0.18, 0.0, 0.18),
    "warden_leg_r": (-0.18, -0.88, -0.18, 0.18, 0.0, 0.18),
    "warden_eye": (-0.20, -0.06, -0.03, 0.20, 0.06, 0.03),
    "warden_siren": (-0.10, -0.07, -0.10, 0.10, 0.07, 0.10),
    "bot_torso": (-0.36, -0.35, -0.19, 0.36, 0.35, 0.19),
    "bot_head": (-0.24, -0.215, -0.24, 0.24, 0.215, 0.24),
    "bot_leg": (-0.175, -0.72, -0.175, 0.175, 0.0, 0.175),
    "bot_arm": (-0.165, -0.70, -0.165, 0.165, 0.0, 0.165),
    "bot_hat": (-0.26, 0.0, -0.26, 0.26, 0.28, 0.26),
}

RELIC_LOCAL_BBOX = {
    "relic_gold_bar": (-0.375, -0.17, -0.21, 0.375, 0.17, 0.21),
    "relic_jade_idol": (-0.277, -0.39, -0.32, 0.277, 0.39, 0.32),
    "relic_silver_crown": (-0.42, -0.28, -0.42, 0.42, 0.28, 0.42),
    "relic_cyber_core": (-0.28, -0.28, -0.28, 0.28, 0.28, 0.28),
    "relic_ruby_chalice": (-0.34, -0.36, -0.34, 0.34, 0.36, 0.34),
    "relic_plasma_orb": (-0.376, -0.42, -0.357, 0.376, 0.42, 0.357),
    "relic_void_diamond": (-0.34, -0.64, -0.323, 0.34, 0.64, 0.323),
    "relic_quantum_relic": (-0.31, -0.31, -0.31, 0.31, 0.31, 0.31),
    "relic_mythic_egg": (-0.429, -0.48, -0.408, 0.429, 0.48, 0.408),
}


def local_bbox_three(obj):
    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.z for v in obj.data.vertices]
    zs = [-v.co.y for v in obj.data.vertices]
    return (min(xs), min(ys), min(zs), max(xs), max(ys), max(zs))


STRICT_BBOX = True


def assert_local_bbox(obj, expected, tol=0.004):
    got = local_bbox_three(obj)
    delta = max(abs(g - e) for g, e in zip(got, expected))
    if delta > tol:
        msg = (
            f"{obj.name} local bbox {tuple(round(v, 3) for v in got)} "
            f"does not match {expected} (delta {delta:.3f})"
        )
        if STRICT_BBOX:
            raise RuntimeError(msg)
        print(f"[bbox] {msg}")


def build_player_torso(name, pos):
    parts = [
        # WHITE7 allows runtime vertex-color tinting of shirt color while keeping trim/belt palette colors
        part_box(name + "_jacket", (0, 0.02, 0), (0.72, 0.66, 0.38), WHITE7, MAT, bevel=0.04),
        part_box(name + "_collar", (0, 0.31, -0.16), (0.36, 0.08, 0.06), SLATE_LIGHT, MAT, bevel=0.015),
        part_box(name + "_belt", (0, -0.29, 0), (0.72, 0.10, 0.38), INK, MAT, bevel=0.015),
        part_box(name + "_buckle", (0, -0.29, -0.182), (0.16, 0.10, 0.016), GOLD, MAT, bevel=0.008),
    ]
    return mesh_node(name, pos, parts)


def build_player_head(name, pos):
    parts = [
        part_box(name + "_skull", (0, 0, 0), (0.48, 0.43, 0.48), SKIN, MAT, bevel=0.045),
        # Thief eye mask wrap (sits cleanly behind the face decal quad on front -Z)
        part_box(name + "_mask_band", (0, 0.03, 0.015), (0.48, 0.14, 0.45), INK, MAT, bevel=0.01),
    ]
    return mesh_node(name, pos, parts)


def build_player_arm(name, pos, side):
    # Origin at shoulder (y=0); hangs downward to y=-0.70
    parts = [
        part_box(name + "_sleeve", (0, -0.26, 0), (0.33, 0.52, 0.33), WHITE7, MAT, bevel=0.03),
        part_box(name + "_cuff", (0, -0.53, 0), (0.31, 0.06, 0.31), INK, MAT, bevel=0.01),
        part_box(name + "_glove", (0, -0.62, 0), (0.30, 0.16, 0.30), SKIN, MAT, bevel=0.025),
    ]
    return mesh_node(name, pos, parts)


def build_player_leg(name, pos, side):
    # Origin at hip (y=0); hangs downward to y=-0.72
    parts = [
        part_box(name + "_trouser", (0, -0.28, 0), (0.35, 0.56, 0.35), WHITE7, MAT, bevel=0.03),
        part_box(name + "_boot", (0, -0.62, 0), (0.34, 0.16, 0.35), INK, MAT, bevel=0.02),
        part_box(name + "_sole", (0, -0.71, 0), (0.33, 0.02, 0.34), SLATE_DARK, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_player_backpack(name, pos):
    # Origin at front attachment (z=0) so scaling bulges backward (+Z)
    parts = [
        part_box(name + "_sack", (0, 0, 0.13), (0.46, 0.52, 0.26), BROWN, MAT, bevel=0.045),
        part_box(name + "_flap", (0, 0.16, 0.14), (0.44, 0.12, 0.24), GOLD2, MAT, bevel=0.02),
        part_box(name + "_lock", (0, 0.06, 0.25), (0.12, 0.12, 0.02), GOLD, MAT, bevel=0.01),
    ]
    return mesh_node(name, pos, parts)


def build_cosmetic_hats():
    # Origin at top of head (0, 0, 0) local to head top
    hats = [
        mesh_node("hat_beanie", (0, 0, 0), [
            part_box("hat_beanie_cuff", (0, 0.04, 0), (0.52, 0.10, 0.52), INK, MAT, bevel=0.02),
            part_box("hat_beanie_dome", (0, 0.14, 0), (0.48, 0.14, 0.48), CRIMSON, MAT, bevel=0.04),
            part_box("hat_beanie_pom", (0, 0.24, 0), (0.12, 0.10, 0.12), WHITE, MAT, bevel=0.02),
        ]),
        mesh_node("hat_cap", (0, 0, 0), [
            part_box("hat_cap_crown", (0, 0.09, 0), (0.50, 0.16, 0.50), BLUE6, MAT, bevel=0.03),
            part_box("hat_cap_brim", (0, 0.03, -0.28), (0.46, 0.04, 0.20), INK, MAT, bevel=0.01),
        ]),
        mesh_node("hat_tophat", (0, 0, 0), [
            part_box("hat_tophat_brim", (0, 0.02, 0), (0.64, 0.04, 0.64), INK, MAT, bevel=0.01),
            part_box("hat_tophat_band", (0, 0.08, 0), (0.46, 0.08, 0.46), GOLD, MAT, bevel=0.01),
            part_box("hat_tophat_top", (0, 0.24, 0), (0.44, 0.28, 0.44), INK, MAT, bevel=0.02),
        ]),
        mesh_node("hat_crown", (0, 0, 0), [
            part_box("hat_crown_band", (0, 0.06, 0), (0.50, 0.10, 0.50), GOLD, MAT, bevel=0.015),
            part_box("hat_crown_p1", (-0.18, 0.15, -0.18), (0.10, 0.10, 0.10), GOLD2, MAT, bevel=0.0),
            part_box("hat_crown_p2", (0.18, 0.15, -0.18), (0.10, 0.10, 0.10), GOLD2, MAT, bevel=0.0),
            part_box("hat_crown_p3", (-0.18, 0.15, 0.18), (0.10, 0.10, 0.10), GOLD2, MAT, bevel=0.0),
            part_box("hat_crown_p4", (0.18, 0.15, 0.18), (0.10, 0.10, 0.10), GOLD2, MAT, bevel=0.0),
            part_box("hat_crown_gem", (0, 0.07, -0.255), (0.09, 0.08, 0.02), RUBY, MAT, bevel=0.0),
        ]),
        mesh_node("hat_hood", (0, 0, 0), [
            part_box("hat_hood_wrap", (0, 0.08, 0.02), (0.54, 0.20, 0.54), PURPLE, MAT, bevel=0.03),
            part_box("hat_hood_trim", (0, 0.02, -0.25), (0.44, 0.06, 0.04), CYAN, MAT, bevel=0.0),
        ]),
    ]
    return hats


def build_warden_torso(name, pos):
    parts = [
        part_box(name + "_uniform", (0, 0, 0), (0.96, 0.90, 0.52), NAVY, MAT, bevel=0.04),
        part_box(name + "_shirt", (0, 0.18, -0.255), (0.24, 0.36, 0.015), WHITE, MAT, bevel=0.0),
        part_box(name + "_tie", (0, 0.14, -0.262), (0.08, 0.30, 0.01), INK, MAT, bevel=0.0),
        part_box(name + "_badge", (-0.24, 0.18, -0.26), (0.16, 0.16, 0.02), GOLD, MAT, bevel=0.01),
        part_box(name + "_belt", (0, -0.34, 0), (0.94, 0.12, 0.51), INK, MAT, bevel=0.015),
        part_box(name + "_buckle", (0, -0.34, -0.26), (0.16, 0.12, 0.02), GOLD, MAT, bevel=0.008),
        part_box(name + "_pauldron_l", (-0.42, 0.36, 0), (0.12, 0.14, 0.48), GOLD2, MAT, bevel=0.02),
        part_box(name + "_pauldron_r", (0.42, 0.36, 0), (0.12, 0.14, 0.48), GOLD2, MAT, bevel=0.02),
    ]
    return mesh_node(name, pos, parts)


def build_warden_head(name, pos):
    parts = [
        part_box(name + "_skull", (0, 0, 0), (0.58, 0.56, 0.58), SKIN, MAT, bevel=0.035),
        part_box(name + "_brow", (0, 0.12, -0.29), (0.46, 0.08, 0.03), INK, MAT, bevel=0.0),
        part_box(name + "_cap_band", (0, 0.24, 0), (0.60, 0.10, 0.60), INK, MAT, bevel=0.015),
        part_box(name + "_cap_crown", (0, 0.35, 0.01), (0.58, 0.18, 0.58), NAVY, MAT, bevel=0.025),
        part_box(name + "_cap_visor", (0, 0.19, -0.33), (0.52, 0.05, 0.12), INK, MAT, bevel=0.01),
        part_box(name + "_cap_badge", (0, 0.34, -0.29), (0.14, 0.12, 0.02), GOLD, MAT, bevel=0.005),
    ]
    return mesh_node(name, pos, parts)


def build_warden_arm(name, pos, side):
    # Origin at shoulder (y=0); hangs downward to y=-0.86
    parts = [
        part_box(name + "_sleeve", (0, -0.34, 0), (0.34, 0.68, 0.34), NAVY, MAT, bevel=0.025),
        part_box(name + "_cuff", (0, -0.69, 0), (0.31, 0.06, 0.31), GOLD2, MAT, bevel=0.01),
        part_box(name + "_glove", (0, -0.79, 0), (0.30, 0.14, 0.30), INK, MAT, bevel=0.02),
    ]
    return mesh_node(name, pos, parts)


def build_warden_leg(name, pos, side):
    # Origin at hip (y=0); hangs downward to y=-0.88
    parts = [
        part_box(name + "_trouser", (0, -0.34, 0), (0.36, 0.68, 0.36), SLATE_DARK, MAT, bevel=0.025),
        part_box(name + "_boot", (0, -0.78, 0), (0.35, 0.20, 0.36), INK, MAT, bevel=0.02),
    ]
    return mesh_node(name, pos, parts)


def build_warden_eye(name, pos):
    parts = [
        part_box(name + "_glow", (0, 0, 0), (0.40, 0.12, 0.06), WHITE, MAT, bevel=0.01),
    ]
    return mesh_node(name, pos, parts)


def build_warden_siren(name, pos):
    parts = [
        part_box(name + "_base", (0, -0.04, 0), (0.20, 0.06, 0.20), INK, MAT, bevel=0.01),
        part_cyl(name + "_dome", (0, 0.03, 0), 0.085, 0.08, WHITE7, MAT, segments=8, axis="y"),
    ]
    return mesh_node(name, pos, parts)


def build_bot_torso(name, pos):
    parts = [
        part_box(name + "_jacket", (0, 0.02, 0), (0.72, 0.66, 0.38), WHITE7, MAT, bevel=0.035),
        part_box(name + "_belt", (0, -0.29, 0), (0.72, 0.10, 0.38), INK, MAT, bevel=0.01),
        part_box(name + "_buckle", (0, -0.29, -0.185), (0.14, 0.09, 0.015), GOLD, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_bot_head(name, pos):
    parts = [
        part_box(name + "_skull", (0, 0, 0), (0.48, 0.43, 0.48), SKIN, MAT, bevel=0.04),
        part_box(name + "_eye_l", (-0.10, 0.03, -0.238), (0.06, 0.07, 0.012), INK, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.10, 0.03, -0.238), (0.06, 0.07, 0.012), INK, MAT, bevel=0.0),
        part_box(name + "_smile", (0, -0.09, -0.238), (0.16, 0.035, 0.012), INK, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_bot_leg(name, pos):
    parts = [
        part_box(name + "_trouser", (0, -0.28, 0), (0.35, 0.56, 0.35), WHITE7, MAT, bevel=0.025),
        part_box(name + "_boot", (0, -0.63, 0), (0.34, 0.18, 0.35), INK, MAT, bevel=0.02),
    ]
    return mesh_node(name, pos, parts)


def build_bot_arm(name, pos):
    parts = [
        part_box(name + "_sleeve", (0, -0.26, 0), (0.33, 0.52, 0.33), WHITE7, MAT, bevel=0.025),
        part_box(name + "_glove", (0, -0.60, 0), (0.30, 0.20, 0.30), SKIN, MAT, bevel=0.02),
    ]
    return mesh_node(name, pos, parts)


def build_bot_hat(name, pos):
    parts = [
        part_box(name + "_cuff", (0, 0.05, 0), (0.52, 0.10, 0.52), INK, MAT, bevel=0.015),
        part_box(name + "_dome", (0, 0.16, 0), (0.48, 0.16, 0.48), WHITE7, MAT, bevel=0.03),
        part_box(name + "_pom", (0, 0.25, 0), (0.10, 0.06, 0.10), WHITE, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_pet_cub(name, pos):
    """Blocky Pup: box dog with droopy floppy ears, snout, wagging tail."""
    parts = [
        part_box(name + "_body", (0, -0.02, 0.04), (0.42, 0.36, 0.52), BROWN, MAT, bevel=0.03),
        part_box(name + "_head", (0, 0.14, -0.22), (0.38, 0.34, 0.32), GOLD2, MAT, bevel=0.03),
        part_box(name + "_snout", (0, 0.06, -0.40), (0.20, 0.14, 0.12), CREAM, MAT, bevel=0.01),
        part_box(name + "_nose", (0, 0.11, -0.46), (0.08, 0.06, 0.03), INK, MAT, bevel=0.0),
        part_box(name + "_eye_l", (-0.09, 0.20, -0.385), (0.05, 0.06, 0.02), INK, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.09, 0.20, -0.385), (0.05, 0.06, 0.02), INK, MAT, bevel=0.0),
        # Floppy droopy hound ears
        part_box(name + "_ear_l", (-0.24, 0.06, -0.18), (0.10, 0.28, 0.14), BROWN, MAT, bevel=0.01, roll=0.22),
        part_box(name + "_ear_r", (0.24, 0.06, -0.18), (0.10, 0.28, 0.14), BROWN, MAT, bevel=0.01, roll=-0.22),
        part_box(name + "_leg_fl", (-0.14, -0.24, -0.14), (0.12, 0.16, 0.12), GOLD2, MAT, bevel=0.0),
        part_box(name + "_leg_fr", (0.14, -0.24, -0.14), (0.12, 0.16, 0.12), GOLD2, MAT, bevel=0.0),
        part_box(name + "_leg_bl", (-0.14, -0.24, 0.18), (0.12, 0.16, 0.12), BROWN, MAT, bevel=0.0),
        part_box(name + "_leg_br", (0.14, -0.24, 0.18), (0.12, 0.16, 0.12), BROWN, MAT, bevel=0.0),
        part_box(name + "_tail", (0, 0.12, 0.34), (0.10, 0.22, 0.10), GOLD2, MAT, bevel=0.01, pitch=-0.55),
    ]
    return mesh_node(name, pos, parts)


def build_pet_kitty(name, pos):
    """Mint Kitty: sleek cat with big head, tall pointed triangular ears, long upright tail."""
    parts = [
        part_box(name + "_body", (0, -0.06, 0.06), (0.30, 0.28, 0.44), MINT, MAT, bevel=0.03),
        part_box(name + "_head", (0, 0.16, -0.16), (0.44, 0.36, 0.36), MINT, MAT, bevel=0.035),
        part_box(name + "_cheek", (0, 0.08, -0.34), (0.24, 0.10, 0.03), WHITE, MAT, bevel=0.0),
        part_box(name + "_nose", (0, 0.12, -0.36), (0.06, 0.05, 0.02), PINK, MAT, bevel=0.0),
        part_box(name + "_eye_l", (-0.11, 0.20, -0.345), (0.06, 0.07, 0.02), INK, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.11, 0.20, -0.345), (0.06, 0.07, 0.02), INK, MAT, bevel=0.0),
        # Tall pointy triangular ears
        part_prism(name + "_ear_l", (-0.15, 0.43, -0.15), (0.15, 0.22, 0.12), TEAL, MAT, top_scale=(0.08, 0.18), bevel=0.0),
        part_prism(name + "_ear_r", (0.15, 0.43, -0.15), (0.15, 0.22, 0.12), TEAL, MAT, top_scale=(0.08, 0.18), bevel=0.0),
        part_box(name + "_leg_fl", (-0.10, -0.24, -0.10), (0.10, 0.16, 0.10), WHITE, MAT, bevel=0.0),
        part_box(name + "_leg_fr", (0.10, -0.24, -0.10), (0.10, 0.16, 0.10), WHITE, MAT, bevel=0.0),
        part_box(name + "_leg_bl", (-0.10, -0.24, 0.18), (0.10, 0.16, 0.10), MINT, MAT, bevel=0.0),
        part_box(name + "_leg_br", (0.10, -0.24, 0.18), (0.10, 0.16, 0.10), MINT, MAT, bevel=0.0),
        # Tall curled cat tail
        part_box(name + "_tail_lo", (0, 0.06, 0.30), (0.08, 0.26, 0.08), TEAL, MAT, bevel=0.0, pitch=-0.35),
        part_box(name + "_tail_hi", (0, 0.24, 0.36), (0.08, 0.18, 0.08), MINT, MAT, bevel=0.0, pitch=0.35),
    ]
    return mesh_node(name, pos, parts)


def build_pet_drone(name, pos):
    """Spark Drone: hovering sci-fi cube chassis with big top propeller and glowing lens."""
    parts = [
        part_box(name + "_body", (0, 0, 0), (0.42, 0.32, 0.42), SILVER, MAT, bevel=0.045),
        part_box(name + "_visor", (0, 0.02, -0.215), (0.28, 0.14, 0.03), INK, MAT, bevel=0.0),
        part_box(name + "_eye", (0, 0.02, -0.232), (0.14, 0.08, 0.02), CYAN, MAT, bevel=0.0),
        part_box(name + "_mast", (0, 0.24, 0), (0.08, 0.18, 0.08), SLATE_DARK, MAT, bevel=0.0),
        # Prominent crossed helicopter propeller blades on top
        part_box(name + "_prop_a", (0, 0.34, 0), (0.86, 0.03, 0.12), CYAN, MAT, bevel=0.0, yaw=0.4),
        part_box(name + "_prop_b", (0, 0.355, 0), (0.12, 0.03, 0.86), GOLD2, MAT, bevel=0.0, yaw=0.4),
        part_box(name + "_prop_cap", (0, 0.39, 0), (0.14, 0.05, 0.14), GOLD, MAT, bevel=0.0),
        part_box(name + "_thruster", (0, -0.21, 0), (0.24, 0.10, 0.24), SLATE_MID, MAT, bevel=0.0),
        part_box(name + "_fin_l", (-0.28, 0, 0.06), (0.14, 0.18, 0.24), BLUE6, MAT, bevel=0.0, roll=0.25),
        part_box(name + "_fin_r", (0.28, 0, 0.06), (0.14, 0.18, 0.24), BLUE6, MAT, bevel=0.0, roll=-0.25),
    ]
    return mesh_node(name, pos, parts)


def build_pet_falcon(name, pos):
    """Cyber Falcon: angular swept-wing cybernetic raptor with hooked gold beak."""
    parts = [
        part_box(name + "_body", (0, 0, 0), (0.28, 0.30, 0.46), PURPLE, MAT, bevel=0.03, pitch=-0.25),
        part_box(name + "_chest", (0, -0.02, -0.20), (0.24, 0.22, 0.12), WHITE, MAT, bevel=0.02),
        part_box(name + "_head", (0, 0.20, -0.22), (0.24, 0.22, 0.24), SLATE_DARK, MAT, bevel=0.02),
        part_prism(name + "_beak", (0, 0.16, -0.38), (0.10, 0.10, 0.14), GOLD, MAT, top_scale=(0.2, 0.2), bevel=0.0),
        part_box(name + "_eye_l", (-0.11, 0.22, -0.28), (0.03, 0.05, 0.07), CYAN, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.11, 0.22, -0.28), (0.03, 0.05, 0.07), CYAN, MAT, bevel=0.0),
        # Swept angular V-wings readable from 15m
        part_box(name + "_wing_in_l", (-0.34, 0.10, 0.02), (0.36, 0.06, 0.26), CYAN, MAT, bevel=0.0, roll=0.35, yaw=-0.28),
        part_box(name + "_wing_in_r", (0.34, 0.10, 0.02), (0.36, 0.06, 0.26), CYAN, MAT, bevel=0.0, roll=-0.35, yaw=0.28),
        part_box(name + "_wing_tip_l", (-0.62, 0.18, 0.14), (0.32, 0.05, 0.16), GOLD2, MAT, bevel=0.0, roll=0.15, yaw=-0.45),
        part_box(name + "_wing_tip_r", (0.62, 0.18, 0.14), (0.32, 0.05, 0.16), GOLD2, MAT, bevel=0.0, roll=-0.15, yaw=0.45),
        # Fanned tail stabilizer
        part_box(name + "_tail_l", (-0.10, -0.06, 0.34), (0.14, 0.04, 0.24), CYAN, MAT, bevel=0.0, yaw=0.25),
        part_box(name + "_tail_r", (0.10, -0.06, 0.34), (0.14, 0.04, 0.24), CYAN, MAT, bevel=0.0, yaw=-0.25),
    ]
    return mesh_node(name, pos, parts)


def build_pet_drake(name, pos):
    """Ember Drake: horned crimson-gold baby dragon with dorsal spines & bat wings."""
    parts = [
        part_box(name + "_body", (0, -0.02, 0.02), (0.38, 0.34, 0.50), CRIMSON, MAT, bevel=0.035),
        part_box(name + "_belly", (0, -0.14, -0.02), (0.28, 0.10, 0.42), GOLD2, MAT, bevel=0.015),
        part_box(name + "_head", (0, 0.18, -0.26), (0.30, 0.26, 0.32), RUBY, MAT, bevel=0.03),
        part_box(name + "_horn_l", (-0.11, 0.36, -0.18), (0.06, 0.18, 0.08), GOLD, MAT, bevel=0.0, pitch=0.4),
        part_box(name + "_horn_r", (0.11, 0.36, -0.18), (0.06, 0.18, 0.08), GOLD, MAT, bevel=0.0, pitch=0.4),
        part_box(name + "_eye_l", (-0.14, 0.22, -0.34), (0.03, 0.06, 0.07), YELLOW, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.14, 0.22, -0.34), (0.03, 0.06, 0.07), YELLOW, MAT, bevel=0.0),
        part_box(name + "_wing_l", (-0.42, 0.18, 0.06), (0.44, 0.05, 0.32), ORANGE, MAT, bevel=0.0, roll=0.45),
        part_box(name + "_wing_r", (0.42, 0.18, 0.06), (0.44, 0.05, 0.32), ORANGE, MAT, bevel=0.0, roll=-0.45),
        part_prism(name + "_spine_1", (0, 0.22, 0.02), (0.08, 0.14, 0.12), GOLD, MAT, top_scale=(0.1, 0.1)),
        part_prism(name + "_spine_2", (0, 0.20, 0.18), (0.08, 0.12, 0.12), GOLD, MAT, top_scale=(0.1, 0.1)),
        part_box(name + "_tail", (0, -0.02, 0.38), (0.12, 0.12, 0.30), CRIMSON, MAT, bevel=0.01, pitch=-0.2),
        part_box(name + "_tail_tip", (0, 0.04, 0.52), (0.18, 0.08, 0.12), GOLD, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_pet_wyrm(name, pos):
    """Void Wyrm: floating serpentine ring segments in an S-wave behind a horned head."""
    parts = [
        # Serpent head
        part_box(name + "_head", (0, 0.22, -0.32), (0.34, 0.28, 0.34), VOID, MAT, bevel=0.03),
        part_box(name + "_jaw", (0, 0.11, -0.38), (0.22, 0.09, 0.22), PURPLE, MAT, bevel=0.0),
        part_box(name + "_eye_l", (-0.11, 0.26, -0.49), (0.06, 0.05, 0.02), ROSE, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.11, 0.26, -0.49), (0.06, 0.05, 0.02), ROSE, MAT, bevel=0.0),
        part_prism(name + "_crest_l", (-0.13, 0.42, -0.22), (0.09, 0.22, 0.12), MAGENTA, MAT, top_scale=(0.1, 0.1)),
        part_prism(name + "_crest_r", (0.13, 0.42, -0.22), (0.09, 0.22, 0.12), MAGENTA, MAT, top_scale=(0.1, 0.1)),
        # Floating detached ring segments forming clear undulating wave silhouette
        part_annulus(name + "_seg_1", (-0.08, 0.14, -0.04), 0.11, 0.20, 0.09, PURPLE, MAT, segments=10, plane="xy"),
        part_annulus(name + "_seg_2", (0.10, 0.20, 0.16), 0.10, 0.18, 0.09, MAGENTA, MAT, segments=10, plane="xy"),
        part_annulus(name + "_seg_3", (-0.08, 0.10, 0.36), 0.08, 0.15, 0.08, CYAN, MAT, segments=10, plane="xy"),
        part_diamond(name + "_tail_orb", (0.04, 0.16, 0.56), 0.12, 0.20, ROSE, MAT),
    ]
    return mesh_node(name, pos, parts)


def build_pet_hydra(name, pos):
    """Glitch Hydra: 3-head mythic hydra with separated left, tall center & right necks."""
    parts = [
        part_box(name + "_body", (0, -0.10, 0.04), (0.52, 0.38, 0.56), INDIGO, MAT, bevel=0.04),
        part_box(name + "_belly", (0, -0.24, 0.02), (0.38, 0.10, 0.46), JADE, MAT, bevel=0.015),
        # Center tall neck & head
        part_box(name + "_neck_c", (0, 0.26, -0.10), (0.16, 0.36, 0.16), FOREST, MAT, bevel=0.02),
        part_box(name + "_head_c", (0, 0.50, -0.20), (0.24, 0.20, 0.28), GREEN2, MAT, bevel=0.025),
        part_box(name + "_eye_c", (0, 0.52, -0.345), (0.14, 0.05, 0.02), CYAN, MAT, bevel=0.0),
        part_prism(name + "_horn_c", (0, 0.65, -0.16), (0.08, 0.12, 0.08), GOLD, MAT, top_scale=(0.1, 0.1)),
        # Left diverged neck & head
        part_box(name + "_neck_l", (-0.28, 0.20, -0.06), (0.14, 0.32, 0.14), FOREST, MAT, bevel=0.02, roll=-0.35),
        part_box(name + "_head_l", (-0.42, 0.38, -0.18), (0.22, 0.18, 0.26), MAGENTA, MAT, bevel=0.025, yaw=0.2),
        part_box(name + "_eye_l", (-0.44, 0.40, -0.31), (0.12, 0.05, 0.02), YELLOW, MAT, bevel=0.0, yaw=0.2),
        # Right diverged neck & head
        part_box(name + "_neck_r", (0.28, 0.20, -0.06), (0.14, 0.32, 0.14), FOREST, MAT, bevel=0.02, roll=0.35),
        part_box(name + "_head_r", (0.42, 0.38, -0.18), (0.22, 0.18, 0.26), CYAN, MAT, bevel=0.025, yaw=-0.2),
        part_box(name + "_eye_r", (0.44, 0.40, -0.31), (0.12, 0.05, 0.02), MAGENTA, MAT, bevel=0.0, yaw=-0.2),
        # Stance legs + twin tail prongs
        part_box(name + "_leg_fl", (-0.28, -0.36, -0.14), (0.14, 0.18, 0.14), JADE, MAT, bevel=0.0),
        part_box(name + "_leg_fr", (0.28, -0.36, -0.14), (0.14, 0.18, 0.14), JADE, MAT, bevel=0.0),
        part_box(name + "_leg_bl", (-0.28, -0.36, 0.16), (0.14, 0.18, 0.14), JADE, MAT, bevel=0.0),
        part_box(name + "_leg_br", (0.28, -0.36, 0.16), (0.14, 0.18, 0.14), JADE, MAT, bevel=0.0),
        part_box(name + "_tail_l", (-0.14, -0.06, 0.40), (0.10, 0.10, 0.26), CYAN, MAT, bevel=0.0, yaw=-0.25),
        part_box(name + "_tail_r", (0.14, -0.06, 0.40), (0.10, 0.10, 0.26), MAGENTA, MAT, bevel=0.0, yaw=0.25),
    ]
    return mesh_node(name, pos, parts)


def characters_main():
    clear_scene()
    get_or_create_palette_material()

    nodes = [
        build_player_torso("player_torso", (0, 1.07, 0)),
        build_player_head("player_head", (0, 1.635, 0)),
        build_player_arm("player_arm_l", (-0.535, 1.38, 0), "l"),
        build_player_arm("player_arm_r", (0.535, 1.38, 0), "r"),
        build_player_leg("player_leg_l", (-0.185, 0.72, 0), "l"),
        build_player_leg("player_leg_r", (0.185, 0.72, 0), "r"),
        build_player_backpack("player_backpack", (0, 1.06, 0.20)),
        build_warden_torso("warden_torso", (0, 1.33, 0)),
        build_warden_head("warden_head", (0, 2.09, 0)),
        build_warden_arm("warden_arm_l", (-0.68, 1.70, 0), "l"),
        build_warden_arm("warden_arm_r", (0.68, 1.70, 0), "r"),
        build_warden_leg("warden_leg_l", (-0.26, 0.88, 0), "l"),
        build_warden_leg("warden_leg_r", (0.26, 0.88, 0), "r"),
        build_warden_eye("warden_eye", (0, 2.13, -0.30)),
        build_warden_siren("warden_siren", (0, 2.58, 0)),
        build_bot_torso("bot_torso", (0, 0, 0)),
        build_bot_head("bot_head", (0, 0, 0)),
        build_bot_leg("bot_leg", (0, 0, 0)),
        build_bot_arm("bot_arm", (0, 0, 0)),
        build_bot_hat("bot_hat", (0, 0, 0)),
    ]

    hats = build_cosmetic_hats()

    for obj in nodes:
        assert_local_bbox(obj, CHAR_LOCAL_BBOX[obj.name], tol=0.04)

    size_bytes = export_glb("characters.glb")
    tris = sum(len(o.data.loop_triangles) if hasattr(o.data, "loop_triangles") else 0 for o in bpy.data.objects if o.type == "MESH")
    print(f"[characters] nodes={len(bpy.data.objects)} hats={len(hats)} tris≈{tris} bytes={size_bytes}")


def pets_main():
    clear_scene()
    get_or_create_palette_material()

    pets = [
        build_pet_cub("pet_cub", (0, 0, 0)),
        build_pet_kitty("pet_kitty", (0, 0, 0)),
        build_pet_drone("pet_drone", (0, 0, 0)),
        build_pet_falcon("pet_falcon", (0, 0, 0)),
        build_pet_drake("pet_drake", (0, 0, 0)),
        build_pet_wyrm("pet_wyrm", (0, 0, 0)),
        build_pet_hydra("pet_hydra", (0, 0, 0)),
    ]

    bpy.context.view_layer.update()
    total_tris = 0
    for obj in pets:
        obj.data.calc_loop_triangles()
        pet_tris = len(obj.data.loop_triangles)
        total_tris += pet_tris
        if pet_tris > 600:
            raise RuntimeError(f"Pet mesh '{obj.name}' has {pet_tris} tris (> 600 budget)")

    size_bytes = export_glb("pets.glb")
    print(f"[pets] meshes={len(pets)} tris={total_tris} bytes={size_bytes}")


# ---------------------------------------------------------------------------
# Relics: geometry-only, centred on the origin so every holder can place them
# ---------------------------------------------------------------------------


def build_relic_gold_bar(name, pos):
    parts = [
        part_prism(name + "_ingot", (0, 0, 0), (0.75, 0.34, 0.42), GOLD, MAT, top_scale=(0.86, 0.86), bevel=0.03),
        part_box(name + "_stamp", (0, 0.16, 0), (0.30, 0.02, 0.18), GOLD2, MAT, bevel=0.0),
        part_box(name + "_stamp_core", (0, 0.166, 0), (0.16, 0.008, 0.10), GOLDX, MAT, bevel=0.0),
        part_box(name + "_ridge_l", (-0.355, 0, 0), (0.04, 0.24, 0.40), GOLD2, MAT, bevel=0.0),
        part_box(name + "_ridge_r", (0.355, 0, 0), (0.04, 0.24, 0.40), GOLD2, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_relic_jade_idol(name, pos):
    parts = [
        part_box(name + "_base", (0, -0.33, 0), (0.50, 0.12, 0.60), JADE, MAT, bevel=0.02),
        part_box(name + "_base_trim_f", (0, -0.33, -0.31), (0.44, 0.08, 0.02), GOLD2, MAT, bevel=0.0),
        part_box(name + "_base_trim_b", (0, -0.33, 0.31), (0.44, 0.08, 0.02), GOLD2, MAT, bevel=0.0),
        part_box(name + "_body", (0, -0.02, 0), (0.38, 0.50, 0.38), JADE, MAT, bevel=0.03),
        part_box(name + "_chest", (0, 0.0, -0.192), (0.24, 0.30, 0.012), GOLD2, MAT, bevel=0.0),
        part_box(name + "_head", (0, 0.26, 0), (0.30, 0.26, 0.30), JADE, MAT, bevel=0.025),
        part_box(name + "_crest", (0, 0.38, 0), (0.20, 0.02, 0.30), GOLD2, MAT, bevel=0.0),
        part_box(name + "_eye_l", (-0.06, 0.28, -0.151), (0.04, 0.03, 0.01), GOLDX, MAT, bevel=0.0),
        part_box(name + "_eye_r", (0.06, 0.28, -0.151), (0.04, 0.03, 0.01), GOLDX, MAT, bevel=0.0),
        part_box(name + "_arm_l", (-0.22, -0.02, 0), (0.10, 0.40, 0.12), JADE, MAT, bevel=0.015),
        part_box(name + "_arm_r", (0.22, -0.02, 0), (0.10, 0.40, 0.12), JADE, MAT, bevel=0.015),
        part_box(name + "_ear_l", (-0.267, 0.26, 0), (0.02, 0.08, 0.08), GOLD2, MAT, bevel=0.0),
        part_box(name + "_ear_r", (0.267, 0.26, 0), (0.02, 0.08, 0.08), GOLD2, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_relic_silver_crown(name, pos):
    parts = [
        part_annulus(name + "_band", (0, 0, 0), 0.33, 0.42, 0.56, SILVER, MAT, segments=20),
    ]
    for i in range(8):
        a = math.tau * i / 8
        parts.append(
            part_box(
                name + f"_spike_{i}",
                (math.cos(a) * 0.33, 0.22, math.sin(a) * 0.33),
                (0.12, 0.12, 0.12),
                GOLD2,
                MAT,
                bevel=0.015,
                yaw=-a,
            )
        )
        parts.append(
            part_box(
                name + f"_jewel_{i}",
                (math.cos(a) * 0.405, 0.0, math.sin(a) * 0.405),
                (0.03, 0.10, 0.03),
                RUBY if i % 2 == 0 else CYAN,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    parts.append(part_annulus(name + "_glow", (0, 0, 0), 0.30, 0.325, 0.02, CYAN, MAT, segments=20))
    return mesh_node(name, pos, parts)


def build_relic_cyber_core(name, pos):
    parts = [
        part_diamond(name + "_core", (0, 0, 0), 0.18, 0.28, CYAN, MAT),
        part_sphere(name + "_heart", (0, 0, 0), 0.10, WHITE, MAT, subdivisions=2),
    ]
    for axis in ("x", "y", "z"):
        for a in (-0.24, 0.24):
            for b in (-0.24, 0.24):
                if axis == "x":
                    pos_piece = (0, a, b)
                    size = (0.56, 0.08, 0.08)
                elif axis == "y":
                    pos_piece = (a, 0, b)
                    size = (0.08, 0.56, 0.08)
                else:
                    pos_piece = (a, b, 0)
                    size = (0.08, 0.08, 0.56)
                parts.append(part_box(name + f"_beam_{axis}_{a}_{b}", pos_piece, size, SLATE_LIGHT, MAT, bevel=0.01))
    for x in (-0.24, 0.24):
        for y in (-0.24, 0.24):
            for z in (-0.24, 0.24):
                parts.append(
                    part_box(
                        name + f"_corner_{x}_{y}_{z}",
                        (x, y, z),
                        (0.08, 0.08, 0.08),
                        GOLD2,
                        MAT,
                        bevel=0.01,
                    )
                )
    return mesh_node(name, pos, parts)


def build_relic_ruby_chalice(name, pos):
    parts = [
        part_cyl(name + "_base", (0, -0.32, 0), 0.22, 0.08, RUBY, MAT, segments=16, axis="y"),
        part_cyl(name + "_stem", (0, -0.13, 0), 0.06, 0.30, GOLD, MAT, segments=12, axis="y"),
        part_diamond(name + "_knop", (0, 0.0, 0), 0.09, 0.12, GOLD2, MAT),
        part_prism(name + "_cup", (0, 0.21, 0), (0.50, 0.30, 0.50), RUBY, MAT, top_scale=(1.36, 1.36), bevel=0.02),
        part_annulus(name + "_rim", (0, 0.34, 0), 0.29, 0.34, 0.04, GOLD, MAT, segments=20),
        part_box(name + "_jewel_f", (0, 0.20, -0.265), (0.05, 0.08, 0.04), CYAN, MAT, bevel=0.0),
        part_box(name + "_jewel_b", (0, 0.20, 0.265), (0.05, 0.08, 0.04), CYAN, MAT, bevel=0.0),
        part_box(name + "_jewel_l", (-0.265, 0.20, 0), (0.04, 0.08, 0.05), CYAN, MAT, bevel=0.0),
        part_box(name + "_jewel_r", (0.265, 0.20, 0), (0.04, 0.08, 0.05), CYAN, MAT, bevel=0.0),
    ]
    return mesh_node(name, pos, parts)


def build_relic_plasma_orb(name, pos):
    parts = [
        part_ellipsoid(name + "_orb", (0, 0, 0), (0.376, 0.42, 0.357), MAGENTA, MAT, segments=16, rings=6),
        part_ellipsoid(name + "_core", (0, 0, 0), (0.18, 0.22, 0.17), WHITE, MAT, segments=12, rings=4),
        part_annulus(name + "_ring_h", (0, 0, 0), 0.33, 0.376, 0.05, AQUA, MAT, segments=24, scale=(1.0, 0.95)),
        part_annulus(name + "_ring_v", (0, 0, 0), 0.30, 0.35, 0.04, PURPLE, MAT, segments=24, plane="xy", scale=(1.0, 1.2)),
    ]
    for i in range(3):
        a = math.tau * i / 3
        parts.append(
            part_diamond(
                name + f"_shard_{i}",
                (math.cos(a) * 0.31, 0, math.sin(a) * 0.29),
                0.055,
                0.10,
                CYAN,
                MAT,
                yaw=-a,
            )
        )
    return mesh_node(name, pos, parts)


def build_relic_void_diamond(name, pos):
    top = part_cyl(name + "_top", (0, 0.32, 0), 0.34, 0.64, VOID, MAT, segments=8, axis="y", radius_top=0.0)
    bot = part_cyl(name + "_bottom", (0, -0.32, 0), 0.0, 0.64, VOID, MAT, segments=8, axis="y", radius_top=0.34)
    for obj in (top, bot):
        obj.data.transform(Matrix.Diagonal((1.0, 0.95, 1.0, 1.0)))
    parts = [
        top,
        bot,
        part_annulus(name + "_belt", (0, 0, 0), 0.28, 0.34, 0.06, AQUA, MAT, segments=16, scale=(1.0, 0.95)),
        part_diamond(name + "_core", (0, 0, 0), 0.16, 0.64, MAGENTA, MAT),
    ]
    for i in range(4):
        a = math.tau * i / 4
        parts.append(
            part_box(
                name + f"_facet_{i}",
                (math.cos(a) * 0.17, 0.32, math.sin(a) * 0.16),
                (0.025, 0.50, 0.025),
                AQUA,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    return mesh_node(name, pos, parts)


def build_relic_quantum_relic(name, pos):
    parts = [
        part_annulus(name + "_ring_xz", (0, 0, 0), 0.27, 0.31, 0.06, GOLD, MAT, segments=20, plane="xz"),
        part_annulus(name + "_ring_xy", (0, 0, 0), 0.27, 0.31, 0.06, CYAN, MAT, segments=20, plane="xy"),
        part_annulus(name + "_ring_yz", (0, 0, 0), 0.27, 0.31, 0.06, MAGENTA, MAT, segments=20, plane="yz"),
        part_ellipsoid(name + "_core", (0, 0, 0), (0.12, 0.12, 0.12), WHITE, MAT, segments=10, rings=4),
    ]
    for i, (x, y, z) in enumerate(((0.285, 0, 0), (-0.285, 0, 0), (0, 0.285, 0), (0, -0.285, 0), (0, 0, 0.285), (0, 0, -0.285))):
        parts.append(part_box(name + f"_node_{i}", (x, y, z), (0.05, 0.05, 0.05), GOLD2, MAT, bevel=0.0))
    return mesh_node(name, pos, parts)


def build_relic_mythic_egg(name, pos):
    parts = [
        part_ellipsoid(name + "_shell", (0, 0, 0), (0.429, 0.48, 0.408), GOLD_WHITE, MAT, segments=16, rings=6),
        part_annulus(name + "_band_h", (0, 0, 0), 0.38, 0.429, 0.06, GOLD, MAT, segments=24, scale=(1.0, 0.951)),
        part_annulus(name + "_band_v", (0, 0, 0), 0.42, 0.48, 0.05, GOLD2, MAT, segments=24, plane="xy", scale=(0.894, 1.0)),
    ]
    for i in range(6):
        a = math.tau * i / 6
        parts.append(
            part_box(
                name + f"_jewel_{i}",
                (math.cos(a) * 0.405, 0.0, math.sin(a) * 0.385),
                (0.05, 0.06, 0.05),
                RUBY if i % 2 == 0 else CYAN,
                MAT,
                bevel=0.01,
                yaw=-a,
            )
        )
    for i in range(3):
        a = math.tau * i / 3 + 0.4
        parts.append(
            part_box(
                name + f"_crack_{i}",
                (math.cos(a) * 0.20, 0.30, math.sin(a) * 0.19),
                (0.02, 0.16, 0.02),
                INK,
                MAT,
                bevel=0.0,
                yaw=-a,
            )
        )
    return mesh_node(name, pos, parts)


def add_inverted_outline(obj, thickness=0.028):
    """Append a reversed-winding INK shell so FrontSide rendering draws a crisp cartoon outline in 0 extra draw calls."""
    bm_hull = bmesh.new()
    bm_hull.from_mesh(obj.data)
    bm_hull.verts.ensure_lookup_table()
    bm_hull.normal_update()
    for v in bm_hull.verts:
        n = v.normal
        if n.length > 1e-5:
            v.co += n.normalized() * thickness
    bmesh.ops.reverse_faces(bm_hull, faces=bm_hull.faces)

    bm_combined = bmesh.new()
    bm_combined.from_mesh(obj.data)

    tmp_mesh = bpy.data.meshes.new("_outline_tmp")
    bm_hull.to_mesh(tmp_mesh)
    bm_hull.free()
    set_swatch_uv(tmp_mesh, INK[0], INK[1])
    bm_combined.from_mesh(tmp_mesh)
    bpy.data.meshes.remove(tmp_mesh, do_unlink=True)

    bm_combined.to_mesh(obj.data)
    bm_combined.free()


def relics_main():
    clear_scene()
    get_or_create_palette_material()

    nodes = [
        build_relic_gold_bar("relic_gold_bar", (0, 0, 0)),
        build_relic_jade_idol("relic_jade_idol", (0, 0, 0)),
        build_relic_silver_crown("relic_silver_crown", (0, 0, 0)),
        build_relic_cyber_core("relic_cyber_core", (0, 0, 0)),
        build_relic_ruby_chalice("relic_ruby_chalice", (0, 0, 0)),
        build_relic_plasma_orb("relic_plasma_orb", (0, 0, 0)),
        build_relic_void_diamond("relic_void_diamond", (0, 0, 0)),
        build_relic_quantum_relic("relic_quantum_relic", (0, 0, 0)),
        build_relic_mythic_egg("relic_mythic_egg", (0, 0, 0)),
    ]

    for obj in nodes:
        assert_local_bbox(obj, RELIC_LOCAL_BBOX[obj.name])
        add_inverted_outline(obj, thickness=0.028)

    size_bytes = export_glb("relics.glb")
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"[relics] nodes={len(bpy.data.objects)} tris={tris} bytes={size_bytes}")


def main():
    import sys

    # Optional: `blender -b -P build_assets.py -- arena` rebuilds only the named files.
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    targets = set(argv) or {"arena", "characters", "relics", "pets"}
    if "arena" in targets:
        arena_main()
    if "characters" in targets:
        characters_main()
    if "relics" in targets:
        relics_main()
    if "pets" in targets:
        pets_main()
    print(f"[assets] regenerated: {sorted(targets)}")


if __name__ == "__main__":
    main()
