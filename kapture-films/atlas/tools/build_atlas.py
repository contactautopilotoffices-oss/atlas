"""Build the two Kapture floor-plan options as Atlas plan data.

Input : kapture-films/layout/op_dwg/op01.dxf, op02.dxf (dwg2dxf of the 10 Dec 2026 DWGs)
Output: kapture-films/atlas/data/plan_op1.json, plan_op2.json
Coordinates are metres inside the drawing sheet frame, y up.

Desk counts come from the drawing's "1200 x 600" desk blocks. Meeting-room and cafeteria
capacities come from the drawing's own labels. Zone outlines were traced over the linework.
"""
import json, pathlib
import ezdxf
from ezdxf import bbox, path
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent.parent / "layout" / "op_dwg"
OUT = HERE.parent / "data"
X0, Y0 = 785326, -1473788
VIEW = (9.5, 3, 116, 42)
IT_ROOM = box(60.5, 4.8, 66.8, 8.0)          # 3 desk blocks here are IT-room desks, not workstations


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def d_of(pts, closed=True):
    return "M" + "L".join(f"{x:.2f} {-y:.2f}" for x, y in pts) + ("Z" if closed else "")


# ---------------------------------------------------------------- zones: (id, name, colour, polygon, note)
BAYS_COMMON = [
    ("nw", "Bay A · north windows, centre", "#3b7dd8", rect(50.3, 30.2, 77.0, 35.2)),
    ("ne", "Bay B · north windows, east", "#2a9d8f", rect(81.7, 30.2, 108.0, 37.6)),
    ("cw", "Bay C · centre, west", "#5b6ee1", rect(50.3, 21.8, 59.6, 29.4)),
    ("cm", "Bay D · centre, middle", "#7c5cd6", rect(61.0, 21.8, 77.8, 29.4)),
    ("ce", "Bay E · centre, east", "#0e91a8", rect(88.2, 21.8, 107.6, 29.4)),
    ("sw", "Bay F · spine, west", "#4c956c", rect(49.4, 16.2, 59.6, 20.8)),
    ("sm", "Bay G · spine, middle", "#8aa63a", rect(61.0, 16.2, 69.8, 20.8)),
    ("es", "Bay H · east", "#b08a2e", rect(93.7, 12.9, 107.6, 20.8)),
]
BAYS = {
    "op1": BAYS_COMMON + [("so", "Bay J · south-east windows", "#c2703d", rect(81.6, 4.9, 109.6, 11.7))],
    "op2": BAYS_COMMON + [
        ("we", "Bay J · beside reception", "#c2703d", rect(26.4, 21.6, 43.2, 30.6)),
        ("pa", "Bay K · south, beside 12-seat room", "#a8577a", rect(60.9, 7.9, 66.7, 15.4)),
    ],
}
LEADERSHIP = ("lead", "Leadership end", "#6d4c8f", [(108.5, 13.9), (113.0, 13.9), (113.0, 29.2), (108.5, 29.2)],
              "Founders' seats, premium discussion room and two meeting rooms.")
BOARD = ("board", "Boardroom / large room (26 + 12)", "#8e6fd1", rect(44.5, 21.8, 50.1, 32.1),
         "One room for 38. The drawing has no separate training or onboarding room.")

AMENITY = {
    "op1": [
        ("arrive", "Arrival and reception", "#2fb4d6", [(20.4, 13.9), (26.0, 13.9), (26.0, 16.4), (30.0, 16.4), (30.0, 20.4), (24.0, 20.4), (24.0, 16.4), (20.4, 16.4)],
         "Reception desk with waiting seats, directly off the lift lobby."),
        ("cafe", "Cafeteria and breakout (68 seats)", "#d9a52b", rect(61.4, 5.3, 77.6, 15.2),
         "South side, about 40 m of walking from reception."),
        BOARD, LEADERSHIP,
    ],
    "op2": [
        ("arrive", "Arrival and reception", "#2fb4d6", rect(19.0, 14.0, 27.6, 20.2),
         "Larger curved reception with seating on three sides."),
        ("cafe", "Cafeteria and breakout (62 seats)", "#d9a52b",
         [(12.3, 16.9), (18.4, 16.9), (18.4, 20.2), (25.6, 20.2), (25.6, 30.4), (14.6, 29.5), (14.6, 22.0), (12.3, 22.0)],
         "West end, next to reception. Visitors see it first."),
        BOARD, LEADERSHIP,
    ],
}

