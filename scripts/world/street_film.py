"""BKC street film test: one street in G Block, built up in five layers.

  python scripts/world/street_film.py DATA_DIR OUT_DIR [--layer N | --all] [--clip]
         [--res W H] [--samples S] [--frames F] [--fps R]

DATA_DIR is a fetch.py extract for regions/bkc.json (Overture buildings and
road segments). The camera drives north up Avenue 3: Lane 3, past Raheja Tower
and One BKC towards Laxmi Towers, on the left (Indian) side of the road.

The five layers, each a still (layer-N.png) and each adding to the last:
  1 Blockout   real Overture footprints extruded in clay; roads, footpaths, kerbs
  2 Model      procedural materials (curtain walls, plaster and windows, asphalt,
               pavers, black-and-yellow kerbs), lane paint, trees, lamps, cars
  3 Sky        physical sky and path-traced volumetric clouds (skylight only)
  4 Sun        a mid-morning sun from the east and cloud shadows sweeping the street at 30 m/s
  5 Air        haze in a homogeneous volume, so the sun throws shafts between towers

--clip renders layer 5 as a short animation (frames/clip-####.png): the camera
moves up the road at 6 m/s while the cloud shadows and clouds drift. Join it with
  ffmpeg -framerate 24 -i OUT/frames/clip-%04d.png -c:v libx264 -pix_fmt yuv420p -crf 20 clip.mp4
Tuning flags: --sun-az/--sun-el (degrees), --pitch, --haze (ground density),
--cloud-lo/--cloud-hi (cloud coverage), --no-cloud-shadows, --inspect.

Needs bpy 5.2.3 (pip install bpy==5.2.3 pyarrow shapely numpy). Cycles on CPU: a
1280x720 still at 32 samples takes a few minutes; frames at 640x360 under a minute.

Heights: Overture has none here and the Copernicus surface model reads BKC
towers as 5 to 17 m, so named towers take their height from the Atlas BKC data
(clients/vfs-bkc/data.js) and the rest are estimated from footprint area. No
image textures, scans or downloaded models are used: every surface is a
procedural shader written below.
"""
import sys, os, math, json, hashlib
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import wkb
from shapely.geometry import LineString, Point, Polygon, MultiPolygon
from shapely.ops import unary_union, substring
import bpy

A = sys.argv[1:]
DATA, OUT = A[0], A[1]
os.makedirs(OUT, exist_ok=True)
def arg(k, n=1, d=None):
    if k not in A: return d
    i = A.index(k); v = A[i + 1:i + 1 + n]
    return v[0] if n == 1 else v
LAYERS = list(range(1, 6)) if "--all" in A else [int(arg("--layer", d="5"))]
CLIP = "--clip" in A
RES = [int(v) for v in (arg("--res", 2) or ([960, 540] if CLIP else [1280, 720]))]
SAMPLES = int(arg("--samples", d="24" if CLIP else "64"))
FRAMES = int(arg("--frames", d="120")); FPS = int(arg("--fps", d="24"))
VIEW = arg("--view")          # aerial | plan: look at the whole built area from above instead of the street

HERE = os.path.dirname(os.path.abspath(__file__))
RG = json.load(open(os.path.join(HERE, "regions", "bkc.json")))
LNG0, LAT0 = RG["lng0"], RG["lat0"]
KX, KY = math.cos(math.radians(LAT0)) * 111320.0, RG["ky"]
def proj(g): return shapely.transform(g, lambda c: np.c_[(c[:, 0] - LNG0) * KX, (c[:, 1] - LAT0) * KY])
def h01(s): return int(hashlib.md5(s.encode()).hexdigest()[:8], 16) / 0xffffffff
def rows(n): return pq.read_table(os.path.join(DATA, n + ".parquet")).to_pylist()

# Heights (m) for named towers, from clients/vfs-bkc/data.js (Overture name -> Atlas height)
KNOWN_H = {"The Capital": 96, "Laxmi Tower": 74, "One BKC": 132, "Parinee Cresenzo": 85,
           "Jio World Convention Centre": 45, "Jio World Offices": 150, "Adani Inspire": 118,
           "Vibgyor Tower": 70, "National Stock Exchange": 58, "ICICI Bank": 70, "Naman Chambers": 60,
           "Securities and Exchange Board of India - SEBI": 52}

# ---------------------------------------------------------------- the camera road
SEG = rows("segment")
ROAD_HALF = {"primary": 9.0, "secondary": 6.0, "tertiary": 5.0, "residential": 4.0, "unclassified": 4.0,
             "service": 3.0, "living_street": 3.0, "unknown": 3.0}
cam_line = None
for r in SEG:
    nm = (r["names"] or {}).get("primary")
    if nm == "Avenue 3: Lane 3":
        g = proj(wkb.loads(r["geometry"]))
        c = list(g.coords)
        if abs(c[0][0] + 93) < 6 and abs(c[0][1] + 349) < 6: cam_line = g   # the west (northbound) carriageway
if cam_line is None: sys.exit("camera road (Avenue 3: Lane 3, northbound) not found in segment.parquet")
LANE = cam_line.offset_curve(2.4)          # left lane: India drives on the left
def cam_at(s):                             # position and heading a distance s along the lane
    p = LANE.interpolate(s); q = LANE.interpolate(s + 1.0)
    return np.array([p.x, p.y]), math.atan2(q.y - p.y, q.x - p.x)
