"""Export the BKC street-film scene as one JSON file for the browser viewer (world/bkc3d/).

  python scripts/world/bkc_web_export.py DATA_DIR OUT.json

DATA_DIR is the fetch.py extract for regions/bkc.json (the same one street_film.py
reads). Same footprints, heights, roads, footpaths and lane paint as the Blender
film, but as triangle meshes (base64 float32 / uint8 arrays) that three.js draws
directly, plus tree and lamp positions and the drivable road network for traffic.

Needs: pyarrow shapely numpy (no Blender).
"""
import sys, os, math, json, hashlib, base64
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import wkb
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union, substring

DATA, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
RG = json.load(open(os.path.join(HERE, "regions", "bkc.json")))
LNG0, LAT0 = RG["lng0"], RG["lat0"]
KX, KY = math.cos(math.radians(LAT0)) * 111320.0, RG["ky"]
def proj(g): return shapely.transform(g, lambda c: np.c_[(c[:, 0] - LNG0) * KX, (c[:, 1] - LAT0) * KY])
def h01(s): return int(hashlib.md5(s.encode()).hexdigest()[:8], 16) / 0xffffffff
def rows(n): return pq.read_table(os.path.join(DATA, n + ".parquet")).to_pylist()

# keep in step with street_film.py
KNOWN_H = {"The Capital": 96, "Laxmi Tower": 74, "One BKC": 132, "Parinee Cresenzo": 85,
           "Jio World Convention Centre": 45, "Jio World Offices": 150, "Adani Inspire": 118,
           "Vibgyor Tower": 70, "National Stock Exchange": 58, "ICICI Bank": 70, "Naman Chambers": 60,
           "Securities and Exchange Board of India - SEBI": 52}
ROAD_HALF = {"primary": 9.0, "secondary": 6.0, "tertiary": 5.0, "residential": 4.0, "unclassified": 4.0,
             "service": 3.0, "living_street": 3.0, "unknown": 3.0}
TRAFFIC = {"primary": 2.6, "secondary": 2.2, "tertiary": 1.9, "residential": 1.7, "unclassified": 1.7}

SEG = rows("segment")
lane = None
for r in SEG:
    if (r["names"] or {}).get("primary") == "Avenue 3: Lane 3":
        g = proj(wkb.loads(r["geometry"])); c = list(g.coords)
        if abs(c[0][0] + 93) < 6 and abs(c[0][1] + 349) < 6: lane = g
LANE = lane.offset_curve(2.4)
MID = LANE.interpolate(72.0); MID = (MID.x, MID.y)
KEEP = Point(*MID).buffer(950)

def tris_of(poly):
    out = []
    for t in shapely.get_parts(shapely.constrained_delaunay_triangles(poly)):
        a, b, c = list(t.exterior.coords)[:3]
        if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0: b, c = c, b
        out.append([a, b, c])
    return out

def parts(g, min_area=1.0):
    return [p for p in shapely.get_parts(g) if isinstance(p, Polygon) and not p.is_empty and p.area > min_area]

class Mesh:
    """Unindexed triangles. Viewer axes: x east, y up, z south (three.js), so (x, y, z) = (e, h, -n)."""
    def __init__(s, uv=False, col=False, ids=False):
        s.p, s.n, s.uv, s.c, s.id = [], [], [] if uv else None, [] if col else None, [] if ids else None
    def tri(s, a, b, c, n, uv=None, col=None, bid=None):
        for v in (a, b, c): s.p += [v[0], v[2], -v[1]]; s.n += [n[0], n[2], -n[1]]
        if s.uv is not None: s.uv += uv
        if s.c is not None: s.c += col * 3
        if s.id is not None: s.id.append(bid)
    def quad(s, a, b, c, d, n, uv=None, col=None, bid=None):
        s.tri(a, b, c, n, uv[:6] if uv else None, col, bid); s.tri(a, c, d, n, (uv[:2] + uv[4:8]) if uv else None, col, bid)
    def flat(s, poly, z, **kw):
        for t in tris_of(poly):
            s.tri(*[(x, y, z) for x, y in t], (0, 0, 1),
                  uv=[0, 0, 0, 0, 0, 0] if s.uv is not None else None, **kw)
    def walls(s, poly, z0, z1, **kw):
        for ring in [poly.exterior, *poly.interiors]:
            c = list(ring.coords)
            if not ring.is_ccw ^ (ring is not poly.exterior): c = c[::-1]
            u = 0.0
            for (ax, ay), (bx, by) in zip(c[:-1], c[1:]):
                L = math.hypot(bx - ax, by - ay)
                if L < 0.05: continue
                n = ((by - ay) / L, -(bx - ax) / L, 0)
                s.quad((ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1), n,
                       uv=[u, z0, u + L, z0, u + L, z1, u, z1] if s.uv is not None else None, **kw)
                u += L
    def out(s):
        b = lambda a, t: base64.b64encode(np.asarray(a, dtype=t).tobytes()).decode()
        o = dict(p=b(np.round(s.p, 2), np.float32))
        if s.uv is not None: o["uv"] = b(np.round(s.uv, 2), np.float32)
        if s.c is not None: o["c"] = b(s.c, np.uint8)
        if s.id is not None: o["id"] = b(s.id, np.uint16)
        return o

# roads and footpaths
roads = []
for r in SEG:
    hw = ROAD_HALF.get(r["class"])
    if not hw: continue
    gg = proj(wkb.loads(r["geometry"]))
    if gg.intersects(KEEP): roads.append(gg.buffer(hw, cap_style="flat", join_style="round"))