# ---------------------------------------------------------------- rooms: (kind, name, seats, rect, note)
ROOMS_COMMON = [
    ("meeting", "9 + 9 seat meeting room", 18, rect(34.4, 16.7, 42.6, 20.3), "Splits into two rooms of 9."),
    ("meeting", "Boardroom (26 + 12)", 38, rect(44.5, 21.8, 50.1, 32.1), ""),
    ("meeting", "6 seat meeting room 02", 6, rect(69.9, 16.4, 73.2, 20.4), ""),
    ("meeting", "4 seat meeting room 04", 4, rect(73.3, 16.4, 75.8, 20.4), ""),
    ("meeting", "4 seat meeting room 01", 4, rect(79.5, 31.3, 82.0, 35.0), ""),
    ("meeting", "8 seat meeting room 02", 8, rect(79.2, 24.5, 82.6, 29.1), ""),
    ("meeting", "4 seat meeting room 02", 4, rect(79.2, 21.9, 82.6, 24.4), ""),
    ("meeting", "8 seat meeting room 03", 8, rect(82.7, 24.5, 85.9, 29.1), ""),
    ("meeting", "4 seat meeting room 03", 4, rect(82.7, 21.9, 85.9, 24.4), ""),
    ("meeting", "Premium discussion room", None, rect(108.7, 25.3, 113.0, 29.2), "Lounge seating."),
    ("founder", "Founders' seats", 2, rect(108.7, 21.6, 113.0, 25.2), "Two desks, open to the aisle on the drawing."),
    ("meeting", "6 seat meeting room 06", 6, rect(108.7, 17.4, 113.0, 21.5), "Labelled 6 seats; check the chair count on the drawing."),
    ("meeting", "6 seat meeting room 03", 6, rect(108.7, 13.9, 113.0, 17.3), ""),
    ("booth", "Phone booths 01–02", 2, rect(76.2, 32.2, 78.0, 35.0), ""),
    ("booth", "Phone booths 03–07", 5, rect(86.0, 22.3, 87.8, 29.1), ""),
    ("lounge", "Breakout 02", None, rect(76.2, 30.4, 78.4, 32.1), ""),
    ("lounge", "Breakout 03", None, rect(90.1, 17.5, 93.6, 20.4), ""),
    ("service", "AHU room", None, rect(53.4, 6.3, 59.8, 14.9), ""),
    ("service", "Server and UPS rooms", None, rect(55.8, 4.8, 61.7, 6.2), ""),
    ("service", "IT room", None, rect(61.9, 5.3, 66.5, 7.8), ""),
    ("service", "Dry pantry and storage", None, rect(78.2, 20.1, 86.1, 20.8), ""),
    ("service", "Store room", None, rect(75.9, 16.4, 77.7, 20.4), ""),
    ("wc", "Men's washroom", None, rect(43.0, 4.8, 47.7, 15.0), ""),
    ("wc", "Women's washroom", None, rect(48.9, 4.8, 53.1, 12.7), ""),
    ("wc", "Accessible toilet", None, rect(50.4, 12.8, 53.1, 14.7), ""),
    ("service", "Shaft", None, rect(47.8, 4.8, 48.8, 11.6), ""),
    ("lounge", "Bench seating", None, rect(49.0, 16.4, 56.2, 17.6), ""),
    ("core", "Lift", None, rect(12.9, 11.8, 16.2, 14.7), ""),
    ("core", "Lift", None, rect(13.5, 6.2, 16.2, 11.7), ""),
    ("core", "Lift lobby", None, rect(16.6, 6.2, 20.3, 13.6), ""),
    ("core", "Lifts", None, rect(20.6, 6.2, 26.0, 11.8), ""),
    ("core", "Lift lobby", None, rect(26.2, 6.2, 30.0, 13.6), ""),
    ("core", "Lifts", None, rect(30.3, 6.2, 33.2, 14.4), ""),
    ("core", "Service lifts", None, rect(10.6, 22.6, 14.2, 27.8), ""),
    ("core", "Staircase", None, rect(36.2, 6.0, 40.6, 13.6), ""),
    ("core", "Staircase", None, rect(79.0, 14.9, 86.8, 19.8), ""),
]
ROOMS = {
    "op1": ROOMS_COMMON + [
        ("reception", "Reception desk", None, rect(24.0, 16.5, 30.0, 20.4), ""),
        ("reception", "Waiting seats", None, rect(20.4, 13.9, 26.0, 15.7), ""),
        ("meeting", "6 seat meeting room 01", 6, rect(30.2, 16.7, 33.6, 20.3), ""),
        ("meeting", "8 seat meeting room 01", 8, rect(44.5, 17.7, 49.4, 21.5), "Labelled 8 seats; check the chair count on the drawing."),
        ("meeting", "8 seat meeting room 05", 8, rect(90.1, 13.1, 93.6, 17.4), ""),
        ("meeting", "12 seat meeting room", 12, rect(77.8, 5.3, 81.5, 11.5), ""),
        ("meeting", "4 seat meeting room 05", 4, rect(108.0, 7.8, 110.1, 11.6), ""),
        ("booth", "Phone booths 08–10", 3, rect(79.2, 13.5, 83.2, 15.4), ""),
        ("lounge", "Breakout 04", None, rect(83.4, 13.2, 88.0, 15.4), ""),
        ("cafe", "Cafeteria seating", 68, rect(61.4, 8.0, 72.2, 15.2), "68 seats per the drawing label (includes breakout)."),
        ("cafe", "Pantry counter and games", None, rect(72.4, 5.3, 77.6, 15.2), ""),
    ],
    "op2": ROOMS_COMMON + [
        ("reception", "Reception and waiting", None, rect(19.0, 14.0, 27.6, 20.2), ""),
        ("meeting", "8 seat meeting room 01", 8, rect(28.8, 16.7, 33.6, 20.3), "Labelled 8 seats; check the chair count on the drawing."),
        ("meeting", "6 seat meeting room 01", 6, rect(45.3, 16.7, 48.8, 20.3), ""),
        ("meeting", "8 seat meeting room 05", 8, rect(90.1, 13.1, 93.7, 17.3), ""),
        ("meeting", "12 seat meeting room", 12, rect(66.9, 5.4, 70.6, 11.3), ""),
        ("meeting", "4 seat meeting room 05", 4, rect(107.5, 10.2, 110.1, 14.0), ""),
        ("booth", "Phone booth by meeting spine", 1, rect(44.1, 17.7, 45.2, 19.6), "Shares the number PB-09 with another booth."),
        ("booth", "Phone booths 08–09", 2, rect(69.2, 11.4, 70.6, 14.2), ""),
        ("cafe", "Cafeteria seating", 62, rect(14.6, 20.3, 21.6, 29.6), "62 seats per the drawing label (includes breakout)."),
        ("cafe", "Pantry counter", None, rect(12.3, 16.9, 18.4, 20.2), ""),
        ("lounge", "Cafeteria breakout lounge", None, rect(21.7, 20.3, 25.6, 30.4), ""),
    ],
}
META = {
    "op1": dict(dxf="op01.dxf", title="Option 1", dwg="20261210_KAPTURE_LAYOUT_OP_01.dwg", cafe=68,
                headline="Spare space held in the north-west, beside the lifts.",
                balance="One block on the window side next to the lift lobby. It could take its own door, so it can be fitted out later or used by someone else without people crossing Kapture's floor. Confirm access and fire exits with the architect."),
    "op2": dict(dxf="op02.dxf", title="Option 2", dwg="20261210_KAPTURE_LAYOUT_OP_02.dwg", cafe=62,
                headline="Cafeteria at the front; spare space along the south-east windows.",
                balance="A long strip along the south-east windows, at the far side from the lifts. Easy for Kapture to grow into; harder to let separately, because the way in runs through Kapture's floor. Confirm with the architect."),
}