S0 = 32.0                                  # first camera position, metres up the lane
MID, _ = cam_at(S0 + 40)
KEEP = Point(*MID).buffer(950)             # build only what the camera can see

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.unit_settings.system = "METRIC"

def link(o):
    sc.collection.objects.link(o); return o

def mesh_obj(name, verts, faces, mats=(), mat_idx=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate(); me.update()
    for m in mats: me.materials.append(m)
    if mat_idx is not None and len(mat_idx) == len(me.polygons):
        me.polygons.foreach_set("material_index", np.asarray(mat_idx, dtype=np.int32))
    return link(bpy.data.objects.new(name, me))

def tris_of(poly):
    """Triangles (with holes respected) of one polygon, as lists of 2D points."""
    out = []
    for t in shapely.get_parts(shapely.constrained_delaunay_triangles(poly)):
        a, b, c = list(t.exterior.coords)[:3]
        if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0: b, c = c, b   # counter-clockwise: normal up
        out.append([a, b, c])
    return out

def prism(polys, z0, z1, walls=True, cap=True):
    """Extrude polygons from z0 to z1. Returns verts, faces, material index (0 top, 1 wall)."""
    V, F, M = [], [], []
    for poly in polys:
        if cap:
            for tri in tris_of(poly):
                i = len(V); V += [(x, y, z1) for x, y in tri]; F.append((i, i + 1, i + 2)); M.append(0)
        if walls:
            for ring in [poly.exterior, *poly.interiors]:
                c = list(ring.coords)
                if not ring.is_ccw ^ (ring is not poly.exterior): c = c[::-1]  # outward normals
                for (ax, ay), (bx, by) in zip(c[:-1], c[1:]):
                    i = len(V); V += [(ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1)]
                    F.append((i, i + 1, i + 2, i + 3)); M.append(1)
    return V, F, M

def parts(g):
    return [p for p in shapely.get_parts(g) if isinstance(p, Polygon) and not p.is_empty and p.area > 1]

# ---------------------------------------------------------------- shaders
def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); return m, nt, out

def N(nt, kind, **kw):
    n = nt.nodes.new(kind)
    for k, v in kw.items():
        if k.startswith("i_"): n.inputs[k[2:].replace("_", " ")].default_value = v
        else: setattr(n, k, v)
    return n

def L(nt, a, b): nt.links.new(a, b)

def math_n(nt, op, a=None, b=None, va=0.0, vb=0.0):
    n = N(nt, "ShaderNodeMath", operation=op)
    if a is not None: L(nt, a, n.inputs[0])
    else: n.inputs[0].default_value = va
    if b is not None: L(nt, b, n.inputs[1])
    else: n.inputs[1].default_value = vb
    return n.outputs[0]

def principled(nt, color=(0.8, 0.8, 0.8, 1), rough=0.6, metal=0.0):
    p = N(nt, "ShaderNodeBsdfPrincipled")
    p.inputs["Base Color"].default_value = color; p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    return p

def mat_clay():
    m, nt, out = node_mat("clay"); p = principled(nt, (0.72, 0.71, 0.69, 1), 0.65); L(nt, p.outputs[0], out.inputs[0]); return m

def facade_uv(nt):
    """u along the wall (x + y in world metres), v up (z)."""
    tc = N(nt, "ShaderNodeNewGeometry"); sep = N(nt, "ShaderNodeSeparateXYZ"); L(nt, tc.outputs["Position"], sep.inputs[0])
    u = math_n(nt, "ADD", sep.outputs[0], sep.outputs[1]); return u, sep.outputs[2]

def grid_mask(nt, u, v, pu, pv, wu, wv):
    """1 on the frame lines of a pu x pv grid (line widths wu, wv), 0 in the cells."""
    fu = math_n(nt, "FRACT", math_n(nt, "DIVIDE", u, vb=pu)); fv = math_n(nt, "FRACT", math_n(nt, "DIVIDE", v, vb=pv))
    mu = math_n(nt, "LESS_THAN", fu, vb=wu / pu); mv = math_n(nt, "LESS_THAN", fv, vb=wv / pv)
    return math_n(nt, "MAXIMUM", mu, mv), fu, fv

def mat_curtain(tint):
    """Glass curtain wall: 1.5 m mullions, 4 m floors with a 1.1 m spandrel; roof slot 1 is concrete."""
    m, nt, out = node_mat("curtain")
    u, v = facade_uv(nt)
    frame, fu, fv = grid_mask(nt, u, v, 1.5, 4.0, 0.09, 1.1)
    # per-pane variation: some panes reflect more, some show the dim interior
    cell = N(nt, "ShaderNodeTexWhiteNoise", noise_dimensions="2D")
    cx = math_n(nt, "FLOOR", math_n(nt, "DIVIDE", u, vb=1.5)); cy = math_n(nt, "FLOOR", math_n(nt, "DIVIDE", v, vb=4.0))
    cc = N(nt, "ShaderNodeCombineXYZ"); L(nt, cx, cc.inputs[0]); L(nt, cy, cc.inputs[1]); L(nt, cc.outputs[0], cell.inputs["Vector"])
    glass = principled(nt, (*tint, 1), 0.04, 0.0)
    glass.inputs["Specular IOR Level"].default_value = 0.9
    rr = N(nt, "ShaderNodeMapRange", i_To_Min=0.02, i_To_Max=0.12); L(nt, cell.outputs["Value"], rr.inputs[0]); L(nt, rr.outputs[0], glass.inputs["Roughness"])
    alu = principled(nt, (0.62, 0.63, 0.64, 1), 0.38, 0.85)
    mix = N(nt, "ShaderNodeMixShader"); L(nt, frame, mix.inputs[0]); L(nt, glass.outputs[0], mix.inputs[1]); L(nt, alu.outputs[0], mix.inputs[2])
    L(nt, mix.outputs[0], out.inputs[0]); return m

