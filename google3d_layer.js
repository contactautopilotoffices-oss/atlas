/* ============================================================
   GOOGLE PHOTOREALISTIC 3D CITY — deck.gl Tile3DLayer on Mapbox
   ------------------------------------------------------------
   Streams Google's photorealistic 3D Tiles (the textured city mesh
   from Google Earth) into the existing Mapbox map through deck.gl's
   MapboxOverlay. Turn it on with the "🛰 Real 3D" toggle, then search
   a place (or paste "lat, lng") or click the map to load any location.

   Tile sources (pick in the panel; whichever keys exist in config.js):
   • window.GOOGLE_MAPS_API_KEY — Google Map Tiles API key (needs billing).
   • window.CESIUM_ION_TOKEN    — free Cesium ion account token. Gives
     Google Photorealistic 3D Tiles (ion asset 2275207) with no Google
     Cloud account, plus Cesium OSM Buildings (asset 96188).

   deck.gl is lazy-loaded the first time the layer is switched on, so
   the default experience pays nothing for it.
   ============================================================ */
(function () {
  "use strict";

  const DECK_URL = "https://cdn.jsdelivr.net/npm/deck.gl@9.1.15/dist.min.js";
  const GEOID_URL = "./geoid_egm96.js";
  const TILESET_URL = "https://tile.googleapis.com/v1/3dtiles/root.json";
  const ION_API = "https://api.cesium.com/v1/assets/";

  /* Tile sources. `needs` names the key that must be configured. */
  const SOURCES = {
    "ion-osm":    { label: "OSM Buildings · Cesium ion (free)", needs: "ion", assetId: 96188 },
    "ion-google": { label: "Google Photorealistic · Cesium ion", needs: "ion", assetId: 2275207 },
    "google":     { label: "Google Photorealistic · Google key", needs: "google" },
  };
  let sourceId = null;        // chosen source
  let resolved = null;        // { id, url, loadOptions, brand, attribution, at }

  let map = null;
  let overlay = null;
  let enabled = false;
  let deckPromise = null;
  let ShiftedTile3DLayer = null;
  let offsetM = 0;            // vertical shift (m): ellipsoid heights → Mapbox ground
  let manualOffset = false;   // user moved the height slider → stop auto-aligning
  let pickMode = false;
  let hideLayers = [];        // app layers the 3D city replaces (e.g. a context-buildings extrusion)
  const hiddenVis = {};       // layer id → visibility before we hid it
  const credits = new Map(); // copyright string → count of loaded tiles using it

  function key() { return window.GOOGLE_MAPS_API_KEY || ""; }
  function ionToken() { return window.CESIUM_ION_TOKEN || ""; }
  function hasKey(kind) { return kind === "google" ? !!key() : !!ionToken(); }
  function availableSources() { return Object.keys(SOURCES).filter(id => hasKey(SOURCES[id].needs)); }

  /* Work out the tileset URL + request options for a source.
     Cesium ion: GET /v1/assets/{id}/endpoint returns either an external
     tileset (Google: options.url already carries a key) or an ion-hosted
     one (url + short-lived accessToken sent as a Bearer header). */
  async function resolveSource(id) {
    if (resolved && resolved.id === id && Date.now() - resolved.at < 45 * 60 * 1000) return resolved;
    const src = SOURCES[id];
    if (id === "google") {
      resolved = { id, url: TILESET_URL, brand: "Google", attribution: "",
        loadOptions: { fetch: { headers: { "X-GOOG-API-KEY": key() } } }, at: Date.now() };
      return resolved;
    }
    const r = await fetch(ION_API + src.assetId + "/endpoint?access_token=" + encodeURIComponent(ionToken()));
    if (!r.ok) {
      if (r.status === 401) throw new Error("Cesium ion rejected the token (401) — check CESIUM_ION_TOKEN.");
      if (r.status === 404) throw new Error("Asset " + src.assetId + " is not in your Cesium ion account — add it from the ion Asset Depot.");
      throw new Error("Cesium ion error " + r.status);
    }
    const j = await r.json();
    const attribution = (j.attributions || []).map(a => String(a.html || "").replace(/<[^>]*>/g, "").trim()).filter(Boolean).join("; ");
    if (j.externalType || (j.options && j.options.url)) {
      resolved = { id, url: j.options.url, brand: "Google", attribution, loadOptions: {}, at: Date.now() };
    } else {
      resolved = { id, url: j.url, brand: "Cesium ion", attribution, at: Date.now(),
        loadOptions: { fetch: { headers: { Authorization: "Bearer " + j.accessToken } } } };
    }
    return resolved;
  }

  /* ---------- deck.gl loader ---------- */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("Could not load " + src));
      document.head.appendChild(s);
    });
  }

  function loadDeck() {
    if (window.deck && window.deck.MapboxOverlay) return Promise.resolve(window.deck);
    if (deckPromise) return deckPromise;
    deckPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = DECK_URL;
      s.onload = () => (window.deck ? resolve(window.deck) : reject(new Error("deck.gl failed to initialise")));
      s.onerror = () => reject(new Error("Could not load deck.gl from CDN"));
      document.head.appendChild(s);
    });
    return deckPromise;
  }

  /* Tile3DLayer whose sub-layers are lifted by `heightOffset` metres.
     Google tiles use WGS84 ellipsoid heights; Mapbox draws ground at
     ~orthometric height, so the raw mesh sits tens of metres too low
     (≈ -60 m in Mumbai). We shift each tile's cartographic origin. */
  function defineLayerClass(deck) {
    class Shifted extends deck.Tile3DLayer {
      _shift(layer) {
        const dz = this.props.heightOffset || 0;
        const o = layer && layer.props.coordinateOrigin;
        if (!dz || !o) return layer;
        return layer.clone({ coordinateOrigin: [o[0], o[1], (o[2] || 0) + dz] });
      }
      async _loadTileset(url) {
        try { await super._loadTileset(url); }
        catch (err) { reportLoadError(err); return; }
        // deck.gl only selects tiles on a viewport *change*; if the camera is
        // still when the tileset arrives, select against the last viewport now.
        const vps = this.state.lastUpdatedViewports;
        if (vps && Object.keys(vps).length) { this._updateTileset(vps); this.setNeedsRedraw(); }
      }
      _make3DModelLayer(tile) { return this._shift(super._make3DModelLayer(tile)); }
      _makeSimpleMeshLayer(tile, old) { return this._shift(super._makeSimpleMeshLayer(tile, old)); }
    }
    Shifted.layerName = "ShiftedTile3DLayer";
    Shifted.defaultProps = { heightOffset: 0 };
    return Shifted;
  }

  function buildLayer() {
    return new ShiftedTile3DLayer({
      id: "real3d-" + resolved.id,   // new id per source → fresh tileset
      data: resolved.url,
      heightOffset: offsetM,
      loadOptions: resolved.loadOptions,
      operation: "terrain+draw",
      onTilesetLoad: (tileset) => {
        tileset.options.onTraversalComplete = (selected) => {
          refreshCredits(selected);
          return selected;
        };
      },
      onTileError: (_t, url, msg) => console.warn("[Google3D] tile error", url, msg),
    });
  }

  function render() {
    if (!overlay) return;
    overlay.setProps({ layers: enabled && resolved ? [buildLayer()] : [] });
  }

  /* ---------- Attribution (required by Google's terms) ---------- */
  function refreshCredits(selected) {
    credits.clear();
    (selected || []).forEach(t => {
      const c = t && t.content && t.content.gltf && t.content.gltf.asset && t.content.gltf.asset.copyright;
      if (c) c.split(";").map(x => x.trim()).filter(Boolean).forEach(x => credits.set(x, (credits.get(x) || 0) + 1));
    });
    const el = document.getElementById("g3d-credits");
    if (!el) return;
    const list = [...credits.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    if (resolved && resolved.attribution && !list.includes(resolved.attribution)) list.push(resolved.attribution);
    el.textContent = list.length ? list.join("; ") : (resolved ? resolved.brand : "");
    const brand = document.getElementById("g3d-brand");
    if (brand && resolved) brand.textContent = resolved.brand + (resolved.id === "ion-google" ? " · via Cesium ion" : "");
  }

  /* ---------- Ground alignment ----------
     Google tiles carry WGS84 *ellipsoid* heights; Mapbox puts ground at
     roughly mean-sea-level (geoid) heights. The gap is the geoid undulation N
     (≈ -68 m in Mumbai, +45 m in London), so lifting the mesh by -N lands
     Google's streets on Mapbox's ground. N comes from a 1° EGM96 grid. */
  let geoid = null;
  function loadGeoid() {
    if (geoid) return Promise.resolve(geoid);
    return (window.EGM96_1DEG ? Promise.resolve() : loadScript(GEOID_URL)).then(() => {
      const bin = atob(window.EGM96_1DEG);
      geoid = new Int8Array(bin.length);
      for (let i = 0; i < bin.length; i++) geoid[i] = bin.charCodeAt(i) << 24 >> 24;
      return geoid;
    });
  }

  function undulation(lng, lat) {
    if (!geoid) return 0;
    const W = 361;
    const y = Math.max(0, Math.min(179.999, lat + 90));
    const x = ((((lng + 180) % 360) + 360) % 360);
    const y0 = Math.floor(y), x0 = Math.floor(x), fy = y - y0, fx = x - x0;
    const g = (r, c) => geoid[r * W + c];
    return g(y0, x0) * (1 - fy) * (1 - fx) + g(y0, x0 + 1) * (1 - fy) * fx +
           g(y0 + 1, x0) * fy * (1 - fx) + g(y0 + 1, x0 + 1) * fy * fx;
  }

  function autoAlign(force) {
    if (!map || (manualOffset && !force)) return;
    if (force) manualOffset = false;
    const c = map.getCenter();
    setOffset(-undulation(c.lng, c.lat));
  }

  function setOffset(v) {
    offsetM = Math.round(v * 10) / 10;
    const s = document.getElementById("g3d-offset"), l = document.getElementById("g3d-offset-v");
    if (s) s.value = String(Math.max(-150, Math.min(150, offsetM)));
    if (l) l.textContent = offsetM.toFixed(0) + " m";
    render();
  }

  /* ---------- Location picking ---------- */
  function parseLatLng(q) {
    const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!m) return null;
    const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lng, lat];
  }

  async function geocode(q) {
    const ll = parseLatLng(q);
    if (ll) return { center: ll, name: q };
    const token = (window.mapboxgl && window.mapboxgl.accessToken) || window.MAPBOX_TOKEN;
    const url = "https://api.mapbox.com/search/geocode/v6/forward?limit=1&q=" +
      encodeURIComponent(q) + "&access_token=" + encodeURIComponent(token);
    const r = await fetch(url);
    if (!r.ok) throw new Error("Geocoding failed (" + r.status + ")");
    const j = await r.json();
    const f = j.features && j.features[0];
    if (!f) return null;
    return { center: f.geometry.coordinates, name: f.properties.full_address || f.properties.name || q };
  }

  function flyTo(center, label) {
    const where = label || center.slice().reverse().map(n => n.toFixed(5)).join(", ");
    map.flyTo({ center, zoom: 16.4, pitch: 62, bearing: map.getBearing(), duration: 3500, essential: true });
    setStatus("Flying to " + where + "…");
    map.once("moveend", () => { if (enabled) setStatus("3D city around " + where + " · tiles stream as you move"); });
  }

  async function onSearch() {
    const input = document.getElementById("g3d-q");
    const q = input.value.trim();
    if (!q) return;
    setStatus("Searching…");
    try {
      const res = await geocode(q);
      if (!res) return setStatus("No place found for “" + q + "”");
      flyTo(res.center, res.name);
    } catch (e) {
      console.error(e);
      setStatus(e.message);
    }
  }

  function onMapClick(e) {
    if (!pickMode || !enabled) return;
    setPickMode(false);
    flyTo([e.lngLat.lng, e.lngLat.lat]);
  }

  function setPickMode(on) {
    pickMode = on;
    const b = document.getElementById("g3d-pick");
    if (b) b.classList.toggle("on", on);
    map.getCanvas().style.cursor = on ? "crosshair" : "";
    if (on) setStatus("Click anywhere on the map to load that area");
  }

  /* ---------- UI ---------- */
  function setStatus(t) {
    const el = document.getElementById("g3d-status");
    if (el) el.textContent = t || "";
  }

  function injectUI() {
    if (document.getElementById("g3d-panel")) return;
    const css = document.createElement("style");
    css.textContent = `
#g3d-panel{position:absolute;top:84px;right:16px;z-index:20;width:300px;display:none;
  background:var(--panel2,rgba(22,28,40,.85));backdrop-filter:blur(12px);border:1px solid var(--line,rgba(255,255,255,.1));
  border-radius:14px;padding:12px;color:var(--txt,#fff);font-size:12px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
#g3d-panel.show{display:block}
#g3d-panel h4{margin:0 0 8px;font-size:13px;font-weight:600;display:flex;justify-content:space-between;align-items:center}
#g3d-panel .row{display:flex;gap:6px;margin-bottom:8px}
#g3d-panel input[type=text]{flex:1;min-width:0;background:rgba(0,0,0,.35);border:1px solid var(--line,rgba(255,255,255,.12));
  color:inherit;border-radius:8px;padding:7px 9px;font:inherit}
#g3d-panel button{background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.12));color:inherit;
  border-radius:8px;padding:6px 9px;font:inherit;cursor:pointer}
#g3d-panel button:hover{border-color:rgba(255,255,255,.3)}
#g3d-panel button.on{background:var(--aqua,#14b8c4);color:#03121a;border-color:var(--aqua,#14b8c4)}
#g3d-panel .muted{color:var(--mut,rgba(255,255,255,.7))}
#g3d-panel input[type=range]{flex:1}
#g3d-panel select{flex:1;background:rgba(0,0,0,.35);border:1px solid var(--line,rgba(255,255,255,.12));color:inherit;
  border-radius:8px;padding:6px 8px;font:inherit}
#g3d-panel select option{background:#161c28}
#g3d-status{min-height:15px;margin-top:2px}
#g3d-attrib{position:absolute;left:50%;transform:translateX(-50%);bottom:6px;z-index:15;display:none;
  background:rgba(0,0,0,.55);color:#fff;font-size:10px;padding:3px 8px;border-radius:6px;max-width:70vw;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
#g3d-attrib.show{display:block}
#g3d-attrib b{font-weight:700;letter-spacing:.2px;margin-right:6px}`;
    document.head.appendChild(css);

    const p = document.createElement("div");
    p.id = "g3d-panel";
    p.innerHTML = `
      <h4><span>🛰 Real 3D city</span><button id="g3d-close" title="Turn off">✕</button></h4>
      <div class="row" id="g3d-src-row"><select id="g3d-src"></select></div>
      <div class="row"><input id="g3d-q" type="text" placeholder="Search a place or paste lat, lng"><button id="g3d-go">Go</button></div>
      <div class="row"><button id="g3d-pick">📍 Pick on map</button><button id="g3d-align">⇵ Auto height</button></div>
      <div class="row" style="align-items:center"><span class="muted">Height</span>
        <input id="g3d-offset" type="range" min="-150" max="150" step="1" value="0"><span id="g3d-offset-v" style="width:42px;text-align:right">0 m</span></div>
      <div id="g3d-status" class="muted"></div>`;
    document.body.appendChild(p);

    const a = document.createElement("div");
    a.id = "g3d-attrib";
    a.innerHTML = `<b id="g3d-brand"></b><span id="g3d-credits"></span>`;
    document.body.appendChild(a);

    window.addEventListener("resize", placePanel);
    document.getElementById("g3d-close").onclick = () => setEnabled(false);
    document.getElementById("g3d-src").addEventListener("change", e => setSource(e.target.value));
    document.getElementById("g3d-go").onclick = onSearch;
    document.getElementById("g3d-q").addEventListener("keydown", e => { if (e.key === "Enter") onSearch(); });
    document.getElementById("g3d-pick").onclick = () => setPickMode(!pickMode);
    document.getElementById("g3d-align").onclick = () => { autoAlign(true); setStatus("Height reset to geoid (" + offsetM.toFixed(0) + " m)"); };
    document.getElementById("g3d-offset").addEventListener("input", e => {
      manualOffset = true;
      setOffset(parseFloat(e.target.value));
    });
  }

  function fillSources() {
    const sel = document.getElementById("g3d-src");
    const ids = availableSources();
    sel.innerHTML = ids.map(id => `<option value="${id}">${SOURCES[id].label}</option>`).join("");
    if (sourceId) sel.value = sourceId;
    document.getElementById("g3d-src-row").style.display = ids.length > 1 ? "" : "none";
  }

  async function setSource(id) {
    if (!SOURCES[id] || !hasKey(SOURCES[id].needs)) return;
    sourceId = id;
    const sel = document.getElementById("g3d-src");
    if (sel) sel.value = id;
    if (!enabled || !overlay) return;
    setStatus("Connecting to " + SOURCES[id].label + "…");
    try {
      await resolveSource(id);
      if (sourceId !== id) return; // changed again meanwhile
      credits.clear();
      setStatus("Streaming 3D tiles · " + SOURCES[id].label);
      render();
      refreshCredits([]);
    } catch (e) {
      console.error(e);
      resolved = null; render();
      setStatus(e.message);
    }
  }

  /* While Real 3D is on, hide the app's own context city so buildings don't double up. */
  function swapContextLayers(on) {
    hideLayers.forEach(id => {
      if (!map.getLayer || !map.getLayer(id)) return;
      if (on) {
        if (!(id in hiddenVis)) hiddenVis[id] = map.getLayoutProperty(id, "visibility") || "visible";
        map.setLayoutProperty(id, "visibility", "none");
      } else if (id in hiddenVis) {
        map.setLayoutProperty(id, "visibility", hiddenVis[id]);
        delete hiddenVis[id];
      }
    });
  }

  /* Keep the panel just under the app's top bar, which wraps on narrow screens. */
  function placePanel() {
    const top = document.getElementById("top"), p = document.getElementById("g3d-panel");
    if (top && p) p.style.top = Math.max(16, Math.round(top.getBoundingClientRect().bottom + 8)) + "px";
  }

  function syncUI() {
    placePanel();
    document.getElementById("g3d-panel").classList.toggle("show", enabled);
    document.getElementById("g3d-attrib").classList.toggle("show", enabled);
    const t = document.getElementById("t-g3d");
    if (t) t.classList.toggle("on", enabled);
    if (!enabled) setPickMode(false);
    swapContextLayers(enabled);
  }

  async function setEnabled(on) {
    if (!map) return;
    injectUI();
    if (on && !availableSources().length) {
      enabled = false;
      syncUI(); fillSources();
      document.getElementById("g3d-panel").classList.add("show");
      setStatus("No 3D tiles key set. Add CESIUM_ION_TOKEN (free Cesium ion account) or GOOGLE_MAPS_API_KEY to config.js / Vercel env.");
      return;
    }
    if (!sourceId) {
      const pref = new URLSearchParams(location.search).get("tiles");
      sourceId = (pref && SOURCES[pref] && hasKey(SOURCES[pref].needs)) ? pref : availableSources()[0];
    }
    enabled = on;
    fillSources();
    syncUI();
    if (!on) { render(); setStatus(""); return; }

    setStatus("Loading deck.gl…");
    try {
      const [deck] = await Promise.all([loadDeck(), loadGeoid()]);
      if (!ShiftedTile3DLayer) ShiftedTile3DLayer = defineLayerClass(deck);
      if (!overlay) {
        overlay = new deck.MapboxOverlay({
          interleaved: true,
          layers: [],
          onError: (err) => { reportLoadError(err); return true; },
        });
        map.addControl(overlay);
      }
      if (!enabled) return; // switched off while loading
      autoAlign(false);
      await setSource(sourceId); // resolves the tileset and renders
    } catch (e) {
      console.error(e);
      enabled = false; syncUI();
      setStatus(e.message);
    }
  }

  /* Tileset load failures (bad key, API not enabled, quota) surface as
     unhandled rejections from deck.gl — turn them into a readable status. */
  function reportLoadError(err) {
    const msg = String((err && err.message) || err || "");
    console.warn("[Real3D]", msg);
    const viaIon = resolved && resolved.id !== "google";
    if (/\b(403|401)\b/.test(msg)) {
      if (viaIon) resolved.at = 0; // ion session expired → re-resolve next time
      setStatus(viaIon ? "Tile access refused — the Cesium ion session may have expired; pick the source again."
                       : "Google rejected the API key — enable the Map Tiles API for it and check its restrictions.");
    }
    else if (/\b429\b/.test(msg)) setStatus("3D tiles quota exceeded — try again later.");
    else setStatus("Could not load 3D tiles: " + msg);
  }

  /* ---------- Public API ---------- */
  window.AtlasGoogle3D = {
    /* opts.hideLayers: map layer ids to hide while Real 3D is on. */
    attach(m, opts) {
      map = m;
      hideLayers = (opts && opts.hideLayers) || [];
      map.on("click", onMapClick);
      // Geoid height changes slowly with location; re-check after each move.
      map.on("moveend", () => { if (enabled) autoAlign(false); });
      const t = document.getElementById("t-g3d");
      if (t) t.addEventListener("click", () => setEnabled(!enabled));
      if (new URLSearchParams(location.search).has("google3d")) setEnabled(true);
    },
    setEnabled,
    setSource,
    sources: () => availableSources(),
    flyTo,
    autoAlign: () => autoAlign(true),
    setOffset,
    get enabled() { return enabled; },
  };
})();
