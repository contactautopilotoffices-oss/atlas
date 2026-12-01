/* Builds engine/atlases/mahindra-thane.js, the Mahindra Logistics Thane atlas (2D only), from source-options.json,
   the workbook 'Thane Inventories - Mahindra.xlsx' as it was given. Run: node mahindra-thane/build-data.cjs
   Every sheet value is shown as written. The only thing added is where each building stands, and each pin names
   its source (OpenStreetMap, the MahaRERA filing, or a place page) and how exact it is. */
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const source = JSON.parse(fs.readFileSync(path.join(root, 'source-options.json')));
const sourceHref = '/mahindra-thane/source-options.json';

// Where each building stands, in sheet order. precision follows engine/SCHEMA.md: building (a RERA plot coordinate),
// complex (an OpenStreetMap landuse area for the named site), poi (a place page pin for the named building).
const geo = {
  'etpl':          { lat: 19.2272346, lng: 72.9792350, precision: 'complex', src: 'https://www.openstreetmap.org/way/1013530002', note: 'OpenStreetMap maps the site as "ETPL Tower", Dhokali (centre of the area).', address: 'ETPL Tower, Dhokali, Kolshet Road, Thane West' },
  'centurion':     { lat: 19.1938526, lng: 72.9527696, precision: 'building', src: 'https://www.squareyards.com/thane-residential-property/ace-centurion/232473/project/rera/p51700050614', note: 'Coordinates as filed with MahaRERA (P51700050614, plots A-84/85). The building is Centurion Business Park.', address: 'Centurion Business Park, A-84/85, Road No. 16, Wagle Industrial Estate, Thane West 400604' },
  'capital-tree':  { lat: 19.2108076, lng: 72.9608261, precision: 'building', src: 'https://www.squareyards.com/thane-residential-property/heer-the-capittal-tree/128731/project/rera/p51700003912', note: 'Coordinates as filed with MahaRERA (P51700003912). The developer spells it The Capittal Tree.', address: 'The Capittal Tree, Pokhran Road No. 2, Gandhi Nagar, Thane West 400606' },
  'sunrise':       { lat: 19.191692,  lng: 72.952385,  precision: 'poi',      src: 'https://exa.ai/library/place/2rwl1yr3nc4', note: 'Place page pin for Sunrise Business Park, Road No. 16.', address: 'Sunrise Business Park, Plot B-68, Road No. 16, Wagle Industrial Estate, Thane West 400604' },
  'ace':           { lat: 19.1960068, lng: 72.9495878, precision: 'building', src: 'https://www.squareyards.com/thane-residential-property/ace-signature-it-park/237855/project/rera/p51700053213', note: 'Coordinates as filed with MahaRERA (P51700053213, plots A-61/62/63). The building is Ace Signature IT Park, G+19.', address: 'Ace Signature IT Park, A-61/62, Road No. 22, Wagle Industrial Estate, Thane West 400604' },
  'highland':      { lat: 19.217359,  lng: 72.980683,  precision: 'poi',      src: 'https://exa.ai/library/place/zd3blrjjz7v', note: 'Place page pin for Highland Corporate Center, Kapurbawdi junction.', address: 'Highland Corporate Centre, Kapurbawdi Junction, Ghodbunder Road, Thane West 400607' },
  'lodha-ithink':  { lat: 19.2354459, lng: 72.9880942, precision: 'complex',  src: 'https://www.openstreetmap.org/way/948710696', note: 'OpenStreetMap maps the campus as "Lodha iThink", Kolshet (centre of the area).', address: 'Lodha iThink, Kolshet Road, Thane West' },
  'dosti-pinnacle':{ lat: 19.1992599, lng: 72.9485854, precision: 'complex',  src: 'https://www.openstreetmap.org/way/242824145', note: 'OpenStreetMap maps the site as "Dosti Pinnacle", Wagle Industrial Estate (centre of the area).', address: 'Dosti Pinnacle, Road No. 22, Wagle Industrial Estate, Thane West' },
  'centurus':      { lat: 19.26165,   lng: 72.987449,  precision: 'poi',      src: 'https://exa.ai/library/place/r1bp1fk7zpf', note: 'The sheet writes "Centurus". The building in Hiranandani Business Park is Centaurus (House of Hiranandani, 21 storeys). Place page pin.', address: 'Centaurus, Hiranandani Business Park, Hiranandani Estate, Ghodbunder Road, Thane West 400607' }
};
const ids = Object.keys(geo);
const zoneOf = { 'Dhokali Naka': 'dhokali', 'Wagle Estate': 'wagle', 'Pokharan II': 'pokharan', 'Kapurbawadi': 'kapurbawadi', 'Kolshet': 'kolshet', 'Hiranandani Estate': 'hiranandani' };
const zones = [
  { key: 'wagle', label: 'Wagle Estate', name: 'Wagle Industrial Estate', sub: 'MIDC estate turned IT park belt, Road Nos. 16 and 22' },
  { key: 'pokharan', label: 'Pokharan Road 2', name: 'Pokharan Road No. 2', sub: 'Gandhi Nagar / Vasant Vihar stretch' },
  { key: 'kapurbawadi', label: 'Kapurbawadi', name: 'Kapurbawadi junction', sub: 'Ghodbunder Road meets the Eastern Express Highway' },
  { key: 'dhokali', label: 'Dhokali', name: 'Dhokali Naka', sub: 'Kolshet Road, off Ghodbunder Road' },
  { key: 'kolshet', label: 'Kolshet', name: 'Kolshet Road', sub: 'Between Dhokali and Balkum' },
  { key: 'hiranandani', label: 'Hiranandani Estate', name: 'Hiranandani Estate', sub: 'Township off Ghodbunder Road' }
];
// Thane railway station, the one station every row of the sheet measures to.
const thane = { name: 'Thane', lat: 19.1846144, lng: 72.9710278, src: 'https://www.openstreetmap.org/way/37840710' };
const km = (a, b) => { const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180, s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); };