def mat_plaster():
    """Plaster, a colour per building, with a window grid (1.6 m bays, 3.3 m floors)."""
    m, nt, out = node_mat("plaster")
    u, v = facade_uv(nt)
    frame, fu, fv = grid_mask(nt, u, v, 1.6, 3.3, 0.55, 1.4)          # wide frames = wall between windows
    oi = N(nt, "ShaderNodeObjectInfo")
    ramp = N(nt, "ShaderNodeValToRGB"); L(nt, oi.outputs["Random"], ramp.inputs[0])
    els = ramp.color_ramp.elements; ramp.color_ramp.interpolation = "CONSTANT"
    pal = [(0.78, 0.74, 0.66), (0.86, 0.84, 0.80), (0.70, 0.60, 0.52), (0.62, 0.66, 0.68), (0.82, 0.76, 0.62), (0.74, 0.72, 0.70)]
    els[0].color = (*pal[0], 1); els[1].position = 1.0; els[1].color = (*pal[-1], 1)
    for i, c in enumerate(pal[1:-1], 1): e = els.new(i / len(pal)); e.color = (*c, 1)
    grime = N(nt, "ShaderNodeTexNoise", i_Scale=0.35, i_Detail=6.0)
    gm = N(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); gm.inputs[0].default_value = 0.35
    L(nt, ramp.outputs[0], gm.inputs[6]); L(nt, grime.outputs["Color"], gm.inputs[7])
    wall = principled(nt, rough=0.85); L(nt, gm.outputs[2], wall.inputs["Base Color"])
    win = principled(nt, (0.04, 0.05, 0.06, 1), 0.08)
    mix = N(nt, "ShaderNodeMixShader"); L(nt, frame, mix.inputs[0]); L(nt, win.outputs[0], mix.inputs[1]); L(nt, wall.outputs[0], mix.inputs[2])
    L(nt, mix.outputs[0], out.inputs[0]); return m

def mat_roof():
    m, nt, out = node_mat("roof"); n = N(nt, "ShaderNodeTexNoise", i_Scale=0.2, i_Detail=8.0)
    cr = N(nt, "ShaderNodeValToRGB"); L(nt, n.outputs[0], cr.inputs[0])
    cr.color_ramp.elements[0].color = (0.32, 0.31, 0.30, 1); cr.color_ramp.elements[1].color = (0.55, 0.53, 0.50, 1)
    p = principled(nt, rough=0.9); L(nt, cr.outputs[0], p.inputs["Base Color"]); L(nt, p.outputs[0], out.inputs[0]); return m

def mat_asphalt():
    m, nt, out = node_mat("asphalt")
    n1 = N(nt, "ShaderNodeTexNoise", i_Scale=0.08, i_Detail=4.0); n2 = N(nt, "ShaderNodeTexNoise", i_Scale=40.0, i_Detail=2.0)
    cr = N(nt, "ShaderNodeValToRGB"); L(nt, n1.outputs[0], cr.inputs[0])
    cr.color_ramp.elements[0].color = (0.035, 0.035, 0.037, 1); cr.color_ramp.elements[1].color = (0.11, 0.105, 0.10, 1)
    p = principled(nt, rough=0.82); L(nt, cr.outputs[0], p.inputs["Base Color"])
    rr = N(nt, "ShaderNodeMapRange", i_To_Min=0.55, i_To_Max=0.95); L(nt, n1.outputs[0], rr.inputs[0]); L(nt, rr.outputs[0], p.inputs["Roughness"])
    b = N(nt, "ShaderNodeBump", i_Strength=0.25, i_Distance=0.02); L(nt, n2.outputs[0], b.inputs["Height"]); L(nt, b.outputs[0], p.inputs["Normal"])
    L(nt, p.outputs[0], out.inputs[0]); return m

def mat_paver():
    m, nt, out = node_mat("paver")
    br = N(nt, "ShaderNodeTexBrick", i_Scale=1.6, i_Mortar_Size=0.012)
    br.inputs["Color1"].default_value = (0.47, 0.45, 0.42, 1); br.inputs["Color2"].default_value = (0.40, 0.38, 0.36, 1)
    br.inputs["Mortar"].default_value = (0.22, 0.21, 0.20, 1)
    p = principled(nt, rough=0.88); L(nt, br.outputs["Color"], p.inputs["Base Color"])
    b = N(nt, "ShaderNodeBump", i_Strength=0.3, i_Distance=0.01); L(nt, br.outputs["Fac"], b.inputs["Height"]); L(nt, b.outputs[0], p.inputs["Normal"])
    L(nt, p.outputs[0], out.inputs[0]); return m

