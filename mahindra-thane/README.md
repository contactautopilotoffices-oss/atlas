# Mahindra Logistics · Thane (2D atlas)

Nine office inventories in Thane for Mahindra Logistics, from the workbook
`Thane Inventories - Mahindra.xlsx` (received 30 November 2026). Live at
`/mahindra-thane`; sign in at the site root with the Mahindra Thane access ID
sends you there too.

- `source-options.json`: the sheet, one row per building, every value as written.
- `build-data.cjs`: writes `engine/atlases/mahindra-thane.js` and validates it
  against `engine/SCHEMA.md`. Run `node mahindra-thane/build-data.cjs`.
  To set a new password, run it once with `MAHINDRA_THANE_PASS=<password>`;
  it prints the hash for `clients/manifest.js`. The password is never written
  to the repository.

## Where the pins come from

The sheet carries no addresses or coordinates. Each pin was resolved on
30 November 2026 and is labelled on its card with its source and how exact it is.

| Building (as on sheet) | Resolved as | Position | Source | Precision |
| --- | --- | --- | --- | --- |
| ETPL | ETPL Tower, Dhokali | 19.22723, 72.97924 | OpenStreetMap way 1013530002 | complex |
| Centurion | Centurion Business Park, A-84/85 Road 16, Wagle Estate | 19.19385, 72.95277 | MahaRERA P51700050614 (via Square Yards) | building |
| Capital Tree | The Capittal Tree, Pokhran Road 2 | 19.21081, 72.96083 | MahaRERA P51700003912 (via Square Yards) | building |
| Sunrise Business Park | Plot B-68, Road 16, Wagle Estate | 19.19169, 72.95239 | Place page (exa.ai) | poi |
| Ace IT Park | Ace Signature IT Park, A-61/62 Road 22, Wagle Estate | 19.19601, 72.94959 | MahaRERA P51700053213 (via Square Yards) | building |
| Highland Corporate Centre | Kapurbawdi junction, Ghodbunder Road | 19.21736, 72.98068 | Place page (exa.ai) | poi |
| Lodha iThink | Lodha iThink, Kolshet | 19.23545, 72.98809 | OpenStreetMap way 948710696 | complex |
| Dosti Pinnacle | Dosti Pinnacle, Wagle Estate | 19.19926, 72.94859 | OpenStreetMap way 242824145 | complex |
| Centurus | Centaurus, Hiranandani Business Park | 19.26165, 72.98745 | Place page (exa.ai) | poi |

Thane railway station: 19.18461, 72.97103 (OpenStreetMap way 37840710).

Each pin is checked against the sheet's own road distance to Thane station.
On 1 December 2026 the client corrected Lodha iThink to 4 km (the sheet said
5.9 km). The Kolshet pin is 5.9 km from the station in a straight line, so
the card carries a "Check first" note until the building or station is confirmed. Metro Line 4 stations are not drawn because their positions
are not yet sourced; the line is noted under "Getting to Thane".