def plan_label(o):
    name, n = o["name"], o["seats"]
    if name.startswith("Boardroom"):
        return "Boardroom", "26 + 12 seats"
    if "seat meeting room" in name:
        head, _, num = name.partition(" seat meeting room")
        return "Meeting\nroom" + num, f"{head} seats"
    if o["kind"] == "booth":
        return "Phone\nbooth" + ("s" if n > 1 else ""), ""
    if name == "Cafeteria seating":
        return "Cafeteria", f"{n} seats"
    lines = [""]
    for w in name.split():
        if lines[-1] and len(lines[-1]) + len(w) > 12:
            lines.append(w)
        else:
            lines[-1] = (lines[-1] + " " + w).strip()
    return "\n".join(lines), f"{n} seats" if n else ""


def linework(msp):
    layers = {"walls": [], "glass": [], "doors": [], "furn": []}
    cache = bbox.Cache()
    vx0, vy0, vx1, vy1 = VIEW

    def bucket(layer):
        u = layer.upper()
        if "GLAZ" in u or "GLASS" in u:
            return "glass"
        if "DOOR" in u:
            return "doors"
        if "WALL" in u or "COL" in u or "PART" in u:
            return "walls"
        return "furn"

    def walk(e, parent_layer=None, depth=0):
        t = e.dxftype()
        if t in ("HATCH", "TEXT", "MTEXT", "DIMENSION", "WIPEOUT", "ATTDEF", "ATTRIB", "SOLID", "POINT", "LEADER"):
            return
        layer = e.dxf.layer if e.dxf.layer != "0" or not parent_layer else parent_layer
        if t == "INSERT":
            if depth < 6:
                try:
                    for v in e.virtual_entities():
                        walk(v, layer, depth + 1)
                except Exception:
                    pass
            return
        try:
            pts = [((v.x - X0) / 1000, (v.y - Y0) / 1000) for v in path.make_path(e).flattening(25)]
        except Exception:
            return
        if len(pts) < 2:
            return
        if not all(vx0 <= x <= vx1 and vy0 <= y <= vy1 for x, y in pts):
            return
        layers[bucket(layer)].append(d_of(pts, closed=False))

    for e in msp:
        try:
            b = bbox.extents([e], cache=cache, fast=True)
        except Exception:
            continue
        if b.has_data and X0 + vx0 * 1000 <= b.center.x <= X0 + vx1 * 1000 and Y0 + vy0 * 1000 <= b.center.y <= Y0 + vy1 * 1000:
            walk(e)
    return {k: "".join(v) for k, v in layers.items()}