def mat_kerb():
    """Mumbai kerbs: alternate black and yellow, about a metre each."""
    m, nt, out = node_mat("kerb"); u, v = facade_uv(nt)
    st = math_n(nt, "LESS_THAN", math_n(nt, "FRACT", math_n(nt, "DIVIDE", u, vb=2.0)), vb=0.5)
    mx = N(nt, "ShaderNodeMix", data_type="RGBA"); L(nt, st, mx.inputs[0])
    mx.inputs[6].default_value = (0.02, 0.02, 0.02, 1); mx.inputs[7].default_value = (0.80, 0.62, 0.05, 1)
    p = principled(nt, rough=0.7); L(nt, mx.outputs[2], p.inputs["Base Color"]); L(nt, p.outputs[0], out.inputs[0]); return m

def mat_ground():
    m, nt, out = node_mat("ground"); n = N(nt, "ShaderNodeTexNoise", i_Scale=0.06, i_Detail=8.0)
    cr = N(nt, "ShaderNodeValToRGB"); L(nt, n.outputs[0], cr.inputs[0])
    cr.color_ramp.elements[0].color = (0.16, 0.14, 0.09, 1); cr.color_ramp.elements[1].color = (0.20, 0.24, 0.10, 1)
    p = principled(nt, rough=0.95); L(nt, cr.outputs[0], p.inputs["Base Color"]); L(nt, p.outputs[0], out.inputs[0]); return m

def mat_flat(name, rgb, rough=0.5, metal=0.0, emit=0.0):
    m, nt, out = node_mat(name); p = principled(nt, (*rgb, 1), rough, metal)
    if emit: p.inputs["Emission Color"].default_value = (*rgb, 1); p.inputs["Emission Strength"].default_value = emit
    L(nt, p.outputs[0], out.inputs[0]); return m

def mat_leaf():
    m, nt, out = node_mat("leaf"); n = N(nt, "ShaderNodeTexNoise", i_Scale=3.0, i_Detail=4.0)
    cr = N(nt, "ShaderNodeValToRGB"); L(nt, n.outputs[0], cr.inputs[0])
    cr.color_ramp.elements[0].color = (0.04, 0.10, 0.02, 1); cr.color_ramp.elements[1].color = (0.14, 0.26, 0.05, 1)
    p = principled(nt, rough=0.6); L(nt, cr.outputs[0], p.inputs["Base Color"])
    p.inputs["Subsurface Weight"].default_value = 0.0
    tr = N(nt, "ShaderNodeBsdfTranslucent"); L(nt, cr.outputs[0], tr.inputs[0])
    mx = N(nt, "ShaderNodeMixShader"); mx.inputs[0].default_value = 0.25; L(nt, p.outputs[0], mx.inputs[1]); L(nt, tr.outputs[0], mx.inputs[2])
    b = N(nt, "ShaderNodeBump", i_Strength=0.6); L(nt, n.outputs[0], b.inputs["Height"]); L(nt, b.outputs[0], p.inputs["Normal"])
    L(nt, mx.outputs[0], out.inputs[0]); return m