carriage = unary_union(roads).intersection(KEEP).buffer(0).simplify(0.3)
foot = carriage.buffer(3.2, join_style="mitre", mitre_limit=2).difference(carriage).intersection(KEEP).buffer(0).simplify(0.3)
asphalt, paver, kerb, paint = Mesh(), Mesh(), Mesh(), Mesh()
for p in parts(carriage): asphalt.flat(p, 0.02)
for p in parts(foot): paver.flat(p, 0.16); kerb.walls(p, 0.0, 0.16)

# buildings
glass, plaster, roof = Mesh(uv=True, col=True, ids=True), Mesh(uv=True, col=True, ids=True), Mesh(col=True, ids=True)
GLASS = [(20, 34, 42), (26, 40, 36), (36, 40, 46), (16, 24, 38)]
PLASTER = [(214, 208, 196), (226, 222, 212), (200, 196, 188), (222, 206, 182), (190, 200, 204), (232, 228, 220)]
info = []
for r in rows("building"):
    gg = proj(wkb.loads(r["geometry"]))
    if not gg.intersects(KEEP): continue
    gg = gg.difference(carriage).buffer(0)
    nm = (r["names"] or {}).get("primary") or ""
    polys = parts(gg)
    if not polys: continue
    area = sum(p.area for p in polys); k = h01(r["id"])
    known = nm in KNOWN_H
    if known: h = KNOWN_H[nm]
    elif area > 3000: h = 30 + k * 40
    elif area > 1200: h = 20 + k * 32
    elif area > 400: h = 10 + k * 18
    else: h = 4 + k * 7
    bid = len(info)
    c = gg.centroid
    info.append([nm, round(h, 1), 1 if known else 0, round(area), round(c.x, 1), round(-c.y, 1)])
    tall = h >= 40
    wall, col = (glass, list(GLASS[int(k * 4) % 4])) if tall else (plaster, list(PLASTER[int(k * 6) % 6]))
    rc = [int(v * 0.72) for v in PLASTER[int(k * 6) % 6]] if not tall else [58, 62, 66]
    for p in polys:
        wall.walls(p, 0.0, h, col=col, bid=bid)
        roof.flat(p, h, col=rc, bid=bid)

# lane paint: dashed centre lines, solid edges on primaries
for r in SEG:
    if r["class"] not in ("primary", "secondary", "tertiary"): continue
    gg = proj(wkb.loads(r["geometry"]))
    if not gg.intersects(KEEP): continue
    for ln in ([gg] if gg.geom_type == "LineString" else list(gg.geoms)):
        s = 0.0
        while s + 3 < ln.length:
            d = substring(ln, s, s + 3).buffer(0.08, cap_style="flat")
            for p in parts(d.intersection(KEEP), 0.1) if d.area > 0 else []: paint.flat(p, 0.03)
            s += 9.0

# trees and lamps along the kerbs
rng = np.random.default_rng(7)
edge = carriage.buffer(1.5, join_style="round")
blds = unary_union([proj(wkb.loads(r["geometry"])) for r in rows("building")]).buffer(1.5)
trees, lamps = [], []
for ring in [ln for p in parts(edge) for ln in [p.exterior, *p.interiors]]:
    Lr = ring.length; s = rng.uniform(0, 8)
    while s < Lr:
        p = ring.interpolate(s)
        if KEEP.contains(p) and not blds.contains(p): trees += [round(p.x, 1), round(-p.y, 1), round(float(rng.uniform(0.8, 1.3)), 2)]
        s += rng.uniform(11, 16)
    s = 4.0
    while s < Lr:
        p = ring.interpolate(s); q = ring.interpolate(min(Lr, s + 1))
        if KEEP.contains(p) and not blds.contains(p):
            lamps += [round(p.x, 1), round(-p.y, 1), round(-math.atan2(q.y - p.y, q.x - p.x) + math.pi / 2, 2)]
        s += 32.0

# drivable network for traffic: polylines in viewer coords, with lane offset and whether two-way
net = []
for r in SEG:
    off = TRAFFIC.get(r["class"])
    if not off: continue
    gg = proj(wkb.loads(r["geometry"])).intersection(KEEP)
    nm = (r["names"] or {}).get("primary") or ""
    for ln in shapely.get_parts(gg):
        if ln.geom_type != "LineString" or ln.length < 8: continue
        net.append(dict(c=[round(v, 1) for x, y in ln.coords for v in (x, -y)], o=off,
                        two=0 if "Lane" in nm else 1, n=nm))

route = [round(v, 1) for x, y in LANE.coords for v in (x, -y)]
doc = dict(about="BKC G Block, Mumbai. Footprints and roads: Overture Maps (ODbL/CDLA). Heights: Atlas BKC data for named towers, estimated from footprint area for the rest.",
           origin=[LNG0, LAT0], mid=[round(MID[0], 1), round(-MID[1], 1)], radius=950, route=route,
           meshes=dict(asphalt=asphalt.out(), paver=paver.out(), kerb=kerb.out(), paint=paint.out(),
                       glass=glass.out(), plaster=plaster.out(), roof=roof.out()),
           buildings=info, trees=trees, lamps=lamps, net=net)
json.dump(doc, open(OUT, "w"), separators=(",", ":"))
print(f"{len(info)} buildings ({sum(b[2] for b in info)} with known heights), {len(trees)//3} trees, {len(lamps)//3} lamps, "
      f"{len(net)} road pieces, {os.path.getsize(OUT)/1e6:.1f} MB")