def fills(msp, south):
    plate, red = [], []
    for h in msp.query("HATCH"):
        for p in path.from_hatch(h):
            pts = [((v.x - X0) / 1000, (v.y - Y0) / 1000) for v in p.flattening(20)]
            if len(pts) < 3:
                continue
            P = Polygon(pts)
            if P.area > 80 and 0 < P.centroid.x < 116 and 0 < P.centroid.y < 45:
                plate.append(P.buffer(0))
                if h.dxf.color == 1:
                    red.append(P.buffer(0))
    # option 2 also carries a leftover red fill where option 1's balance sits, so pick by position
    return unary_union(plate).buffer(.15).buffer(-.15), next(p for p in red if (p.centroid.y < 16) == south)


def desks(msp):
    out = []
    for e in msp.query('INSERT[name=="1200 x 600"]'):
        c = bbox.extents([e], fast=True).center
        p = Point((c.x - X0) / 1000, (c.y - Y0) / 1000)
        if 0 < p.x < 116 and 0 < p.y < 45 and not IT_ROOM.contains(p):
            out.append(p)
    return out


def label_at(P):
    q = P.representative_point() if not P.contains(P.centroid) else P.centroid
    return [round(q.x, 2), round(q.y, 2)]


def build(key):
    m = META[key]
    msp = ezdxf.readfile(SRC / m["dxf"]).modelspace()
    plate, balance = fills(msp, key == "op2")
    seats = desks(msp)
    zones, used = [], set()
    for zid, name, color, poly in BAYS[key]:
        P = Polygon(poly)
        inside = [i for i, p in enumerate(seats) if i not in used and P.contains(p)]
        used.update(inside)
        zones.append(dict(id=zid, name=name, kind="process", color=color, d=d_of(poly), label=label_at(P),
                          area_m2=round(P.area, 1), seats=len(inside), sub=f"{len(inside)} seats", note=""))
    left = [(round(seats[i].x, 1), round(seats[i].y, 1)) for i in range(len(seats)) if i not in used]
    for zid, name, color, poly, note in AMENITY[key]:
        P = Polygon(poly)
        n = m["cafe"] if zid == "cafe" else 38 if zid == "board" else None
        zones.append(dict(id=zid, name=name, kind="area", color=color, d=d_of(poly), label=label_at(P), area_m2=round(P.area, 1),
                          seats=n, seats_applicable=n is not None, sub=f"{n} seats" if n else "", note=note))
    bal = list(balance.exterior.coords)
    zones.append(dict(id="balance", name="Balance area (not fitted out)", kind="area", color="#d6453d", d=d_of(bal),
                      label=label_at(balance), area_m2=round(balance.area, 1), seats=None, seats_applicable=False,
                      sub="held for later", note=m["balance"]))

    others = []
    for kind, name, n, poly, note in ROOMS[key]:
        P = Polygon(poly)
        others.append(dict(name=name, kind=kind, d=d_of(poly), label=label_at(P), area_sqft=round(P.area * 10.764),
                           dims_m=[round(P.bounds[2] - P.bounds[0], 1), round(P.bounds[3] - P.bounds[1], 1)],
                           seats=n, seats_applicable=n is not None, note=note))
        others[-1]["short"], others[-1]["sub"] = plan_label(others[-1])

    meet = [o for o in others if o["kind"] == "meeting"]
    totals = dict(work_seats=len(seats), meeting_rooms=len(meet), meeting_seats=sum(o["seats"] or 0 for o in meet),
                  phone_booths=sum(o["seats"] for o in others if o["kind"] == "booth"), cafe_seats=m["cafe"])
    short = dict(arrive="Reception", cafe="Cafeteria", board="Boardroom", lead="Leadership", balance="Balance area")
    for z in zones:
        z["short"] = short.get(z["id"], z["name"].split(" · ")[0])
        z["no_label"] = z["id"] in ("arrive", "cafe", "board", "lead")   # the rooms inside carry the names
    plate_polys = getattr(plate, "geoms", [plate])
    data = dict(id=key, title=m["title"], headline=m["headline"], dwg=m["dwg"], bounds=[9.5, 3.6, 114.5, 39],
                plate="".join(d_of(list(p.exterior.coords)) for p in plate_polys), cad=linework(msp),
                zones=zones, others=others, totals=totals, minimal_details=True,
                balance_m2=round(balance.area, 1),
                source_note=f"Drawing: {m['dwg']}. Desks counted from the drawing; room capacities from its labels. Zone outlines are indicative.")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"plan_{key}.json").write_text(json.dumps(data, separators=(",", ":")))
    print(key, totals, "balance m2", data["balance_m2"])
    print("  bays:", {z["id"]: z["seats"] for z in zones if z["kind"] == "process"})
    print("  unassigned desks:", len(left), left[:40])


for k in ("op1", "op2"):
    build(k)