# ---------------------------------------------------------------- build the street
def build(layer):
    clay = mat_clay()
    M = {}
    if layer >= 2:
        M = dict(asphalt=mat_asphalt(), paver=mat_paver(), kerb=mat_kerb(), ground=mat_ground(), roof=mat_roof(),
                 plaster=mat_plaster(), paint=mat_flat("paint", (0.85, 0.85, 0.82), 0.5),
                 glass=[mat_curtain(t) for t in [(0.08, 0.13, 0.16), (0.10, 0.15, 0.13), (0.14, 0.15, 0.17), (0.06, 0.09, 0.14)]],
                 bark=mat_flat("bark", (0.10, 0.07, 0.05), 0.9), leaf=mat_leaf(), steel=mat_flat("steel", (0.25, 0.26, 0.27), 0.4, 0.7),
                 lamp=mat_flat("lamp", (1.0, 0.86, 0.62), 0.3, emit=0.0), tyre=mat_flat("tyre", (0.02, 0.02, 0.02), 0.8),
                 cwin=mat_flat("carglass", (0.02, 0.025, 0.03), 0.05))
    pick = lambda k: M.get(k, clay) if layer >= 2 else clay

    # ground
    g = 2600
    mesh_obj("ground", [(-g, -g, -0.02), (g, -g, -0.02), (g, g, -0.02), (-g, g, -0.02)], [(0, 1, 2, 3)], [pick("ground")])

    # roads and footpaths
    roads = []
    for r in SEG:
        hw = ROAD_HALF.get(r["class"])
        if not hw: continue
        gg = proj(wkb.loads(r["geometry"]))
        if gg.intersects(KEEP): roads.append(gg.buffer(hw, cap_style="flat", join_style="round"))
    carriage = unary_union(roads).intersection(KEEP).buffer(0)
    foot = carriage.buffer(3.2, join_style="round").difference(carriage).intersection(KEEP).buffer(0)
    V, F, Mi = prism(parts(carriage), 0.0, 0.005, walls=False)
    mesh_obj("carriageway", V, F, [pick("asphalt")])
    V, F, Mi = prism(parts(foot), 0.0, 0.16)
    mesh_obj("footpath", V, F, [pick("paver"), pick("kerb")], Mi)

    # buildings: one object each so materials can vary per building
    nb = 0
    for r in rows("building"):
        gg = proj(wkb.loads(r["geometry"]))
        if not gg.intersects(KEEP): continue
        gg = gg.difference(carriage).buffer(0)
        nm = (r["names"] or {}).get("primary") or ""
        polys = parts(gg)
        if not polys: continue
        area = sum(p.area for p in polys); k = h01(r["id"])
        if nm in KNOWN_H: h = KNOWN_H[nm]
        elif area > 3000: h = 30 + k * 40
        elif area > 1200: h = 20 + k * 32
        elif area > 400: h = 10 + k * 18
        else: h = 4 + k * 7
        V, F, Mi = prism(polys, 0.0, h)
        if layer >= 2:
            wall = M["glass"][int(k * 4) % 4] if h >= 40 else M["plaster"]
            mats = [M["roof"], wall]
        else:
            mats = [clay, clay]
        mesh_obj("b_" + (nm or r["id"][:8]), V, F, mats, Mi); nb += 1
    print(f"layer {layer}: {nb} buildings, roads {carriage.area:.0f} m2", flush=True)
    if layer < 2: return

    # lane paint: dashed centre lines on the bigger roads near the camera
    V, F = [], []
    for r in SEG:
        if r["class"] not in ("primary", "secondary", "tertiary"): continue
        gg = proj(wkb.loads(r["geometry"]))
        if gg.distance(Point(*MID)) > 420: continue
        for ln in ([gg] if gg.geom_type == "LineString" else list(gg.geoms)):
            s = 0.0
            while s + 3 < ln.length:
                d = substring(ln, s, s + 3).buffer(0.08, cap_style="flat")
                if d.area > 0:
                    for tri in tris_of(d):
                        i = len(V); V += [(x, y, 0.012) for x, y in tri]; F.append((i, i + 1, i + 2))
                s += 9.0
    # solid edge lines on the camera carriageway
    for off in (-5.6, 5.6):
        e = cam_line.offset_curve(off).buffer(0.07, cap_style="flat")
        for tri in tris_of(e):
            i = len(V); V += [(x, y, 0.012) for x, y in tri]; F.append((i, i + 1, i + 2))
    mesh_obj("lane_paint", V, F, [M["paint"]])

    # props: trees and lamps on the footpaths, cars in the lanes
    def proto_tree(seed):
        rng = np.random.default_rng(seed)
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.18, depth=4.2, location=(0, 0, 2.1)); t = bpy.context.object
        t.data.materials.append(M["bark"])
        crowns = []
        for _ in range(9):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=float(rng.uniform(1.0, 1.9)),
                                                  location=(float(rng.uniform(-1.6, 1.6)), float(rng.uniform(-1.6, 1.6)), float(rng.uniform(4.4, 6.6))))
            c = bpy.context.object; c.scale = (1, 1, 0.8); crowns.append(c)
        for c in crowns: c.data.materials.append(M["leaf"])
        bpy.ops.object.select_all(action="DESELECT")
        for o in [t, *crowns]: o.select_set(True)
        bpy.context.view_layer.objects.active = t; bpy.ops.object.join()
        d = t.modifiers.new("d", "DISPLACE"); tex = bpy.data.textures.new(f"tn{seed}", "CLOUDS"); tex.noise_scale = 0.45; d.texture = tex; d.strength = 0.9
        bpy.ops.object.modifier_apply(modifier="d")
        for pl in t.data.polygons: pl.use_smooth = True
        t.hide_render = True; t.hide_viewport = True
        return t

    def proto_lamp():
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.09, depth=9.0, location=(0, 0, 4.5)); p = bpy.context.object
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0.9, 0, 8.9)); a = bpy.context.object; a.scale = (1.9, 0.12, 0.1)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(1.75, 0, 8.8)); h = bpy.context.object; h.scale = (0.6, 0.25, 0.12)
        for o in (p, a): o.data.materials.append(M["steel"])
        h.data.materials.append(M["lamp"])
        bpy.ops.object.select_all(action="DESELECT")
        for o in (p, a, h): o.select_set(True)
        bpy.context.view_layer.objects.active = p; bpy.ops.object.join(); p.hide_render = True; p.hide_viewport = True
        return p

    def proto_car(rgb, seed):
        body = mat_flat(f"car{seed}", rgb, 0.25, 0.4)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.62)); b = bpy.context.object; b.scale = (4.3, 1.75, 0.7)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.25, 0, 1.22)); c = bpy.context.object; c.scale = (2.3, 1.55, 0.55)
        for o in (b, c):
            bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(scale=True)
            bv = o.modifiers.new("b", "BEVEL"); bv.width = 0.12; bv.segments = 3; bpy.ops.object.modifier_apply(modifier="b")
        b.data.materials.append(body); c.data.materials.append(M["cwin"])
        wheels = []
        for x in (-1.35, 1.35):
            for y in (-0.82, 0.82):
                bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.33, depth=0.24, location=(x, y, 0.33), rotation=(math.pi / 2, 0, 0))
                w = bpy.context.object; w.data.materials.append(M["tyre"]); wheels.append(w)
        bpy.ops.object.select_all(action="DESELECT")
        for o in (b, c, *wheels): o.select_set(True)
        bpy.context.view_layer.objects.active = b; bpy.ops.object.join(); b.hide_render = True; b.hide_viewport = True
        return b

    def place(proto, x, y, rot, z=0.16, s=1.0):
        o = link(bpy.data.objects.new(proto.name + "_i", proto.data)); o.location = (x, y, z); o.rotation_euler = (0, 0, rot); o.scale = (s, s, s)
        return o

    trees = [proto_tree(i) for i in range(3)]; lamp = proto_lamp()
    rng = np.random.default_rng(7)
    edge = carriage.buffer(1.5, join_style="round").intersection(Point(*MID).buffer(380))
    blds = unary_union([proj(wkb.loads(r["geometry"])) for r in rows("building")]).buffer(1.5)
    nt_, nl_ = 0, 0
    for ring in [ln for p in parts(edge) for ln in [p.exterior, *p.interiors]]:
        Lr = ring.length; s = rng.uniform(0, 8)
        while s < Lr:
            p = ring.interpolate(s); q = ring.interpolate(min(Lr, s + 1)); ang = math.atan2(q.y - p.y, q.x - p.x)
            if not blds.contains(p):
                place(trees[int(rng.integers(3))], p.x, p.y, rng.uniform(0, 6.3), s=rng.uniform(0.85, 1.25)); nt_ += 1
            s += rng.uniform(11, 16)
        s = 4.0
        while s < Lr:
            p = ring.interpolate(s); q = ring.interpolate(min(Lr, s + 1)); ang = math.atan2(q.y - p.y, q.x - p.x)
            if not blds.contains(p): place(lamp, p.x, p.y, ang + math.pi / 2); nl_ += 1
            s += 32.0
    cars = [proto_car(c, i) for i, c in enumerate([(0.75, 0.75, 0.76), (0.05, 0.05, 0.06), (0.45, 0.06, 0.05), (0.85, 0.82, 0.78), (0.10, 0.18, 0.32)])]
    nc = 0
    for dist, lane_off, back in [(S0 + 34, 2.4, False), (S0 + 58, -1.8, False), (S0 + 90, 2.4, False), (S0 + 128, -1.8, False),
                                 (S0 + 160, 2.4, False), (S0 + 205, -1.8, False)]:
        ln = cam_line.offset_curve(lane_off); p = ln.interpolate(dist); q = ln.interpolate(dist + 1)
        place(cars[nc % len(cars)], p.x, p.y, math.atan2(q.y - p.y, q.x - p.x), z=0.0); nc += 1
    # oncoming traffic on the other carriageway
    for r in SEG:
        nm = (r["names"] or {}).get("primary")
        if nm == "Avenue 3: Lane 3":
            gg = proj(wkb.loads(r["geometry"])); c = list(gg.coords)
            if abs(c[0][0] - 10) < 6 and abs(c[0][1] + 140) < 6:
                for dist in (40, 95, 150):
                    ln = gg.offset_curve(2.4); p = ln.interpolate(dist); q = ln.interpolate(dist + 1)
                    place(cars[nc % len(cars)], p.x, p.y, math.atan2(q.y - p.y, q.x - p.x), z=0.0); nc += 1
    print(f"props: {nt_} trees, {nl_} lamps, {nc} cars", flush=True)

