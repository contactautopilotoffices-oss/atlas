/* Local server for the Kapture atlas: the whole repository as static files
   (with byte ranges, so the film seeks) plus the CMS API, which carries the
   shared zone comments.

     CMS_DEV_STORE=/tmp/kapture-comments.json node kapture-films/atlas/tools/serve.js
     then open http://localhost:8138/kapture-films/atlas/

   Without CMS_DEV_STORE (and without Supabase settings) the comments go to
   .cms-dev-store.json at the repository root, as scripts/atlas-dev.js does. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..", "..");
if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.CMS_DEV_STORE) process.env.CMS_DEV_STORE = path.join(ROOT, ".cms-dev-store.json");
const PORT = +process.env.PORT || 8138;
const cms = require(path.join(ROOT, "api", "cms", "index.js"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg" };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.replace(/\/$/, "") === "/api/cms") return cms(req, res);
  if (url.pathname.startsWith("/api/")) { res.statusCode = 404; return res.end(); }
  const rel = decodeURIComponent(url.pathname);
  if (rel.split("/").some(p => p.startsWith("."))) { res.statusCode = 403; return res.end(); }
  let file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) { res.statusCode = 403; return res.end(); }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      if (!url.pathname.endsWith("/")) { res.statusCode = 308; res.setHeader("Location", url.pathname + "/" + url.search); return res.end(); }
      file = path.join(file, "index.html");
      try { st = fs.statSync(file); } catch (e) { err = e; }
    }
    if (err) { res.statusCode = 404; return res.end("Not found"); }
    res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Accept-Ranges", "bytes");
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (m && (m[1] || m[2])) {
      let start = m[1] ? +m[1] : st.size - +m[2], end = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (start < 0) start = 0;
      if (start >= st.size || start > end) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${st.size}`); return res.end(); }
      res.statusCode = 206; res.setHeader("Content-Range", `bytes ${start}-${end}/${st.size}`); res.setHeader("Content-Length", end - start + 1);
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.setHeader("Content-Length", st.size);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, "127.0.0.1", () => console.log(`Kapture atlas at http://localhost:${PORT}/kapture-films/atlas/`));
