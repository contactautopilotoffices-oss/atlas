# Kapture, second floor: the two layout options

Read from `20261210_KAPTURE_LAYOUT_OP_01.dwg` and `_OP_02.dwg`. Desk counts are counted from the drawings and match their own labels. Internal note: areas and distances are measured off the drawing and are approximate.

| | Option 1 | Option 2 |
|---|---|---|
| Work seats | 491 | 502 |
| Meeting rooms (seats) | 17 (144) | 17 (144) |
| Phone booths | 10 | 10 |
| Cafeteria seats | 68 | 62 |
| Balance area | about 3,600 sq ft, north-west, beside the lifts | about 3,580 sq ft, south-east strip, far from the lifts |

The east two-thirds of the floor is the same in both. What differs is where the cafeteria and the spare space sit.

## Option 1

**Idea:** hold the spare space at the front, next to the lifts. Cafeteria goes on the south side, in the middle of the floor.

**Works well**
- The balance area is one clean block beside the lift lobby. It could take its own door: fit it out later, or let someone else use it, without anyone crossing Kapture's floor.
- Cafeteria is central, so the far desks are closer to it, and it is walled off from the desk bays.
- 68 cafeteria seats, 6 more than option 2.

**Weak**
- First impression: a visitor arrives beside an empty, unfinished block. It needs a finished wall or a branded screen.
- 11 fewer desks.
- Cafeteria is about 40 m from reception, so visitors do not see it.

**How to work with it:** choose this if the spare space may be given back, sub-let or fitted out as a separate phase. Ask the architect to confirm a separate entry and fire exits for the block. Treat the hoarding facing reception as a design element.

## Option 2

**Idea:** give the front of the floor to people. Cafeteria and a larger reception sit by the lifts; spare space moves to the south-east windows.

**Works well**
- Strongest arrival: reception, then a daylit cafeteria. Best option for a client visit and for the employee-experience story.
- 11 more desks (502).
- The balance area is next to working bays, so Kapture can grow into it with little disturbance.

**Weak**
- The balance area is reached through Kapture's own floor, so it is hard to let separately.
- It takes a long run of south windows out of use.
- 82 desks (Bay J) sit right beside the cafeteria. They need an acoustic wall, or lunch will be heard.
- 62 cafeteria seats for about 500 people means several lunch sittings.

**How to work with it:** choose this if Kapture expects to take the spare space itself. Add acoustic treatment between cafeteria and Bay J, and keep a finished, closeable edge to the balance area.

## True of both (fix before showing the client)

1. No training or onboarding room. The 26 + 12 room is the only large room.
2. No turnstiles or access line is drawn.
3. Founders sit at the far east end, about 90 m from reception.
4. The 8-seat and 4-seat rooms in the middle are surrounded by desks; ten phone booths serve about 500 people.
5. Drawing housekeeping: both title blocks still say R-06 and carry a "property of Worksqaure" note under the Autopilot logo; some rooms show more chairs than their label (an 8-seat room with 10, the 6-seat room 06 with about 10); option 2 uses the number PB-09 twice and has a leftover red fill hidden where option 1's balance area sits.

## Recommendation

Option 2 if the spare space is Kapture's future growth. Option 1 if it might go to someone else. That one question decides it.

## The atlas

`kapture-films/atlas/` shows both options, zone by zone and room by room. From the repository root:

```bash
python3 noida-skymark/twin/web/tools/serve_nocache.py 8137
```

Then open http://localhost:8137/kapture-films/atlas/.

The atlas opens on a front door (building image, then the narrated film, then Option 2), and every zone takes named notes that everyone who opens the atlas sees. To run it with the notes API and a seekable film:

```bash
CMS_DEV_STORE=/tmp/kapture-comments.json node kapture-films/atlas/tools/serve.js
```

Then open http://localhost:8138/kapture-films/atlas/ (add `?start` to see the front door again in the same tab). The hero photo, the optional building loop and the film are one constant each at the top of `js/landing.js`. Notes are stored under the `kapture-whitefield` link slug by `layout-feedback` in `api/cms/index.js`. To rebuild after a new drawing, convert it with `dwg2dxf` into `kapture-films/layout/op_dwg/` and run `kapture-films/atlas/tools/build_atlas.py`. Zone outlines are traced by hand in that script, so moved walls need new coordinates.