# ---------------------------------------------------------------- light, sky, air
# a mid-morning sun from the east, high enough to reach the street between the towers
SUN_AZ, SUN_EL = math.radians(float(arg("--sun-az", d="100"))), math.radians(float(arg("--sun-el", d="36")))

def world(layer):
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear(); out = N(nt, "ShaderNodeOutputWorld")
    bg = N(nt, "ShaderNodeBackground"); L(nt, bg.outputs[0], out.inputs["Surface"])
    if layer < 3:   # a neutral overcast studio, so the first two layers read as form and material
        bg.inputs["Color"].default_value = (0.62, 0.64, 0.68, 1); bg.inputs["Strength"].default_value = 1.0
        return
    sky = N(nt, "ShaderNodeTexSky", sky_type="MULTIPLE_SCATTERING")
    sky.sun_disc = False; sky.sun_elevation = SUN_EL; sky.sun_rotation = SUN_AZ_BL()
    sky.altitude = 40.0; sky.air_density = 1.0; sky.aerosol_density = 2.2 if layer >= 5 else 1.2
    L(nt, sky.outputs[0], bg.inputs["Color"]); bg.inputs["Strength"].default_value = 0.22

def SUN_AZ_BL():
    """Sky texture rotation: 0 points the sun along +Y, increasing counter-clockwise (towards -X)."""
    return (math.radians(360) - SUN_AZ) % (2 * math.pi)

def sun_dir():
    # compass azimuth (0 = north, clockwise) to the direction the light travels
    x = math.sin(SUN_AZ) * math.cos(SUN_EL); y = math.cos(SUN_AZ) * math.cos(SUN_EL); z = math.sin(SUN_EL)
    return np.array([x, y, z])

def add_sun():
    d = bpy.data.lights.new("sun", "SUN"); d.energy = 4.2; d.angle = math.radians(0.6); d.color = (1.0, 0.86, 0.70)
    o = link(bpy.data.objects.new("sun", d))
    v = -sun_dir()   # light travels opposite to the direction towards the sun
    o.rotation_euler = mathutils_from_dir(v)

def mathutils_from_dir(v):
    from mathutils import Vector
    return Vector(v).to_track_quat("-Z", "Y").to_euler()

WIND = np.array([1.0, 0.35]); WIND /= np.linalg.norm(WIND)   # clouds move east-north-east

