/* ATLAS client routing manifest.
   Demo ID + password are looked up here; the matching client's config/data/geo
   files are loaded after a successful login. This keeps the public URL clean:
   anyone can be sent atlas.autopilotoffices.com and will be routed by their
   own credentials. */
window.CLIENT_MANIFEST = {
  /* The Flipkart atlas, rebuilt on the engine: a bundle committed under
     /engine/atlases/ (scripts/examples/flipkart-andheri.js). It replaced the
     older map view of this client (clients/flipkart-andheri/). The password's
     SHA-256 is stored, not the password. */
  "FLIPDEMOACC": { redirect: "/flipkart-andheri", passHash: "a9fc6e2c68a21babef48ecb9720cf24cf78dcc9adbc6ee072a09a8464d309e87" },
  "VFSDEMOACC":  { slug: "vfs-bkc",          pass: "VFS1234" },
  "CPDEMOACC":   { slug: "cp-delhi",         pass: "CP1234" },
  "INVDEMOACC":  { slug: "invesco-andheri",  pass: "INV1234" },
  "FLYDEMOACC":  { slug: "basilic-fly",      pass: "FLY1234" },  // PLACEHOLDER pass — rotate before deploy (real one supplied out of band)
  /* Digitide Noida office study, a separate app at /noida/ with its own gate
     (it replaced the older map view of this client). Only the password's
     SHA-256 is stored, as for Indore and Chennai. */
  "DIGDEMOACC":  { redirect: "/noida/",     passHash: "62ffad2586cdaaca43fe963237ace65edc2da7627fe23c231b94e96b724a824d" },
  /* F1 Skymark, Sector 6, Noida: one property at the centre of a flat map,
     with its 3D twin standing on it and the location around it. A separate
     app at /noida-skymark/ with its own gate; only the password's SHA-256
     is stored. */
  "SKYMARK-AP":  { redirect: "/noida-skymark/", passHash: "903383a41eaa14c85eeed164c6bacdfeaa875954011143300c436ed5ba65fdf9" },
  /* The Digitide GROUP command centre is a separate app at /digitide/ with its
     own gate. It is listed here with a `redirect` rather than a `slug` so that
     signing in at the site root sends you there instead of failing with
     "Invalid Demo ID", which is what happened when the root URL was tried. */
  "DIGITIDE-GRP":{ redirect: "/digitide/",  pass: "K2SY-2K5J" },
  /* Indore office study, a separate app at /indore/ with its own gate. Only
     a SHA-256 of the normalised password is stored, never the password. */
  "INDORE-AP":   { redirect: "/indore/",    passHash: "a4b32dba4f102ad7427f1651b09b05151026178ede1e5503f22f477b0ad2f45d" },
  /* Chennai office study, a separate app at /chennai/ with its own gate,
     built the same way as Indore: only the password's SHA-256 is stored. */
  "CHENNAI-AP":  { redirect: "/chennai/",   passHash: "b617cb70f6c6ffda4062e5e585ca3318cf20aceebe2b837cd4bc1919084eef6b" },
  /* Whitefield atlas for Total Environment, a separate app at /whitefield/
     with its own gate. Only a SHA-256 of the normalised password is stored. */
  "TE-WHITEFIELD": { redirect: "/whitefield/", passHash: "c0e595805d3c33ed023df7677a6f0ed154e4c3691f2a7863156787d9b5b97775" },
  /* Andheri competitors atlas, a separate app at /andheri/ with its own gate.
     Only a SHA-256 of the normalised password is stored. */
  /* Mahindra Logistics, Thane office inventories: a 2D atlas on the engine,
     committed under /engine/atlases/mahindra-thane.js (mahindra-thane/build-data.cjs).
     Only the password's SHA-256 is stored. */
  "AUTOPILOT-THANE": { redirect: "/mahindra-thane", passHash: "64ea5fabc2b8b88e8ba357c5dd775c0dfdc5695a7c3acfbf2fb98d498df5e4bf" },
  "AP-ANDHERI":  { redirect: "/andheri/",   passHash: "99bfbf040ae947f9e5fa02a7378cc19adbb296e57e4ea9e1bd725d52a8031fd5" }
};