const carpetNum = (v) => { const m = String(v).replace(/,/g, '').match(/^(\d+)/); return m ? +m[1] : null; };
const options = source.options.map((r, i) => {
  const id = ids[i], g = geo[id];
  const carpet = carpetNum(r['Carpet Area (sq. ft.)']);
  return {
    id, n: i + 1, name: r['Building Name'], lat: g.lat, lng: g.lng, precision: g.precision, geoSrc: g.src, geoNote: g.note,
    address: g.address, locality: r.Location, micro: zoneOf[r.Location],
    // one numeric column so the list can be sorted by size; every sheet value is on the card as a sourced fact
    carpetArea: carpet, railAsListed: r['Commute - Railway Station'],
    reason: `${r['Floor']} floor · ${r['Carpet Area (sq. ft.)']} sq ft carpet · ${r['Furnishing Status']} · ${r['Building Type']}`,
    facts: source.columns.map((k) => ({ k, v: String(r[k]).trim() || 'Not specified in source', src: sourceHref }))
  };
});
// Sanity: the sheet's road distance to Thane station can never be shorter than the straight line from the pin.
// Where it is, the card says so ("Check first") instead of hiding either figure.
for (const o of options) {
  const stated = parseFloat(o.railAsListed), straight = km(o, thane);
  if (isFinite(stated) && straight > stated + 0.3) {
    console.warn(`check: ${o.name} is ${straight.toFixed(1)} km straight-line from Thane station but the sheet says ${stated} km by road`);
    o.flag = { v: `The sheet says ${stated} km to Thane railway station, but this pin is ${straight.toFixed(1)} km from the station in a straight line, so the road distance cannot be ${stated} km. Confirm which building, or which station, the figure refers to.`, src: sourceHref };
  }
}

const crypto = require('node:crypto');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const norm = (v) => String(v).trim().toUpperCase().replace(/[\s-]/g, '');
// The access ID and password are never written here. Pass the password once as MAHINDRA_THANE_PASS to (re)generate
// the gate hash; otherwise the hash already in the committed bundle is kept.
const out = path.join(root, '../engine/atlases/mahindra-thane.js');
const ACCESS_ID = 'MAHINDRA-THANE';
let gateHash = '';
if (process.env.MAHINDRA_THANE_PASS) { gateHash = sha(norm(ACCESS_ID) + ':' + norm(process.env.MAHINDRA_THANE_PASS)); console.log('manifest passHash:', sha(norm(process.env.MAHINDRA_THANE_PASS))); }
else if (fs.existsSync(out)) { const m = fs.readFileSync(out, 'utf8').match(/"hash":\s*"([0-9a-f]{64})"/); if (m) gateHash = m[1]; }
if (!gateHash) { console.error('No gate hash: set MAHINDRA_THANE_PASS once.'); process.exit(1); }