def add_clouds():
    """Path-traced cumulus: a slab of volume from 1.2 to 1.9 km, density from layered noise, drifting with the wind."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(MID[0], MID[1], 1550)); c = bpy.context.object; c.name = "clouds"
    c.scale = (9000, 9000, 700)
    m, nt, out = node_mat("clouds")
    tc = N(nt, "ShaderNodeTexCoord"); mp = N(nt, "ShaderNodeMapping")
    L(nt, tc.outputs["Object"], mp.inputs["Vector"])
    mp.inputs["Scale"].default_value = (9.0, 9.0, 0.7)    # object space -> ~1 km noise units
    nz = N(nt, "ShaderNodeTexNoise", noise_dimensions="4D", i_Scale=2.2, i_Detail=9.0, i_Roughness=0.62)
    L(nt, mp.outputs[0], nz.inputs["Vector"])
    # height profile: flat-ish bases, rounded tops
    sep = N(nt, "ShaderNodeSeparateXYZ"); L(nt, tc.outputs["Object"], sep.inputs[0])
    hp = N(nt, "ShaderNodeMapRange", i_From_Min=-0.5, i_From_Max=0.5, i_To_Min=0.0, i_To_Max=1.0); L(nt, sep.outputs[2], hp.inputs[0])
    # profile: ramps up fast over the base (flat bottoms), fades out towards the top (rounded tops)
    base = math_n(nt, "MINIMUM", math_n(nt, "MULTIPLY", hp.outputs[0], vb=8.0), vb=1.0)
    top = math_n(nt, "POWER", math_n(nt, "SUBTRACT", va=1.0, b=hp.outputs[0]), vb=0.7)
    prof = math_n(nt, "MULTIPLY", base, top)
    # coverage first (the noise sits close to 0.5, so threshold it on its own), then the height profile
    cov = N(nt, "ShaderNodeMapRange", i_From_Min=float(arg("--cloud-lo", d="0.53")), i_From_Max=float(arg("--cloud-hi", d="0.62")),
            i_To_Min=0.0, i_To_Max=1.0); L(nt, nz.outputs["Fac"], cov.inputs[0])
    d2 = math_n(nt, "MULTIPLY", math_n(nt, "MULTIPLY", cov.outputs[0], prof), vb=0.03)
    vol = N(nt, "ShaderNodeVolumePrincipled"); vol.inputs["Color"].default_value = (1, 1, 1, 1)
    vol.inputs["Anisotropy"].default_value = 0.35
    if "--cloud-debug" in A: vol.inputs["Density"].default_value = 0.002
    else: L(nt, d2, vol.inputs["Density"])
    L(nt, vol.outputs[0], out.inputs["Volume"])
    m.cycles.volume_step_rate = 150.0     # ~15 m steps: 700 m of cloud fits in the step budget
    c.data.materials.append(m)
    for k in ("visible_shadow", "visible_diffuse"): setattr(c, k, False)   # camera and transmission stay on: rays enter the volume through them
    return mp, nz

def add_cloud_shadows():
    """An invisible sheet 400 m up that only casts shadows: the moving cloud shadows on the street."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=(MID[0], MID[1], 400)); p = bpy.context.object; p.name = "cloud_shadows"
    p.scale = (6000, 6000, 1)
    m, nt, out = node_mat("cloud_shadow")
    tc = N(nt, "ShaderNodeTexCoord"); mp = N(nt, "ShaderNodeMapping"); L(nt, tc.outputs["Object"], mp.inputs["Vector"])
    mp.inputs["Scale"].default_value = (6000 / 260.0, 6000 / 260.0, 1)    # ~260 m cloud patches
    nz = N(nt, "ShaderNodeTexNoise", i_Scale=1.0, i_Detail=5.0, i_Roughness=0.55); L(nt, mp.outputs[0], nz.inputs["Vector"])
    cr = N(nt, "ShaderNodeMapRange", i_From_Min=0.50, i_From_Max=0.58, i_To_Min=0.0, i_To_Max=1.0); L(nt, nz.outputs["Fac"], cr.inputs[0])
    tr = N(nt, "ShaderNodeBsdfTransparent"); hold = N(nt, "ShaderNodeBsdfDiffuse"); hold.inputs[0].default_value = (0, 0, 0, 1)
    mx = N(nt, "ShaderNodeMixShader"); L(nt, cr.outputs[0], mx.inputs[0]); L(nt, tr.outputs[0], mx.inputs[1]); L(nt, hold.outputs[0], mx.inputs[2])
    L(nt, mx.outputs[0], out.inputs[0])
    p.data.materials.append(m)
    for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"): setattr(p, k, False)
    return mp