const bundle = {
  slug: 'mahindra-thane', path: '/mahindra-thane',
  gate: { hash: gateHash },
  meta: {
    title: 'Mahindra Logistics · Thane', asOf: '2026-11-30', asOfText: 'November 2026',
    sub: 'Nine office inventories in Thane',
    sheet: 'Thane Inventories - Mahindra.xlsx (Sheet1)',
    center: [72.966, 19.222], zoom: 12.3,
    columns: {
      carpetArea: { label: 'Carpet area (from the sheet; 10,000++ counts as 10,000)', unit: 'sq ft', type: 'number', sortable: true, higherIsBetter: true },
      railAsListed: { label: 'Thane railway station, as listed', type: 'text' }
    },
    nextSteps: [
      'Confirm car parking for every building: the sheet marks all nine as TBD.',
      'Confirm the exact carpet area where the sheet says 10,000++ (Sunrise Business Park, Highland Corporate Centre, Centurus).',
      'Confirm rent, CAM, deposit, lock-in and possession dates: none are on the sheet yet.',
      'Walk the Wagle Estate cluster (Centurion, Sunrise, Ace, Dosti Pinnacle) in one visit; they sit within about a kilometre of each other.'
    ]
  },
  options, zones,
  transit: {
    asOf: '2026-11', asOfText: 'November 2026', src: 'https://en.wikipedia.org/wiki/Thane_railway_station',
    lines: [
      { key: 'central', name: 'Central line (Mumbai Suburban Railway)', short: 'Central', mode: 'suburban', status: 'open', color: '#b3261e', src: 'https://en.wikipedia.org/wiki/Thane_railway_station',
        note: 'Only Thane station is drawn: it is the one station every row of the sheet measures to.',
        stations: [{ name: 'Thane', lat: thane.lat, lng: thane.lng, open: true }] }
    ],
    anchors: [{ id: 'thane-station', name: 'Thane railway station', lat: thane.lat, lng: thane.lng }]
  },
  copy: {
    overview: { eyebrow: 'Prepared for Mahindra Logistics · Thane · November 2026', title: 'Nine office options in Thane', intro: '{optionCount} buildings across {zoneCount} micro-markets, shown exactly as the inventory sheet lists them: floor, carpet area, furnishing, building type and the commute to Thane station.', ranking: 'Sheet order' },
    connect: { title: 'How people get to each option', note: 'Distances on the cards are straight lines from each pin to Thane station. The sheet\'s own road distances are shown on every card as listed.' },
    sort: { rank: 'Sheet order' },
    ranking: { ungrouped: 'The nine options', option: 'Option' },
    insights: { first: 'First on the sheet' },
    option: { rank: false },
    conclusion: { title: 'Validate the shortlist on site' },
    factGroups: { source: 'What the sheet covers', transit: 'Getting to Thane' }
  },
  facts: {
    source: [
      { k: 'Basis', v: 'Nine buildings from the Thane inventory sheet. Floor, carpet area, furnishing, building type and commute notes are shown as written; nothing is derived.', src: sourceHref },
      { k: 'Not on the sheet', v: 'Rent, CAM, deposit, lock-in, possession date and car parking (marked TBD for every building).', src: sourceHref },
      { k: 'Pins', v: 'Positions come from OpenStreetMap, the MahaRERA filing or a place page, named on each card with how exact the pin is.', src: '/mahindra-thane/README.md', conf: 'high' }
    ],
    transit: [
      { k: 'Thane railway station', v: 'Central line junction; the sheet measures every building to it, from 3 km (Wagle Estate) to 9 km (Hiranandani Estate).', src: 'https://en.wikipedia.org/wiki/Thane_railway_station', conf: 'high' },
      { k: 'Metro Line 4 (Green)', v: 'Under construction through Thane (Mulund Naka, Teen Haath Naka, RTO Thane, Mahapalika Marg, Cadbury Junction, Majiwada, Kapurbawdi, Manpada and on to Kasarvadavali). Wikipedia lists a planned opening of 2027. Stations are not drawn: their positions are not yet sourced.', src: 'https://en.wikipedia.org/wiki/Line_4_(Mumbai_Metro)', conf: 'medium' }
    ]
  }
};
fs.writeFileSync(out, '/* Generated by mahindra-thane/build-data.cjs from the supplied inventory sheet. */\nwindow.ATLAS = ' + JSON.stringify(bundle, null, 2) + ';\n');
const report = require('../scripts/lib/validate-bundle').validate(bundle);
console.log(JSON.stringify({ ok: report.ok, errors: report.errors, warnings: report.warnings }));
if (!report.ok) process.exitCode = 1;