def add_air():
    """Haze over the district, thinning with height (e-folding 220 m) so it has no visible top.
    Forward scattering towards the sun makes the shafts between towers."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(MID[0], MID[1], 450)); a = bpy.context.object; a.name = "air"
    a.scale = (2400, 2400, 900)
    m, nt, out = node_mat("air")
    geo = N(nt, "ShaderNodeNewGeometry"); sep = N(nt, "ShaderNodeSeparateXYZ"); L(nt, geo.outputs["Position"], sep.inputs[0])
    fall = math_n(nt, "EXPONENT", math_n(nt, "MULTIPLY", sep.outputs[2], vb=-1 / 220.0))
    vol = N(nt, "ShaderNodeVolumePrincipled"); vol.inputs["Color"].default_value = (0.95, 0.88, 0.80, 1)
    L(nt, math_n(nt, "MULTIPLY", fall, vb=float(arg("--haze", d="0.0005"))), vol.inputs["Density"]); vol.inputs["Anisotropy"].default_value = 0.8
    m.cycles.volume_step_rate = 60.0      # ~6 m steps through the haze
    L(nt, vol.outputs[0], out.inputs["Volume"]); a.data.materials.append(m)

# ---------------------------------------------------------------- camera and render
def add_camera():
    cd = bpy.data.cameras.new("cam"); cd.lens = 24; cd.sensor_width = 36
    cd.clip_start = 0.1; cd.clip_end = 30000.0     # the clouds are kilometres away
    c = link(bpy.data.objects.new("cam", cd)); sc.camera = c
    return c

def aim(cam, s):
    p, hd = cam_at(s)
    from mathutils import Euler
    cam.location = (p[0], p[1], 1.55)
    # Blender camera looks down -Z; rotate so it looks along heading, pitched up 7 deg
    cam.rotation_euler = Euler((math.radians(90 + float(arg("--pitch", d="4"))), 0, hd - math.pi / 2), "XYZ")

def render_setup(layer):
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True; sc.cycles.use_adaptive_sampling = True
    sc.cycles.max_bounces = 6; sc.cycles.volume_bounces = 1; sc.cycles.volume_step_rate = 1.0; sc.cycles.volume_max_steps = 512
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.render.resolution_x, sc.render.resolution_y = RES; sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast" if layer >= 3 else "AgX - Base Contrast"
    sc.view_settings.exposure = {1: 0.0, 2: 0.0, 3: 0.6, 4: 0.0, 5: 0.1}[layer]
    sc.render.image_settings.file_format = "PNG"
    sc.render.threads_mode = "AUTO"

def run(layer):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global sc; sc = bpy.context.scene
    build(layer); world(layer)
    cloud_map = shadow_map = None
    if layer >= 3 and not VIEW: cloud_map, cloud_noise = add_clouds()
    if layer >= 4:
        add_sun()
        if "--no-cloud-shadows" not in A and not VIEW: shadow_map = add_cloud_shadows()
    if layer >= 5 and not VIEW: add_air()
    cam = add_camera(); render_setup(layer)
    if "--inspect" in A:   # debugging: list the light and volume objects, render nothing
        from mathutils import Vector
        for o in sc.objects:
            if o.type in ("LIGHT", "CAMERA") or o.name in ("clouds", "air", "cloud_shadows"):
                print(o.name, o.type, tuple(round(v, 1) for v in o.location), tuple(round(v) for v in o.scale),
                      "dir", tuple(round(v, 3) for v in o.matrix_world.to_3x3() @ Vector((0, 0, -1))),
                      [m.name for m in getattr(o.data, "materials", [])], getattr(o.data, "energy", ""), o.users_collection[0].name)
        return
    if VIEW:
        from mathutils import Vector
        if VIEW == "plan":     # straight down, orthographic, the whole 1.9 km circle
            cam.data.type = "ORTHO"; cam.data.ortho_scale = 1950
            cam.location = (MID[0], MID[1], 1500); cam.rotation_euler = (0, 0, 0)
            # the street-film route, as a red stripe
            r = LANE.buffer(4, cap_style="flat")
            mesh_obj("route", [(x, y, 0.6) for x, y in sum((t for t in tris_of(r)), [])],
                     [(i, i + 1, i + 2) for i in range(0, 3 * len(tris_of(r)), 3)],
                     [mat_flat("route", (0.9, 0.05, 0.03), 0.5, emit=2.0)])
        else:                  # oblique, from the south-west, like a drone shot
            p, hd = cam_at(S0 + 40)
            cam.data.lens = 28
            cam.location = (MID[0] - 520, MID[1] - 760, 520)
            d = Vector((MID[0], MID[1] + 120, 0)) - Vector(cam.location)
            cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(OUT, f"{VIEW}.png")
        bpy.ops.render.render(write_still=True); print("wrote", sc.render.filepath, flush=True)
        return
    if not CLIP:
        aim(cam, S0)
        sc.render.filepath = os.path.join(OUT, f"layer-{layer}.png")
        bpy.ops.render.render(write_still=True); print("wrote", sc.render.filepath, flush=True)
        return
    # the clip: 6 m/s up the road, cloud shadows at 30 m/s, clouds drifting
    sc.render.fps = FPS; sc.frame_start = 1; sc.frame_end = FRAMES
    os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
    start = int(arg("--start", d="1"))
    for f in range(start, FRAMES + 1):
        t = (f - 1) / FPS
        aim(cam, S0 + 6.0 * t)
        if shadow_map:   # one noise unit is 260 m: 30 m/s -> 30/260 units per second
            off = WIND * 30.0 * t / 260.0
            shadow_map.inputs["Location"].default_value = (-off[0], -off[1], 0)
        if cloud_map:
            off = WIND * 30.0 * t / 1000.0   # one noise unit is 1 km
            cloud_map.inputs["Location"].default_value = (-off[0], -off[1], 0)
            cloud_noise.inputs["W"].default_value = 0.02 * t
        sc.frame_set(f)
        sc.render.filepath = os.path.join(OUT, "frames", f"clip-{f:04d}.png")
        bpy.ops.render.render(write_still=True); print("frame", f, flush=True)

for ly in LAYERS: run(ly)
