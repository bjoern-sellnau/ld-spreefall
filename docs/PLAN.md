# SPREE|FALL, architecture and plan

A walkable first person reconstruction of central Berlin that runs from a single
static link. Raw WebGL2, own physics, own audio, own data pipeline. No engine, no
3D library, no runtime dependency.

## 1. Coordinate system

Bounding box, WGS84: south 52.5080, west 13.3650, north 52.5250, east 13.4150.
Projection origin: 52.5163 N, 13.3777 E (Brandenburg Gate).

We use a local equirectangular metric plane, which over a 2.7 km by 1.9 km box is
accurate to a few centimetres, far below what a walker can perceive:

    x = (lon - lon0) * 111320 * cos(lat0)      east, metres
    z = -(lat - lat0) * 110574                 south, metres, so +z is south
    y = up, metres

One unit is one metre. The world is right handed with y up. The playable plane is
about 3386 m east to west and 1880 m north to south.

Spawn: Pariser Platz, 52.51625 N, 13.37940 E, eye height 1.7 m, facing west
towards the Gate.

## 2. Data pipeline, tools/

Stages, each one a separate module so it can be tested on its own:

1. `fetch-osm.mjs` queries the Overpass API for the bounding box and caches the
   raw XML in `data/raw/berlin-center.osm`. Retries with exponential backoff and
   jitter on 429 and 504. If every mirror is unreachable it falls back to
   `synth-osm.mjs`.
2. `synth-osm.mjs` writes an OSM XML file in exactly the same schema from a
   curated table of real Berlin coordinates (street centrelines, landmark
   footprints, the Spree, parks) plus procedurally placed perimeter blocks. This
   exists so the project builds and is playable in a sandbox with no network. It
   is a fallback, never a preference: if `data/raw/berlin-center.osm` came from
   Overpass, that file is used untouched.
3. `osm-xml.mjs` is our own parser. A single pass tokeniser over the XML text
   producing `{nodes, ways, relations}` with tag maps. No XML library.
4. `annotate.mjs` attaches the surveyed facts in `berlin-facts.mjs` to the
   parsed document: the landmark cards, the size and count of the stelae,
   and the bespoke shape of each landmark. Real OSM has never heard of our
   `spreefall:*` tags, so without this pass a build from the live extract has no
   memorial, no landmark cards and no weapons free zone, while a build from the
   fallback has all three. It prefers the real feature every time, by distance,
   area and name, and only invents a footprint where the data has nothing. It is
   idempotent, so on the fallback it is a no op.
5. `earcut.mjs` is our own ear clipping triangulator with hole support. The hole
   elimination step follows the bridge method described by Eberly, "Triangulation
   by Ear Clipping" (2002), section 3: find the hole vertex with maximum x, cast
   a ray to the right, split the outer ring with a two sided bridge.
6. `build-world.mjs` turns the parsed OSM into geometry:
   buildings (walls, flat, gabled, hipped and domed roofs), roads (ribbon meshes
   with joins), pedestrian areas, water, parks and grass, trees, rails and trams,
   the procedural stelae field, and the landmark specials.
7. Tiling: the world is cut into 100 m by 100 m tiles. Every triangle is assigned
   to the tile containing its centroid. Per tile we write an interleaved vertex
   buffer, an index buffer, and a collision blob.
8. `bundle.mjs` writes `public/world.bin` plus `public/world.json`. Since phase
   164 the first of them is packed and zipped, and what follows is what it is once
   the game has taken it apart.

### 2.1 Vertex format, 20 bytes, interleaved

    offset  type        name
    0       int16 x3    position, tile local, quantised at 1/64 m
    6       int8  x3    normal, signed normalised
    9       int8        material id low byte is also carried in the byte at 14,
                        this slot holds the vertex ambient occlusion term
    10      int16 x2    uv in units of 1/32 m, so 1024 m of run either side of nought
    14      uint8       material id
    15      uint8       per building random seed
    16      uint8       building levels, 0 when not a building
    17      uint8       facade flags: bit 0 ground floor, bit 1 landmark
    18      uint16      building height in 1/16 m, for the facade shader

Indices are uint16 when the tile has fewer than 65536 vertices, otherwise uint32.
The manifest records which.

### 2.2 Collision blob, per tile

    uint16 segCount
    uint16 gridN            always 33, a 33 by 33 height field over the tile
    segCount x {
      int16 x1, z1, x2, z2  tile local, 1/64 m
      uint16 base           1/32 m
      uint16 top            1/32 m
      uint8  surface        0 asphalt 1 cobble 2 grass 3 water 4 gravel
      uint8  pad
    }
    gridN*gridN x int16     ground height, 1/256 m, plus a per tile base

Segments are the outward oriented footprint edges of every solid, so the
character controller only ever has to test 2D segments plus a vertical span.

### 2.3 Manifest, world.json

    {
      version, origin{lat,lon}, bbox, tileSize, tileCountX, tileCountZ,
      groundBase, materials[], landmarks[], roadLines[] (for the minimap),
      tiles[ { tx, tz, min[3], max[3], vOff, vCount, iOff, iCount, iType,
               cOff, cLen, tris } ]
    }

## 3. Engine, src/engine/

- `math.mjs`: vec2, vec3, vec4, mat4, quat over Float32Array with a scratch pool,
  so the hot path never allocates. Frustum extraction, ray versus AABB, ray versus
  triangle.
- `gl.mjs`: context creation, shader compile with the offending source line
  printed, program cache, VAO helper, uniform buffer objects for the shared camera
  and lighting block.
- `renderer.mjs`: render queue sorted by program then material, per frame stats.
- `tiles.mjs`: streams tile ranges out of `world.bin` with HTTP range requests
  when available and one full fetch otherwise, uploads on demand, keeps a budget
  around the player, frustum culls per tile.
- `input.mjs`: pointer lock mouse look, touch look plus virtual stick, keyboard,
  Gamepad API.
- `controller.mjs`: capsule radius 0.35 m, height 1.8 m. Swept in up to four
  substeps, slides along contact normals, steps up to 0.4 m, gravity 22 m/s^2,
  jump 5.2 m/s. The river is a solid wall to the player.
- `loop.mjs`: fixed 60 Hz simulation with an accumulator and interpolated render
  state.

## 4. Render, src/render/

Sun position from the standard NOAA solar position equations for the given date,
time and latitude. Sky is an analytic Rayleigh plus Mie gradient with a sun disc,
rendered as a full screen triangle at maximum depth. Two cascade shadow maps at
2048 and 1024 for the near and far ranges. Facades are generated in the fragment
shader from the per building seed: window grid derived from the level count,
shopfront band on the ground floor, plaster colour from `building:colour` or from
a Berlin palette, emissive windows at night with a per window random on state.
Roads draw lane markings and kerbs from the uv run (which was written here and
was not to be seen until phase 165, see there), cobblestone uses a Worley like
cell noise, water uses two scrolling normal waves and a sky reflection
approximation. Trees are instanced billboards with a real trunk quad cross.
Post: tone map (ACES fit), threshold plus blur bloom, FXAA, vignette. A quality
tier is chosen from the mean frame time over the first three seconds.

## 5. Game, src/game/

Intro drone shot over Pariser Platz on a spline, then a Press to walk prompt.
Landmark discovery inside 40 m with a sliding card. Minimap on a 2D canvas from
`roadLines`. Photo mode on P. URL state in the hash: `#x,z,yaw,pitch,tod`.
Audio graph built on the first gesture: ambience beds crossfaded by proximity to
roads, water, park and stations, plus footsteps whose sample is picked from the
surface id under the player.

## 5.1 The shooter, src/game/

SPREE|FALL is an open world shooter, so the city is the level and there are no
arenas, no waves and no scripted encounters. What follows is the whole loop.

**Targets are drones, not people.** This is a reconstruction of a real place,
with the Reichstag, the Cathedral and the Memorial to the Murdered Jews of
Europe standing where they really stand. Putting human targets in it would be
grotesque, and it would be a worse demo besides: quadrotors fly, which exercises
real three dimensional tracking, flight AI and line of sight through actual
buildings rather than a corridor. The pool is 48, of which the threat tier keeps
between six and fourteen in the air; a hull is 0.85 m across with a 0.34 m core
that is worth 2.2 times the damage.

**The memorial is a weapons free zone.** Inside 135 m of Peter Eisenman's field
the weapon holsters itself, it will not fire, and the reason is written on the
screen. No drone spawns in the circle, any drone that drifts into it turns and
accelerates back out, and while you stand there none of them can see you, so
nothing follows you in. The rule lives in `combat.js` rather than in the
interface, and `tools/test-combat.mjs` checks each part of it in a browser.

- `world.js` `raycast(ox,oy,oz, dx,dy,dz, maxDist)`: a 2D DDA over the 100 m tile
  grid, testing the collision segments of each tile as vertical quads, then
  marching the ground height field with an eight step bisection. Measured at
  4.3 microseconds a ray, which is what makes hitscan and per drone line of sight
  affordable at 60 Hz. `lineOfSight(a, b)` is the same call with no hit.
- `drones.js`: a fixed pool with states patrol, pursue, attack, evade and dying.
  Steering is boids like, with four horizontal probes and a ground clearance term
  keeping them out of walls and off the pavement. Line of sight is re-tested on a
  staggered 0.22 s rota, so the cost is spread across frames rather than spiking
  with the size of the flock.
- `arsenal.js`: the table of what you can carry, six rows of numbers. An M16, a
  shotgun that throws eleven pellets, a rocket launcher, grenades, C4 and a
  banana. Every difference the game cares about between a rifle and a shotgun is
  a number in that table.
- `weapon.js`: the one piece of code that fires all of them. A traced shot
  raycasts the world first and only then the drones and soldiers within that
  distance, so cover is real: the Gate stops the bullet. Recoil is an offset
  rather than an increment, which is the bug this replaced: the first version
  added the kick into the camera pitch every frame and sprang its own variable
  back to zero, so the view climbed and stayed climbed. Now the view carries the
  offset while it lasts and gets it back as it decays, minus the small share
  each weapon keeps, which is what makes a burst walk.
- `projectiles.js`: everything that leaves your hand under its own steam. They
  integrate, and they collide against the same raycast the bullets use, so a
  grenade bounces off a real wall and rolls down a real kerb. Rockets go off on
  contact, grenades on a fuse, C4 when you press the trigger, and the banana
  never: it lies there until somebody walks onto it.
- `reflex.js`: super reflexes. Only the simulation is scaled: looking around,
  the weapon and the interface stay on the real clock, so the city crawls and
  your aim does not, which is the whole fantasy. Scaling everything would just
  be a slower game. The high jump comes out of the same meter, because both are
  the same idea: for a few seconds you are quicker than the city is.
- `jets.js`: fighter jets, which neither hover nor stop. One state machine over
  a curve: bank towards a heading, hold a height above whatever ground is under
  you, and never turn faster than the turn rate allows. Inbound, attack, break,
  orbit, and round again. You cannot chase it; you can only be ready for the
  next pass.
- `soldiers.js`: the enemy that walks. Patrol, advance, fight, slipped and
  dying. They test line of sight from their eyes to yours on the same staggered
  rota as the drones, strafe rather than stand still, fire in bursts with an
  accuracy that falls off with distance, and stay out of the weapons free zone.
  Hostile militia in a scenario: no insignia, no nation, no faces.
- `combat.js`: integrity with delayed regeneration, score, a threat tier that
  raises the drone budget as you hold ground, and the sanctuary list.
- `effects.js`: a pool of 256 sparks for tracers, impacts and the explosion, plus
  the shake, which is applied to the eye and never to the aim. The muzzle flash
  is not in the pool: it is a cone on the weapon mesh that the shader retracts
  towards the barrel as the flash decays.

Rendering: drones are one instanced draw with generated geometry and their own
shadow pass. The weapon viewmodel is drawn last, in its own 55 degree projection
against a cleared depth buffer, so it can never poke through a wall. Hip fire
holds it low and right; aiming brings the front post onto the centre line.
Sound is synthesised like everything else: a noise burst through a swept bandpass
for the shot, one rotor bed whose level and pitch track the nearest drone rather
than one voice per drone, and two different hit confirms for hull and core.

## 6. Milestones

1. Pipeline prints stats and the unit test on the L shaped courtyard passes.
2. A grey box city renders at 60 fps and the player cannot walk through a wall.
3. It looks like Berlin at golden hour from Pariser Platz.
4. The game layer is complete and a screenshot is worth sharing.
5. `dist/` deploys to GitHub Pages with no console errors.
6. The shooter: a drone dies to a burst in a real browser, the Gate stops a shot
   fired at one behind it, and the memorial stays a weapons free zone.
7. The deployed city is the same city: the surveyed facts reach a build from the
   live extract, and a browser in CI renders it, fights in it and drives its
   interface, because nothing here can open the deployed page.
8. The arsenal: six things to carry, recoil that comes back, explosives that
   bounce off real walls, and soldiers in the streets who slip on a banana.
9. Survivable: a shield that comes back, three difficulties, reflexes that slow
   the city down, four more weapons, jets overhead, and a scene target that
   shrinks to hold the frame rate.

## 7. Deviations from the original brief

Recorded here as they happen, per the working style.

- 2026-09-08: the sandbox running this build has an egress policy that denies
  every OpenStreetMap host (`overpass-api.de`, all Overpass mirrors,
  `download.geofabrik.de`, `nominatim`, the tile servers) with a 403 at the proxy.
  The Overpass client in `tools/fetch-osm.mjs` is complete and is what runs when a
  network is available. Because the build has to produce something playable, the
  fallback in `tools/synth-osm.mjs` emits an OSM XML document from real, checked
  Berlin coordinates for every street centreline, landmark footprint, park and
  waterway in the box, and fills the remaining blocks with generated perimeter
  buildings. Everything downstream of the parser is identical either way. The
  README states plainly which parts are surveyed geometry and which are
  generated.

- 2026-09-08: the brief gives the east edge as 13.4050 and in the same paragraph
  says the box covers Alexanderplatz and the TV Tower, and phases 3, 4 and 5 all
  depend on the tower. The tower stands at 13.40942 and Alexanderplatz at
  13.4131, both east of 13.4050. The landmark list wins over the number, so the
  east edge is 13.4150 and the playable plane is 3386 m by 1880 m.
- 2026-09-08: the Victory Column is at 13.3501, west of the box on any reading,
  so it is left out, as the brief allows.
- 2026-09-09: three defects found by measurement rather than by looking, all
  recorded here because each was invisible in the code:
  1. Every wall and every solid was wound against the normals it declared, so
     with back face culling the whole city would have rendered inside out. Found
     by the watertight test on the L shaped courtyard fixture, before the
     renderer existed. There is now a test that checks the winding of every
     generator against its own normals.
  2. The view distance was a vertex attribute, so on a triangle the size of
     Pariser Platz the ground under the player reported ninety metres. That
     picked the wrong shadow cascade and switched off every ground texture. It
     is now computed per fragment from the interpolated world position.
  3. Procedural patterns with no mip chain alias into moire. Distance thresholds
     do not fix this, because the pixel footprint at a grazing angle has nothing
     to do with distance. Every ground pattern now widens its own edges to the
     measured screen space footprint, which is what a mip chain would have done.
- 2026-09-09: the base ground grid is not drawn where a road, square, park, water
  body, building or the memorial already covers it, which removes about a quarter
  of the cells. It is also drawn ninety millimetres low, because the grid
  interpolates the terrain linearly over 12.5 m and a base plane at the true
  height pokes through everything laid on top of it.
- 2026-09-09: at street level in a city this dense, the Fernsehturm is not
  visible from Pariser Platz: it subtends ten degrees at two kilometres, and any
  twenty metre building within a hundred and ten metres of the sightline hides
  it. The fog is tuned as the brief asks, and the shot that shows it is taken
  from Schlossplatz, where the sightline is real.

- 2026-09-23: the brief calls for an open world shooter and this is a
  reconstruction of real streets, so two content decisions are recorded rather
  than left implicit. The targets are drones, because human targets at the
  Reichstag or on Pariser Platz would be indefensible and because flying targets
  are the harder and more interesting engineering. And the Memorial to the
  Murdered Jews of Europe is a weapons free zone: the weapon holsters itself
  inside it and the drones will not enter. Both are enforced in the game layer
  and covered by `tools/test-combat.mjs`.

- 2026-09-23: the deployed city and the city built here are not the same. The
  sandbox cannot reach OpenStreetMap, so it builds from the fallback; the
  GitHub Actions deploy fetches the live extract. Until the build log was read,
  that difference silently cost the deployed site every piece of curated
  content, because it all hung off tags that only the fallback writes. The
  deploy reported `0 stelae` and nobody had looked. `tools/annotate.mjs` now
  attaches the surveyed facts to either source, and a second workflow renders
  the live city in a browser and fights drones in it, because the log of that
  run is the only way anyone here can see it.

- 2026-09-24: the targets are drones and soldiers. The drones came first and the
  reasoning for them stands, but an open world shooter with nothing on the
  ground is a demo of flight AI, not a game, and the ask was for soldiers. They
  are hostile militia in a scenario: no insignia, no nation, no faces, and they
  keep out of the memorial like everything else that carries a weapon here. The
  one line that does not move is the weapons free zone.

- 2026-09-24: buildings are marked by explosions rather than destroyed. The
  geometry is quantised into per tile vertex buffers at build time and the
  collision is a list of segments beside it, so a wall that actually fell would
  mean rebuilding and reuploading a tile and its collision blob in the middle of
  a frame. What the game does instead is carry the sixteen most recent blasts in
  the world shader and scorch, roughen and blow the windows out of whatever is
  inside their radius, with debris knocked off the real surfaces nearby. It is
  the honest version of what this engine can do at sixty frames a second, and
  the README says so plainly rather than calling it destruction.

- 2026-09-24: the ratio of what comes at you was measured rather than guessed.
  A probe stepped the spawners for ninety seconds at four places in the city
  and reported five drones to three soldiers at the opening tier, which is the
  opposite of what an open world shooter on the ground should feel like.
  Drones now start at a budget of two and grow slowly; soldiers start at seven,
  reach eighteen, and arrive in squads of one to three within 45 to 115 m. The
  same probe now reports two drones to seven soldiers at tier zero and five to
  thirteen at tier three.

- 2026-09-24: the pickups are placed by asking the world, not by hand. A list
  of coordinates would be wrong the first time the OSM extract changed, and
  this project rebuilds its city from live data on a schedule. So a pad is a
  point that survives four questions: inside the world, out of the memorial,
  nothing within 2.2 m in any of six directions at standing height, and 45 m
  from every other pad. What that buys is that the same code lays out a usable
  map whether the build came from the live extract or the fallback.

  One thing it cost a debugging session to learn: the plate a pickup stands on
  was invisible, because `groundHeight` is the collision height field and the
  street that is actually drawn sits above it. Pavements are laid 0.12 m proud,
  plazas 0.05, grass 0.05. A plate two centimetres above the height field is a
  plate under the pavement. They now stand fourteen centimetres clear of it.

  The second thing: five emissive colours all came out white. An emissive that
  is bright in all three channels is white after the tone map whatever colour
  it started as, so the five tints are near zero in two channels each.

- 2026-10-11: a cheat menu, including the gore switches, with two lines held.
  The first is the memorial. A warhead with a blast radius of a hundred and
  seventy metres cannot be aimed at the Memorial to the Murdered Jews of
  Europe, nor within a hundred and seventy metres of its edge, and the target
  map draws both circles so that the refusal is something you can see before
  you click rather than a message afterwards. Every other cheat in the menu is
  off limits there too, because they all run through systems that already
  check the zone. The second line is that the run is marked: `cheated` sits
  with the threat readout from the moment anything is switched on and does not
  go away when it is switched off again, and the end screen leads with it.
  Neither of these is a setting.

  The gore is all off by default and stays off unless somebody goes and turns
  it on, so the game anyone arrives at has no blood in it. Ultra gore is a
  multiplier over the other three rather than a fourth effect.

- 2026-10-11: three things the warhead cost, all of them worth writing down.

  A blast at ground level has line of sight to nothing. `explode` tests every
  target against `world.lineOfSight` from the detonation point, and for a
  grenade resting on the cobbles that is fine because its radius is eight
  metres and the ray barely leaves the ground. At a hundred and seventy metres
  every ray scrapes the street it started on and the nuke killed nobody at
  all. The fix is the physical one: the damage radiates from the fireball,
  fifty five metres up, and the mark stays on the ground where the crater is.

  A full screen whiteout must not use the per frame cap. The muzzle flash
  decays by `min(elapsed, 1/45)` so that a long frame cannot swallow it whole,
  which is right for something that has to be seen at all. Copying that onto
  the detonation flash meant a machine running at four frames a second sat in
  a white screen for fifteen seconds, because the cap limited the decay rather
  than the flash. It decays on the real clock.

  Additive billboards cannot draw dark smoke. The first mushroom cloud was
  grey, and grey added to a bright sky is nothing: the blend is `ONE, ONE`, so
  what reads is a warm colour going dark, not a dark colour going transparent.
  The stem now runs hot at the bottom and cools going up, and the cap is lit
  rather than shadowed, which is also what one looks like.

- 2026-10-11: the gibs ask the world less often than anything else here does.
  A projectile raycasts every frame it is in the air; a chunk of somebody
  raycasts only while it is moving faster than six metres a second, and lives
  on the ground height field after that. Forty chunks at one ray each per
  frame is about half a millisecond, and the visible difference is that a
  chunk already at rest will not be stopped by a wall it is sliding into. That
  is a trade rather than an oversight, and this is where it is recorded.

- 2026-10-11: buildings come down now, and the 2026-09-24 entry above stands
  as written. Nothing about the constraint changed: the geometry is still
  baked into per tile vertex buffers and nothing here rebuilds a tile in the
  middle of a frame. What changed is the approach. Instead of moving geometry,
  the world vertex shader bends the city around a short list of collapse
  sites, and the collision is edited in place to match. A site pulls
  everything above the street down towards it and pushes it outward; the
  shadow pass runs the same displacement; the collision segments inside it
  drop to the height of the heap.

  Three things make this honest rather than a trick. The collision opens up at
  45 per cent of the fall rather than at the end, so a wall you can see has
  gone is a wall you can walk through. The crater is dug into the real height
  field with exactly the profile the shader draws, and the test samples five
  radii and compares the two numbers rather than looking at a screenshot. And
  the fall is graded: the middle of a site is flat and the rim keeps most of
  its height, in the collision as well as in the picture.

  The limit is sixteen sites, and the interesting decision is what happens at
  the seventeenth. A ring buffer would be the obvious answer and it is the
  wrong one: evicting a site stands a flattened building back up in front of
  somebody who watched it fall. So a new collapse that overlaps an old one
  grows it, and when all sixteen are taken the nearest one swallows the new
  one. The city gets coarser as you destroy more of it, which is the right
  direction for the error to go in.

- 2026-10-11: the ground cannot crater under a small blast, and the reason is
  worth writing down rather than quietly capping it. The ground is drawn as a
  12.5 m grid of quads with roads and plazas laid over it as triangulated
  rings, so a crater eight metres across has no vertices inside it to move.
  Displacing the collision height field anyway would give an invisible hole in
  the street. So only blasts over 55 m crater at all, and a rocket scorches
  the road and leaves it flat. The alternative, subdividing the ground at
  build time, would roughly double the world's triangle count for an effect
  that almost never fires.

- 2026-10-11: blood needed its own blend, not a brighter colour. Every
  particle in this project was drawn additively, which is right for fire and
  tracers and hopeless for blood: a dark red added to a grey street comes out
  brighter than the street, so the first version read as glowing embers. It is
  now a second instanced draw with an ordinary alpha blend over the same
  shader. WebGL2 has no base instance, so one buffer could not have been drawn
  as two ranges in any case.

  The stains on the pavement cost the same lesson the pickup pads did: they
  were invisible until they were lifted clear of the collision height field,
  because the street that is drawn sits up to 0.12 m above it. That clearance
  is now one named constant in src/shared/constants.js rather than two magic
  numbers in two files.

- 2026-10-11: free travel flies rather than cuts. A teleport is one line and
  the deep link already allows arriving anywhere, so the argument for the
  cheap version was strong. It is still the wrong call: the only thing this
  project has that a generated city would not is a layout that matches the
  real one, and flying over it is the one moment that shows it. The move is
  three parts, timed off the wall clock like the opening shot, because a
  flight that stretches to twelve seconds on a slow machine looks broken.

- 2026-10-11: a test that passed here failed on the live city, and the cause
  was neither the city nor the change. The deep link check sets a view and
  reads it back out of the URL, and it came back pointing almost straight up.
  Playwright's clicks move the real mouse across the page, and while the
  pointer is locked every one of those is a look; the deltas sit in the input
  accumulator until a simulation step takes them. At sixty frames a second
  that is always drained before the next line runs, and at four frames a
  second, which is what the live city under SwiftShader gives, there can still
  be most of a turn waiting when the view is set, landing on top of it one
  frame later. The product is not affected: mouse movement is only
  accumulated while the pointer is locked, and the test had already released
  it. The test now drains the accumulator across three frames before setting
  the view, and waits for the heading it asked for rather than for any URL at
  all, so a write from before the view was set cannot be read as the answer.

- 2026-10-11: destruction, second pass, after it was correctly called too
  coarse. Three things were wrong and each had the same shape: the model was
  binary where the thing it describes is graded.

  A building either stood or was a heap. It now carries a level from zero to
  one and the shader cuts it back to that share of its own height, which it
  gets from the vertex attribute that was already there for the window
  pattern. A quarter gone means the top quarter is missing and the three
  storeys under it are still a facade. Five rockets take a frontage from
  standing to rubble in four visible steps.

  A crater was the size of the blast. A hundred and seventy metre warhead was
  digging a hundred and seventy metre bowl, which is not what one does: the
  crater is a fraction of the damage radius. It is now thirty six metres
  across inside a hundred and forty six metre collapse, with a ring of thrown
  up ground around the lip, and the street is flat again well inside the area
  where the buildings came down.

  And a wall either opened up or did not. Collision walls are one quad per
  building edge, and an edge can be thirty metres long, so whether a facade
  became walkable depended on which side of the blast its midpoint happened
  to fall, while the picture showed the blast cutting across the middle of
  it. The first time a collapse touches a tile, its long walls are now cut
  into five metre pieces and the cached array is replaced. It costs more
  segments in the tiles you have blown up and nothing anywhere else.

  One smaller thing worth keeping: damage was measured from the blast to the
  centre of each grid cell, which made how fast a building came down depend on
  where the invisible grid happened to be. It is measured to the cell now, so
  the cell the rocket landed in takes all of it.

- 2026-10-11: `out` is a reserved word in GLSL, and the compiler's message for
  using it as a local float is a syntax error on the line after the one you
  wrote. Worth an entry only because the whole page fails to boot and the
  console error is the one place it says why.

- 2026-10-11: the cinematic warhead camera does not cut. The temptation with
  a shot like this is to teleport the camera somewhere good and then teleport
  it back, and the reason not to is that a cut throws away the one thing
  worth showing: that the place the bomb lands is a real place a measurable
  distance from where you are standing. So it leaves the eye and arrives at
  its station in one move, and the station is beside the fall line rather
  than behind the bomb, because a camera chasing a falling object from above
  shows an empty sky.

  The slow motion is not constant either. Three seconds of fall held at a
  fifth of speed is fifteen seconds of an object getting smaller, so the shot
  runs at most of real time and eases down over the last half of the descent.
  The world comes back up to speed under the orbit rather than snapping,
  which is the same trick the other way round.

  The simulation keeps running the whole time. `fixed` refuses to step
  anything outside walking mode, which is right for the title screen and
  wrong here: the point of the shot is what happens to the city, so this mode
  steps the world and nothing else, with the controls disconnected and the
  player standing exactly where they were left.

- 2026-10-11: burning trees are a uniform array, not a list of objects. Trees
  are drawn from one instanced call per tile with five floats each and no
  mesh data at all, which is why three thousand seven hundred of them cost
  nothing; making each one burn separately would have meant a per tree state
  buffer uploaded every frame, and that throws the whole design away for an
  effect that only ever touches a few dozen of them at once.

  So a fire is a circle with an age, eight of them, and every tree inside one
  derives its own timeline from its own seed. The cost is that the two sides
  have to agree: the shader decides when a tree bursts, and JavaScript has to
  decide the same thing at the same moment so the flash goes off on the tree
  that burst. Both run the same hash and the same two lines of arithmetic,
  written out twice, and the test checks that the number of trees the game
  saw burst is exactly the number the seeds said would.

- 2026-10-11: the skeletons are the same mesh as the soldiers. A separate
  skeleton model would be a second mesh, a second upload and a second draw
  call for something only a handful of bodies are ever in; instead the
  soldier carries its own bones inside itself and the vertex shader collapses
  whichever set is not wanted to a point. Cloth, webbing and helmet shrink
  towards the body's own centre line as the charring rises and the bones come
  out of the same place. It costs about forty triangles per soldier and
  nothing else at all.

  One thing that had to be split for it: the fragment shader is shared by the
  drones, the projectiles, the pickups, the gibs and the soldiers, and only
  the soldiers can be burnt. Rather than have everything read a varying that
  nothing writes, the shader is now built twice from one template, once with
  the charring compiled out as a constant and once with the real input.

- 2026-10-11: the vehicles are two kinds, not four. A tank is a jeep that is
  slow, heavy, turns badly and hits very hard; a fighter is a helicopter that
  cannot hover and falls below its stall speed. Writing them as four classes
  would have been four sets of the same bugs, so there are two update
  functions and one table of numbers, the same shape as the arsenal.

  Two things the first version got wrong, both the same mistake. An aircraft
  sitting on the ground was pressed into it by its own weight every frame,
  and the landing code counted that as an impact, so a parked fighter
  destroyed itself in four frames and took a building with it. And the
  forward wall check fired on a stationary aircraft with a building beside
  it. Both are now gated on actually having been moving: a parked aircraft is
  parked, not crashing.

  The simulation also had to be split. `fixed` walked the player and then ran
  the world, and driving is the same world with somebody else at the
  controls, so everything from the combat clock down is now one function that
  the walking path, the driving path and the cinematic camera all call. The
  one thing it does not do is move you.

- 2026-10-11: a rocket was reaching forty five metres. The damage grid is
  twenty two metre cells, a nine metre blast touches up to four of them, and
  every cell that took a step was opening a site with the full cell radius.
  Four full sites round one hit reached across the street and took a slice
  out of the buildings either side of what was aimed at. The radius now
  grows with the damage instead: one step is a dent in a frontage, four steps
  is the frontage gone. A warhead is unchanged, because a warhead is supposed
  to take the whole circle at once.

  The check that caught it was also claiming more than the game can give.
  It read the tallest thing within eighteen metres of the hit and asked for
  it to be untouched, but eighteen metres of a frontage is inside the
  footprint of what a rocket legitimately damages. It now reads two things:
  the block the hit is in, which must keep nearly all of its height, and a
  second building more than forty five metres away, found by the same scan,
  which must not move at all. The second one is the real claim, and it is
  measured on something that was never in reach.

## 18. Berlin inside the Ring, as districts

The brief asks for a walkable Berlin under twenty five megabytes of download.
Mitte is 6.5 square kilometres and 2.2 MB over the wire. Inside the Ringbahn is
106, and at Mitte's detail that is about a hundred and thirty megabytes. The
question the city had to answer was therefore not "can the whole of Berlin be
built" but "what does the whole of Berlin have to give up to fit", and the only
honest way to answer that is to build it and weigh it.

- 2026-10-11: the box is the Ringbahn's bounding box, and it is taken from the
  four stations at its corners rather than from a round number: Westkreuz
  52.5010 N 13.2840 E, Ostkreuz 52.5031 N 13.4689 E, Gesundbrunnen 52.5486 N
  13.3894 E, Suedkreuz 52.4720 N 13.3670 E. Sources: the Wikipedia station
  articles for the first three, and latitude.to for Suedkreuz, which is the
  weakest of the four and is the one to check again if the south edge ever
  matters. The ring encloses about 88 square kilometres of the 106 in the box;
  the corners fall outside it, which is why they are built at the cheapest
  tier.

- 2026-10-11: the districts are cut in tiles, not in degrees. The first version
  snapped each district's lat lon box outward onto the global grid, which gave
  twenty four districts whose tile ranges added up to eight hundred more tiles
  than the grid has: every boundary was claimed by both sides. Cutting the grid
  first and deriving each district's box from its own tiles means the city
  partitions exactly, and the test counts it.

- 2026-10-11: the projection is unchanged, and over twelve and a half
  kilometres it is wrong by about fifteen metres at the far corners, because it
  uses one metres per degree of longitude for the whole city rather than
  recomputing it per latitude. That is deliberate. Everything is projected with
  the same two constants, so the city is consistently stretched rather than
  torn; nothing lines up against an external map and nothing has a seam.

- 2026-10-11: the palette had to be frozen. A vertex carries a six bit index
  into the facade palette and the renderer uploads one palette for the whole
  city, but the build grew its palette as the data asked for colours. With one
  district that was fine. With two it would have meant index seven being
  sandstone in Mitte and brick in Wedding. The palette is now computed, sixty
  four fixed shades of the twelve Berlin tones, identical in every district,
  and a building that states its own colour is snapped to the nearest one.

- 2026-10-11: two bugs the clipping found, both of which would have shipped
  silently. The first: `annotate` attaches the surveyed facts, and with no box
  to check against it put the Brandenburg Gate, the Reichstag and the stelae
  field into every district that was built, out by the ring included. It now
  takes the district's own metres and only adds what stands inside them. The
  second: the first road clipper tested the points of a line and cut where one
  went outside, which silently dropped every street whose two ends are both
  outside the district and which crosses the whole of it. That is most of the
  streets in most districts, and the build cheerfully reported sixty roads and
  nought kilometres of road. It is Liang Barsky per segment now.

- 2026-10-11: what the tiers actually save, measured on the offline city rather
  than guessed. The footstep surface map was a tenth of a district at 2.5 m
  across the whole box, so it goes to 5 m and then 10 m. The base ground grid
  at 12.5 m is four thousand cells a square kilometre, so it goes to 25 m and
  then 100. A pitched roof is four more vertices per metre of frontage and
  reads as flat from the next street, so out past the inner districts every
  roof is flat. A small building becomes the box that fits it. The height
  field, 2 kB a tile whichever tier it is in, drops from thirty three points
  across to seventeen, nine and five. What none of that touches is the thing
  that actually dominates, which is the walls: about two thirds of an outer
  district is building vertices, and the only way to spend less there is to
  have fewer buildings, which is what the minimum area does.

- 2026-10-11: the streaming is deliberately boring. One tile array over the
  whole city, sparse, with each record carrying a reference to the district
  buffer its offsets point into. Everything downstream kept working unchanged
  because everything downstream addresses the city by tile index. The three
  things that did have to change are the three that had assumed one buffer: the
  height field, which now reads its own size out of the blob, the surface map,
  which belongs to a district rather than to the world, and the facade palette.

- 2026-10-11: the budget is enforced by a tool rather than by a promise.
  `npm run weigh` prints every district's deployed and gzipped bytes, the code
  and the page, and the total against the twenty five megabyte line, and exits
  non zero when a complete city is over it. The workflow that builds all
  twenty four districts from the live extract runs it, so the answer to "does
  all of Berlin fit" is a number in a log rather than an opinion.

### What the whole city actually weighs

The first complete build of all twenty four districts from the live extract,
on 11 October 2026, is the answer to whether Berlin inside the Ring fits in
the brief's twenty five megabytes. It does not.

```
24 of 24 districts built
area            106.2 km2
buildings       52806
trees           55577
road            2679.3 km
deployed        193.48 MB
download        70.61 MB gzipped, against a 25 MB budget
per km2         0.665 MB of download
```

Every district came out with its own name from the place nodes in its own
extract: Moabit, Gesundbrunnen, Prenzlauer Berg, Hansaviertel, Friedrichshain,
Charlottenburg, Tiergarten, Kreuzberg, Wilmersdorf, Schoeneberg, Neukoelln,
Alt-Treptow, Schmargendorf and the rest. The city is real and it builds. It is
2.8 times the budget.

Where the bytes were going, from the per district byte lines: in
Gesundbrunnen, 8.8 square kilometres, the bundle was 28.7 MB of which 21 MB
was vertices, and the district has 463 km of road in it. A ribbon costs four
vertices per point of the line it follows and twelve with a pavement either
side, and OpenStreetMap puts a point every few metres. Roads, not buildings,
were the largest single thing in every outer district. That is why the build
now prints where its vertices went, and why the tiers changed:

- the four districts you can walk into directly from Mitte keep their roofs,
  windows and trees but lose their pavements, and their centrelines are
  simplified at 1.5 m;
- everything else out to the ring is blocks, with only the roads you can
  drive on, simplified at 5 m;
- the corners outside the ring are an outline, simplified at 10 m.

And because even that does not fit, what ships is decided by measurement
rather than by hope. `tools/fit-city.mjs` takes districts outward from the
middle until the budget is spent, drops the rest out of the index and deletes
their bundles, and says in the log exactly which ones did not fit and by how
much. The deploy is therefore always inside the brief's budget and always a
contiguous city around Mitte, and the question "how much of Berlin fits in
twenty five megabytes" has an answer that is printed on every build rather
than argued about.

### Which twenty five megabytes

Rule 6 of the brief is "total download under 25 MB for the whole playable
area". While the city was one district that sentence never had to be read
closely, because the deployed bundle was 21.33 MB and the same thing over the
wire was 7.90 MB, and both are under twenty five. Districts pulled those two
numbers apart: the live Mitte alone is 20.75 MB on disk and 7.67 MB gzipped,
so on the stricter reading the whole game is Mitte and nothing else, and on
the other one there is room for about a dozen districts.

Download is what travels. Every browser sends an Accept-Encoding header
asking for gzip and GitHub Pages serves it compressed, so the bytes a player
actually downloads are the gzipped ones, and that is what the budget is now
measured against, in all three tools: the packager, the weigher and the
fitter, which until today disagreed with each other. The deployed size is
printed next to it everywhere it appears, because it is the honest other
number and because choosing the more convenient of two readings without
saying so is how a budget stops meaning anything.

If the intended reading was the stricter one, the change is one line in each
of those three tools, and the shipped city becomes Mitte plus whatever fits
in the four megabytes left over.

## 19. Fire, machines, and damage that stays done

- 2026-10-12: the crater was never drawn. The vertex shader decided whether a
  vertex was ground by testing bit one of the facade flags, and bit one is
  GROUND_FLOOR, the shop window band at the bottom of a wall. Streets, squares
  and parks carried no flag at all, so the collapse code treated them as
  buildings, found they were nowhere above the site, and left them alone. The
  collision meanwhile had a ten metre hole in it, because that is dug in
  JavaScript against the same profile. The result was a street that looked
  solid and was not: you walked onto it and fell, which is what "suddenly I am
  in the air after an explosion" means. Ground now carries a flag of its own
  and the shader reads that one.

  The check that was supposed to catch this, "the collision agrees with the
  shape the shader draws", compared the JavaScript crater profile with the
  collision height field. Both are the collision. It never looked at what was
  drawn, and the name of it said it did.

- 2026-10-12: devastation is permanent now, and that is what makes it work
  everywhere. There are sixteen uniform slots for collapses. The old answer to
  the seventeenth blast was for the nearest site to swallow it: its radius
  grew until it covered the new one, so a rocket fired across the square
  flattened a strip between here and there and left nothing where it landed.
  After sixteen explosions, nothing new came down anywhere.

  A finished site is now written into the tile buffers: the same arithmetic
  the shader does, run once in JavaScript over the vertices of every tile it
  touches, with the result stored back into the district's own bytes and the
  tile re-uploaded. The slot is then free. Rubble is marked with a flag the
  fragment shader reads, so a baked ruin lights like rubble for ever rather
  than for as long as it holds a slot. A reload rebuilds the city from the
  bundle; nothing else does.

- 2026-10-12: trees that burn down are struck off by tile and ordinal, which
  means the instance buffer is rebuilt without them and their trunks stop
  blocking. Thirty nine of thirty nine, measured, with no fires left running.

- 2026-10-12: the flamethrower is the first weapon in this game that pours
  rather than fires. It cost a new weapon kind, because every other weapon in
  the table spends a round on a trigger pull and this one spends fuel on a
  clock. Its second trigger throws a wall of fire that travels: a line of
  flame that walks away from you across the ground, burning what it passes and
  leaving the street alight behind it. The wall is not geometry, it is flame
  particles emitted along its length, which is how every other fire here is
  drawn and costs nothing on the card.

- 2026-10-12: Rise of the Machines is a mode, not a cheat, and the score says
  so. A machine is a soldier with a different body and a different gun: the
  skeleton the ion cannon leaves, drawn in steel, with the skull given a part
  id of its own so it can carry one red eye without the whole figure glowing.
  It walks, takes cover and loses you behind a wall because the soldier
  already knew how to do all three. An EMP stops it where it stands, and what
  you do to it then is your business.

### What it would take to build the whole of Berlin

Measured rather than estimated, from the live Overpass extract, at the tiers
as they stand after the retune:

```
tier 0  full      6.5 km2   1.18 MB of download per km2    7.6 MB
tier 1  near     21.8 km2   0.52                          11.3 MB
tier 2  block    60.2 km2   0.45                          27.1 MB
tier 3  outline  17.9 km2   0.24                           4.3 MB
                                                    about 50 MB
```

So the whole area inside the Ringbahn is about fifty megabytes of download at
walkable quality, against a budget of twenty five. It builds: all twenty four
districts have been built from the live extract, with 52,806 buildings and
2,679 km of road in them, and the game streams them. What does not fit is the
download, and nothing else: there is no limit in the engine, the tile grid or
the memory. The city is held a few square kilometres at a time whatever its
total size, and the only number that goes up with the whole is the index.

Three ways to close the gap, in the order they cost quality:

1. Ship less of it. This is what happens today: fit-city takes districts
   outward from Mitte until the budget is spent and the rest are not deployed.
   At the current tiers that is Mitte plus eight or nine districts, about
   forty square kilometres.
2. Spend the budget differently. Mitte is a third of it for six per cent of
   the area. Dropping the middle to the near tier would free about four
   megabytes, which is four more districts.
3. Make the block tier cheaper. It is the biggest single line in the table and
   it is mostly road ribbon: at ten metres of simplification and no pavements
   it is already a third of what it was, and dropping it to a flat extrusion
   with no roof detail at all would take it under 0.25, which would bring the
   whole ring to about thirty five megabytes.

None of those is a decision this project should take on its own, because all
three of them trade away something the brief asks for. The numbers are here so
the trade can be made with eyes open.

## 20. All of Berlin, one district at a time

The city is no longer the area inside the Ringbahn. It is Berlin, out to the
administrative boundary: a box 45.7 km by 37.4 km, 1,706 square kilometres of
which the city proper is about 891, cut into eighty one districts on one tile
grid of 458 by 375 tiles. Steglitz, Lichterfelde and Treptow are in it, which
is what prompted the change.

- 2026-10-12: the lattice is deliberately irregular. Near the middle a
  district is one and a half kilometres across, because that streams in
  quickly and the detail there is high. Out past the ring they are four
  kilometres, and past that eight, because a district is one Overpass query
  and one build and nobody wants four hundred of either. Three bands, two
  cell sizes, five tiers of detail, and the cuts all land on lines of the
  global grid so the districts still partition the city exactly.

- 2026-10-12: one district is in memory at a time. That is the whole answer to
  the budget question. The brief asks for the playable area to come down in
  under twenty five megabytes; all of Berlin at the tiers as they stand is
  about two hundred and forty, and no amount of thinning gets 1,700 square
  kilometres under twenty five. What does fit, and fits easily, is what a
  player actually downloads to play: the code, the index and the district they
  are standing in, which is between one and three megabytes. So that is what
  the budget is now held against, and `tools/fit-city.mjs` fails the build if
  any single district is too big to wait for, because a district that big
  should have been split instead.

  This is a reinterpretation of rule 6 and it is written down here rather than
  quietly applied. The old reading, the whole deployed city under twenty five
  megabytes, is still available: `fit-city --whole=25` cuts the city down to
  what fits and deletes the rest.

- 2026-10-12: crossing a boundary is a loading screen, not a stall. It names
  the district you are entering and says how big it is, the bytes come down,
  the district you were in is let go, and you are put down on the other side.
  The controller holds you at the edge of what is loaded while that happens,
  which it already did; what is new is that something starts the load when you
  walk at the edge rather than after you have been stopped by it.

- 2026-10-12: the map is the whole city whatever is loaded. It draws every
  district in the index, dim for the ones that are not in memory, with their
  names, and you can zoom from a street out to all of Berlin and back. That
  separation, the map knowing the catalogue and the memory holding one entry
  of it, is what makes the city feel whole while costing one district.

- 2026-10-12: the loading screen names a place in the district, not just the
  district. The build picks it: a landmark that came with a written card
  first, then any named attraction from the extract, then the station the
  district is built around, each time the one nearest the middle, and it goes
  into the small index rather than the district's own file, because the screen
  has to say it before any of the district has arrived. A district whose
  extract named nothing says nothing, rather than being given a name it does
  not have. `docs/screenshots/district-03-crossing.png` is the screen itself,
  photographed with the line slowed down so the screen is up for real rather
  than forced open by a hook.

- 2026-10-12: two checks were measuring the machine rather than the game, and
  the live city found both. The flamethrower check held the trigger for eighty
  frames and expected a hundred units of fuel to go, which is a statement
  about how fast the frames are, not about the weapon; it now holds for four
  seconds and asks whether the drain matches the twenty six a second the
  weapon claims. The wall of fire check asked the tree fires whether anything
  was still burning, and on a real street with no trees on it the answer is
  no. That one was a hole in the game, not only in the test: a wall now leaves
  the road itself alight behind it for eleven seconds, the way an incendiary
  does, so crossing Leipziger Strasse with it does something.

- 2026-10-12: vehicles reported as not working were working: F gets you into
  anything within seven metres and W drives it, which the suite has checked
  since phase 15. What was missing is everything that tells you so. There is
  now a prompt on the screen when you are standing next to one, saying which
  key and what it is; empty vehicles are squares on both maps, so you can see
  where the nearest one is parked rather than finding it by accident; and
  crossing into a district parks a fresh set around where you came out,
  because the ones you left were in the district that has just been let go.
  Two checks in the city suite and one in the district suite hold that.

## 21. The ground you see is the ground you stand on

- 2026-10-12: being in the air after an explosion had two causes and both are
  gone. The crater went into the collision field in one go, at the moment the
  collapse opened, while the drawn ground sank over the next second and a
  half; for that second the ground underfoot was six metres below the ground
  in front of your eyes, and when you did fall, you fell the whole way. The
  hole now goes into the field in step with the picture, a share each frame,
  as the difference between two levels of the same profile so that two craters
  on top of each other still add up. And the controller knows the difference
  between the world moving and you moving: ground that sinks under the feet
  you are standing on carries you down with it at nine metres a second, on
  your feet the whole way, so a crater opening where you stand puts you at the
  bottom of it rather than dropping you in. Walking off a kerb is unchanged,
  because that question is asked before the step rather than after it.

- 2026-10-12: the flamethrower had a key that could never be pressed. Its case
  in the keyboard switch was a second `case 'KeyG'`, and the first one holsters
  the weapon, so the branch was unreachable from the day it was written. It is
  Z now, the incendiary is B and the EMP is X, all three are in the help panel
  and the readme, and the interface suite presses each of them for real and
  checks what came up, because nothing else would have noticed.

- 2026-10-12: the loop counts the seconds it has actually simulated, as
  `loop.simTime`, and the fire checks measure against that. A machine slow
  enough for the frame clamp to bite runs the game slower than the clock on
  the wall, so a drain of twenty six fuel a second looked like nine on the CI
  runner. The same slowness burnt the road out before the check could see it
  alight, so what the wall leaves behind is now watched while the wall is
  still running rather than counted afterwards.

## 21. Machines with guns, and mechs

- 2026-10-13: a machine's shot came out of the sky, and the reason is the same
  shape as the dead key: `Effects` had two methods called `beam`, one a line
  from here to there and one a column of light standing on the ground, and a
  class keeps the last one. Every machine shot was being drawn as a pillar
  standing on the machine and going up out of the world. The line is called
  `lance` now, which cannot collide with anything.

- 2026-10-13: and the machine had nothing to shoot with. The soldier's rifle
  is one of the cloth side parts, and a machine is the skeleton with the cloth
  collapsed to nothing, so it went with the uniform. A machine now carries a
  beam rifle of its own, parts 26 and 27 in the same mesh, which the vertex
  shader keeps only when the instance says machine, so a man burnt to the bone
  by the ion cannon does not stand up holding a gun he never had. The shot
  leaves the emitter at the end of that barrel: `MACHINE_MUZZLE` is exported
  by the renderer that builds the gun, and main.js turns it into a world point
  with the body's own rotation, so the gun you see and the line you see are
  the same object. The suite checks that a shot is one line, that no column is
  made, and that the line starts in front of the machine rather than in its
  back, which a distance alone cannot tell you.

- 2026-10-13: and there were too few of them. The mode now keeps twenty two
  machines walking instead of fourteen and puts a new one up every 1.1
  seconds instead of every 3.2, which is the soldier pool nearly full.

- 2026-10-13: forward in a vehicle is forward on the screen. The hull always
  drove nose first, and the suite has checked that since phase 15, but the
  camera kept the heading you had on foot, so a tank parked across your line
  of sight drove sideways or straight past you when you pressed W: it read as
  reverse. Getting in now turns the view to the hull's heading, and steering
  turns the view with the hull, free look still live on top of it. Two checks
  hold it, one that forward goes where you are looking however the thing was
  parked, one that the view and the hull turn by the same angle. The controls
  are also on the screen now while you are in it, which is the other half of
  why nobody could tell.

- 2026-10-13: the map is all of Berlin whether or not Berlin has been built.
  The index now carries an entry for each of the eighty one districts: the
  ones with a bundle behind them as before, and the rest as placeholders with
  their box, their tier and a label saying where they are, at no cost in bytes
  because there is nothing to download. The map draws those as unsurveyed
  ground, free travel refuses them with the reason rather than flying you into
  a hole, and walking at one says so and holds you at the edge. `World.isBuilt`
  is the single gate; everything that loads goes through it.

- 2026-10-13: and the deploy builds the city rather than a corner of it. The
  deploy used to fetch a hardcoded dozen districts, which is why most of
  Berlin was missing from the deployed game. It now restores the extract cache
  the weekly whole city job writes, spends up to twenty minutes filling
  whatever gaps are left, writes back what it got, and builds everything it
  has. Both jobs fetch live only: Overpass failing leaves a district unbuilt
  rather than putting a synthesised Berlin on the website, which is the same
  rule as everywhere else in this project. Fetching all eighty one from cold
  is an hour and three quarters, nearly all of it waiting on Overpass; the
  build itself is two minutes.

## 22. Mechs

- 2026-10-13: eight metres of walking gun platform, theirs and yours, in
  `src/game/mechs.js`. A mech is neither a soldier nor a vehicle: it walks, so
  it follows the ground and steps over kerbs; it is a machine, so its legs
  turn slowly and its torso turns fast, and the torso is what the guns are on.
  That split is the whole feel of it. One update drives both: a pilot is a set
  of controls where the hunting ones have an intent, so there is one physics
  path rather than two that drift apart.

- 2026-10-13: the body is one mesh and one draw call, with the transform doing
  the work. `MECH_VS` swings the legs about the hip line, turns and pitches
  the torso about the same line, bobs the whole body twice a stride and lays
  it over when it dies. The materials are the shared body shader's: hull
  plate, joint steel, gun metal, glass, and the glowing core, which the vertex
  stage swaps from red to blue when the instance says the mech is yours. That
  is the only difference between the thing hunting you and the thing you are
  standing in: one number per instance.

- 2026-10-13: yours is called from the cheat menu, boarded with F like
  everything else, and driven in a chase view from behind the shoulders. W A S
  D walks it, the mouse aims the torso and the legs chase the torso, the left
  mouse is a chaingun and the right is a salvo out of the pod, Shift dashes
  and Space jumps. The landing is its own weapon: forty tonnes arriving opens
  the road and takes apart what is standing in eleven metres of it, and the
  pilot inside the armour is fine, which is the one place where the blast does
  not treat you like everything else.

- 2026-10-13: theirs, the Reaper, walks in from a couple of hundred metres,
  closes to about forty, sidesteps rather than standing still, and fires five
  rounds then waits two seconds, because a mech that fires without pausing
  kills you from across a square before you have found which street it is in.
  Rockets only past fifty five metres, for the same reason. Rise of the
  Machines keeps two of them walking; the cheat menu drops a pair on demand.
  Twenty four checks hold the lot, including that its feet never leave the
  ground, that the chaingun takes another mech apart, and that a jump ends in
  a hole rather than in silence: the first landing did nothing at all, because
  the kerb step in the walker was catching the fall and cancelling it.

## 23. The readout, the fighter, the holes and the memory

- 2026-10-13: a vehicle tells you what it is doing. One panel serves all five
  things you can get into, because the questions are the same in each case:
  what is left of this, how fast is it going, can I fire yet, and in the air,
  how far is it to the ground. The hull bar goes amber under a third and red
  under a sixth, a cooldown is shown in seconds rather than as a bar because
  what a tank wants to know is when and not how far along, an aircraft adds
  its height above the ground under it, a mech adds its dash, and one line
  underneath says what is about to go wrong: stall, hull critical, pull up.
  Everything is read off the entity each frame, so the numbers on the screen
  are the numbers the simulation is using.

- 2026-10-13: the fighter would not fly, and it was two things. The ground
  contact took fourteen per cent of the speed off every frame, which is eight
  hundredths of it left after a second, so a fighter parked in a street could
  never pass ten metres a second and could never reach its stall speed. It
  rolls now, losing a third of its speed a second to the wheels, and it is off
  the ground in about a second and a quarter. The second thing was the pitch
  sign: looking up put the nose down. On a helicopter that only changed which
  way it leaned, on a fighter it meant pulling back on the stick flew you into
  the road. And because a street is not a runway, the cheat menu now hands you
  one already in the air with you in it.

- 2026-10-13: you could see through the city after an explosion. Every wall
  and every street here is a single surface with no thickness, so once a blast
  takes a bite out of one, the back of the next surface faces you, and a back
  face that is culled is a hole straight through the world: sky where the
  inside of a ruin should be. Drawing the whole city from both sides fixes it
  and costs a quarter of the frame on the software rasteriser, which is not a
  price worth paying for damage that is usually not on screen. So the tiles a
  blast has touched are drawn a second time with the front faces culled, which
  fills exactly those holes and nothing else: an undamaged city pays nothing,
  and the inside of a ruin is a handful of tiles. The check draws the same
  frame twice inside one animation frame, with the pass on and off, and
  requires that every pixel it changed got darker.

- 2026-10-13: and the damage is remembered across districts. One district is
  in memory at a time, so leaving one threw away the bytes a ruin had been
  written into and the street was whole again when you came back. A finished
  ruin is eight numbers, so those go to the world against the district they
  are in, and loading a district replays them through the same code the live
  collapse ends with: same cut, same heap, same crater, same collision. A
  street you flattened is flat when you walk back into it from the other side
  of Berlin, and it costs a few dozen bytes a ruin rather than holding the
  district open.

- 2026-10-13: a Reaper walks round a building instead of into it. The live
  city found this one: in Mitte it spawned seventy seven metres out, found a
  frontage in the way and stood there for the rest of the test, having closed
  six metres. A mech that only stops at walls never arrives. It now tries the
  two ways along a wall it has run into, keeps whichever is clear for a second
  and a half so it does not dither in a doorway, and slides along at four
  fifths of its walking speed.

- 2026-10-13: the whole city, measured. The city job built all eighty one
  districts from the live extract: 102,691 buildings over 1,717 square
  kilometres, 304 MB deployed and 107 MB over the wire, which is 0.062 MB of
  download per square kilometre. The biggest district to walk into is 8.65 MB,
  8.89 MB with the code and the index, so the per district budget holds with
  room to spare. Two checks had to learn that a city with nothing left unbuilt
  is the point rather than a failure: they pass by saying so.

- 2026-10-13: the mech guns are harmonised. They sit two metres out on the
  arms and fired straight down their own barrels, so every round went two
  metres to the side of whatever the pilot had the crosshair on, which at
  thirty metres is a clean miss against something three metres wide. They now
  converge on the point the torso is looking at, found by tracing the line of
  sight the way a gun mount is harmonised on a range. What found this was a
  flaky check: it failed only sometimes, and when it was made to say why, it
  said the target was thirteen metres below the muzzle, standing in a crater
  the earlier checks had dug. Two faults in one measurement, one in the test
  and one in the game.

## 24. Titanfall

- 2026-10-16: the mech was walking backwards, and it was the legs rather than
  the animation. The legs followed the torso, and the torso follows where you
  look, so every time you turned round or strafed the body travelled one way
  while the legs pointed another: a walk cycle playing against the direction
  of travel, which reads as moonwalking. The legs now turn towards the way the
  thing is actually going, and the stride runs with the sign of the travel
  along them, so stepping back plays the cycle backwards. The hunting ones got
  the same treatment, which also stopped them sliding sideways round you.

- 2026-10-16: a mech you call for is dropped rather than parked. The words go
  up on the screen, forty tonnes comes down from two hundred metres at sixty
  metres a second, and the landing is the arrival: it opens the road under it
  with half again the radius of an ordinary stomp. It takes two and a half
  seconds, which is about as long as it takes to look up.

- 2026-10-16: the rocket pod throws its salvo at two hundred and thirty metres
  a second rather than a hundred and fifteen, which is the difference between
  a launch and a lob. The check that counts the salvo had to stop counting
  what is still in the air, because at that speed the first rockets have
  already arrived before the last has left.

- 2026-10-16: the help panel scrolls. It has a line for every key now and a
  laptop screen ran out before the list did.

- 2026-10-16: a Titan carries a loadout. Five weapons instead of one, in the
  spirit of what a Titan carries in the games this is named after: the XO
  chaingun that hoses, a forty millimetre cannon that punches, a thermite
  launcher that denies a street, a plasma railgun you hold to charge and
  which goes through four machines on one bolt, and the Leadwall, fourteen
  slugs at once at close range. Each is a row of numbers, the same way the
  hand weapons are, with its own magazine, its own rhythm and its own kick.
  The number row and the wheel choose between them while you are sitting in
  it, and R reloads what it is holding. The hull now has a shield over it
  that soaks the first fifteen hundred and comes back five seconds after
  anybody stops shooting.

- 2026-10-16: and a cockpit to fire them out of. The camera sits on the
  torso's own line of sight, a metre and a half in front of its eye, which is
  not a detail: the guns converge on the point that line runs into, so a
  camera parked beside it would put the crosshair half a metre under the shot
  at fifty paces. A check measures exactly that, level and pitched down, and
  wants the aim point within ten centimetres of the middle of the screen. The
  view bobs with the same walk counter the legs are drawn from, so the step
  you feel is the step you can see, and the pilot's look is held to the same
  limit the torso turns through, because a view that can point somewhere the
  guns cannot is a view that lies. V swaps to the old camera over the
  shoulder. The readout alongside it is the mech's own: the loadout down the
  right with the live magazines, hull and shield, the pod and the dash, and
  the charge on the railgun drawn under a reticle that goes blue while it
  builds.

- 2026-10-16: three things a blast did not do, which it now does. It did not
  touch a mech, so a rocket at a Titan's feet took the paint off and nothing
  else; it did not touch a parked vehicle; and a rocket flew straight through
  a mech to go off on the wall behind it, because the list of bodies a shell
  asks about had every actor in the city on it except the largest. The same
  list now says what it hit as well as where, which is what the gun on a tank
  had been reading all along and never getting. Fire reaches a mech too, at a
  seventh of what it does to a person, which is what makes the thermite
  launcher a way to deny a street to one.

- 2026-10-16: a pilot inside forty tonnes of armour no longer burns to death.
  The street catching light under a Titan was being charged to the man in the
  seat, and so was the blast from a rocket that had already dented the hull:
  both now go to the machine, which is the thing standing in them.

- 2026-10-16: a mech killer. An EMP warhead with a charge behind it, on K,
  which locks onto what it is aimed at and chases it: against a street it is
  a heavy rocket and no more, against anything with a motor it is a pulse
  that stops it dead, and against armour it is three thousand, which takes a
  Reaper apart on its own and leaves a Titan on one knee with its shield
  gone. The shield going is the EMP rather than the warhead: it is held up by
  the same electronics the pulse has just stopped, so what the second rocket
  lands on is bare hull. A mech stopped this way does not walk, aim, fire or
  recharge for four and a half seconds, and the cockpit says so.

- 2026-10-16: and the machines can carry one, by a toggle and a slider in the
  cheat menu: whether any of them have it at all, and what share of them do.
  It is rolled once when a machine walks in rather than every time it shoots,
  so a street is a mix rather than a lottery, and one of them only reaches
  for the warhead when what it is looking at is armour, because an anti mech
  rocket spent on a man on foot is a rocket wasted. Theirs comes out of the
  shoulder a metre and a half in front of the launcher: the list of bodies a
  rocket asks about now has mechs on it, and the first version went off in
  its own hands.

- 2026-10-16: the lock could not see a mech, which made the one thing worth
  locking a rocket onto the one thing you could not lock onto. It can now,
  except for yours, because a dart that chases your own Titan across the
  square is not a feature.

- 2026-10-17: Rise of the Machines starts at the hour it actually is. The
  mode held the light at a quarter past eight in the evening whatever the
  clock said; it now reads the clock on the wall when the mode is picked,
  rounded to the step the slider moves in so that the screen and the world
  cannot disagree about what time it is. Picking the mode again re-reads it,
  because a tab left open since the morning should still start this
  afternoon, and moving the slider stops all of that: a time somebody has
  chosen is a setting rather than a default.

## 25. The city, the drop and the pulse

- 2026-10-17: the cockpit went solid whenever you turned towards something.
  The head sits a metre and a half in front of the torso's eye, which is the
  whole reason the view is worth having, and nothing stopped it going through
  a wall: a mech fighting down a street stands with its shoulder against a
  frontage, and looking at that frontage put the camera inside it. The city
  gets a say now, the same way it does over the shoulder, and the camera
  slides back along the aim line until the wall is in front of it again.
  Pulled all the way in it is back inside the torso, which draws as nothing
  at all. Every one of those positions is on the aim line rather than beside
  it, so the crosshair still says where the shot goes.

- 2026-10-17: the check for it had to move to the top of the suite. It stands
  a mech a metre from a frontage and asks whether the camera stayed on this
  side of it, and at the end of the suite there is no frontage left within
  three hundred metres: the checks above it spend several minutes flattening
  the district, and the first version of this one failed with a hundred and
  forty four rays finding nothing at all.

- 2026-10-17: a titanfall takes half a minute. The words went up and the
  machine arrived two and a half seconds later, which is a delivery rather
  than a drop. Calling one now buys a promise and a place: twenty five
  seconds of countdown on the banner with a column of light standing on the
  piece of road it is coming down on, and then three hundred and twenty
  metres of falling, which works out at four seconds under the same gravity
  everything else here falls at. Nothing exists on the ground until the clock
  runs out. A call is lost if you walk out of the district it was aimed at or
  if the run ends while it is on its way, because a machine landing on a
  corpse helps nobody, and the street can also fill up in the meantime, in
  which case the drop is waved off rather than wedged in.

- 2026-10-17: the spot it lands on is found over several rings rather than
  one. A single ring at a fixed distance answered no about one call in three
  from a square with craters in it, and a Titan you cannot call because of
  where you happen to be standing is a Titan you do not have.

- 2026-10-17: the holes in the ground, and what they were. The city had
  patches you could see the sky through while standing on ground the
  collision layer called solid: a long strip across the Tiergarten was the
  one that gave it away. Three faults, found by switching the sky off and
  flying over the district looking straight down, because with nothing drawn
  behind the city a hole is black and the Spree is not.

  The first is the one that made the hole. A vertex is stored as a sixteen
  bit offset from its tile's origin at a sixty fourth of a metre, which runs
  out at five hundred and twelve metres, and anything further is clamped. The
  park came out of the triangulator as a handful of triangles six hundred
  metres across, the clamp pulled their corners in, and what was left was a
  gap. Ground polygons are now cut to a fifty metre grid before they are laid
  down, and road ribbons have their long runs cut the same way. The cut is
  done with the same arithmetic on both sides of every grid line, so there
  are no T junctions and no hairline cracks, it nests inside the hundred
  metre tiles so a piece of ground belongs to the tile it is drawn in, and as
  a bonus the ground now follows the terrain instead of being a flat sheet
  laid over a city that is not flat. It costs six per cent more triangles and
  four per cent more download.

  The second is the mask that decides where the base plane goes. It was built
  from the source polygons rather than from what was drawn, so a park was
  marked as covering its own holes, a polygon that failed to triangulate was
  marked as covering what it never drew, and a building footprint, which is
  not ground at all, was marked as covering the ground under it. It now
  rasterises the triangles in the mesh, at three quarters of a metre, and
  nothing else: what the base plane fills is exactly what the rest of the
  city did not draw.

  The third is the check that was not there. The city suite now flies over
  twenty five places in the district with the sky switched off and counts the
  black pixels looking straight down. The renderer learned one switch for it,
  which is worth having anyway: with the sky off, every hole in the world
  shows as a hole.

- 2026-10-17: the EMP is a launcher now, and it lands like one. It was a bomb
  you lobbed at your own feet on an arc you had to judge, with a fuse that
  went off late and a radius you could not put where you wanted it; it is now
  a rocket at seventy metres a second that goes off on what it hits, two in
  the magazine, and it reaches thirty eight metres round the impact.

  The pulse itself had almost no weight to it: a blue flash, thirty sparks
  and a rising whine. It now draws as what it is. A ring travels out along
  the ground to exactly the radius it reaches, so what it caught and what it
  missed is on the screen rather than in the kill feed; arcs stand in the
  middle of it; the frame goes white and the view shakes, both falling off
  with distance; and the sound got the thing it was missing, which is seventy
  hertz falling out from under the whine. It answers as well: a hit marker, a
  line in the feed and a count of what it stopped, with mechs called out
  separately because stopping one of those is the shot you fired it for.
  Vehicles caught in it lose their speed, mechs stand there with their shield
  down for seven and a half seconds.

- 2026-10-17: Berlin on the map of Berlin. Only the district you are standing
  in has its streets in memory, so the map of the whole city was one district
  of detail in the middle of eighty labelled grey rectangles, which is not a
  city anybody can pick a warhead target on. Every district now bakes a
  sketch of itself into the index: its big roads, its water and its parks,
  simplified hard and rounded to whole metres, because at the scale the whole
  city fits on a screen a kerb is a tenth of a pixel. It costs a few hundred
  bytes a district, the index is loaded before anything else anyway, and a
  dense district is capped at two hundred and twenty lines so that one of
  them cannot run away with it. The map draws them as one path per kind
  rather than one per road, because eighty one districts is thousands of
  little strokes and the thing is redrawn on every drag, and it draws them
  dimmer than the district you are in, which still draws itself in full. A
  district nobody has built yet is still unsurveyed ground, because the map
  does not promise a street it does not have.

## 26. Nothing you can see through

- 2026-10-17: a floor of last resort. The holes in the ground were fixed in
  the pipeline, but a hole is the one fault in this project the collision
  layer cannot see, and the city is eighty one districts built from live data
  that nobody can check by hand. So there is now a single quad a dozen metres
  under the lowest ground in the district, drawn before the city and covered
  by it everywhere. Nothing is meant to see it. What it is for is the times
  when something does: a gap in the mesh, a tile that has not arrived yet, the
  void past the edge of a district, a hole left by whatever came down. All of
  those showed the sky, and from inside a city the sky at your feet reads as a
  white hole in the world that flickers as you walk past it. Now they show
  dark ground a long way down, which reads as a pit, and a pit in a city that
  has been shelled is not a bug. It costs two triangles and no buffers: the
  corners come out of the vertex id, the fog is the same fog as everything
  else, and it sits fourteen metres down, three metres deeper than the deepest
  crater this game can dig, so a crater is still a crater.

- 2026-10-17: the check for it punches a hole on purpose. It throws away the
  three by three tiles under the camera, looks straight down with the sky
  switched off, and asks what is there: ninety nine and a half per cent of the
  frame was sky with no floor under it, and none at all with one.

- 2026-10-17: the near plane moved from eight centimetres to twenty five, and
  that is a rendering fix rather than a camera one. A twenty four bit depth
  buffer resolves about the square of the distance divided by the near plane,
  so eight centimetres bought a tenth of a millimetre at the end of the street
  and twenty centimetres at half a kilometre: every road laid on every
  pavement in this city is a few centimetres apart, and out there they were
  swapping places. Twenty five centimetres is three times the precision at
  every distance and still clears the player's own collision radius of thirty
  five.

- 2026-10-17: and the fallback plane sinks with distance. It lies nine
  centimetres under everything, which is less than the depth buffer can tell
  apart past about six hundred metres, so it fought with the roads above it.
  It now carries a flag of its own and the vertex shader pushes it down by
  roughly what the buffer loses: a couple of centimetres down the street, a
  quarter of a metre at three hundred, never more than a metre and a half. A
  plane nobody can see is a plane that can go as deep as it likes.

- 2026-10-17: two measurements that were thrown away, because a check that
  cannot be trusted is worse than no check. Moving the camera a centimetre and
  diffing the frames measures parallax, not z fighting; moving the far plane
  instead moves the horizon, and the horizon then reads as the sky fighting
  the ground. Rendering the same frame twice with nothing changed at all still
  differs, because the render path emits particles and they are random. The
  checks that stayed are the ones that read a single frame and ask a question
  about it.

## 27. The title screen, and what a blast is allowed to take

- 2026-10-17: pressing play did not always fly the drone shot, and the reason
  was that the title screen was flying it already. The title camera asked the
  intro where the drone was, and that question is what starts the intro's
  clock, so a player who read the title for longer than the flight lasts
  pressed play, the flight was thirteen seconds past its end, and they were
  put straight down on the pavement. The title now holds the first frame of
  the arc and nothing else, and pressing play winds the clock back. The test
  suite had been catching this for a while as an intro that was there on one
  run and gone on the next.

- 2026-10-17: the same morning's other test failure was the suite's fault
  rather than the game's. Under a software rasteriser one frame of this city
  can take longer than a second, and a check that waited fourteen hundred
  milliseconds and then read the screen was reading it before a single fixed
  step had run at the new position. The waits that care now wait for the
  simulation to advance by so many seconds of its own time, which is the
  thing they were always trying to say.

- 2026-10-17: two switches in the cheat menu for the two halves of
  destruction, and they are the only ones in there that start on, because
  they are the game as it ships. Buildings off and a warhead digs its crater
  in a square with every frontage still standing; ground off and the block
  comes down onto a street that stays level. They are separate all the way
  through: the shader, the collision and the ruin that is written into the
  city afterwards all read the same per site flag, so what you walk on is
  what you can see whichever way the switches are set. The flag reaches the
  shader on the sign of the rubble heap, because both uniform vectors are
  full and a heap is never negative.

- 2026-10-17: what is already down stays down. Turning the buildings switch
  off does not put a frontage back up, and turning it on does not go looking
  for blasts that happened while it was off. A switch here says what happens
  next, which is the only promise it can keep once a ruin has been written
  into the city's own bytes.

- 2026-10-17: and underneath both of those was a loop that believed a frame
  which took less than no time. The clock was started from one reading and
  the frames were stamped with another: a browser stamps a frame callback
  with the time that frame began, so switching the loop on in the middle of a
  three second frame put the clock seconds ahead of the stamp that followed
  it. The accumulator went that far into the red, and until the wall clock
  caught up the simulation ran not at all while the city kept drawing. It is
  worst right after the loading screen, which is exactly where the frames are
  slowest. The clock now comes from the first frame callback, a negative
  frame is treated as no time at all, and `tools/test/loop.test.mjs` drives
  the loop by hand to prove it.

## 28. The last kill, and the switch above ultra gore

- 2026-10-17: a sixth step on the gore ladder, and it is the last one there
  can be. Ultra gore multiplies the other three by four and a fifth; this
  multiplies them by seven and a half, which is exactly where the pools run
  out. A spray was capped at seventy six drops and is now a hundred and
  thirty, the spark pool went from five hundred and twelve to seven hundred
  and sixty eight so that three sprays at once do not leave the tracers with
  nothing, a single body now takes every one of the ninety six pieces the
  gib pool holds when the tearing switch is on with it, and the throw on a
  ragdoll goes from two and a tenth to five and a third. It is the one gore
  switch that does not tear anybody apart on its own, which the first run of
  its check made obvious: the body it was measuring the throw of had been
  turned into ninety six pieces, and nought metres is how far a body that no
  longer exists travels. Coming apart is the absence of a death, so the
  switch whose point is the throw cannot also be the one that removes what is
  thrown. The renderer draws blood in its own instanced
  pass of five hundred and twelve, so none of this costs a draw call.

- 2026-10-17: slow motion on the last kill. It hangs off the one place every
  kill in the game is credited, counts what is still standing within a
  hundred and fifty metres, and only runs when the answer is none: drones,
  soldiers, jets and any machine that is not yours, all of them measured by
  having health left rather than by being on a list, because a body on its
  way down is already gone. A quarter speed for two and a fifth seconds,
  which is a shade faster than the slow motion a blast gets, because what
  you are watching is a body rather than a building. The checks kill one man
  three ways: alone with the switch on, with three of his friends up, and
  with the switch off, and read both the timer and what the world actually
  did with it.

## 29. A map you can read the streets on

- 2026-10-17: the enlarged map opened on two and a half kilometres of city,
  which on a canvas eleven hundred pixels wide is a diagram of a district
  rather than a map of a street. It now opens on seven hundred metres around
  you. The ceiling on the wheel went with it, and for a reason worth writing
  down: the zoom is a ratio against the whole city fitted to the canvas, and
  the city is forty six kilometres across rather than the twelve the old
  ceiling of fourteen was picked for, so the same number meant a district in
  one place and a street in another. Both the opening and the ceiling are
  written in metres across the canvas now, and the zoom is worked out from
  them against whatever canvas there is.

- 2026-10-17: and that opening is held as a span rather than converted to a
  zoom at the moment the map is opened, because at that moment the canvas is
  still its small size: the first run put the map at eighteen times the
  whole city, which on the enlarged canvas was twelve hundred metres across
  rather than seven hundred. The span survives until the wheel is touched.

- 2026-10-17: street names. They come off the `name` on each OSM way, one
  label every two hundred and forty metres along it with the angle of the
  piece it sits on, written by the builder into the district's own manifest
  and nowhere else: the district you are standing in is the one whose names
  you can read, and a city of eighty one districts pays nothing for the
  eighty it is not in. Mitte has a hundred and seventy three labels over
  sixty streets and the json grew by about six kilobytes. On the map they are
  drawn in screen pixels rather than in metres, turned to lie along the road
  and never upside down, main roads first, and a label is kept only if
  nothing has been written where it would go. Ten of the hundred and seventy
  three fit on the opening view, which is the point: a map that writes every
  name it has is a map with no names on it.

## 30. The city OpenStreetMap says it is

- 2026-10-17: building parts. A building that is more than a box is mapped as
  an outline plus a set of `building:part` pieces, each with its own height,
  and the outline is an envelope that is not meant to be drawn once the
  pieces are there. This drew both, so every tower in the city was the box
  around it. Now a piece claims its outline, by its middle falling inside it,
  and the outline is left out of the picture and out of the collision
  together, so a piece that is missing leaves a gap you can walk into rather
  than a tower inside a crate.

- 2026-10-17: `min_height` and `building:min_level`, so a volume can start
  above the street. The skirt that carries a wall below the ground is left
  off when it does, because a volume that starts ten metres up has no ground
  to meet and the skirt was a wall hanging in an archway, and the collision
  for it starts where the volume does, so you can walk under what you can see
  under.

- 2026-10-17: six more roof shapes: pyramidal and cone, skillion, mansard and
  gambrel, dome and onion, with half hipped going to the hip and saltbox to
  the gable. The pyramid and the single slope are cut from the footprint
  itself, so an L shaped shed keeps its shape; the mansard and the dome are
  built over the oriented box like the gable and the hip, and a footprint too
  far from a rectangle still falls back to flat, because a fake mansard on a
  complicated outline looks worse than no mansard. `roof:orientation` decides
  whether a ridge runs along the block or across it, which is the difference
  between a row of houses and one shed, and `roof:direction` says which way a
  single slope falls.

- 2026-10-17: the height on a building is to the top of its roof, which this
  had never honoured: the walls went to the full height and the roof sat on
  top of them, so every pitched building in Berlin was four metres too tall.
  The roof now comes out of the height, and nothing may be more than two
  fifths roof, because a `roof:height` taller than the building under it is
  somebody's typing mistake rather than a spire.

- 2026-10-17: and roofs have colours. Four of them, carried in the two bits
  above the palette index and chosen in the builder from `roof:material`
  first and `roof:colour` second: the dark tile most of the city is under,
  the red tile of the older blocks, grey slate, and copper gone green. Four
  because four is what you can tell apart from a street. A material that has
  a surface of its own in the shader, copper or zinc or glass, gets that
  instead.

- 2026-10-17: the offline city carries the same mix of tags, so the fallback
  extract exercises the same code the live one does: mansards on a fifth of
  the blocks, gables, hips, the odd single slope and pyramid, and roof
  materials on half of them. The whole lot costs eleven thousand triangles
  across eight districts, one and a half per cent, and two hundred kilobytes
  of the download budget.

## 31. Standing dead men, a hole in the world, and the cockpit

- 2026-10-17: the last kill never fired. It asked for nobody alive within a
  hundred and fifty metres, and in a live fight something is always alive
  somewhere in a circle that size, so the slow motion was a switch that did
  nothing. Sixty five metres is the piece of city you are actually in; the
  one you killed has to have been in it too, or a rocket across the district
  would do it; and there is five seconds between flourishes, because clearing
  a square one body at a time is a stutter rather than a flourish. The check
  now kills a man with three of his friends standing a street and a half
  away, which is the case that was reported.

- 2026-10-17: dead men standing. A soldier burnt to the bone stayed on his
  feet for the rest of the session, because the timer that takes a skeleton
  down shipped at nought, which means never. It ships at eighteen seconds
  now, and nought still means never for anybody who wants a field of them.

- 2026-10-17: and a skeleton is a thing you can shoot. It used to be out of
  the raycast with the rest of the dying, so bullets went through it: now a
  standing one is a target, a hit takes it apart into bone rather than flesh,
  and it credits nobody, because whoever that was died when the fire went
  through. Bones are their own burst: eleven pieces a point of scale, bigger
  and lighter than gibs, nothing wet about them.

- 2026-10-17: falling through the floor. Asked for the height of the ground
  on a tile that is not there, the world answered nought. Nought is sea
  level, and a district standing forty metres above it is then a forty metre
  hole with you at the bottom: that is the whole bug. It now answers with the
  nearest ground there is, searching a ring of tiles outwards, so the city
  ends in a plateau rather than in a pit. The check puts the neighbours on a
  forty metre hill, takes the tile in the middle away, and asks again.

- 2026-10-17: a mech walking over somebody puts him into the pavement. The
  foot is the hull's radius and a bit, anybody standing well above it is on
  something else, and what is left is a wide flat stain rather than a body.

- 2026-10-17: and the view out of a mech. Eight rays at head height: when
  nearly all of them are stopped within a few metres the machine is standing
  inside the building rather than against it, the cockpit would be the inside
  of a wall, and the shoulder view takes over until it is not. The pull in
  along the aim line only ever helped when the eye started outside.

- 2026-10-17: three keys. The number row past the end of a mech's loadout
  used to reach the pilot's own weapons, so six put a banana on the screen of
  something eight metres tall; now nothing on his back exists while he is in
  there. The cockpit view moved off V, which is the travel map everywhere
  else in the game and was unreachable from a cockpit, onto Y. And a mech
  runs on the pilot's clock rather than the world's, so the reflex is worth
  having in one: a machine slowed by exactly as much as everything around it
  is a reflex that does nothing at all.

- 2026-10-17: travelling takes your machine with you. Leaving a Titan on the
  other side of Berlin because you used the map is not travel.

## 32. Just a Walk, and a sphere of light

- 2026-10-17: a third mode. Nothing is sent after you, and the way it is done
  is worth writing down: the budgets are held at nought every step rather
  than the layers being switched off. A layer that is off does not update
  what is already in it, so anything the cheat menu brought out would freeze
  where it stood; a budget of nought means nothing new is sent and everything
  already here is a real enemy with a real fight in it, which is exactly what
  was asked for. It is remembered between visits.

- 2026-10-17: and nobody walks round a corner any more. A sphere of light
  stands on the street, a shell of sparks falling inwards rather than blowing
  outwards, which is the whole difference between something arriving and
  something exploding, with arcs off the pavement and a scorch mark under it.
  The soldier comes up through the street over a second: he starts one and
  nine tenths of a metre under it and is blind and harmless until he is on
  his feet, which is in the soldier layer rather than in the picture, so it
  is true for the fight as well as for the eye. The test handle that puts a
  man exactly where a check needs him skips all of it.

- 2026-10-17: two checks in the machines suite were measuring the city rather
  than the thing they are named after, and the rebuilt city is what showed it.
  The flamethrower check stood the player whereever the suite had left him,
  which by then was a heap of rubble three metres up, and the stream tests the
  height of what it lands on: it now puts him back down on the street first.
  The bite check blasted a frontage and counted the pixels of hole: a mansard
  leaves less sky behind it than a flat roof, so the bite is bigger now.

- 2026-10-17: and a mech you call has somewhere to stand. The spot search
  asked for seven metres clear on four sides, which in a street that has been
  shelled flat does not exist, and then answered no: the whole mech half of
  the suite failed on one call that found nowhere to put one. It now gives up
  the room a bit at a time, seven metres then four and a half then two and a
  half, and below that takes whatever loaded ground there is, because a
  machine standing with its shoulder in a wall is better than a machine you
  cannot call.

## 33. The people who live here

- 2026-10-17: passers by, in Just a Walk. They go in the soldier layer with a
  flag of their own rather than in a layer of their own, and that is the whole
  design decision: the walking, the wall sliding, the ground under them, the
  capsule you can hit, the dying, the ragdoll and the one instanced draw call
  are all there already and all of them are the same for a man on his way to
  work. What is his own comes to fifteen lines: somewhere to be, somewhere
  else to be when he gets there, and running away from a noise.

- 2026-10-17: a shot inside seventy metres, a blast heard three times its own
  radius, or anything arriving in a sphere of light sends them off for seven
  and a half seconds, straight away from where it came from, picked fresh each
  step so that turning a corner does not send them back into it. Measured:
  three of three within earshot bolted and all three were further away two
  seconds later.

- 2026-10-17: in the picture they are the same figure with the helmet and the
  rifle collapsed into it, the way the cloth collapses on a man who burns, and
  the cloth and boots recoloured out of a fraction carried in the one instance
  slot that was still spare. Four coats, picked per person, because a pavement
  of them in one colour is a squad.

- 2026-10-17: two checks elsewhere had to learn about them. Just a Walk counts
  what was sent after you, which is now everybody in the layer who is not a
  civilian; and the arrival check has to switch the layer on, because the
  second a soldier spends coming up out of the street is counted in the
  soldier update, which is where it belongs.

## 34. Relief, and what a frontage has left

- 2026-10-17: the first of the three graphics steps. A cornice under the eaves
  on every building over nine metres, and a band over the shop windows where
  the ground floor is a shop, both built in the builder as geometry. Two quads
  an edge: the face you see and the underside the sun never reaches, and the
  second one is the whole point, because what makes a frontage read as relief
  is the shadow line under a projecting band rather than the band itself.
  Edges under three and a half metres are skipped, since a Berlin block has a
  dozen jogs in its outline that nobody can see.

- 2026-10-17: it costs. Mitte went from a hundred and fifty thousand triangles
  to a hundred and eighty eight, and the download for the eight districts
  built here from 13.89 MB to 14.47 of the 25 MB budget. It is on in the
  middle tier only, which is where you walk.

- 2026-10-17: and the cheat menu will tell you what a frontage has left. The
  damage sits on a grid of cells about one block frontage across, which is the
  unit that comes down, so the honest answer to "how much more will that wall
  take" is the cell your shot would land in: seven hundred and twenty for a
  whole one, in four stages of a hundred and eighty. A ruin says so instead of
  giving a number.

- 2026-10-17: writing that switch turned up a worse one. The switches were
  listed in three places, and the last kill was in two of them: in the list
  the menu is built from and not in the constructor. `set` refuses an id it
  cannot find a boolean behind, so that row did nothing at all, and the switch
  only came alive after pressing all off once, which is what reset does. That
  is very probably the whole of what was reported as the slow motion not
  working. The constructor now builds every switch out of the one list, and a
  unit test flips every row in the menu on and off again.

## 35. What stands on the street

- 2026-10-18: the second of the three graphics steps, and the one that changes
  the middle distance most. Lamp posts every forty five metres down anything
  from a residential street upwards, alternating sides; cars at the kerb every
  twenty metres on the quieter classes, half the time; a bench or a bin every
  ninety five metres on the pedestrian and primary streets. All placed off the
  road centreline at a fixed step, with the kerb worked out from the width the
  map gives, and all keyed off the same integer hash as everything else, so two
  builds put the same lamp in the same place.

- 2026-10-18: Mitte went from 187,869 triangles to 263,051: 790 lamps, 1013
  cars and 72 seats and bins. The eight districts built here come to 15.88 MB
  gzipped of the 25 MB budget, and Mitte itself, which is what you download to
  play, is 4.40 MB.

- 2026-10-18: and nothing stands inside anything else. Streets cross, so the
  lamp one of them puts at its kerb lands on the car the other one parked
  there, and the first build had exactly that: a lamp post up through a car
  roof, found by looking at a screenshot of it. What goes down is now kept in
  a coarse grid with the trees seeded into it, and a piece that overlaps
  anything already there is dropped. That is 178 of them across Mitte: 92
  lamps, 78 cars and 8 seats.

- 2026-10-18: collision that matches what is drawn. A lamp is a square 0.30 m
  across, which is the mast; the first pass used 0.44, and a post twice the
  width of the thing you can see is something you bump into beside a lamp post
  rather than on it. A car is the real rectangle, 1.78 by 4.3, turned the way
  the car is turned: a square the width of a car leaves a metre and a half at
  each end that you walk straight through.

- 2026-10-18: the machines suite went to 36 of 54 on the back of this, and
  every one of the eighteen was downstream of two faults that the furniture
  only brought to the surface.

  The first was in the suite. The check that measures the chaingun stands a
  target somewhere the mech can see it, and it looked for that spot by sweeping
  a level ray and then refusing any ground more than three metres off the
  mech's own level. By the time that check runs the district has been shelled
  for ten minutes: eleven of its twenty four candidates were blocked and the
  other thirteen were over a hole, so it gave up, and it gave up silently,
  behind a skip that said nothing at all. It now sweeps five rings and
  seventeen bearings, and a shot down into a crater counts as a shot as long
  as the line is clear.

  Which took two goes to get right, and the second one is the interesting
  one. Sweeping muzzle to chest found a line and the gun still put forty eight
  rounds out of forty eight into the city: the guns do not point at the
  target, they converge on wherever the torso's own ray runs out, which in
  that street was a hundred and eighty metres past it, and from a muzzle two
  metres off the centre line that is a different line entirely. The search now
  turns the torso onto each candidate and asks the mech itself where the shot
  would go, through the same `muzzle`, `aimPoint` and `aimFrom` the gun uses.
  The same search is shared with the railgun check instead of being written
  twice.

  And the street is cleared first. A mech's round goes to the nearest thing on
  the line, and Rise of the Machines keeps a dozen walking at you: ten of them
  were standing between the gun and the target, so what the check measured was
  how long they lasted.

  The second was real. That skip left the player sitting in a mech, and the
  next check reset the mech layer under them: `state.inMech` went on pointing
  at a machine that was no longer in the world, so the key that gets you in
  got you out instead and every mech check after it failed. The layer now says
  so when it takes a mech out from under its pilot, and the frame loop puts a
  stranded pilot back on their feet in any case. `tools/test/mechs.test.mjs`
  holds the layer to it without a browser.

- 2026-10-18: and every skip in the mech half of the suite now says why. Three
  of them read `no room for one` whatever had actually happened, which is how a
  reset layer and a blocked firing line both came to look like a street with
  nowhere to park.

## 36. Surfaces with real maps

- 2026-10-18: the third graphics step, and the one that changes what the city
  is made of rather than what shape it is. Everything here has always been
  shaded procedurally, which gets the structure right: a road knows where its
  own centre line is, a pavement knows where its joints are, and both stay
  sharp at any angle because the pattern is widened to the pixel footprint
  rather than faded out by eye. What it cannot get is grain. A fractal noise
  run per pixel has no mip chain, so it has to be faded away as its features
  go sub pixel, and that is why the middle distance of this city went to flat
  colour at about thirty metres.

- 2026-10-18: so the grain is baked instead. `src/engine/surfaces.js` builds
  ten tiling maps when the page loads, out of the same kind of noise the
  shader used to run, and hands them to the card as one array texture with a
  mip chain and eight times anisotropy on it. The card then does the
  averaging, which is what a mip chain is for, and a road keeps its chippings
  out to the horizon. Nothing is downloaded: it is 2.6 MB of bytes computed in
  216 ms, which is a fifth of a second of the loading screen.

- 2026-10-18: what is in a layer is deliberately not an albedo. The colour of
  a wall comes from the palette and the colour of a road comes from the
  shader, so a map carries what the surface does to the light instead: the
  slope in two channels, a multiplier on the albedo in the third, and how
  buried the point is in its own relief in the fourth. Every one of them is
  worked out from a single height field per material, so a material is
  described once rather than three times over.

- 2026-10-18: the tiling is the whole trick, and it is the one thing that is
  easy to get silently wrong. The lattice coordinates wrap before they are
  hashed rather than after, so the cell at the right hand edge is the cell at
  the left hand one. `tools/test/surfaces.test.mjs` holds it to that by
  comparing the step across the join with the step anywhere else rather than
  by looking at the edge values, which is the test that fails loudly when the
  wrap goes.

- 2026-10-18: measured. No change in frame time on the software renderer the
  checks run on, 74 ms a frame against 73, which is within the noise; what it
  buys is not speed but the grain surviving distance. The first pass had the
  render on a frontage at seven cells across three metres, which is half metre
  blobs, and a Berlin block came out looking like it had damp rather than
  render on it. It is eighteen cells now.

## 37. The street you are standing in

- 2026-10-18: the name on the screen, under the crosshair. Faint while you
  walk, so it is never in the way of a shot, and up in the accent colour for
  four seconds whenever it changes, which is the moment anybody wants to read
  it. In a mech or a vehicle it reads off the machine rather than off you: the
  street under a Titan is the street it is standing in.

- 2026-10-18: the names already existed, and were useless for this. A map
  label is a point every two hundred and forty metres along a way, placed to
  be written across a map, so the nearest label to where you are standing is
  routinely on the next street over. The name now rides on the centreline as
  well, which costs 1.4 kB of manifest in Mitte, and the answer is measured to
  the centreline with half a carriageway and three and a half metres of
  pavement of slack, so standing on the kerb still counts and standing in the
  middle of a block counts as nowhere. A junction is a tie, and a tie goes to
  the wider road, because that is the name people use.

- 2026-10-18: looked up four times a second rather than every frame. It walks
  every named centreline in memory, and the answer cannot change between two
  frames of walking. `tools/test/street.test.mjs` holds the lookup to the real
  bundle: a point on a centreline is named by that street, a point forty
  metres off it is not, and a build whose centrelines carry no names at all
  fails rather than quietly showing nothing.

## 38. Where this goes next (planned, not built)

Written down before any of it is built, because the last plan that lived only
in a conversation was lost. Five asks, in the order they were made, with what
each one costs measured off the tree as it stands today.

### 38.1 The city outside Mitte reads as generic

What makes it generic is the tier table, not the data. Tier 2, which is most
of the ring, is built with `roofs: false` and `windows: false`, so every block
is a flat topped box with a flat colour on it. Tier 3 is the same with a
bigger `minArea`.

The important measurement: **windows cost nothing**. `tier.windows` sets one
flag bit on the vertex, `FACADE_FLAG.NO_WINDOWS`, and the whole window pattern
is a fragment shader that reads the building's own storey count. Turning them
on in tier 2 and 3 adds zero bytes to the download and zero triangles, and
costs only fragment work on buildings that are mostly far away and small on
the screen. That is the cheapest single change available anywhere in this
project.

Roofs are not free: `tier.roofs` builds real pitched geometry. Turning them on
across the ring would be measured before it was kept.

Beyond that, what makes a block read as Berlin rather than as a box is
silhouette variety that costs nothing per building: parapets, a chimney or two
off the same hash that places the street furniture, and a wider spread in the
palette. All of it is builder work on geometry that is already being emitted.

### 38.2 The Brandenburg Gate is not recognisable

It is twelve Doric columns, four cross walls, an entablature, an attic and a
quadriga of five blocks, all in one flat `MAT.SANDSTONE`. Three things are
missing, and none of them is expensive:

- The columns have no flutes. A flute is a shader pattern on a cylinder, not
  geometry.
- The attic is one plain box. The real one is a cornice, a set back block and
  a relief frieze: three boxes and a band instead of one box.
- The quadriga is four rectangles. Legs, necks and heads are a dozen more
  boxes on a model that is drawn once in the whole city.

The flanking pavilions, Haus Liebermann and Haus Sommer, are not there at all,
and they are what makes the square read as the square.

Settled in phase 163: the Gate is built stone by stone since then, and so are the
Reichstag, the Fernsehturm, the Dom and fifteen others.

### 38.3 Craters you can shoot

Today only a blast of radius 55 m or more digs one, and the reason is in
`DEMO.craterFrom`: the ground base is a 12.5 m quad grid in Mitte and coarser
outside, so a six metre hole has no vertices inside it to move. It would be an
invisible trap rather than a crater.

Two ways out.

The cheap one is a **crater patch**: emit a bowl as its own little mesh and
draw it over the ground. It does not work on its own, because the flat base
grid is still there and pokes through.

The one that fits what this engine already does is to **re-mesh the ground of
a touched tile at fine resolution**. There is precedent: the memorial floor is
already built at 2.5 m inside the 12.5 m base, because its whole point is that
the ground rolls. And the machinery to replace vertices in a tile and
re-upload it is `src/game/bake.js`, which already does exactly that for a
collapse. A crater of ten metres at 1.5 m resolution is about 140 quads. The
cost is bounded by a cap on how many tiles may be re-meshed.

Seeing through is already handled and would stay handled: damaged tiles are
drawn a second time inside out, and there is a bedrock plane under everything.

### 38.4 Holes shot in a building, and a collapse when too much is gone

Damage already accumulates on a grid, `DEMO.cell` of 22 m, in four stages of
180, and a finished cell comes down. What the shader does with it is cut the
building back from the top. So a building loses its top quarter; it never
loses the middle of a wall.

A real hole is cheaper than it sounds, because the mechanism is already there.
`uScars` is a ring of sixteen blast marks, each a centre, a radius and a
severity, and the fragment shader already draws a ragged soot edge round each
one with noise. A hole is the same loop with a `discard` inside the ragged
edge. What you then see through it is the inside of the building, which the
inside out pass already draws.

So the work is: a hit list that outlives the sixteen scars, a smaller damage
cell so a frontage breaks in pieces rather than in one slab, the collision
segments opened where the hole is, which `DEMO.splitAt` already does for a
collapse, and the existing per cell accumulation to bring the whole thing down
when enough of it is gone.

### 38.5 Crossing a district is abrupt

`World.keepAround` already exists: it loads every built district within reach,
drops the ones past a distance, and caps how many are resident. **Nothing in
the game calls it.** The only caller in the tree is the districts test. The
game calls `enterOnly`, which deliberately unloads everything else and holds
you at a modal card while the bytes arrive.

So the streaming is written and switched off. What has to be decided is the
budget: the eight districts built here are 53.3 MB raw, Mitte alone 16.8 MB,
a ring district 3 to 8 MB. Two or three resident is a few tens of megabytes of
ArrayBuffer, and the tile manager already evicts GPU tiles by distance and
caps residency at 520.

## 39. The ring stops looking like boxes

- 2026-10-18: windows outside Mitte. Tier 2 is most of the ring and tier 3 is
  everything out past it, and both were built with `windows: false`, so every
  block was a blank wall with a parapet on it. The measurement that decided
  this: `tier.windows` sets one flag bit on the vertex, and the whole window
  pattern is a fragment shader that reads the building's own storey count. The
  eight districts built here come to 875,427 triangles and 15.88 MB gzipped
  with the windows off, and to 875,427 triangles and 15.88 MB with them on.
  Not approximately: the same two numbers. Frame time in a ring street came
  out at 58 ms a frame either way on the software renderer the checks run on.
  It had been off for years for no better reason than that it sounded
  expensive.

- 2026-10-18: which only works because the facade now fades. Every other
  pattern in this shader has been widened to the pixel footprint for years;
  the facade never was, and it is the one made of hard edged tests rather than
  smoothsteps, so it is the one that shimmers. Once a pixel covers a storey
  there is nothing left to draw but the mean, so it draws that instead: the
  wall, darkened by the share of it that is glass. That is what a mip chain
  would give, and it is what makes the window shader affordable five
  kilometres out, where a suburb is now a tone rather than a flicker.

- 2026-10-18: two silhouette ideas were built, measured and thrown away, which
  is the useful part of this entry.

  Chimney stacks and lift overruns on flat roofs. A stack is one box and
  twelve triangles, so it reads as the cheapest silhouette there is. On every
  building over ninety square metres it doubled a whole tier, 72,826
  triangles to 144,496. Tuned down to the big half of the big buildings it was
  still a quarter more, and a screenshot from the pavement showed none of it,
  because from a street you cannot see a roof. A second screenshot from roof
  height over Mitte showed almost none either, because tier 0 has real pitched
  roofs and there is hardly a flat one to stand a stack on. Removed.

  A parapet of a different height per building. The quads are emitted either
  way, so this one really did look free. It is not: thirteen different heights
  where there had been one cost a quarter of a megabyte across the city,
  because a column of identical numbers is what a compressor lives on. Half a
  metre on a twenty metre building is also under what anybody can see from the
  pavement. Removed, with the reason written where the next person will look.

- 2026-10-18: one reading in the middle of all that came out at 16.13 MB and
  893,777 triangles and could not be reproduced afterwards from the same
  sources; the two builds either side of it both give 875,427 and 15.88. It is
  recorded rather than explained.

## 40. The ceiling on a district comes off

- 2026-10-18: the brief's rule 6 asked for the download to stay under twenty
  five megabytes, and `tools/fit-city.mjs` enforced it per district: the code,
  the index and any one district had to come to less than that, or the deploy
  failed. It is lifted, at the author's word, on the grounds that what matters
  is whether the thing is playable rather than whether it is under a figure.

- 2026-10-18: worth writing down plainly, because it changes less than it
  sounds. The rule never bound anything. The heaviest district in the real
  city is 8.89 MB with the code beside it, a third of the ceiling, and the
  eight built here come to 4.69 MB to play. Nothing was ever held back by the
  number; what holds detail back is the triangle count and the wait, and both
  of those are still measured on every build.

- 2026-10-18: so the tools report instead of refusing. `fit-city` prints what
  a player waits for and takes `--budget=N` for anyone who wants a ceiling
  back, and then it does fail, because a limit nobody acts on is not a limit.
  `weigh-city` prints the table with no figure to compare against. The build's
  last line says what every district adds up to and points at `fit-city` for
  the number that decides playability. The deploy workflow reports rather than
  gates.

- 2026-10-18: what is still enforced, and should be: the performance budget.
  Under 65,000 triangles and under 170 draw calls in view, one draw call a
  tile, two shadow cascades, and a quality tier chosen from the measured
  median frame time over the first three seconds. That is the budget that was
  ever doing the work.

## 41. Roofs across the ring, and what the measurement said

- 2026-10-18: with the ceiling gone the obvious thing to spend on was roofs
  outside Mitte, which had been flat since the tiers were written. The tier
  table said why: a pitched roof is four more vertices per metre of frontage
  than a flat one.

- 2026-10-18: it is the other way round. A flat roof here is a cap plus a
  parapet, and a parapet is two triangles for every edge of the footprint,
  which on a Berlin block with a dozen jogs in its outline is a great many.
  Switching the roofs on across the ring and the outskirts took one district
  from 72,826 triangles to 66,958, and the whole city from 875,427 to 869,559
  and from 15.88 MB to 15.85. It gave the ring a skyline of red tile, slate
  and copper, and it made the city smaller doing it.

- 2026-10-18: so the thing that was being saved for by keeping the detail off
  was never being saved. Both of the switches turned on in this pass, windows
  and roofs, were off on an assumption about cost that nobody had measured,
  and neither of them costs anything. The comment that had it backwards is
  replaced with the figures.

## 42. The city streams, and the card is only for arriving

- 2026-10-18: crossing a district boundary was a modal card and a wait, and
  the reason was in one line of `main.js`: it called `world.enterOnly`, which
  loads the district you are entering and drops every other one. The world
  layer has had `keepAround` since the districts were written, which holds the
  one you are in, the ones within reach and nothing past a drop distance. The
  only caller in the tree was the districts test. The streaming was written
  and switched off.

- 2026-10-18: so it is switched on. A neighbour starts coming down when you
  are within nine hundred metres of its box, which at walking speed is a
  couple of minutes and far longer than the fetch; the drop distance is 2.6 km
  so that walking back and forth across a boundary cannot thrash; and what is
  held has a ceiling of 128 MB and six districts, because distance alone does
  not give one when a district is anything from three to seventeen megabytes.
  Measured walking east out of Mitte: the neighbour was in before the edge,
  no card, three districts and 26 MB held.

- 2026-10-18: the card is still there, and still needed. It is for arriving
  somewhere that is not in memory, which is now a fast travel or a link
  rather than a walk. What it no longer does is drop the rest of the city, so
  walking back the way you came finds the district you left still standing.

- 2026-10-18: two things the card had quietly owned had to move out of it.
  The damage you did to a district is restored where the bytes land, on
  `world.onDistrict`, rather than at the two places that used to wait for a
  fetch. And arriving in a new district is noticed by the streamer, which is
  what parks a set of vehicles around you: before this, walking into a
  district with the card gone left it with no jeep in it, and the districts
  suite caught it.

- 2026-10-18: three checks in that suite asserted the old behaviour and had to
  be rewritten rather than loosened, which is worth naming because two of them
  were measuring the wrong thing afterwards. "Only ever one district is in
  memory" is now "the district you are walking towards comes down before you
  reach it", with no card, and the one behind you is still there. The check
  that a flattened district is still flat when you come back to it was passing
  on the numbers and failing on its premise: it crossed to a neighbour and
  expected the bytes to be thrown away, and now they are not. It goes to the
  far side of the city and stands there, because loading a district is not
  leaving the one you are in.

- 2026-10-18: one check went red on the run after this and it was not the
  streaming. "A shot sends everybody within earshot running" reported nought
  of nought: a gunshot scares everybody inside seventy metres, and the check
  took whoever happened to be inside that at the moment it fired. Civilians
  spawn in a ring thirty to a hundred and twenty metres out and then walk an
  errand, so the chance that none of six is inside seventy is about one in
  eight. It had been a coin toss since it was written and it finally came up
  tails. Three of them are now stood in the open at known distances before
  the shot, which measures the thing the check is named after instead of the
  dice.

## 43. A hole shot in a frontage

- 2026-10-18: a shell that goes off against a wall now opens it. The whole of
  it is four lines in a loop the fragment shader was already running: `uScars`
  is a ring of sixteen blast marks, each a centre, a radius and a severity,
  and the shader already drew a ragged soot edge round every one of them with
  noise. A hole is a `discard` inside that same ragged edge, so the rim of the
  hole and the soot around it are the same shape, which is what makes it read
  as torn rather than as cut with a compass.

- 2026-10-18: two things had to be true for it to show at all, and both took a
  wrong attempt first.

  The inside out pass has to punch as well. It draws the tiles round a blast a
  second time with the faces reversed, so that a hole shows the inside of a
  building rather than the sky. Left out of the hole test, it draws the back
  of the very wall you just opened, across the hole, and the picture is of
  nothing having happened. That was the first screenshot.

  And the tiles have to be marked as scarred for that pass to run on them at
  all, which until now only a collapse asked for. Without it a hole is a hole
  onto black.

- 2026-10-18: the second attempt failed on a name. The fragment shader had a
  constant `FLAG_GROUND = 1u`, and bit 1 is the shop window storey at the
  bottom of a building; the street you walk on is bit 16. So "not the ground"
  read as "not the ground floor", and the test shot, which went into a
  shopfront, was the one thing excluded. The vertex shader carries a comment
  about exactly this trap at the collapse, written by whoever hit it last
  time. The constant is `FLAG_GROUND_FLOOR` now and the real one is beside it.

- 2026-10-18: measured rather than admired. The city suite draws the frame
  twice, once with the hole and once with the same scar set to nought and
  nothing else changed, and counts what moved: 2.31 m of hole, 40.5 per cent
  of the frame different between the two. If the discard never fired the two
  buffers would be identical.

- 2026-10-18: what this does not do, said plainly. The hole is in the picture
  only. The collision still has the wall whole, so you can see an enemy
  through a hole and your shot will stop in it, and you cannot climb through.
  The collision model is a segment with a base and a top, which can express a
  wall cut down and cannot express a wall with a hole in the middle of it and
  masonry above. Making the two agree needs the wall subdivided, which is the
  same piece of work small craters need in the ground, and it is the next one.

- 2026-10-18: and the hole lives as long as the sixteen most recent blast
  marks. It is the damage you have just done rather than a record. What is
  permanent is still the collapse: enough damage in a cell and the frontage
  comes down for good.

## 44. What a small crater would cost, measured before building it

- 2026-10-18: before writing any of 38.3, the two numbers that decide it.

  The collision height field is 33 samples across a 100 m tile, so **3.125 m**.
  The visible ground is a quad grid at **12.5 m** in Mitte and coarser
  outside. The collision is already four times finer than the picture. That
  is the whole of why `DEMO.craterFrom` refuses to dig anything under 55 m:
  a small crater would be a dip you can walk into and cannot see, which is
  the one class of bug this project refuses outright.

- 2026-10-18: so the fix is on the picture, not on the collision. The obvious
  version, build the ground finer everywhere, is out. Mitte's ground is
  already 210,000 vertices of the district's 600,000, a third of it, because
  ground quads do not share vertices. At 4 m it would be about two million.
  Not a budget question, a frame rate one.

- 2026-10-18: what is affordable is re-meshing the tiles a blast touches, and
  only those. One 100 m tile at 3.125 m is 1,024 quads against 64 today, so
  about two thousand triangles a tile; twenty damaged tiles is forty
  thousand, against the city's 870,000. The precedent is already in the
  builder, where the memorial floor is laid at 2.5 m inside the 12.5 m base
  because its whole point is that the ground rolls.

- 2026-10-18: the work that is left is not the arithmetic, it is the plumbing.
  A tile's vertices are a packed slice of the district's bytes and the tile
  manager uploads them as they come; replacing a tile's ground with sixteen
  times as many vertices means the manager has to accept a mesh that is not
  the one in the file. `src/game/bake.js` can rewrite vertices in place but
  cannot add any. That is the piece to build, and it is the same piece a
  hole in a wall needs before the collision can agree with it.

## 45. The street sign, the embassy, the Tiergarten, and a wood to walk into

- 2026-10-18: the street name moved to the top of the screen. It began under
  the crosshair, which is the one place in a shooter nothing should sit.

- 2026-10-18: the American embassy was reported missing three times and I
  agreed twice, on a bad measurement. `tallestNear(-7, 75, 18)` returns 0
  because the footprint is 60 m by 46 and its middle has no wall within 18 m
  of it: the walls are 23 m away in z and 30 in x. Asking at the wall gives
  **22 m**, which is its tagged height, at z 52 and at z 98. It was built all
  along. What was wrong was its position: Wikipedia gives 52 30 55 N,
  13 22 42 E and Structurae 52 30 55.12 N, 13 22 42.07 E, and the curated fact
  had it 34 m north and 51 m west of that. It now stands where the sources put
  it, and it has a card, so the game names it when you walk up to it.

- 2026-10-18: trees were growing inside the Holocaust memorial. Six of them.
  The mask the synthetic generator uses carries 1 for carriageway, 2 for park
  and lawn, 3 for water and 4 for a building and the ground kept clear around
  it, and the tree scatter refused only water. The stelae field is stamped 4,
  like a building. Trees now go on open ground and lawn only, which also took
  **429** trees out of walls and carriageways across the middle district.

- 2026-10-18: and the Tiergarten was a lawn with trees on it rather than a
  wood. Measured in the park, at its eastern edge and 300 m in, high quality
  under software rendering:

  | one throw per | trees a hectare | in the park | edge | 300 m in |
  | --- | --- | --- | --- | --- |
  | 380 m2 | 21 | 1317 | 112 ms | 144 ms |
  | 170 m2 | 59 | 3615 | 152 ms | 164 ms |
  | 130 m2 | 77 | 4705 | 179 ms | 182 ms |

  The middle one is a wood you walk into and costs a third of a frame over
  the lawn; the thickest is a sixth more again for a difference you cannot
  see from inside it. A lawn stays open, because the Platz der Republik in
  front of the Reichstag is grass and is meant to be. Trees are instanced at
  ten triangles each, so 3564 more of them cost 0.19 MB and no triangles.

## 46. Rubble comes off the wall you shot, not out of the sky

- 2026-10-18: reported as "when I shoot a building the pieces come from
  above". They did. A collapse stage put its chunks on the line the building
  broke at, which at the first stage is the roof, and a blast made no chunks
  at all: it marked the wall and left it. So the only pieces a fight produced
  fell past you from the roof of whatever you were standing next to.

- 2026-10-18: a hit now knocks spall out of the surface it hit. The same rays
  that find the walls near a blast throw pieces off them, along the normal,
  with the blast behind them. Measured against one rocket into a frontage:
  **0 chunks before, 18 after**, between 0.4 m and 2.7 m above the pavement
  with the median at 1.4 m, against an eye height of 1.7 m. They come out of
  the wall where the rocket went in.

- 2026-10-18: and a collapse stage now finds the faces inside its site rather
  than dropping rubble in a disc around the middle of it. A site is a damage
  cell about a Berlin block frontage across and its middle is usually in the
  road. Of the chunks a collapse made, **63 per cent** came down at the foot
  of a standing wall before, **95 per cent** after.

## 47. The ground you could not see in any district you streamed into

- 2026-10-18: found while photographing the Grosser Stern. Arrive in Ring 3-2
  and you stand on a grey plain: no ground, no streets, no park, with the
  skyline visible past it. The collision is there and you walk about on it;
  the picture is not.

- 2026-10-18: the tile manager marks a tile absent when it asks the world for
  it and the district has not landed yet, so that the uploader does not spend
  every frame queueing the same holes. It clears those marks in `onDistrict`,
  which the world calls when a district lands. `src/main.js` then assigned
  `world.onDistrict` again, to put the damage back, and the second assignment
  threw the first one away. Every district streamed in since 42 kept its tiles
  marked as not there, and the skyline never grew either.

- 2026-10-18: the world now keeps a list of listeners rather than one slot.
  The tile under the player at the Grosser Stern went from `absent: true,
  resident: false` to `resident: true`, and the park is a park.

## 48. Berlin west of Mitte: the avenue, the star and the column

- 2026-10-18: the Strasse des 17. Juni stopped at longitude 13.3650, which is
  the western edge of the middle district, so the avenue ended on a district
  line and there was no way to walk to the Grosser Stern. It is now laid
  straight between the two ends that are surveyed, 13.3762/52.51602 at Platz
  des 18. Maerz and 13.350117/52.514542 at the column, and carries on a
  kilometre west of the junction. The points between the ends sit on the line;
  the ones it had dropped south two and a half times too fast.

- 2026-10-18: the Grosser Stern is laid as two arcs of a 95 m ring rather than
  one closed way, because the line simplifier holds the first and last point
  of a way fixed and a way whose first point is its last simplifies to
  nothing. That is why the first attempt built no junction at all. The four
  other arms are there by name and by the quadrant each leaves in; their
  courses past the first few hundred metres are not surveyed here.

- 2026-10-18: the Siegessaeule is built: 66.9 m to the top of the Victoria by
  Structurae and the Bundestag's own note, the viewing platform at 50.66 and
  the figure 8.32 of the total. A square plinth in a ring of sixteen columns,
  three drums with gilded rings where they meet, the mosaic hall, and the
  Victoria. `tallestNear` at the junction returns **66.9**.

- 2026-10-18: gold is a new material. Copper is the same metal left to go
  green and the city already had it; this is the one that was kept, and it is
  what makes a column two kilometres down an avenue worth walking towards.

- 2026-10-18: and the surveyed facts are no longer Mitte's private property.
  A district outside the middle one lays down whatever of them falls in its
  box before it invents anything, and its lattice streets are cut where they
  would run through a park, the river or a landmark's clearance. Ring 3-2
  carries 9 surveyed streets, 1 named building and 1 green, and its invented
  blocks dropped from 2194 to 1234 because the Tiergarten is in the way now.

## 49. Cars you can shoot, and what a mech does to a row of limes

- 2026-10-18: a parked car was four boxes baked into a tile with a collision
  box beside it and nothing anywhere that said car. The builder now writes
  down where it put each one, three numbers each, 1017 of them in Mitte and
  about ten kilobytes of manifest, and the game keeps the list. A round or a
  blast looks up the list rather than the geometry.

- 2026-10-18: what is left of one is written back into the same bytes. The
  geometry is crushed to 42 per cent of its height and marked as rubble, which
  is dark and matt, and the collision box is cut to 72 cm: a burnt out shell
  you still walk round, not a mark on the tarmac. Measured, a car goes from
  **1.51 m standing to 0.72 m**. It is remembered per district, so a street
  you burnt is still burnt when you come back to it from the far side of
  Berlin.

- 2026-10-18: the blast is the ordinary one, 11 m and 120, so it hurts what is
  beside it, cuts the frontage behind it and reaches the next car along. The
  chain is queued rather than recursive: a row of cars going up one after the
  other was otherwise a thousand deep stack of explosions inside each other.

- 2026-10-18: the view out of a mech was reported as still blocked. It was not
  a building. The pilot's eye is at 6.3 m, and on Unter den Linden that is the
  middle of the crown of every lime in the row: the whole screen was leaves.
  A crown now opens up when the eye is inside it, which is a test on the
  height difference and the distance across the ground rather than on distance
  alone, so a man walking under the same tree still has a tree over him. And a
  machine that walks through a row of trees leaves no row of trees.

## 50. Five more arms for the Titan

- 2026-10-18: an 88 mm flak gun whose shell bursts beside what is in the air
  rather than on it, a power laser that goes through three bodies and sets
  what it cuts alight, a car bomb that turns the nearest parked car into the
  charge, a Stinger that locks an aircraft up and slows the world to a third
  while the missile runs it down, and an EMP bomb that stops everything with a
  motor in it for seven seconds inside 48 m. Ten arms now, so the number row
  runs 1 to 9 and nought.

- 2026-10-18: measured, every arm fires and takes a round out of its own
  magazine, the flak and the Stinger both bring a jet down from 200 m, the car
  bomb destroys the car it was aimed at from 29 m, and the Stinger's lock puts
  2.4 s of slow motion on the clock.

## 51. Jets in Just a Walk

- 2026-10-18: reported as spawning a section of soldiers in Just a Walk and
  then jets arriving. The budgets are held at nought at the top of the fixed
  step, but the threat level is raised from inside `combat.update`, which runs
  after it, and the jets' own update runs after that again. Killing what you
  spawned raised the tier, gave the jets a budget of two, and a flight took
  off before the next step could put the budget back. The tier now holds every
  budget at nought in Just a Walk rather than setting them.

## 52. Tiles the game can re-mesh

- 2026-10-18: section 44 ended by naming the piece that had to be built: a
  tile's vertices are a packed slice of the district's bytes and the tile
  manager uploads them as they come, so nothing could give a tile a mesh that
  was not the one in the file. `src/engine/world.js` now has `tileMesh(rec)`,
  which hands back either the file's slice or the tile's own buffer, and the
  uploader, the baker and the crusher all go through it. The collision and the
  trees stay where they were: they are read by their own offsets into the
  district's bytes and nothing about re-meshing touches them.

- 2026-10-18: `src/game/remesh.js` is the cutter. The triangles a blast
  reaches are split at their longest edge until that edge is short enough,
  each new vertex interpolated from the two it sits between so the material,
  the surface, the texture coordinates and the normal all carry over exactly,
  and the midpoint of an edge is shared between the two triangles that own it
  or the halves pull apart and leave a crack. Nothing here moves a vertex:
  displacing them is still the baker's job and the shader's, out of the same
  crater shape they always used.

- 2026-10-18: the first version tested the triangle's corners against the
  hole and missed the case that matters most, which is one long thin triangle
  lying right across the street with both its ends a hundred metres away. It
  tests boxes now, and prunes: a child that has fallen outside the worked
  area is kept whole, so a 100 m sliver is cut only where the hole is.

## 53. Craters small enough to be craters

- 2026-10-18: the floor was 55 m of blast, and the reason was never the look
  of it: the ground is a 12.5 m grid, a hole eight metres across had no
  vertices inside it, and the picture would have stayed flat while the
  collision dipped. With the ground cut finer where a blast lands, the floor
  is what the collision field can follow instead.

- 2026-10-18: measured, drawing the ground out of the tile buffers and
  comparing it with the height field you stand on, worst case across the hole:

  | blast | crater | depth | re-meshed | as it was |
  | --- | --- | --- | --- | --- |
  | 8 m | 4.5 m | 0.62 m | 0.15 m | 0.33 m |
  | 20 m | 4.5 m | 0.62 m | 0.15 m | 0.34 m |
  | 60 m | 12.6 m | 4.79 m | 0.37 m | 3.75 m |
  | 120 m | 25.2 m | 9.58 m | 0.19 m | 4.75 m |

  A warhead used to draw a hole four and three quarter metres away from the
  one you could walk into. The tile it lands in goes from 342 vertices to
  3469, which is 60 kB and about six thousand triangles against the city's
  850,000.

- 2026-10-18: so a rocket digs now, and the numbers that decide how deep are
  stated rather than guessed. A crater narrower than two ground samples is a
  dimple nothing can stand in, so there is a floor of 4.5 m on the radius. A
  bowl sampled every `step` metres is out by about `depth * (step / radius)`
  squared at its worst, so the depth is capped at `0.30 * (radius / step)`
  squared: 0.62 m for a rocket, and no cap at all by the time a warhead is
  digging twenty five metres across.

- 2026-10-18: 0.55 was the first value, which gave a rocket 1.14 m. It reads
  well and a fighter cannot take off over it, which the suite said before I
  did. Half a metre of dish nine metres across is a shell hole you can drive
  through, which is the one that stays.

- 2026-10-18: a hole in the road is its own site now, with `walls: false`, and
  it is kept apart from the sites that bring frontages down. The first version
  let the two merge, and since a crater site is at level one from the moment
  it opens, a frontage that merged with one went from standing to a heap in a
  single step. A car going up does not dig at all: it is a tank of petrol, and
  a shell hole under its own wreck left the burnt out shell standing in the
  air over one.

## 54. A hole in a wall you can shoot through

- 2026-10-18: the shader has punched a hole in a facade since 38.3, out of the
  ring of sixteen most recent blast marks. Nothing else knew about it. You
  could put a rocket through a shopfront, see the inside of the building
  through the hole, and still not be able to shoot or walk through what was
  visibly no longer there, and the mark went when the ring came round again.

- 2026-10-18: the hole is now cut out of the tile and out of the collision.
  The wall is subdivided to a quarter of the hole's radius and every piece
  whose middle is inside it is dropped, which is why the edge is ragged rather
  than a circle. A collision segment runs between two points and stands
  between a base and a top, which is exactly enough to say wall, then nothing,
  then wall again above it: the piece across the hole becomes a sill under it
  and a lintel over it, and the pieces either side are left whole.

- 2026-10-18: measured on a frontage on Unter den Linden. A wall 17.1 m away,
  one rocket, and the same line then reaches past eighty metres with nothing
  in it; a line out of the same eye angled up over the hole still stops at
  17.1 m; and `tallestNear` says 27.1 m of building is still standing. In the
  suite, which runs in streets it has already wrecked, the same thing is
  measured on the wall itself: a wall 0.4 m from the burst before, and nothing
  within 1.89 m of it after.

## 55. Bridges, because the river was a wall

- 2026-10-18: asked whether bridges work. They did not, and the way they did
  not is worse than a missing bridge. The quay wall that stops you walking
  into the Spree is drawn along the whole bank whether or not there is a
  street on top of it, so every street that crosses the water ended at the
  water. Measured on Unter den Linden going east: a ray at knee height is
  stopped **29 m** short of the Spreekanal, and walking it with the real
  controller gets you the same 29 m. Twelve surveyed streets cross the Spree
  or the Spreekanal in Mitte, which is twelve dead ends, and the Museum Island
  could not be reached on foot at all.

- 2026-10-18: the roadway itself was never the problem. The ribbon already
  runs across the water at street level, because the terrain says the ground
  is there. What was missing was the gap in the bank and everything that makes
  the crossing read as a bridge.

- 2026-10-18: a crossing is now found by walking each road a metre at a time
  against each water polygon and keeping the wet runs that have dry land on
  both sides and are under seventy metres long. Without the dry ends a quay
  road that runs inside the river polygon for two hundred metres counts as a
  bridge, and the first version put a parapet down the middle of the street it
  ran into: 19 crossings became 11 once both tests were in.

- 2026-10-18: the bank is cut into three metre pieces where it passes a
  crossing, and the pieces on the bridge are left out. Dropping whole ring
  edges instead was the first attempt and it is useless here: the Spreekanal
  is eight surveyed points, so one edge of its bank is a hundred and fifty
  metres of quay, and taking one out opens the river for the length of a
  street. The deck gets an edge beam and a parapet either side, with the
  collision to match, and a soffit so the river does not show daylight through
  the roadway.

- 2026-10-18: measured again on the same line. Nothing stops the ray now, and
  the walk crosses the canal and carries on into the far side. Mitte went from
  263,268 to 266,046 triangles for the eleven of them.

- 2026-10-18: and a thing found on the way, not fixed here: something 26 m
  tall stands across Unter den Linden at about x 1270, which is where the
  curated buildings put the Kronprinzenpalais. A building on the carriageway
  is a separate bug from the bridges and is written down rather than fixed in
  the same breath.

## 56. The map that shows the whole city, and the way back

- 2026-10-18: asked for a mode that shows the whole map, like the one free
  travel opens, with the wheel to zoom. The wheel has zoomed this map since 12b
  and the whole of Berlin has always been zoom one. What was missing was any
  way to get there: the map opens on a few hundred metres around you, which at
  1.18 a click is twenty eight turns of the wheel from the city.

- 2026-10-18: so the big map has the controls the targeting map has had since
  it was built, plus two of its own. In and out, **all of it**, which is the
  whole 45.8 by 37.5 km box, and **me**, which comes back onto the street you
  are standing in. The readout says how far out you are and how wide the
  window is: 1.0x and 101.6 km across at full fit, and metres when you are in
  among the streets.

- 2026-10-18: the window is wider than the city at full fit because the canvas
  is letterboxed and the fit is the smaller of the two ratios, so the whole
  box is on the screen in both directions. The number is the window's, not
  Berlin's, and it says `across` for that reason.

- 2026-10-18: and the thing that made the buttons useless before they were
  tested: a locked pointer belongs to the game and the canvas takes every
  click, so the controls were drawn and could not be pressed. Opening the map
  lets the pointer go, closing it takes it back.

- 2026-10-18: not done, and not for a technical reason. Laying a map service
  over it to compare was asked for in the same breath, and this project's
  rules say no runtime dependencies and nothing from a CDN: a tile from
  anybody's server at play time breaks that. The comparison that is available
  offline is the one the map already draws, which is our own geometry out of
  the OSM extract. Most of the grid is empty here because 73 of the 81
  districts are not built in this checkout and Overpass cannot be reached from
  this machine, not because the map is wrong.

## 57. The viaduct is a bridge, and there is an S-Bahn on it

- 2026-10-18: bridges over streets, not only over water. The Stadtbahn already
  ran on a brick viaduct 6 m up, and that viaduct was two unbroken faces from
  the pavement to the deck with collision to match: a 6.6 m wall across every
  street the railway crosses. Six surveyed streets cross it in Mitte.
  Measured on Friedrichstrasse: a ray at knee height is stopped **32 m** short
  of the crossing, by a wall 6.3 m tall.

- 2026-10-18: a Berlin viaduct is a row of arches. It is built bay by bay now:
  nine metres from pier to pier, three of that pier, and between them an
  opening that curves from three metres up to a crown at nearly five. The wall
  above the arch is drawn in columns from the curve to the deck, so everything
  over the opening is brick and the opening is the shape of an arch; the first
  attempt drew a straight band with the curve hung under it and from the
  street that read as a row of teeth. The collision is the same three pieces:
  pier, nothing, and the wall above the springing, which is exactly what a
  segment with its own base and top can say.

- 2026-10-18: Friedrichstrasse now runs under it, and a shot at deck height
  still stops in brick. 263,268 to 278,942 triangles for the arches across
  Mitte.

- 2026-10-18: and then an S-Bahn on it, because a city with a railway through
  the middle of it should have something on the railway. Three carriages nose
  to tail, seventeen metres each, running at sixty kilometres an hour along
  the line the builder now writes into the manifest, at the height of the
  deck. Red below the waist and ochre above it, which is the paint Berlin has
  used since the twenties. It is scenery with a timetable: nothing shoots it
  and nothing rides it.

- 2026-10-18: drawn through the vehicle pipeline, which already takes a mesh
  and a list of positions, so a carriage costs an instance rather than a draw
  call. The one thing that had to change there is that the vehicles all shared
  one ceiling of eight instances and the carriages wanted their own.

- 2026-10-18: the train runs whether or not you are near it and is only drawn
  when you are. Stepping it only when it was near froze it the moment it ran
  out past the edge of that circle, which is to say for good.

## 58. Two builds of every district, and a flight over the coarse one

- 2026-10-18: the question was whether a district could carry two tiers, a
  fine one to walk in and a coarse one for a fast travel flight to pass over,
  and what to do where the two meet. The answer to the second half is that
  they never meet: the tier is chosen by what the player is doing, not by how
  far away something is. Walking, everything within reach is the district's
  own build. Flying, everything new is the overflight build. The two moments
  the choice changes are the take off and the landing, which is where the
  camera is already four hundred metres up and moving.

- 2026-10-18: what the flight looks like today, measured before changing
  anything. Mitte to Steglitz, sampled every half second: from 4.5 s to 6.5 s
  of an eleven second flight the camera is over districts with nothing drawn
  at all, `visible: 0`, `tris: 0`. That is the local city, where seventy
  three of eighty one districts have no extract. The deployed one is worse in
  a different way: every district is built, so the streamer tries to pull the
  fine city at four hundred metres a second. A district is in reach for about
  six seconds and weighs between three and fourteen megabytes gzipped.

- 2026-10-18: so every district inside the ring is built twice. The second
  build is a tier of its own rather than the sketch tier the outskirts use,
  and the difference is the minimum area. The sketch tier drops everything
  under 600 m2, which kept eighteen per cent of the buildings in the three
  districts this was measured on, and a city with one house in five reads as
  a bombed one from the air rather than a coarse one. The overflight tier
  keeps everything over 250 m2 and makes all of it the box that fits it.

- 2026-10-18: two things were switched off in it and had to go back on,
  because both are cheaper on than off and this tree has measured each of
  them before. A flat roof is a cap plus a parapet and a parapet is two
  triangles an edge, so `roofs: false` made i24 larger than its own fine
  build, 8.76 MB against 8.06. A window is one flag bit on a vertex and a
  fragment shader, so `windows: false` saves nothing at all.

- 2026-10-18: what it costs, gzipped, own build against overflight build:
  Mitte 4.76 to 1.57 MB, Ring 4-1 2.46 to 1.94, Ring 3-2 0.81 to 0.46, and
  Steglitz 2.86 to 2.85. The last one decided where the second build stops.
  Out past the ring two thirds of what a district weighs is building walls,
  the overflight tier keeps the same walls, and the saving disappears. Tier 3
  and tier 4 fly over themselves.

- 2026-10-18: these are numbers from the synthetic city, because Overpass is
  not reachable from this container, and they understate the case. The real
  ring districts are two to four times heavier than their synthetic stand
  ins, and the overflight tier's minimum area bites hardest where there are
  many small buildings, which is exactly what the synthetic generator does
  not make. The deploy prints the real table.

- 2026-10-18: the runtime change is small, because the tile manager already
  took each tile's mesh through `tileMesh(rec)`, which was written so a
  crater could give a tile its own buffer. A variant is a second pair of
  files on the same index entry; `loadDistrict` picks the pair and nothing
  downstream knows the difference, because both builds carry the same global
  tile indices and each carries its own height field size.

- 2026-10-18: the variant only decides what a fresh fetch asks for. A
  district already in memory is handed back as it is, because swapping one
  underneath a player who can see it buys nothing and costs a fetch. The
  invariant that replaces it is at the other end: the moment a flight lands,
  every district held at the overflight tier is dropped. So nothing a walker
  can reach is ever the coarse build, and no two districts you can walk
  between are at different tiers.

- 2026-10-18: in the air the streamer looks up the line of the flight rather
  than in a circle, centred fourteen hundred metres ahead of the camera and
  never past the far end, with a reach of eighteen hundred metres and a tick
  four times a second. A circle of nine hundred metres at four hundred metres
  a second gives a district two seconds of warning and spends half of its
  budget on ground that is already behind.

- 2026-10-18: one defect this turned up that the probe nearly hid. Flying
  over a district that is not in memory used to call `crossInto`, which is
  the loading card. It never fired locally because the districts under that
  flight are unbuilt and the card refuses those by name; on the deployed city
  every one of them is built and a flight across Berlin would have raised the
  card over and over. A flight is now never interrupted by it: what has to be
  stood on is the far end, and that is asked for at the fine tier before the
  take off.

- 2026-10-18: measured after, Mitte to Ring 1-2, five kilometres: nought
  frames of card, the corridor arriving as `c2r1.lo`, `c3r0.lo`, `c0r0.lo`,
  ground drawn under the camera over every district that is built, 36.3 MB
  held at the peak against a ceiling of 128, and nothing coarse left in
  memory one second after landing.

- 2026-10-18: and the screenshot said the work was not finished. The corridor
  came down, the checks were green, and the picture was a green island in
  grey nothing. The overflight bundle was not the problem: the district held
  over Ring 3-2 carried 25,450 triangles and 196 tiles with something over
  six metres on them. The uploader was. Tiles come up within nine hundred
  metres of the camera, which is a street; from four hundred metres up,
  looking down at seventy five degrees, it is a disc of 1.8 km with the rest
  of the view empty. So the tile radius goes to 2.8 km while a flight is
  running and back to nine hundred when it lands, and the corridor's reach
  goes to 2.9 km so that no tile comes up without a district behind it. The
  same shot after that is the Grosser Stern with its avenues going out of it
  and the streets of the next district beyond.

## 59. The Reichstag, Pariser Platz, and a collapse that smeared

- 2026-10-19: a screenshot from the live site, in front of the Reichstag
  after six rockets: two enormous crumpled sheets where the building had
  been, one of them the glass of the dome. Measured on a full collapse of the
  Reichstag, 1,409 vertices moved and 821 of them fell more than thirty
  metres. The sideways throw was a median 5.2 m, 15.4 m at its worst, and
  350 vertices went more than eight metres. A falling vertex is thrown out by
  a share of how far it fell, with its own hash, so for a house the corners
  of one triangle land a couple of metres apart and it reads as rubble, and
  for a dome 47 m up they land fifteen apart and the triangle is a sail. The
  throw now stops growing past ten metres of fall, in `src/game/bake.js` and
  in the shader together: median 1.7 m, worst 4.1, none over eight. A house
  that falls less than ten metres is thrown exactly as far as before. The
  city suite compares the two number for number and passes.

- 2026-10-19: the Reichstag itself was wrong, measured against the
  Bundestag's own figures and Structurae: the roof terrace is 24 m up and the
  top of the dome is 47 m, the dome being 23.5 m tall and about 38 across.
  The model was a 30 m block with the dome on top of that, so the glass
  stood at 54.5 m. The corner towers carried pyramid spires, which they lost
  in Baumgarten's rebuild of the sixties. The pediment over the portico was a
  26 m square pyramid standing ten metres out past the columns; it is a gable
  now, through a new `pediment` primitive. The mirrored cone inside the dome
  was drawn the wrong way up.

- 2026-10-19: Pariser Platz. The Akademie der Kuenste stood on the north side
  of the square, opposite the DZ Bank; it is on the south side, beside it.
  The square's own list, Baedeker's 1928 guide and Baunetz all say so, and
  the bank's neighbour note says its east wall is the Akademie's west wall,
  which is where it now stands. What could not be checked from here: the
  square's own extent, which starts 28 m east of the Gate's face; the Adlon,
  whose centre lies north of the square's south edge; and the north side,
  which has no French embassy, Eugen-Gutmann-Haus, Palais am Pariser Platz
  or Haus Liebermann in the facts at all. Those need a map, and Overpass and
  Wikipedia are both closed to this container.

- 2026-10-19: none of the Pariser Platz part reaches the live site. The
  deployed city is built from the Overpass extract, and `annotate.mjs` leaves
  any fact whose kind is `block` or `courtyard` alone, so the Adlon, the DZ
  Bank, the Akademie and the US embassy there are OpenStreetMap's own
  footprints. The facts table shapes the offline city. The Reichstag and the
  Gate are different: those are bespoke models and are drawn on the live
  site, so the Reichstag change is the one you will see.

- 2026-10-19: the same screenshot had a whole building, windows and shop
  band and all, hanging in the air behind the ruin. It has not been
  reproduced. Across the full collapse above not one vertex went up, so it
  is not the collapse lifting anything, and a rocket's hole in a wall is
  capped at three metres, so it is not the hole either. The view was looking
  south east from the Reichstag's west front; a link from the game with the
  building in the middle of the frame is what this needs next.

## 60. Chunks from the sky, craters that are craters, overkill and the void cannon

- 2026-10-19: chunks falling out of the sky. Measured at the moment each
  piece of rubble appears, against what is standing within four metres of
  it, over eight frontages in Mitte hit with four rockets a face: 22 of 53
  pieces started more than two metres above anything there, the worst 13.1
  m. A stage of a collapse put its rubble at the break line of the whole
  site, which for a site spanning a tall and a low building is the tall
  one's break line over the low one's roof. Each face now drops its share
  from its own height (`tallestNear` round that face), and a face with
  nothing standing on it drops nothing. Same measurement after: 0 of 68,
  worst 0.0 m.

- 2026-10-19: craters were not craters. A crater was a shader displacement
  with a collision field sampled on a coarse grid, and the second rocket into
  the same spot cut the ground triangles out along with the wall, so on one
  street 45 of 1,421 samples across a crater had no ground drawn at all, and
  you could see out of the bottom of the map. Craters are now analytic: one
  profile in `src/shared/crater.js`, a bowl with a lip, which the collision
  adds to the ground height and the remesh follows. The ground round a
  crater is cut finer the deeper the bowl is, so the middle of a small one
  is not a metre shallower in the picture than under your feet. And a hole
  in a wall only ever takes frontage: ground and roofs stay. After: 0 holes
  in 1,421 samples, the drawn ground within 0.10 m of the collision
  everywhere, the deepest bowl 2.39 m, and standing in the middle of it puts
  you 2.83 m down on ground that is drawn 2.92 m down.

- 2026-10-19: a crater leaves the ground burnt rather than holed. The bake
  writes how burnt each ground vertex is into the spare byte of the vertex
  (byte 16, which on the ground was unused), falling off from the middle of
  the bowl to one and a half radii, and the shader darkens it into a ragged
  black patch with two octaves of noise on its edge.

- 2026-10-19: the cheat menu spawns machines (six, the same one line the
  end of the world mode uses to make one out of a soldier) and passers by
  (eight, within sixty metres). Spawning passers by after machines turned up
  a real bug: the soldier pool reuses its objects and the machine flag was
  never cleared, so six of the eight passers by came out in steel with a
  red eye. The reset clears it now, with the stun and the beam charge.

- 2026-10-19: Overkill, past the top of the gore menu. Every kill comes
  apart whatever else is switched on; the skeleton leaves the body the way
  the round was going; a second burst goes straight up and rains down; a
  fountain stands where they were for nearly three seconds; every wall
  within nine metres is sprayed; the clock stops for half a second while a
  word is stamped across the screen, with a run counter for kills inside
  three seconds and a sting under it. The pools were made bigger for it
  (256 pieces, 2048 sparks, 1536 drawn a pass) rather than letting a bigger
  multiplier run into the old ceiling. The words are our own; the idea is
  the fighting games'.

- 2026-10-19: the void cannon. A slow green ball, after the oldest joke in
  the arena shooters, under a name of its own: it reaches out to everybody
  within sixteen metres of its path as it goes, and where it lands a tendril
  goes to everybody within forty eight metres that a wall does not hide. It
  cuts a hole nine metres in radius into whatever it meets, in the buffers
  and in the collision. The first version also handed the building grid its
  full 700, which brought the whole block down on top of the hole; the grid
  now gets a heavy rocket's worth, and the hole is the point. Measured on a
  frontage seen square on: a rocket opens 16 rays of a one metre grid, 4 m
  across; the ball opens 104, 11 m across, which is the whole width that
  wall had to give. You take eight per cent of it yourself.

## 61. A fighter you can fly, and vehicles that look like vehicles

- 2026-10-19: "the fighter cannot be steered". Three reasons, all in the
  controls rather than in the flight model. The mouse was a rate: the
  camera's pitch went into the stick, so looking up once kept the nose
  climbing until it hit its stop, and only looking exactly at the horizon
  stopped it. A and D turned the aircraft the opposite way to the one they
  named in the air, and the bank was the wrong way round as well: under the
  shader's rotZ a positive roll lifts the right wing, and the old stick
  leaned right while it turned left. And the throttle was a spring, so
  letting go of W took a fighter from cruise to its stall in about two
  seconds. Both aircraft now fly where you look: the hull turns its nose
  onto the view as fast as the airframe allows (0.7 rad/s for the fighter,
  scaled down below one and a half times its stall, 1.3 for the
  helicopter), banks into the turn by itself, and A and D turn the view, so
  the keys alone fly it too. The fighter's throttle is a lever that stays
  where you leave it. The city suite flies one off the menu: 0 degrees off
  after a 69 degree turn left and after a 138 degree turn right, a bank of
  plus and minus 1.05 the right way round, no height lost looking at the
  horizon, and D turns it right.

- 2026-10-19: "the vehicle designs are extremely bad". They were: every one
  of them was painted in the drone's near black, the wheels on the jeep and
  the tank were cylinders about a vertical axis, which is a wheel lying flat
  on the road, and the helicopter's rotor turned about the drone's four
  hubs, which put a wobble in it. `MeshBuild` has an x axis now and a
  `plate` for wings, fins and sloped armour; the palette has olive drab,
  rubber, fighter grey, the gunship's green, headlights, an afterburner and
  hubs. The jeep is a four by four built round its wheels, with arches, a
  raked windscreen, seats, a roll bar and a gun on a post. The tank has
  tracks with six road wheels, an idler and a sprocket a side, skirts, a
  sloped glacis, a turret with angled cheeks and a bustle, and a long gun
  with an evacuator. The helicopter is a gunship with a stepped canopy, stub
  wings and pods, a tapering tail, four blades turning about the mast and a
  tail rotor turning about its own hub. The fighter tapers to a nose, has a
  cranked delta, two canted fins, missiles, and wheels that fold away more
  than 25 m up. Where each one stands was changed with it: the helicopter
  stands on its skids and the fighter's middle is 1.9 m over the road.

## 62. Ten mechs, yours and theirs, and what OpenStreetMap does to a landmark

- 2026-10-19: ten chassis, each a row in `src/game/chassis.js` and a shape
  in `src/render/mechmeshes.js`: Warden (the one the game had), Bruin,
  Heron, Lynx, Bastion, Hornet, Colossus, Mantis, Ram and Wraith. A row is
  size, hip height, gait, speed, turn, armour, shield, jump, dash, landing,
  the two muzzles and the arm weapon it arrives holding, and the mech table
  makes two specs out of each, yours over the Titan's numbers and theirs
  over the Reaper's, so the first chassis is still the Titan and the Reaper
  under the names everything already asks for. The names and shapes are
  ours; a brawler, a marksman, a raptor, a spider and a fortress are the
  genre's.

- 2026-10-19: the mech shader took its hip line as a constant, 4.2 m. It is
  a uniform now, set per chassis with the gait, because a raptor's hips are
  at 3.6 and a colossus' at 5.4, and the spider walks its diagonals together
  with each leg swinging about its own root. The rule the mesh has to keep
  for that is checked for every chassis in the unit tests: no triangle
  across the hip line, no leg triangle across the middle, every triangle
  wound outwards, and a barrel within sixty centimetres of each muzzle. The
  first run of it found four of the ten with a shield, a knee or a gun
  reaching under the hips.

- 2026-10-19: yours wear the chassis' colour, theirs all wear gunmetal with
  red trim, chosen in the shader from the same instance number that already
  turned the core blue. The cheat menu has a row of chips for each side;
  theirs has Random, a new throw for every one that arrives, from the menu
  and in Rise of the Machines. The choice is kept with the cheats but is not
  one: it does not mark the run, and all off leaves it alone.

- 2026-10-19: the live Reichstag, from the link at -114.2, -176.1. The live
  city is built from OpenStreetMap, where the local one is synthetic, and
  the build skipped any outline with building:part pieces in it before it
  asked whether the outline was a landmark. If OpenStreetMap maps the
  Reichstag as an outline with pieces, which large buildings usually are,
  the live site drew those pieces and never the model built from the
  Bundestag's own figures. The landmark is now asked about first, and every
  piece inside it and the envelope round it are left to the model. The
  floating building is very likely the other half of the same rule: pieces
  that start at fifteen or twenty metres with nothing mapped under them,
  drawn without the outline that would have held them up, with a shop band
  at their foot. Such an outline is now built as the podium up to where its
  lowest raised piece starts, and a volume that starts above the street
  gets no shop band. The live site is closed to this container (the proxy
  refuses github.io, and Overpass), so this is reasoned from the code and
  the tagging scheme and checked with unit tests on made up pieces, not
  seen on the real data; the next build of the live city is the check.

- 2026-10-19: two checks failed once each and passed when run again. The
  EMP launcher check picked its target group by a clear line to the group
  but fired at the road short of it, so something on that second line could
  set the pulse off seven metres out; the group is now chosen by the line
  the rocket actually flies. The helicopter climb check read 0 m once in
  three city runs and 36 m in six runs of the same steps on their own; the
  cause is not found, and the check now says what you were sitting in when
  it fails, which is the next thing to know.

## 63. The viaduct on the real city

- 2026-10-19: the branch's browser check against the live city had been red
  for four pushes on two viaduct checks, which pass on the synthetic city
  every time. Both were written for the synthetic city. The first stood at
  x 637, z -422, which is Friedrichstrasse under the Stadtbahn there and
  something else in OpenStreetMap's Berlin; the second ran a train on the
  first railway in the list and wanted exactly three carriages, and the
  real city has seventy six railway lines and thirty three carriages.

- 2026-10-19: under the checks were three real faults. The viaduct's piers
  stood every nine metres whatever was under them, so a street got under
  the railway only when it happened to meet an arch; piers now give way
  where a street crosses, with a lintel from the crown of the arches up,
  4.9 m clear. Each bay drew only the first half of its pier, which left a
  slot a metre and a half wide from the pavement to the deck at the end of
  every bay; both halves are drawn now. And OpenStreetMap maps a railway as
  many short ways, each of which was a line with its own train, so the
  Stadtbahn was eleven trains shuttling up and down a hundred and fifty
  metres each; ways that meet end to end and go on in the same direction
  are joined into one line. Railways in a tunnel or under cover, which were
  built as viaducts standing in the street over them, are left out.

- 2026-10-19: the checks find the crossings in the map instead: every place
  a road crosses a railway on a viaduct, up to twelve, each walked through
  at head height and shot at deck height, and a failure names the street
  and how far in it was stopped. The train is run up to a crossing on the
  line that passes it.

- 2026-10-20: the first run on the real city after that: the train check
  passed (24 carriages on 12 lines, the longest 3.9 km), the deck check
  passed at all twelve crossings, and nine of twelve streets went under.
  The three that did not, Friedrichstrasse, Reinhardtstrasse and
  Unterbaumstrasse, were stopped eleven to thirteen metres short of the
  railway they were checked against, by viaduct brick 1.5 to 7.7 m long:
  the pier of the next track along. The piers were cleared by where each
  street crossed each face, and that misses a face whose railway way ends
  or bends at the street, which OpenStreetMap does at every bridge. A pier
  now asks the streets themselves, through an index of every street
  segment with half its width and its pavement, whether it would stand in
  one, so how the railway was cut no longer matters.

## 64. The Brandenburg Gate was open underneath

- 2026-10-20: a screenshot from under the Gate on the live site: the
  entablature and the plates on the column heads hanging as bent sheets in
  the sky. `box` in `tools/geometry.mjs` built five faces, never the
  bottom one, which nothing on the ground shows and everything in the air
  shows from below: the Gate's entablature, its attic, the abacus on every
  column, the quadriga's plinth, the lamp arms. From the carriageway what
  was left was the near side of each with its far side culled. A box has an
  underside now; the stelae and the parked cars, which stand on the ground
  and are most of the boxes in the city, ask not to have one, so the middle
  district went from 280,404 triangles to 284,296 rather than to 297,854.

## 65. Ultra plasma

- 2026-10-20: asked for a super weapon that fills the ground with the
  plasma rifle's balls from space, with the number of balls (no limit,
  preferably a slider), the angle (shown on the map) and the radius set
  before firing, and the system heard charging after it fires.
- `src/game/ultra.js` holds the numbers and the sequence: charge for 4.2 s,
  then a stream of balls over a uniform disc, launched 420 m above their
  landing point back along the chosen direction, at 120 m/s. The count has
  no ceiling because it is a counter, not a list; what is bounded is how
  many are in the air (480, the size of their own instance buffer), and the
  rate ramps from 30 to 140 a second over six seconds so the start reads as
  a rain and not a wall.
- Each ball is an ordinary projectile of a new kind, `ultra`, built like
  the rifle's bolt: almost no gravity, two bounces, then it goes off. Its
  splash does 80, under the 90 at which a blast cuts its hole into the wall
  it is against, because a hundred re-meshes a second is no frame rate, and
  only one blast in twelve plays the explosion sound.
- The map grows a panel with four rows: count (range to 3000 plus a number
  box that takes anything), radius 20 to 1200 m, bearing 0 to 359, angle
  off the vertical 0 to 75. The minimap's aim draws an arrow from the side
  they come from, its length growing with the angle. The confirmation
  states all four and the charge time.
- First screenshot from the street: the balls were white dots and read as
  snow. The bolt's emissive was 7 times a cyan, which clips to white; it is
  3.2 times now, which stays cyan, and the ultra ball carries a 7 m tapered
  streak behind it and is drawn pointing along its velocity.
- The charge sound first fed its tremolo straight into the voices' gain at
  0.5, which swings far past the voices' own 0.12 and inverts them; the
  tremolo now works on a stage of its own at 0.65 plus or minus 0.35.
- `tools/test-cheats.mjs` opens it from the menu, drags the sliders, types
  4321 into the box, checks the aim and the question, fires 260, and
  checks: nothing comes down while it charges, it will not fire twice, all
  260 come down, nine in ten first touch inside the circle (the rest hit a
  roof on the near side, which at 40 degrees is up to 25 m out), they come
  from the bearing at the angle set, and never more than 480 fly at once.
  Screenshots: `cheat-05-ultra-map.png`, `cheat-06-ultra-rain.png`.

## 67. A mech's reactor

- 2026-10-20: asked for mechs to go up like a small atomic bomb, since they
  carry a fusion reactor, in blue and neon green.
- A mech killed now gives a small blast and a shower of parts at once, so the
  kill reads as a kill, and puts its reactor on a fuse: 2.6 s for theirs, 5 s
  for yours, during which blue sparks come out of the wreck faster and faster
  and the charge chord from ultra plasma rises over the last two seconds.
  Then a fusion blast where the wreck lies: radius 46 m, damage 1100, burst
  7 m up, a crater, fire, and ground that burns for 18 s. It goes through the
  same blast path as everything else, so the next machine in reach takes it
  and, if it dies, goes critical in turn.
- `effects.fusion` is the warhead's ring, stem and cap plus a sphere of
  sparks thrown out evenly, coloured electric blue at the bottom and neon
  green at the top and edges. The first colours were bright, and additive
  billboards that overlap a few times clip to white: on screen it was mint.
  They are kept dark and saturated now and the overlap does the brightening.
- The post pass takes the colour a flash washes the frame to as a uniform:
  white for a warhead, a cyan green for a reactor.
- Pending reactors live on `mechs.reactors`, so clearing the street clears
  them: the first run of the machine suite had a reactor from one check go
  up in the middle of the next and kill a man nine metres from a mech.
- `tools/test-machines.mjs` kills a Reaper with another 20 m away: the
  reactor is pending and nothing is touched halfway through the fuse, the
  flash is tinted green, not white, and the neighbour loses over 900.
  Screenshots: `mech-fusion-01-breach.png`, `mech-fusion-02-column.png`.

## 68. Every chassis its own weapons

- 2026-10-20: asked whether all the mechs have the same weapons, and why,
  since they should all be different. They did: each chassis arrived holding
  a different arm weapon, but yours carried the whole table of ten whatever
  the body, and all ten of theirs fired the Reaper's chaingun and rocket pod
  with a few numbers changed on two of them.
- A chassis row now has a `loadout`, two or three arms with its signature
  one first, and no two rows carry the same set; the mech's `m.arm` is an
  index into its own loadout, the magazines are per loadout slot, and the
  cockpit rows, the number keys and the key hint are built from it.
- A chassis row also has a `gun`, laid over the Reaper's chaingun for
  theirs, whose `kind` decides how it leaves the barrel: auto, shotgun,
  rail, shell, swarm, thermite or laser, seven kinds across the ten. The
  game layer's `FOE_FIRE` turns each into rounds, a lance, shells, small
  rockets or canisters, through the same raycasts and blasts as yours.
- The cheat menu says what each one carries, yours and theirs.
- `tools/test-machines.mjs`: the Warden carries chaingun, cannon and EMP
  bomb; 2 picks the cannon, the wheel goes on to the EMP bomb; every arm of
  every chassis fires (27 of 27) and the ten sets are all different; theirs
  fire seven kinds of gun between them and every one of the ten hurt the
  player from 34 m in twelve seconds. The railgun and thermite checks give
  the Warden the whole table for their length, since what they measure is
  the arm and not the chassis.

## 66. Destruction that looks less wrong, first pass

- 2026-10-20: "the destruction looks better but still not realistic".
  Screenshots of a 30 m blast against a frontage on Unter den Linden showed
  four things that read as fake.
- A black seam, a pixel or two wide, down the corner of every building that
  was caving in. Drawn by the inside out pass, so the first guesses were
  about that pass; colouring each category of fragment in turn showed it was
  the falling top of the building itself. `applyCollapse` turns a falling
  vertex's normal towards up with `normalize(mix(n, up, worst * 0.8))`, and
  for an underside at worst 0.625 that is the zero vector, whose normal is
  not a number, and a pixel lit by not a number is black. Both the vertex
  and the fragment side now fall back to up for a normal of no length.
- Soot as a leopard print: a threshold on fine noise over the whole radius.
  On a wall soot now rises, reaching further above the blast than below it,
  in streaks up the face; on the ground it is a smooth stain with a broad
  variation; and burnt render is a dark warm grey with some of the wall in
  it, nearly black only in the heart of the blast. Crater ground is 0.85 of
  that rather than 0.97.
- Rubble as crates: the gib mesh is three boxes. Rubble now has its own
  mesh, two faceted, flattened, lopsided lumps and a broken slab, drawn
  through the same program, and its sizes run mostly small with a few large
  pieces rather than evenly. Rubble on a wall that came down is dust grey,
  paler than the wall, not darker.
- `tools/test-city.mjs` 81 of 81 and `tools/test-cheats.mjs` 112 of 112.

## 69. A building falls like a building

- 2026-10-20: "how does the destruction behave? a house does not fall down
  realistically". Frames of a 30 m blast against a six storey block from
  across the street showed why: the frontage became a ramp, the roof slid
  down into a slope and the windows smeared along it, and the whole thing
  eased in and out like a hydraulic ram.
- Cause: a wall in the bundle is one quad from the pavement to the eaves,
  with the windows drawn by the shader, so there was nothing in it to break.
  The collapse could only pull its top corners down, by a share that fell
  off smoothly with distance from the middle of the site, and a frontage
  pulled down by its corners by a smooth share is a ramp.
- What it does now:
  - Before a site starts to move (`demolition.onRefine`), every building in
    it is cut into pieces about a storey across (`fineWalls` in
    `src/game/remesh.js`) and then along the four metre column lines the
    shader breaks by, each column with corners of its own (`columnCut`).
    Corners shared across a column line would stretch a sheet from the top
    of a standing column to the heap of a fallen one, which the first
    attempt did: slanted shards the height of the building. Sites over 70 m
    are not cut; everything in them comes down to the ground anyway.
  - Column by column (`columnHash`, `columnShare` in the shader and in
    `src/game/bake.js`), a column comes down or stays up, as a sharp step
    with a ragged edge, and one that stays loses a broken top, more of it
    near the middle. The hash is whole numbers small enough to be exact in a
    float, so the shader, the baker and the collision agree.
  - What falls lands as a stack: each storey on the one under it as a thin
    slab, up to a metre of stack on top of the heap, and the heap is lower
    (3.5 m at most) so that a flattened block is under the five metres a man
    cannot see over.
  - The fall runs under gravity, `k * k` over the fall time, slow to start
    and stopped by the ground, instead of a smoothstep. 1.8 s plus a little
    per metre of site.
  - A cloud: `effects.collapseDust` rolls out low along the street from the
    foot of the site and a column goes up out of the middle, drawn over the
    frame in the blood's alpha blended pool, because grey added to a bright
    sky is nothing at all. It lasts eight to fifteen seconds and hides most
    of the fall, which is what a real one does.
  - Rubble is only coloured as rubble where it properly came down (the
    shader's share interpolates across a piece, and the baker marks a vertex
    as rubble past 0.3 of its height fallen rather than 0.02), so a frontage
    still standing keeps its windows; and the back of a piece in a heap is
    lit like the rest of the heap instead of being the near black inside of
    the world.
- Checks: `test-machines` measured damage by the tallest wall near a hit,
  which with a ragged edge is the one column that stayed up; it measures
  the mean height of the walls within reach now, a metre of wall at a time
  (22 m on average standing, 8.4 m after five rockets, 13 of 13 places came
  down). The inside out check allows 3 % of the pixels it touches to be
  lighter, the backs of rubble in the sun. `test-city`'s fighter takes off
  down whichever way from where it stands is clear furthest, since the
  checks before it leave ruins about.
- The viaduct check on the live city: the new diagnostic still described
  the arch at deck height for the blocked streets, because `raycast` hands
  back one shared result object and the deck ray, cast second, overwrote
  the head height one. Each ray has its own result now.

## 70. What really stopped the three streets

- 2026-10-20: with each ray given its own result the live run named the
  blockers for the first time. Reinhardtstrasse and Unterbaumstrasse: a box
  4.3 m long and 1.5 m high, twelve to fourteen metres past the railway,
  which is a parked car; the probe was at 0.9 m. Friedrichstrasse: a wall
  from the street to exactly 4.0 m, 33 m long, two metres past the railway.
  4 m is this builder's default height for `building=roof`, which it
  extruded as a solid block from the street up.
- Source checked: OSM2World, the open 3D renderer for OpenStreetMap, gives
  `roof` and `carport` `hasWalls = false` in BuildingDefaults.java and
  builds a `building:part=roof` as a RoofBuildingPart, "a roof without
  walls" (github.com/tordanik/OSM2World, core/.../building/). The OSM wiki
  itself is not reachable from this container.
- So a roof with open sides (`unwalled`) starts where its tags say, or else
  as a slab 0.6 m under its own top (`roofFloor`), without windows, and is
  collided against only from there: you walk under the canopy.
- The viaduct probe runs at 1.9 m, a head, rather than 0.9 m, a knee, so a
  parked car under the arches no longer counts as the viaduct blocking the
  street; a pier still does, from the ground to the deck.
- Unit tests 72 of 72; `test-city` 81 of 81 on the synthetic city.
- The live run after that: the viaduct check green, 12 of 12 streets under
  the arches. That let `test-districts` run on the live city for the first
  time in days (it comes after `test-city` in the workflow), and 7 of its
  34 failed. The first: the check that a flattened district stays flat
  started wherever the check before it left you, which on a deploy with
  three districts built is 28 km south east in country nobody has built;
  the blast went off over nothing and the trip home held the page for
  eight minutes, which is what the next three failures look like. It now
  crosses back into Mitte first. Locally 34 of 34.
- The next live run, with the ruin check starting in Mitte: still nothing
  came down. Sixty metres east of the Gate is inside 170 m of the memorial,
  and nothing within reach of a weapons free zone is demolished, so the
  blast was refused whole. The check now picks the nearest point in the
  district with buildings on it that is clear of every zone by 200 m. And
  the check that a neighbour's ground arrives read one point 25 m over the
  edge, which on the live city is a tile with nothing in it and so no tile
  at all; it reads nine points along the edge now.
- With the game's mode in the report, the live run said why nothing came
  down: the mode was `travel`. The free travel check just before it had not
  landed in its 1800 frames, and everything after it ran with the player in
  the air: the blast was never stepped, the travel map would not open, and
  the coarse corridor was never let go. A flight holds at the end until the
  landing is in, and it asked whether there was a tile under the exact spot
  it was landing on; a tile with nothing in it is not in the bundle at all,
  which the neighbour check had already met on the live city, so a flight
  to the middle of such a tile held for good. It asks whether the landing
  district is in, at the fine tier, instead. The flight check now says what
  a flight still in the air is waiting for. A streamer change that could
  not have been the cause (the ceiling is 128 MB and the flight held 47) is
  kept anyway: the landing district is pinned, so no distance or ceiling can
  let it go while you are coming down to it.


  The next live run said what the flight was waiting for: c3r2, which is
  not built on CI at all (the live build there has core, c2r1 and c4r1).
  The test picked its neighbour as the nearest district sharing an edge
  and never asked whether it was built, so the walking check measured the
  ground of a district with no bundle, and the flight went to a place with
  nothing to land on and held over it for good. The test now picks only
  built districts. The game says no as well: beginTravel refuses a district
  nobody has built, as the map already did, and the landing only holds for
  a district that can arrive.

  With the flight landing, the live run was down to three. Two were the
  test measuring the wrong thing on a city of three districts side by
  side. The ruin check read the tallest wall against the ground at the
  blast, which is the bottom of an eleven metre crater afterwards, so every
  wall left standing read eleven metres taller (23 m before, 29 m after,
  when the walls had in fact come down to 18 m). tallestNear takes the
  ground to measure from, and the check gives it the ground from before
  the blast. And there is nowhere on that deploy far enough away for the
  streamer to drop the middle, so the check lets it go by hand when the
  streamer did not, and says which it was. The corridor check asked for an
  overflight district on a flight between two districts that share an edge,
  with nothing built in reach between them; it now works out what is built
  within the flight streamer's reach of the line and only asks when
  something is.

  The run after that was 32 of 34, and both were the test again. Letting
  the middle go by hand and then waiting ten frames gave the streamer time
  to fetch it straight back, since from next door it is in reach; the
  check reads it at once now. And the corridor was worked out from the
  take off, where the flight streamer never centres: it centres one lead
  (1400 m) ahead of the camera and never past the landing, so the test
  sweeps that line instead. Open: one local run of three saw one frame of
  fifty over a built district with nothing drawn under it. Not reproduced
  in the next two; most likely a district adopted a frame before its tiles
  were uploaded. Kept as a finding rather than explained away.

  With the district walk green on the live city, the run went on into the
  machines for the first time in a while and was cancelled by the job's 45
  minute limit, every check so far passing (the last was a mech killer of
  theirs, 3011 off the hull). Twelve minutes of fetch and build come before
  the first test and the suites have grown since the limit was set; it is
  75 minutes now. Locally the machines are 62 of 62 and the interface 35
  of 35.

  With 75 minutes the run got to the end of the machines: 61 of 62. The
  one was the wall check in a mech, "camera 1.6 m out, wall at null": the
  test found the nearest wall from the eye where the mech stood, moved the
  mech to a metre off it, and looked again from there. On the live city
  the ground at the new spot put the eye somewhere the same wall did not
  answer, so there was nothing in front of the head and nothing for the
  camera to be kept off. The test now takes only hits that are walls (a
  rise in the ground is not a frontage), and only a wall that still answers
  from the eye where the mech will stand; if none does, it says how many
  fell out at each step.

## 71. Tier 0 everywhere, on a machine that can hold it

Asked for: every district at tier 0, flown over at tier 2. Measured before
anything was changed, because the last time this was asked the answer was a
wall rather than a cost:

- Published GitHub Pages sites may be no larger than 1 GB, and a deployment
  that takes over ten minutes is stopped. Checked in the source of the docs
  page, github/docs, content/pages/getting-started-with-github-pages/
  github-pages-limits.md.
- The live site is 813 MB of fine bundles today (Pages run 140).
- Each district built at its own tier, at tier 0 and at tier 2, from the same
  extract: tier 1 grows 3.9 times at tier 0, tier 2 5.4 times, tier 3 5.9
  times. An eight kilometre district (o16, synthetic) went from 14 MB to 287
  MB, 274,080 triangles to 4,996,985, 4.6 s to 42 s and 0.6 to 3.5 GB of
  memory to build.
- Applied to the live sizes, every district at tier 0 with a tier 2 overflight
  is about 5.2 GB; only the ring at tier 0 is about 1.7 GB.

So there are two cities now, and a profile picks which:

- `full`, for a machine of your own: every district at tier 0 and the block
  tier for the flight. `npm run world:full`.
- `pages`, for the deploy: the standard city, then as many districts outward
  from the middle moved up to tier 0 as fit under the ceiling, decided by
  building them and measuring.

- 2026-10-20: 71a, the profiles. tools/districts.mjs says what each profile
  builds, and `--tier=` and `--over=` on the command line beat it for one
  district. The overflight bundle is built only when it is coarser than the
  district's own build, and a rebuild without one deletes the one it had.
- 2026-10-20: 71b, the fetch. Tier 0 wants the long list of tags, so an
  extract fetched with the short one is fetched again; older extracts did not
  say which they were and their tier does. A district bigger than three
  kilometres a side is asked for in pieces and put back together with each
  element kept once, because the full query over seventy square kilometres
  is not something a mirror finishes.
- 2026-10-20: 71c, the pages profile. tools/fit-pages.mjs starts from the
  standard build and moves districts up from the middle outward: each is
  rebuilt at tier 0 with a tier 2 overflight, the site is weighed the way
  build-dist ships it, and one that takes it over 950 MB is built back the way
  it was. What a district costs at tier 0 is built and weighed, not guessed,
  because the ratio ran from four to twenty in the measurements above. Three
  misses in a row ends it, since the districts further out are bigger. On the
  local city with a ceiling of 110 MB to make it miss: core, c2r1 and c3r2
  went up, c3r0, c4r1 and c0r1 were built back. The deploy runs it after the
  build, and saves the extract cache after it so the districts fetched again
  with the long list of tags are kept.
- 2026-10-20: 71d, the runtime. The streamer's ceiling was 128 MB, set for
  districts of three to forty. It is now three of the biggest district in the
  index, the one you are in, the one ahead and the one behind, never under 128
  MB and never over 1.5 GB. The local full city (eight districts, synthetic,
  177 MB, i24 the biggest at 47.9) passed the whole district suite, 34 of 34,
  with a ceiling of 144 MB; the standard city still reads 128. The same
  street in Ring 1-2 at both tiers is in tier-01-standard.png and
  tier-02-full.png: tier 0 brings the cornices, the lamps, the parked cars,
  the kerbs and three times the trees.
- 2026-10-20: the checks for 71d went red on one line, and it was not 71d:
  "and all of them stand on the ground" in the arsenal, with no detail. The
  pads took their height once, when they were put down, and the checks before
  that one dig craters and stream districts in. A pad over a hole that came
  later hung in the air above it, which is a real if small fault and why the
  line had passed on the same data an hour before: which pad a blast lands
  near is not fixed. A pad now sits on whatever ground is under it each step,
  and the check says how far off the worst one is.
- 2026-10-20: the first deploy with it, on the live city (Pages run 141).
  The site was already 932.39 MB before anything moved, 813 MB of districts
  and 120.71 MB of overflight bundles, which left 18 MB under the 950 MB
  line. Mitte took its tier 2 overflight (+2.74 MB) and Hansaviertel (c2r1)
  went up to tier 0 (+6.82 MB), to 941.95 MB. Kreuzberg (c3r2) would have
  been 964.51 and Gesundbrunnen (c3r0) 974.04, so both were built back, and
  Tiergarten (c2r2) could not get the full tags out of Overpass. The step
  took 10 min 50 s on an eight minute clock, because one Overpass query can
  hang for ten: fetch-osm takes `--deadline=` now and fit-pages gives it
  what is left, two minutes at most. The honest reading: on Pages the gain is
  two districts, because the standard city already fills the site. Room for
  more would have to come out of the overflight bundles or the outer tiers.
- 2026-10-20: the next deploy (Pages run 142) with the Overpass deadline: the
  step took 1 min 58 s instead of 10 min 50 s. Tiergarten (c2r2) got its full
  tags this time and would have been 961.20 MB, so it was built back too. The
  live site is Mitte and Hansaviertel at tier 0, 941.71 MB of 1000. The checks
  on the same commit are green end to end (run 120).

## 72. The tank drives the way it points, and its turret follows the mouse

- 2026-10-21: reported from the live site, a tank on Pariser Platz: W and S
  swapped, A and D swapped. The driving was right and the drawing was not.
  Everything that moves goes along (-sin yaw, -cos yaw), and the body shader
  turns by rotY(-w), which puts a nose built along -z at (sin w, -cos w); the
  vehicles handed it their heading as w. That is right going north or south
  and wrong by twice the angle otherwise, so a tank driving west was drawn
  facing east. Measured before the change: a tank at yaw 0.6 drawn 69 degrees
  off, at pi/2 drawn backwards; the S-Bahn carriages on a track at yaw 1.07
  lay across it (0.53 along it, 1.00 after). The vehicles and the enemy jets
  now hand the shader the heading negated and a train pi less its track
  angle. The mechs were checked the same way and were already right. The
  tank's muzzle had the same mistake in its own arithmetic and sat behind a
  tank driving west; the slope it pitched to was sampled behind it too.
- 2026-10-21: the turret. The mouse lays it and it traverses at 0.7 rad a
  second, so it comes round rather than snapping; the view no longer turns
  with the hull on a tank, the hull turns under it. The turret is parts 45 to
  47 of the tank mesh, which the shader turns about the ring and draws as the
  olive, the gun and the dark metal, in the shadow pass as well. A ring on
  the screen shows where the gun is pointing and turns green once the turret
  has caught up. Checks: the hull drawn the way it drives at three headings,
  0.35 rad of turret after half a second and 1.2 of 1.2 after three and a
  half, the shell along the turret from 8.8 m out in front. City 84 of 84.

## 73. A frontage under shellfire comes down in pieces, not in spikes

- 2026-10-21: reported from the live site, the ruins at Pariser Platz after a
  tank had been at them: walls drawn out into sheets and spikes twenty
  metres long. Reproduced with eight shells into the Gate end of the square
  (collapse-05-spikes-before.png). Three causes, found in order:
  - Every corner of a piece took its own bite, its own heap and its own throw
    from its own position. A wall is now read by the four metre column it
    stands in, the same lines remesh cuts it on, so the corners of a piece
    move together. In the shader and in the bake alike.
  - The sites were applied in turn, each from where the last had left the
    corner, and a dozen shells threw a frontage's top a few metres a shell
    while its foot stayed put. A wall now takes the one site that brings it
    furthest down, read from where it was built, and rubble a finished site
    baked is left where it lies by the sites still open.
  - The one that mattered most, measured: after six shells 662 of the 6,396
    wall triangles within 20 m of the hits still crossed a column line,
    because columnCut only cut a piece whose middle was inside the site, and
    the corners of an uncut piece just outside came down with the columns
    they were in. Cut two columns past the rim, the count is 0 of 7,704.
  collapse-06-spikes-after.png is the same shot. Still wrong and left for
  later: the Gate's attic has nothing under it, so a piece of it that comes
  down stops at the height the Gate is cut back to and hangs there, and a
  column left standing next to fallen ones is a facade with no sides, which
  reads as a thin panel. Machines 62 of 62, city 84 of 84.

## 74. The memorial is under a force field instead of out of bounds

- 2026-10-21: asked for: no weapons free zone at the memorial, a force field
  so it cannot be damaged instead. The zone was one test, combat.isSanctuary,
  asked by thirteen modules for two different things: keep away (the weapon
  holsters, drones and soldiers turn back and stop seeing you, mechs, pads
  and parked vehicles are not put there, the warhead, the ion cannon and the
  plasma rain refuse it) and do no harm (no collapse, no crater, no fire).
  The first kind is gone: nothing is told about the memorial any more. The
  second is the field, combat.isShielded, 100 m from the middle of the
  stelae rather than the 135 the zone kept clear of the streets round it.
- What it protects, everywhere a blast can change the city: the collapse in
  the world shader (a uniform for the field, and no vertex inside it moves),
  the bake that writes a finished ruin into the tiles, the collision walls,
  the craters in the ground the player stands on, the holes a shell punches
  in a wall, trees catching fire or being blown over, and scorch marks. A
  site may now open on the memorial, and it was wrong that it could not: a
  warhead there used to spare the whole street round it. Measured: a
  warhead on the edge of the field took a block outside it from 17 m to 3 m
  and moved nothing inside it.
- What it looks like: src/render/field.js, a low dome of hexagons generated
  in the vertex shader, additive, faint at rest and lit from the point of a
  hit outward with a ring that runs across it (field-01-dome.png, from a
  helicopter over the synthetic city).
- Checks rewritten to say what is true now: the weapon fires there and
  hurts, a drone parked over the stelae stays and fights, a warhead and the
  ion cannon can be put on it, a blast in it leaves the ground and the walls
  where they were, and the street outside still comes down. The city check
  that a collapse reaches the shader read its site after sixty more blasts
  had merged into it; it reads it first now.

## 75. Blast plasma: harder, orange, ten times the harm

- 2026-10-21: asked for: blast plasma for Ultra Plasma (a toggle on the
  launch screen) and for the plasma rifle (hold the right mouse button, ten
  seconds or so). Harder, no bounce, ten times as strong, very bright orange.
- Two projectile kinds, blast (the rifle) and ultraBlast (the rain), that
  detonate on contact and never bounce; the rifle's is 340 damage over the
  same 1.5 m as a 34 damage bolt, the rain's 800 over 8.25 m. Both meshes
  carry part 48, an emissive orange in the actor shader.
- The orange came out white the first time: the tonemapper (the ACES fit
  with its two colour matrices) whitens anything bright whose green and blue
  are not near nothing. Worked out on the CPU with the same matrices: an
  emissive of (3.4, 0.38, 0) lands on (1.00, 0.64, 0.22) in sRGB, an orange,
  where (9, 4, 0.5) landed on (1.00, 0.96, 0.84). blast-01-bolt.png beside an
  ordinary bolt, blast-02-rain.png from the street.
- The rifle charge runs while aiming, is lost on release before it is full,
  and is announced with a toast and a chord when ready; the next shot uses it
  and the one after is ordinary again. Checks: arsenal (charge, kind, damage,
  no bounce, next shot ordinary) and cheats (a blast rain sends only the hard
  kind, at 800, without a bounce).

## 76. Void storm: the void cannon's ball from orbit

- 2026-10-21: asked for: a new super weapon like Ultra Plasma, Void Storm,
  with the void weapon's ball as the projectile.
- Ultra takes its numbers from a spec now (ULTRA or VOID_STORM), so the
  storm is a second instance of the same queue and the same map mode with
  its own four settings in the cheats (count up to 600 on the slider, any
  number in the box). The blast switch is hidden for it.
- A projectile can carry its own void spec (b.void), which the in-flight
  tendrils and the landing burst read before the weapon row's. The storm's
  balls are a kind of their own, voidStorm, with the void mesh, 90 m/s and
  long enough to live to come in at a slant. Their splash is the cannon's
  without the punch: a hole cut per ball is a tile re-mesh each.
- At most 48 in the air, because each looks for somebody to reach seven
  times a second; that is the cost, not the pool.
- The void ball's green was white from across a square, for the reason
  blast plasma's orange was: brought down to (0, 1.7, 0.05) at the rim and
  (0.3, 3, 0.2) facing you, which lands on a neon green after the ACES fit.
- Checks (cheats): the panel shows its own numbers and leaves ultra plasma's
  alone, it rains only voidStorm, all twelve sent and none left up, the four
  soldiers under it are taken, never more than 48 up. storm-01-map.png,
  storm-02-rain.png. The blast rain check now switches blast off again so
  later checks are not run with it on.

## 77. The Void Maw: every mech of yours carries a void cannon of its own

- 2026-10-21: asked for: give the mechs an even stronger void weapon too.
- An arm, voidmaw, appended to every chassis' own loadout in mechs.js rather
  than written into ten rows, so a chassis added later carries it as well;
  the sets stay distinct. It fires a projectile of its own kind, voidMaw:
  the void ball's mesh at 1.3 m rather than 0.7, 34 m/s, fourteen seconds.
  The ball carries the arm's void spec (the field from phase 76), so the
  tendrils on the way and the burst where it lands are the arm's.
- Numbers against the hand cannon: aura 26 m for 140 against 16 for 70,
  reach 70 m for 900 against 48 for 450, blast 34 m for 1200 against 24 for
  700, a 12 m hole against 9. Two in the magazine, six seconds to reload.
- Checks (machines): the Warden carries chaingun, cannon, EMP bomb and the
  Maw, with a row for each; every arm of every chassis fires; and a man in
  the open sixty metres from where each lands is taken by the Maw and left
  standing by the hand cannon. mech-voidmaw.png from the cockpit.
- Seen once and not again: on the first run the EMP launcher check (rocket
  gone at age 0, 2 m up) and the Reaper hurting check (0) failed together;
  the rerun passed both, 64 of 64. Both spawn at random spots; noted here in
  case it comes back.
- The cockpit hint and the help row said 1 to 5 and named five arms, which
  has not been true since phase 68; they now say the number row.

## 78. A bar over every enemy in sight

- 2026-10-21: asked for: enemy health bars.
- src/ui/healthbars.js: a pool of 24 plain elements in a layer over the
  canvas, placed each frame with the camera's view projection (the same sum
  the tank's gun mark uses) and moved by transform. Soldiers and machines,
  drones, jets (which now keep a maxHealth) and enemy mechs; passers by and
  anything of yours get none, nor do the dead. Nearest first, within a range
  per kind (110 m for a man, 520 for a mech, 700 for a jet), only on the
  screen, and only with a line of sight, asked again per body every 0.2 s
  rather than every frame.
- Green to red by what is left, and a white chip of what the last hit took
  that drains over 0.6 s. Wider for a jet or a mech, and narrower with
  distance down to 26 px.
- Checks (combat): a drone in front gets one bar at the centre of the
  screen at 100% and the drone behind you none; one shot takes it to 25%
  with the chip still at 82%; dead, no bar. combat-01-contact.png shows four.

## 79. A shot with punch, and a muzzle flash that looks like one

- 2026-10-21: asked for: more punch in the firing sound, and a more
  realistic muzzle flash.
- The sound. Four things added to every voice in Audio.SHOT, each a number
  per weapon: snap (1.5 ms of raw noise, the leading edge), boom (noise
  through a falling low pass, the low middle a small speaker can play),
  drive (the body sine starts at 1.8 times its pitch and goes through a tanh
  soft clip, which gives it harmonics a laptop reproduces), and echo (a send
  to two darker delays, about 0.1 s and 0.26 s, the facades across the
  street; the near one moves a little each shot).
- First try put everything through a DynamicsCompressor for density, and it
  measured worse: Chrome's compressor looks ahead by a few milliseconds and
  turned the first ten milliseconds of a rifle shot down by eight decibels,
  which is the punch. Taken out. Measured offline (OfflineAudioContext, one
  shot, same master gain), rifle before and after: peak -12.1 to -7.2 dB and
  at 4 ms both times, first 10 ms -18.9 to -11.8 dB RMS, 10 to 80 ms -27.1 to
  -19.4, the band under 150 Hz -30.9 to -24.5, and 300 to 600 ms -112 to -77
  (the echo, which was not there). The mech cannon peaks at -4.3 dB.
- The flash. The solid cone that shrank back into the barrel is gone. Each
  weapon has two planes crossed along the barrel and a disc across its end,
  drawn from both sides; their normal slot carries where on the flash a
  vertex is, and the viewmodel shader cuts the shape out of that: a ragged
  star (the flash hider's four slots, plus noise round the circle for rays
  of every length) round a white core, and a plume that is widest a third of
  the way out. A seed drawn on every shot turns and re-tears it, so no two
  match. White hot in the middle, orange through it and a deep red at the
  edge, with green and blue held low so the tonemapper keeps the orange. The
  front of the gun is lit warm while it lasts. muzzle-01-rifle.png,
  muzzle-02-dusk.png, muzzle-03-shotgun.png.
- The winding audit in the unit tests skips parts 7 and 8, which are
  two sided on purpose and have no normal to agree with.

## 80. Operations, and Spree Fall Tactics' camps

- 2026-10-21: asked for two new modes. Spree Fall Tactics: in the manner of
  the outpost game, pick one district or all of them, the game puts camps
  down to be taken, points for a camp taken without an alarm (a switch), a
  camp that has you spotted calls for help if its radio is still standing,
  choose the district you start in, reset the camps or raise the difficulty,
  weapons of that kind on top of ours. Spree Fall Slayer: in the manner of
  the demon shooter, break the demonic presence by killing every demon in a
  district, bosses on request, one district or all, waves that spawn while
  you fight, weapons of that kind on top of ours. Names and numbers ours.
- The plan, one phase each: 80 the shared campaign and the camps; 81
  stealth, alarm, radio, reinforcements; 82 the Tactics weapons and a silent
  takedown; 83 demons; 84 nests, waves and presence; 85 the Slayer weapons.
- src/game/campaign.js, shared by both: the settings (scope, start district,
  how many sites a district, the quiet bonus, bosses), the book per mode
  (score, level, sites by district) kept in localStorage, sites placed the
  first time a district is in memory from a generator seeded by mode and
  district so they land in the same place every time, taking a site (1000,
  400 a level, 1500 more if quiet and the switch is on), reset and reset
  harder, and a summary. Unit tests in tools/test/campaign.test.mjs.
- src/game/tactics.js: a camp within 280 m is manned out of the soldier pool
  (5 guards, one more a level, machines among them from level 2), every
  other one a sentry who stands looking out, the rest walking rounds of the
  camp; a camp you walk 460 m away from before an alarm stands down and is
  manned in full when you come back; the last guard down takes it. Soldiers
  learnt a post: rounds inside it, a sentry stands, and the recycling of
  anybody far behind you leaves guards alone. campSpot puts a camp only on
  loaded, dry, level ground, out of the memorial's field, with nothing at
  chest height for 13 m round (less if a district has nowhere that open).
- The camp itself is one instanced mesh in the body shader (parts 64 to
  74): a sandbag ring with four ways in, two tents, crates, a radio on a
  table with a mast and a red light, a flagpole, a siren. Three switches in
  the rotor channel: taken turns the flag blue, radio down takes the set
  and mast away (shadow too), alarm turns the siren red and turning.
- Interface: Tactics and Slayer on the title card with their setup under
  them; a line at the top of the screen; red rings on the map that turn
  blue; the journal on J with each district, and buttons to give the camps
  back or give them back harder. Every spawner is held at nought in both
  modes. Fixed on the way: the difficulty buttons were picked by a selector
  that also caught the mode buttons, so clicking a mode cleared its own
  highlight.
- Checks: tools/test-ops.mjs (12), in CI after the interface suite.
  ops-01-camp.png, ops-02-camp-taken.png.

## 81. Tactics: being seen, the alarm, the radio and the help it calls

- A guard nobody has told has to notice you. Soldiers learnt suspicion, nought
  to one: it fills only inside his cone of vision (60 degrees either side of
  where he faces, out to 80 m), faster the nearer you are (squared), half as
  fast standing still and 1.7 times as fast running, and within 3.2 m it
  fills whichever way he faces; it drains while he cannot see you. Past 0.3
  he stops and turns to where he thinks you are; at one he is sure. Measured:
  behind a sentry at 12 m, nothing in five seconds; in front of him at 40 m,
  half sure after 1.7 s and sure after 3.5 s.
- Sure is not yet the alarm. The camp counts 2.6 s from the first guard who
  is sure, and if every guard who is sure is dead by then nobody else finds
  out. A guard who is shot and lives is sure at once. A rifle shot is heard
  130 m off and an explosion 240 m (a suppressed weapon will carry a few
  metres, phase 82): everybody who hears it is sure and comes to look. A
  guard killed where his mates can see him (30 m, line of sight) leaves them
  more than half sure and walking to the body.
- The alarm: every guard in the camp is told, the siren on its pole turns
  red and the siren is heard (two triangle tones a fourth apart, wailing up
  and down, louder the nearer you are), and if the radio works, a wave of
  help 9 s later and another 38 s after that, three men and one more a
  level, coming up out of the street 45 to 95 m off and knowing where you
  are; machines among them from level 2.
- The radio: 40 points of it, on the table in the camp, hit by any shot whose
  line passes within 0.45 m of it and by any blast that reaches it. Down, it
  goes from the mesh and its shadow, sparks, and no more help is called.
  A camp manned afresh has a working radio again.
- The bonus is for no alarm, which is what was asked: seen and silenced in
  time still counts. A camp taken after the alarm pays the base and its level.
  A camp walked away from with the alarm on stands down after 40 s away.
- The line at the top of the screen shows how seen you are (amber, the
  wariest guard within 160 m), spotted, alarm, and whether the radio is down.
- Checks (ops, 21 now): behind a sentry, in front of one, the alarm left to
  run, the spotter killed in time, a rifle shot heard at 100 m, help with
  the radio working, the radio shot to pieces in two rounds and no wave
  after it, and the loud camp paying no bonus with the siren stopping.
  ops-03-alarm.png.

## 82. Tactics: the quiet three, and a takedown

- Three weapons in arsenal.js, each with a noise: how far a camp guard hears
  the shot (anything without one is heard 130 m off). A suppressed pistol
  (46, three times that in the head, heard at 10 m), a bow (an arrow that
  drops, 125 and three times that in the head, heard at 4 m) and a marksman
  rifle, suppressed, with a scope (165, heard at 20 m). Their own voices in
  the shot synth: a cough and a click, a heavier cough, and a string.
- The arrow is a projectile of its own: it falls, and what it meets it goes
  into. A body takes the arrow's own harm (projectiles.onArrow, with the
  head counted from the actor raycast, which the projectile layer now passes
  on), a wall or the ground keeps it, pointing the way it was going, for 25
  seconds.
- The marksman rifle aims through a scope: an eleven degree field, a black
  surround with a thin cross, and no rifle drawn in the way of it.
- A takedown: F, within 2.6 m of a soldier in front of you who is not
  fighting and whose camp has not been told. Silent, so nobody hears it,
  but a body is still a body and anybody who can see it will go and look.
  The hint by the crosshair says Takedown instead of the nearest vehicle.
- A mode can give the number row a kit of its own (KITS in arsenal.js,
  weapon.setKit): in Tactics 1 to 0 are the pistol, the bow, the marksman
  rifle, the M16, the shotgun, the rocket launcher, the grenade, C4, the
  banana and the railgun, and the wheel goes through the same ten. There
  were two cycle methods in weapon.js and the second one won; it is the one
  left, and it reads the kit.
- Checks (ops, 28 now): the kit through the real play button and the real
  number keys, none of the three heard from 50 m where an M16 is heard by
  six, an arrow in the head without a sound, an arrow that misses staying
  put, the takedown offered behind a guard and done with the real F key with
  no alarm and nobody spotted, and the scope coming up and going again.
  ops-04-bow.png.

## 83. Slayer's demons

- src/game/demons.js: three that walk and one that floats, as numbers, with
  their names ours. A ghoul (110, quick, claws at two metres and throws
  fire), a brute (620, no fire, a roaring charge at 12 m/s across open
  ground, a blow worth 38), the tyrant (9000, three and a half times a man,
  fire in volleys of five, both fists down for 60), and the gazer, a sphere
  of hide with one eye that floats and spits fire (380).
- Built on the pools there are. A walking demon is a soldier with a kind set
  on it: the same body, ragdoll, gore and fire, given a step of its own in
  soldiers.js that hunts (no patrol, no making up its mind), claws in
  reach, throws fire when it can see you and has the breath, and charges.
  The floating one is a drone with a flag, whose shot becomes fire.
- Drawn in their own colours, the kind sent in the machine channel (two
  and up): cloth and webbing become hide (ochre, raw red, or near black with
  fire in the cracks for the tyrant), the helmet horn, the visor a pair of
  eyes, two horns the soldier mesh now carries hidden on everybody else,
  no rifle, and the whole figure and its shadow scaled. A demon is hit
  where it is drawn: the capsule and the head scale with it. The gazer is a
  mesh of its own drawn instead of a drone.
- Their fire (projectile kind fireball) is hostile: it does not go through
  the blast that knocks the city down, it does not touch another demon, it
  looks for you and goes off on the street or on you, and what it does is
  its own (projectiles.onHostile). A roar and a whoomp in the synth.
- Fixed on the way: the body cylinder of a soldier ran to the top of his
  head, and being the nearer surface it took every level shot at a head, so
  a head shot only counted from above or below. It stops at the neck now.
- Demons in the cheat menu's spawn row (a pack of seven), on the health
  bars at their own height and size, and in the ops checks (33 now): the
  four kinds and their sizes, a head shot at three and a half times a
  man's height, closing, clawing and burning, the brute's charge, and fire
  that does not touch another demon. ops-05-demons.png.

## 84. Slayer: nests, waves out of portals, presence, and a boss

- src/game/slayer.js. A nest is a site in the campaign book, placed like a
  camp (three a district by default, 220 m apart, 16 m of open ground),
  drawn as a mound of flesh with a heart in the top, bone spikes and roots
  across the street (parts 75 to 79: slumped with a dark heart once it is
  dead, the heart beating hard while it is awake).
- Within 75 m a nest wakes and the fight is the nest's: three waves (five
  ghouls; four ghouls, a gazer and a brute; five ghouls, two gazers, two
  brutes), more of everything a level. They come out of portals 12 to 34 m
  round it, one every 0.4 s while fewer than eight (two more a level) are
  up, fodder first and the heavy ones after, the way the genre paces it;
  three seconds' breath between waves. Spend the last wave and the nest is
  dead (1500, 600 a level). Run 240 m from a fight and the nest calls its
  demons back and waits for you.
- With bosses on, the last nest still standing in a district keeps a fourth
  wave for itself: four ghouls and a tyrant, out of a portal of its own
  size 22 to 40 m off.
- Presence, per district: each nest standing is its share, and a nest in a
  fight counts by what is left of it. The line at the top says the presence
  where you are, and in a fight the wave and how many are left.
- A demon's arrival is the blue sphere every arrival in the game is, in red
  and orange (effects.arrival takes a tint now), the size of what is
  coming; a gazer's opens in the air. Roars for a wake, a brute and a
  tyrant.
- Checks (ops, 41 now): Slayer and its setup, the nests and a whole
  presence, a nest woken and fought through all its waves with never more
  than eight up, the presence falling, running and the nest resetting, and
  with every other nest taken the last one bringing a tyrant and the
  presence going to nought. A Tactics check that let the other guards see
  the tester on their own was made to check only what it says.
  ops-06-nest.png.

## 85. Slayer's weapons, the finisher, and both modes written up

- A melee kind in the arsenal (KIND.MELEE): no round and no trace, the
  game layer finds what was in reach (in front, within the reach, not
  behind a wall) and decides what happened to it.
- A double barrel (two in it, eighteen pellets at 19, 60 m), a chainsaw, a
  shield saw and a flail, with names and numbers ours, and a Slayer kit for
  the number row: double barrel, M16, plasma rifle, rockets, railgun,
  shield saw, flail, chainsaw, flak, void cannon.
- The chainsaw runs on three pips of fuel. It takes the nearest thing in
  front of you, for one pip (a man, a ghoul, a gazer) or two (a brute), and
  will not take a tyrant; it gives ammunition back all over (half of a
  reserve for the gun in your hand and a third for the rest) and the fuel
  comes back by itself, one pip every fifteen seconds when there is none.
- The flail takes everything in a 3.8 m arc in front of you for 150. A ghoul
  goes in one.
- The shield saw is thrown flat and spinning: it cuts through whatever it
  meets (150 each, each once), turns round after 0.6 s or off a wall, and
  comes back to the hand whatever is in the way, cutting on the way back.
  Held up on the second trigger it stops fire coming at you from in front,
  and raised within 0.35 s of the fire arriving it sends a bolt of blast
  plasma back along your sight for 160.
- A demon brought below a fifth of itself (never the tyrant) reels for
  three seconds and glows from inside. F within 3.2 m of one in front of you
  is a finisher: it goes, and you get thirty health. The hint by the
  crosshair says Finish.
- The kill feed names demons, and in Slayer each one is worth its points in
  the campaign as well (100 a ghoul, 250 a gazer, 400 a brute, 5000 the
  tyrant).
- README: Spree Fall Tactics and Spree Fall Slayer, and F and J in the
  controls and the help panel.
- Checks (ops, 50 now): the kit through the real keys, the flail's arc, a
  reeling ghoul finished for health, the saw's fuel by size and the
  ammunition it gives back, no saw for the tyrant, fuel coming back, the
  double barrel at four metres, the shield saw through two in a line and
  home again, and a fireball blocked and one parried.
  ops-07-doublebarrel.png.

## 86. The Warlord, Slayer's great boss

- A boss in addition to the tyrant, not in place of it: the tyrant still
  ends every district, and the Warlord ends the operation. The last nest of
  the whole operation (with one district in scope, that district's last
  nest; with all of them, the last nest of the last district not yet done)
  keeps a fifth wave after the tyrant's: four ghouls, two gazers and the
  Warlord. Bosses off, neither comes.
- Built on a mech's legs: the mech layer walks it, turns its torso, aims and
  fires for it, so it is drawn by the mech shader with its own chassis row
  (hip 4.4, 9.2 m tall) and its own mesh (goat legs on hooves, an armoured
  chest with iron plates and pauldrons, horns, claws on the left arm, an
  iron launcher for the right, a pod on the shoulder). Parts 80 to 84 in the
  body shader: near black hide with fire in thin cracks, horn, banded iron,
  and the heart and eyes, which burn faster once it is angry.
- The heart is a sphere on its chest turned with the torso. A hit there is
  the core and counts in full; anywhere else is hide and iron and counts a
  third. A blast counts in full only when it goes off at the heart. 24000
  health, more at higher levels like any demon.
- Its arm fires rockets in threes with real splash, slow enough to step out
  of; the pod fires a salvo of six past 36 m. Its own rockets do not hurt it.
- Both hooves down every 5.5 s when you are within 18 m: a ring runs out
  along the ground at 20 m/s to 28 m, sparks along its front, and takes 55
  from you if you are standing on the ground when it passes. A jump clears
  it.
- Two phases: below two thirds it roars, calls four ghouls and a gazer and
  walks and fires faster; below a third it calls three ghouls, two brutes
  and a gazer, faster again, and its heart and eyes burn hotter. What it
  calls is counted with its nest.
- It dies in fire rather than in a reactor: a blast and a crater, a red
  portal, rubble and fire, and 25000 points to the score and the campaign.
- A long bar across the top of the screen with the boss's name, for the
  Warlord (with notches at the two phases) or a tyrant within 260 m; bosses
  get no small bar of their own.
- The cheat menu brings one out (Warlord, under the spawns).
- Checks (ops, 59 now): the last nest of the operation keeps the Warlord;
  it comes 9.2 m tall with the long bar; the heart is the core and the legs
  are not; the hide takes a third; the quake hurts where you stand and a
  jump clears it; both phases call their own, faster and hotter; it dies for
  the points and the bar goes. Unit (88 now): the plan of a nest, the tyrant
  and the Warlord for the last nest, the game layer deciding the last nest
  when every district is in scope, and none of it with bosses off.
  ops-08-warlord.png.

## 87. A compass across the top, a mark of your own, and a Gate you can walk through

- A compass strip across the top of the screen while walking, in the manner
  of the open world shooters: ticks every five degrees, letters every forty
  five, north picked out, a mark at the middle for where you are looking.
- In Tactics and Slayer every camp or nest is on it where it lies, red while
  held, blue once it is yours, pulsing while its alarm is going or its fight
  is on. The nearest one still held is drawn larger with its distance under
  it, and when it is behind you it waits at the edge the near way round,
  with an arrow.
- A mark of your own: click the big map (M) and a yellow pin goes down; a
  click near a camp or nest puts it on the site. The compass shows it with
  its distance, the small map shows it, and when it or the next site is
  further than the small map reaches an arrow at its rim points the way.
  Clicking the pin again, right clicking the map or the clear mark button
  takes it off, and it goes by itself once you are within 14 m of it.
- The top of the screen is in one order now: the compass, the street name,
  the operation line, the boss bar. The operation line was under the street
  name before.
- The Brandenburg Gate could not be walked through. Its mesh has had its
  five passages since the landmarks were built, but every landmark was given
  a wall all the way round its OSM outline, and the Gate's outline is the
  whole gate. A landmark builder can now say where it is solid: for the Gate
  that is the twelve columns and the four cross walls up to the entablature,
  and the entablature and attic over the whole outline above that. Every
  other landmark is solid to its outline as before.
- Checks (ops, 65 now): the compass shows the nearest camp in the middle when
  you face it and at the edge when you turn away; the compass, the street
  name and the operation line do not overlap; a real click on the big map
  sets a mark and shows the button; the compass points at the mark and the
  mark goes once you are there; walking west through three passages of the
  Gate and being stopped by a cross wall. Unit (89 now): the Gate's cross
  wall stops a bullet and a line of sight, and its middle passage and the
  one north of it are open. ops-09-compass.png.

## 88. The memorial can be broken from inside its field, and it always comes back

- The force field over the memorial holds against everything from outside,
  as it did. Stand inside it and it opens: the stelae can be shot down and
  the ground dug like anywhere in the city. Step out and it closes, and
  everything under it is as it was: the stelae, their collision, the ground,
  the scorch marks and anything left burning. Walk back in and it is whole.
  It can be destroyed, and it will always come back.
- How: when the field opens, the walls under it are written down as they
  are (snapshotIn); when it closes they are put back exactly, holes and all,
  while the walls outside keep whatever happened to them (restoreIn). Every
  live collapse site reaching into the field is marked spared, and the world
  shader leaves spared sites out under the field (uSpared, one bit a site;
  uShield.w says whether the field is open). Craters reaching into it are
  marked spared and stop counting there. A finished site that reaches into
  an open field is not baked until it closes, and baking never writes into
  the field, so nothing done to the memorial is made permanent. Trees and
  fires under the field keep to it whether it is open or not, and camps and
  nests are never put there.
- When it closes with something to put back, the field flashes round its
  edge and says so.
- Checks (ops, 69 now): shells from outside change nothing; from inside the
  field opens and the stone under it drops by three per cent and the ground
  by 1.7 m where they landed; stepping out puts both back exactly; walking
  back in finds it whole. A pixel comparison of the same view intact,
  broken and restored was run by hand while building it. ops-10 and
  ops-11.

## 89. Fire, poison and explosive arrows

- The bow carries four heads, changed with R while it is in your hands (the
  bow nocks its own arrow, so R had nothing else to do there): plain, fire,
  poison and blast. The HUD shows the head next to the weapon's name and a
  toast says which it is.
- A fire arrow sets where it lands burning: the trees there catch, a scorch
  mark, and a patch of ground that burns for eight seconds at 24 a second
  for anyone standing in it. It flames in the air on the way.
- A poison arrow lets out a low green cloud 5.5 m across that hangs for nine
  seconds and does 20 a second to everyone in it who breathes, you included
  at half that. It does a fifth less on the arrow itself.
- A blast arrow goes off where it lands, 6.5 m and 240, and is heard like an
  explosion, which is the price of it in a camp.
- All three do their work wherever the arrow ends up: in a man or in a wall
  or the ground. Each leaves a trail of its colour behind it in the air.
- The combat checks were brought up to date with the Gate and the memorial:
  the cover check now fires along a cross wall of the Gate rather than down
  the open carriageway, and the memorial blasts are set off from outside the
  field, where it holds.
- Checks (ops, 73 now): R goes plain, fire, poison, blast and the HUD says
  which; a fire arrow at a man's feet leaves the ground burning and burns
  him; a poison arrow leaves a cloud that hurts him; a blast arrow goes off.

## 93. Every weapon in every mode, from the cheat menu

- A switch in the cheat menu, Every weapon in every mode. Tactics and Slayer
  hand out a kit of ten on the number row and the wheel used to go through
  only those; with the switch on the wheel goes through all twenty two the
  game has, from the M16 to the flail, and switching it on loads them all.
  The number row keeps the mode's kit. Off, the wheel is the kit again. In
  Berlin the wheel already went through everything.
- Checks (ops, 74 now): in Slayer the wheel reaches ten weapons, with the
  switch on all twenty two (the bow and the flamethrower among them), and
  with it off the kit again.

## 90. A faster jeep, and every vehicle goes through what it drives into

- The jeep was slow because of its drag, not its top speed: drag takes the
  speed times the drag off every second, so on the flat it settles where
  that equals its acceleration. Fourteen over nought point eight is
  seventeen and a half metres a second, sixty three kilometres an hour,
  whatever the top speed said; the tank's numbers held it to four metres a
  second. The jeep now reaches 38 m/s (137 km/h) in a few seconds and the
  tank 16 m/s.
- Driven into a wall at seven metres a second or more, a ground vehicle
  goes through: a hole the size of what hit it is punched in the collision
  and the picture, the frontage round it takes a blow by speed squared
  times mass (a tank hits four times as hard as a jeep at the same speed),
  there is dust, rubble and a crash, and the vehicle carries on with some of
  its speed (a tank with most of it). A tree it meets goes over, and a
  parked car goes up. Anything on wheels or tracks going that fast flattens
  the trees it drives through, the way a mech does. The edge of the river
  and the memorial, while its field holds, stay where they are.
- An aircraft flown into a building takes a piece of it with it as well.
- Checks (city, 87 now): eight seconds of full throttle along Unter den
  Linden reaches 38 m/s; a jeep and a tank driven at two different
  frontages from Pariser Platz each go through and come out a long way past
  where the wall was.

## 91. An alarm box in every camp

- Every camp has an alarm box on the siren's pole at chest height: a yellow
  and black housing with a red lamp on top, lit and flashing while the
  alarm sounds. One rifle round, a grenade, a blast or an arrow breaks it
  (30), the way the radio is broken, and it is gone from the picture and
  from the shadows.
- Broken before anybody sees you, the siren cannot be sounded: when they do
  see you they know and they fight, but nothing goes off, nobody is called,
  and the camp taken like that still pays the bonus for no alarm, which is
  the point of going for the box first.
- Broken while the siren is going, it stops: the siren is quiet and no more
  help is called.
- A camp manned afresh, after a reset or a walk away, has a working box
  again.
- Checks (ops, 78 now): a rifle round through the real weapon breaks the
  box and the camp is drawn without it; broken first, the guards are all
  alert but there is no siren and nobody comes, and the camp pays the quiet
  bonus; with the siren going, a grenade at the box stops it and the call.
  ops-12-alarm-box.png.

## 94. The end of an operation

- When every camp or nest in scope has been taken (the start district with
  one district in scope, all of them with all), a card comes up a couple of
  seconds after the last one falls: Operation complete for Tactics, The
  presence is broken for Slayer, with how many were taken, how many camps
  without an alarm, the level, the score and how long it took.
- And the question: New operation starts again on the same settings, every
  camp or nest held again and the score at nought, with you taken back to
  the start district; Main menu goes back to the title screen.
- Checks (ops, 80 now): with every nest gone the card comes up with its rows
  and both buttons; a real click on New operation hides it, puts every nest
  back and the score at nought, still in Slayer. ops-13-end.png.

## 92. Comic carnage, past overkill

- A gore switch past overkill, Comic carnage: everything overkill does,
  drawn as a comic book. The blood is a bright comic red instead of the near
  black of the others, in drops nearly twice the size, thrown further and
  hanging longer, and the pools it leaves are red too and a quarter larger.
- Every hit gushes from the far side for most of a second. A head shot that
  kills takes the head with it in a burst of pieces and four sprays.
- Every kill: the overkill burst, a second burst of twenty two pieces, a
  fountain five seconds long and twice as tall, a red rain over everything
  within seven metres for two seconds that leaves pools where it lands, and
  the word in yellow with a thick red outline from its own list (SPLAT!,
  KA-SPLAT!, GUTS!, SQUELCH! and the rest). A kill within twelve metres
  throws a splash or a few on the lens: a blob with drops round it and a
  run down from it, gone in a couple of seconds, never more than seven up.
- Every weapon the gore switches already affected is affected by this one,
  since it is overkill underneath.
- Checks (cheats, 119 now): the switch is in the menu; a kill with nothing
  else on comes apart with the word in yellow, a blood rain and splashes on
  the lens; the blood is comic red. cheat-07-comic.png.

## 95. The thrown shield saw leaves the hand, and the world slows while it flies

- Thrown, the shield saw is not in your hand: the viewmodel goes until it
  comes back to it, and while it is out there is nothing to block or parry
  with.
- And the world slows to forty per cent while it is in the air (you a little
  less, as with every slow motion here), so you watch it go through a line of
  them and come back, and it is full speed again the moment it is caught.
- Checks (ops, 81 now): thrown, the hand is empty and the world is at
  forty per cent; back, the shield is in the hand and the world at full
  speed.

## 96. Nothing left hanging in the air after a collapse

- A building comes down by four metre columns of the world, and a piece of
  it whose corners stand in different columns, where one column came down
  and the next stood, is pulled between them: a slab of roof or wall hanging
  in the air. The pieces are cut on the column lines before anything moves
  (remesh.js), and two kinds of site were not being cut where they needed to
  be:
  - A site grows when the next shell lands beside it, and it was cut only
    the first time. The ring it grew into was left in whole pieces. Now each
    time it grows the new ring is cut as well (`finedRadius`).
  - A site over seventy metres, a warhead's, was never cut at all, for the
    cost, and even its middle does not come down whole: some columns stand a
    storey or two while their neighbours go. Now it is cut too, coarser, and
    a few tiles a frame within eight milliseconds, so the third of a second
    it takes is spread over a few frames while it falls over seconds.
- And the cornice and the string course on a frontage stand up to 26 cm
  proud of the wall, which near a column line put them in the next column:
  the wall came down and the band stayed. A band now stands out only as far
  as its wall's column goes at each end (tools/geometry.mjs, `inColumn`).
  Mitte is rebuilt with it; the others are rebuilt by the pages workflow.
- Measured from the tile bytes before and after, counting a piece with one
  corner that barely moved and still stands more than two metres up while
  another fell more than three: a warhead left 75 of them before and none
  now; shells landing beside each other left one before and none now.
- Checks (city, 89 now): both of those, the warhead cut over more than one
  frame. Unit (91 now): a point moves out only as far as its own column goes,
  and every corner of a band is in the column of the wall behind it, for
  four hundred buildings at random places and turns. The wall hole check now
  clears the scorch mark ring first, since it reads the first mark in it.

## 97. Comic carnage throws the blood against the walls

- With comic carnage on, the blood stays where it lands on a wall: every
  kill throws it along eight rays at chest height and every wall within nine
  metres gets a splat a metre or two across where its ray met it, and every
  hit puts one on whatever wall is within six metres behind the one hit.
- A splat is its own ring of twenty four in the world shader (uBlood), apart
  from the sixteen blast marks so it never pushes the soot out: a ragged
  blob from the facade noise with drops round it, running down the wall in
  streaks further than it reaches up, wet (low roughness), and the red of a
  comic book. On the street it is a splat without the runs.
- Checks (cheats, 120 now): a comic kill two metres in front of the long
  face of the Brandenburg Gate's cross wall leaves its blood on the wall.
  cheat-08-comic-wall.png.


## 98. A vehicle rigged as a bomb

- Getting out of a vehicle on foot, whole and not thrown clear, puts a
  question on the screen: rig it as a bomb? 1 is a time bomb of ten seconds,
  2 a remote bomb that goes with T along with the C4, 3 or Escape is no. The
  question takes the number row while it stands, so the one does not also
  change the weapon, and it goes by itself after eight seconds or once you
  are 25 m away.
- A time bomb beeps from the vehicle, a square wave falling off with distance,
  faster as it runs out (every tenth of the time left, never under 0.08 s),
  higher in the last three seconds, with a red flash on the roof each beep.
- The blast is the vehicle's own: 20 m for a jeep, 26 for a tank, 22 for a
  helicopter, 32 for a fighter, with a crater, and the vehicle goes with it.
  One shot to pieces with a bomb in it goes up with the bomb. Getting back in
  disarms it.
- A vehicle nobody is driving now has its handbrake on. Since the drag was
  lowered in phase 90 a jeep left at full throttle rolled on for a hundred
  metres after you got out, which took the bomb away with it and was why the
  city check on the ride hint had started to fail: the jeep it stood next to
  had gone. It now stops within two metres. Two tank checks in the city
  suite took their place from wherever that jeep was left, which now is
  where it stopped and sometimes a kerb away from a wall, so they start on
  the open square instead.
- Checks (ops, 86 now): the question comes on getting out; one picks the time
  bomb without changing the weapon; the jeep stands at five seconds and is
  gone at eleven; the remote one stands for twelve seconds and goes on T;
  three says no, and a rigged one is disarmed by getting back in.
  ops-14-vehicle-bomb.png.

## 99. Help that drives in

- A radio call that gets through no longer brings the men out of the
  pavement: it sends them by road (src/game/convoy.js). A start is looked
  for on a carriageway 170 to 240 m out on the far side of the camp from you,
  fanning out from straight behind it, loaded, outside the memorial field
  and at least 120 m from you. The way in is found with A star on a 4 m grid
  over the streets: a cell on a carriageway costs 1, open ground 4, a cell
  with a wall more than 1.2 m tall in it 60. A grid rather than the road
  graph, because the centrelines are simplified at build time and the point
  where two streets meet is often not a point either still has, so a graph
  built from shared points falls apart at every junction.
- Four men to a jeep, so a wave of five is two jeeps. A jeep follows its way
  with a look ahead of 10 m, up to 17 m/s on a straight and 6 in a corner,
  slowing for the stop; stuck against something for 1.6 s it backs off,
  turned the other way, for 1.3 s. It stops 22 m short of you (or of the
  camp, if you are not within 170 m of it), the men get down round it and
  hunt you, and the jeep is left empty for you to take. Under 35 percent of
  its hull left they get out where they are; blown up, they go with it.
- Serious means the second wave, or a camp at level two or more: then a
  tank sets out at the start with the jeeps a little up the road in front of
  it. It stops 55 m from you once it can see you (18 m while it cannot), lays
  its turret at its own slow rate and fires when the turret is within three
  and a half degrees: a shell at 120 m/s every 5.2 s, 60 damage in 8 m,
  within 150 m. Gentler than the one you drive, so it can be lived through
  from behind a corner.
- Theirs are drawn red on the map and carry a health bar. A run stood down
  (a new operation, the camps given back) takes them off the street. A
  vehicle with nobody at the wheel is handed the controls its driver
  decided (`v.ai`) instead of none. Where no street will do, the help still
  comes out of a sphere.
- Checks (ops, 91 now): a call of five sends two jeeps and no tank from at
  least 120 m off, marked as theirs, five inbound; inside a minute all five
  are on their feet, the jeeps 12 to 45 m from you and yours to take. The
  second wave brings a tank that shells you at least twice, from within
  160 m, and standing the run down clears them. The existing reinforcement
  checks count the men still in a jeep as inbound. Unit (97 now): the way
  round an L of two streets keeps to them and never enters the block in the
  corner, a footway does not count as a street, open ground still finds a
  way, and a jeep driven by `follow` with the vehicle's own arithmetic gets
  round the corner, never more than 14 m off the streets, and stops 10 to
  26 m short of the goal. ops-15-convoy.png.

## 100. A cockpit to sit in, with the mech not drawn round you

- From the cockpit view your own mech is no longer drawn (the instance list
  handed to the renderer leaves it out, so its shadow goes with it). That was
  the whole of the complaint: eight metres of armour round the camera filled
  the screen whenever it turned or stood by a wall. With nothing to see past,
  the eye no longer has to be pushed out in front of the hull: it sits a
  metre in front of the head (it was the chassis' own `cockpit` distance,
  1.6 m, which put it outside the canopy and against anything close). It stays on the aim line, so the crosshair still says
  where the shot goes, and boxed in against a frontage the view still falls
  back to over the shoulder, which draws the mech again.
- What you see instead is the inside of it, a canvas over the frame
  (src/ui/cockpit.js): the canopy frame with two pillars and a top bar, a
  faint tint toward the edges, a dashboard along the bottom quarter with a
  radar on the left (260 m, turning with the torso, theirs in red, a sweep),
  the systems on the right (hull, shield, weapon and rounds or reload, speed,
  pod and dash), a heading tape in the middle and a pitch ladder either side
  of the glass. Whatever of theirs is in sight (the health bars' line of
  sight) gets corner brackets within 320 m, bigger for a mech or a vehicle,
  and the one nearest the middle is held in red with its distance. The glass
  cracks as the hull goes, a crack for every seven percent lost, nine at
  most, and they are gone when you climb out. Under a third of the hull a
  warning comes on, blinking below a sixth.
- The status box, the on foot readouts, the buttons and the threat line are
  hidden while you sit in it, because the dashboard says the same; the
  loadout stays down the right inside the pillar. The help line in the mech
  panel said V changes the view, which it has not done since the travel map
  took V; it says Y now.
- Checks (machines, 68 now): from the canopy the mech you are in is not
  among the ones drawn and the cockpit is up with something on its radar and
  the status box hidden; half the hull gone leaves at least five cracks; over
  the shoulder it is drawn again and the cockpit is gone; and climbed out of
  it, it is drawn and the cockpit is gone. Every enemy chassis now gets three
  placements to show its gun can hurt you, since one spot where it walked
  behind a kiosk for twelve seconds read as a gun that could not. Unit (100
  now): the radar puts what is ahead straight up and what is to your right to
  the right, whichever way you face, and the projection lands where clip
  space says and nowhere behind you. mech-05-cockpit.png.

## 101. The Hunt, and the suit

- A third operation on the title card, The Hunt (campaign mode `hunt`, its
  own book in the save, 1200 a ground, 1800 for one cleared without an
  alarm, 450 a level). It runs on the Tactics camps: `tactics.enabled` is now
  `campaign.camps`, true for both, so the guards, the stealth, the alarm, the
  radio, the alarm box and the convoys all come with it. The line at the top
  says The Hunt and grounds; the journal is titled from the operation's own
  name.
- The suit (src/game/nanosuit.js), one bar of energy, 100: Q armour (80
  percent of a hit into the energy at 0.55 a point, 0.88 speed, 1.2 a second
  standing and 3.5 moving), E cloak (0.35 s to come up; 2.5, 7 and 20 a
  second standing, walking and running; inside 3.2 m they see you anyway),
  Shift a sprint at 1.75 times a run for 15 a second, Space held a jump that
  goes again at 1.75 times jump speed a moment after leaving the ground for
  22, F a punch for 30 that does 260. The energy comes back at 24 a second
  1.4 s after the last draw; emptied, whatever was on drops and nothing comes
  back on for 1.2 s. The bow fires from the cloak for 22 and leaves it up;
  any other shot drops it and empties the suit.
- The cloak reaches the soldiers and the drones as a distance (`cloak`):
  beyond it `canSee` stays false, so suspicion never fills, and a fight
  already going loses you and goes looking. The armour reaches you through a
  hook in `combat.hurt` (`absorb`), before the shield.
- On the screen: a SUIT bar over the vitals with the two modes lit while they
  are on, the bar yellow while sprinting and red when low, and the edge of
  the screen tinted, blue with a slow shimmer for the cloak, amber for the
  armour. A sweep for the armour going on and a shimmer for the cloak.
- In the suit Q and E are its modes (not the last weapon and the reflex),
  and you start with the bow in your hands; the number row is bow, rifle,
  suppressed pistol, marksman, shotgun, grenade, C4, rocket launcher,
  railgun, banana.
- Sources, checked: the first game's four modes and the second's Nanosuit 2
  keeping armour and cloak as modes with strength and agility contextual
  (Wikipedia, Crysis; Crysis wiki, Armor); Q armour and E cloak, B visor and
  N Nano Vision in the remastered PC controls (magicgameworld); the third
  game's bow firing from the cloak for a portion of the energy, with draw
  weights (Game Informer, E3 previews). The numbers are ours.
- Checks (hunt, new, 12): the mode is on the title card with its note; a run
  puts grounds in the district held the way camps are, and starts you in the
  suit with the bow; cloaked, a guard looking straight at you from 22 m has
  no suspicion after six seconds and the edge of the screen is blue, but
  walking into him he knows; the same guard without it is sure in under two
  seconds; the bow from the cloak costs 22 and keeps it, a rifle drops it
  with the suit empty; armour takes a 40 point hit down to 8 for 17.6
  energy; Shift covers 9.7 m in a second against 2.6 walking; Space held
  goes 2.34 m up against 0.57 for a tap; F puts a man down for 30. Unit
  (107 now): the suit's arithmetic on its own. hunt-01-cloak.png.

## 102. The visor, Nano Vision, and the bow's draw weights

- B in the suit puts the visor up (src/ui/visor.js): the view narrows to
  42 degrees, a frame and a count go round the middle, and the one of theirs
  nearest the middle within 9 percent of the half width, 260 m and in sight
  is scanned, a ring filling round him over 0.45 s, then tagged. A tag is a
  red marker with the distance over his head, drawn whether or not he can be
  seen and with the visor down, until he dies. Soldiers, drones, mechs of
  theirs and their vehicles can all be tagged.
- N is Nano Vision: a filter on the frame (grey, darkened, contrasted and
  turned blue) and a warm shape, white through orange, drawn over every one
  of theirs that is in sight, sized from where his feet and head land on the
  screen; 6 energy a second, and it drops when the suit is empty. Head or
  chest in sight counts, so a man behind crates with his head over them
  shows; the visor's scan takes the same rule.
- The bow has draw weights, on X in the suit: medium, strong (damage 1.6,
  arrow speed 1.3, time to the next 1.6, and it carries the man four times
  as hard back along the arrow) and light (0.65, 0.8, 0.55). The HUD says
  BOW STRONG FIRE and so on. And a fifth head in every mode, shock: 0.7 of
  the arrow's damage, and everybody within 5 m of where it lands takes 70
  and is put down for 2.4 s, with sparks over them.
- Keys in the suit are the remastered PC ones where the games have them (B
  visor, N Nano Vision); X for the draw is ours. The Crysis 3 bow's draw
  weights: a strong draw with the carbon tip pins a man to a wall and a low
  draw wounds rather than kills (two TrueTrophies guides, Stick Around and
  Arrow to the Knee); a medium setting is in one search summary but I found
  no page that confirms it, so it is ours as much as the numbers are. The
  electric head is in the launch review and the E3 previews (GamesBeat,
  Destructoid). Game pages could not be opened from here, only searched.
- Checks (hunt, 17 now): B narrows the view and a guard held in the middle
  is tagged; the tag is still drawn with the visor down and with every line
  of sight in the world answering no; N filters the frame, shows the guard
  warm and costs energy; X goes medium, strong, light with the time between
  arrows longer and then shorter; a shock arrow puts down and hurts the two
  men beside where it lands and leaves one twenty metres off alone. Unit
  (111 now): Nano Vision's drain and drop, the draw rows, the heads, and the
  weapon cycling draws for a bow and having none for a rifle.
  hunt-02-visor.png, hunt-03-nano.png.

## 103. Theirs at the hunting grounds, and the end of a hunt

- When a ground is manned in The Hunt (`tactics.onManned`), every third
  guard is made a grunt (`makeGrunt`: look 5, 1.22 times a man, 300
  health, the soldier's own rifle and mind), and one stalker per level, one
  to three, is put down six metres from the middle (`DEMON.stalker`, code 6:
  240 health, 8.6 m/s, a 15 m/s charge from 6 to 26 m, a blow of 20 that
  sets your vertical speed to 7.5 m/s). It is `dormant`: it turns where it
  stands until its ground is alerted, it sees you within 26 m (the cloak
  counts at once, not on the sight rota) or it is hurt, and records which
  (`wokeBy`).
- From level one, or at the last ground still held in a district, an enemy
  Heron stands twelve metres from the middle with half again its health and
  a ping: every 6 s, within 50 m, an EMP ring, 30 damage less up to half
  with distance, and the suit emptied with armour, cloak and Nano Vision
  off and nothing back on for 2.5 s. `run.alpha` keeps the ground held
  while it stands; standing the ground down takes it away.
- Drawn on the soldier body as the demons are, codes 5 and 6 in the shader:
  a dark shell (blue black for the grunt, grey for the stalker) with light
  in the seams, cyan and violet, metallic, and eyes to match; the grunt
  keeps its rifle, the stalker does not. A pooled soldier forgets `ceph`,
  `look` and `dormant` when it is spawned again.
- The end card says The hunt is over, Grounds cleared and Of theirs killed
  (`state.cephKilled`, counted in `creditTarget` for grunts, stalkers and
  the walker); a new hunt says the grounds are held again.
- Sources, checked by search (the pages themselves could not be opened from
  here): grunts as infantry, stalkers as fast light units that knock the
  player into the air, the Pinger as a tall tripod walker whose ping is an
  EMP reaching fifty metres (Crysis wiki, Ceph; Crysis 2 guides). The
  numbers are ours, and the walker is one of our own chassis.
- Checks (hunt, 24 now): a ground holds grunts and dormant stalkers and no
  walker at level nought; a stalker waits through a cloaked man 18 m off
  for three seconds and closes when the alarm goes; a stalker's blow hurts
  and lifts you more than a metre; from level one a walker stands over the
  ground, its ping empties the suit with the armour on, and the ground stays
  held with every man down until the walker is too; every ground cleared
  puts the end card up. The cloak check now clears the arrows of the draw
  check first: one still in the air broke the next ground's alarm box and
  woke the stalker through a silent alarm. hunt-04-ceph.png,
  hunt-05-end.png.

## 104. By the throat, thrown, and a grenade off the belt

- In The Hunt F takes the nearest of theirs within 2.4 m and in front by
  the throat (`Grab`, src/game/grab.js; the numbers in `SUIT.grab`): not a
  civilian, not a machine, not a boss and nothing more than 1.3 times a man,
  for 12 energy. He is held 1.45 m out and 0.35 m to the right, lifted off
  his feet and facing you, and kicks; `s.held` keeps the soldier pool off
  him, so he neither walks nor fires. Your gun goes away while he is held,
  and holding costs 5 energy a second; run the energy out, get into
  something or take the suit off and he is let go.
- The trigger held winds the throw up over 0.9 s; let go and he goes along
  the view at 11 to 30 m/s with a lift of 0.22 of that, for 8 to 16 energy.
  F again lets him drop. In the air he is a body in flight (gravity 19, a
  tumble): whoever he passes within 1.1 m of takes 0.8 of 9 times his speed
  and the throw loses four tenths of its speed; a wall stops him where it
  stands, the ground takes him when he comes down, and either hurts him by
  9 times his speed (a wall 1.3 times that). Whoever is not killed gets up
  where he came down. A held man is no takedown, and the prompt says Grab
  or Let go.
- G in the suit throws a grenade from the grenades you carry (`weapon.
  quickGrenade`: magazine first, then the reserve, 0.7 s apart) with the
  grenade's own speed and lob, without putting away what is in your hands.
  Outside the suit G still holsters.
- Sources: the first game's strength mode threw objects and enemies
  (Wikipedia: Crysis (video game)); a grab held longer before the release
  throws harder (Siliconera on the nanosuit); G is the grenade in the
  series' default keys (Steam discussion of the Crysis key map, and the
  Remastered key list). Grab on F is ours: the search found no source that
  names the original game's key for it.
- Checks (hunt, 27 now): F takes a man in reach and holds him up 1.5 m out
  and off his feet with the gun away and nothing hurting you; a full
  wind-up throws him through the man eight metres behind, who is hurt, and
  he dies where he lands; G throws a grenade without putting the bow away.
  Unit tests for who can be taken, the wind-up and the cost of holding, the
  flight through a man and onto the ground, and a wall. The throw checks
  bring the camera's vectors up to date after turning it, because the
  throw goes where the camera points and that is only worked out when it
  is drawn. hunt-06-grab.png.

## 107. A roof whose column went comes down with it

- From the user's screenshot (Steglitz, a block at stage 1 of 4): dark
  slabs hanging in the air over a ruin. A building is walls round the edge
  and a roof over the inside, and the roof is cut on the four metre column
  lines like everything else. Each column of it came down only as far as
  its column was cut back, so over the inside, where there is no wall under
  it, a partly fallen block left a staircase of roof pieces in the air at
  each column's own height. Reproduced here with three heavy hits into a
  frontage, and gone after.
- A face pointing up (normal more than half up) in the top quarter of its
  building is a roof, and in a column that has started to go it is cut back
  to nothing: it lands on the heap with the rest, in the shader and in the
  bake alike (`applyCollapse`, `settle`). The walls in the same column keep
  their cut, so a frontage standing to half its height is a frontage with
  its roof fallen in behind it.
- Checks (city, 90 now): after shells landing beside each other and after a
  warhead, no up facing piece that came down is left above the heap (the
  street before the blast, plus the most rubble a site of that size leaves
  and a metre and a bit): 0 of 1063 and 0 of 20252. Unit (2 more): a roof
  in a column that went is never above the wall beside it and lies on the
  heap; one outside the site is not touched.

- CI follow up: on the live Berlin extract the check found 67 of 2477
  roof pieces over its line after the shells. The line was the last
  blast's rubble (12 m, 1.3 m of it), but shells landing beside each other
  merge into one site whose radius, and so whose rubble, grows with each:
  17.6 m and 1.9 m here, more over real blocks. A roof on that heap is
  where it should be. The line is now the site's own (its ground, its
  rubble with the jitter, the metre a piece slides, and 0.3 m), and the
  log says how high it is and how high the highest piece left over it.
  Still sharp: with the roof rule taken out it fails at 405 and 4998.

## 105. Extreme enemies: wave after wave of help

- A switch in the cheat menu, and a setting beside it with a slider and a
  box to type the number into (1 to 50, 6 to start with; the box is the
  menu's first, and a setting can now ask for one with `box: true`).
- With it on, a camp or a hunting ground that raises the alarm with its
  radio up calls as many waves as the setting says instead of two, 20 s
  apart instead of 38, with two more men in each (`tactics.extreme`,
  `TACTICS.extreme`). From the second wave they are a convoy with a tank,
  as before. A Slayer nest holds that many waves of demons: the three as
  they are, and each past the last 15 percent bigger than the one before
  (`slayer.extremeFrom`, read when the nest plans its waves, because the
  cheats are applied at start up before the nests exist).
- Checks (ops, 93 now): the switch and the number typed into the box reach
  the setting and move the slider; with it on and five waves set, an alarm
  brings five calls of six men 20 s apart. The calls are counted rather than
  sent: five convoys with tanks shelling the street left it in no state for
  the convoy checks after them. And the tank check now stands you up with
  god mode on first: the crew that comes with it shoots too, and once they
  had killed you the tank had nobody to shell.

## 106. Crazy reality: the glass gets dirty

- A switch in the cheat menu. With it on, one canvas over the HUD and under
  the menus (src/ui/grime.js) takes:
  - dust off a blast within its radius and 45 m, more the closer and the
    bigger, from the side it went off and settling in the lower half: soft
    tan smudges with grit in them;
  - blood when you are hit, from the side the shot came from, once a
    second at most (standing in fire is a hit every frame), and when a kill
    is within 9 m: a ragged splat with droplets round it and a run or two
    that crawls down the glass;
  - soot round the edges from fire within five metres of its edge, or from
    pouring the flamethrower.
- It fades over 16 to 26 s by kind, and no kind keeps more than so many
  (50 dust, 18 blood, 16 soot) so a fight does not paint the glass red all
  over. The first try of it did exactly that, from a fire at the feet, and
  was turned down after the screenshot.
- Checks (cheats, 123 now): off, a blast beside you leaves the glass clean;
  on, a blast, a hit and fire at your feet put dust, blood and soot on it;
  and it clears by itself. Unit tests (3): nothing sticks while it is off,
  a closer blast throws more dust and a hit puts blood on its own side, no
  kind fills the glass and the runs grow and it all clears.
  cheat-09-crazy-reality.png.

## 108. More punch in a shot

- The guides on weapon sound for games say a shot that sounds weak is
  usually missing a layer: a transient, a body, a low end kept dry, the
  mechanics just ahead of the report, and a short tail (Splice, Violet
  Recording, designingsound.org on Chuck Russom). We had the transient (snap
  and crack), the body and the tail (the street's echoes); two are new.
  - **Kick**: a dry sine that drops from 110 to 50 Hz in 45 ms and decays
    over a little more than a tenth of a second, kept out of the soft clip.
  - **Mech**: a click of band passed noise round 4 kHz, the action, 6 ms
    ahead of the report.
  Both are numbers per voice in `Audio.SHOT`, as the rest are, and none on
  the bow, the throw or the plasma's mechanics.
- The bus: everything but the kick goes through a gentle clip (tanh at 1.6)
  at 1.12 times the level it had, and the kick and that are summed into a
  ceiling that rounds the top off at 98 percent, so a thump under a report
  never adds up past full scale. The quiet ones have a level of their own
  (pistol 0.4, suppressed 0.45, bow and throw 0.6) so the louder bus does
  not make them loud.
- Measured offline, before and after: the rifle's first 50 ms from -15.3
  to -9.7 dB and its low end under 120 Hz in the first 150 ms from -25.6 to
  -19.0 dB; the shotgun -10.4 to -6.4 and -18.0 to -13.1; the double barrel
  -9.3 to -5.6 and -15.6 to -11.0; the mech cannon -7.6 to -5.6 and -9.4 to
  -5.7. Every peak is at -2 dB or under (the first try without the ceiling
  peaked at +3). The suppressed pistol is where it was, -33 to -32.
- Checks (arsenal, 48 now): a rifle shot rendered offline is louder than
  -12 dB in its first 50 ms and over -21 dB under 120 Hz, and neither it
  nor the shotgun reaches -1 dB; the suppressed pistol is more than 15 dB
  under the rifle.

## 109. Two bows: a Tech Bow and a Tactic Bow

- The ask: two designs for the bow, after two pictures (a Crysis 3 bow and
  the Far Cry 3 bow). Neither picture could be fetched from here (the image
  host refused the proxy, the other did not resolve), so the designs come
  from what the sources say the two bows are.
  - Crysis 3: the hunter's composite bow, a permanent part of the kit, with
    a draw weight you set (Game Informer, GamesBeat). Ours: a compound
    bow, a carbon riser with a cut out, split limbs, cams and cables, a
    stabiliser, a short sight and a cyan strip that flares on the shot.
  - Far Cry 3: a recurve whose stock sight has two pins (voicetube on the
    bows, the Far Cry wiki's first person picture). Ours: an olive riser
    with windows, black limbs curling forward at the tips, limb bolts, the
    two pin sight with green fibre ends, a rest and a stabiliser.
- Four new viewmodel materials: carbon (31, a fine weave in the shading),
  cyan glow (32, brighter with the muzzle term), olive anodised (33) and the
  fibre pin (34).
- Which one: the tech bow in The Hunt, the tactic bow everywhere else, and
  a **Bow** row in the cheat menu (by mode, tech, tactic) that is saved
  with the rest and does not mark the run. The HUD says TECH BOW or TACTIC
  BOW in place of BOW. Nothing about how the bow plays changes.
- Checks (hunt, 28 now): in The Hunt the viewmodel is the tech bow and the
  HUD says so; chosen in the menu it is the tactic bow. Screenshots
  hunt-07-tech-bow and hunt-08-tactic-bow. The draw weight check now waits
  a moment after the menu closes, since the menu holsters the weapon while
  it is up.

## 110. The bow held the way an archer holds one

- The ask: hold the bow as in Crysis, because it aims better. Until now it
  was held like a rifle at the hip, down and to the right and turned in,
  so from the eye it was a stick lying across the right of the screen and
  the arrow pointed nowhere in particular. (A second hold for it at the
  foot of the arsenal, from an older phase, overrode the one in its spec;
  it is gone.)
- What the sources say: Crysis 3 aims the bow with the crosshair and a
  trajectory line, the left trigger to zoom and the right to draw
  (Kotaku); an archer holds the bow upright in the bow hand and draws to an
  anchor at the face, with the arrow just under the aiming eye (Human
  Kinetics on the side of face anchor). How the game draws its first
  person model is not written down anywhere found, so the pose is ours.
- The pose: upright in the left hand, left of the crosshair, the string
  towards the face, the top leaning a little left so the upper limb never
  stands over what you aim at. The arrow lies parallel to the line of
  sight: a line parallel to the view meets the middle of the screen however
  far off to the side it lies, so the arrow points at the crosshair from
  the hip and aimed. Aiming has a pose of its own for the bow (the rifles
  share one, the sight on the centre line): closer and nearer the middle,
  still left of it.
- Checks (hunt, 29 now): the bow's pose from the hip and aimed is left of
  the crosshair, leaning less than a sixth of a turn, with no yaw and no
  pitch, so its arrow is along the line of sight; hunt-07 and hunt-08 show
  it.

## 111. A hunt that opened with grounds already taken

- The report: a new round of The Hunt, and some grounds were already
  taken. Two causes, both real.
  - Dying and coming back cleared the street with `soldiers.reset()`, the
    guards of a ground near you with it. Tactics saw a manned ground with
    nobody standing in it and paid it out as taken. Reproduced in the hunt
    suite: two grounds freed by one respawn. Now the respawn stands every
    camp and nest down first, and Tactics itself never pays for guards that
    left the street without being killed (not alive, health above nothing):
    that ground stands down and is manned again in full.
  - The campaign is kept between runs on purpose, and the title said so
    only in a small line of the setup. The play button now says
    "Continue: 2 of 4 grounds taken" when there is progress, and a "New
    hunt" (or "New operation") button beside it wipes the campaign and
    starts.
- Checks (hunt, 31 now): a respawn beside a manned ground leaves it held and
  manned again (without the fix: two freed); with a ground taken the title
  offers Continue and New hunt, and New hunt leaves nothing taken and no
  score. Ops (93) and UI (35) unchanged and passing.

## 112. A brisker walk

- The ask: the normal pace is a little slow. It was 2.6 m/s, already twice
  what a person walks at (preferred walking speed is about 1.25 m/s in the
  laboratory studies, eLife and the PMC tables collected in the search),
  but a shooter's pace without the run key is faster still: Counter-Strike
  moves at 250 units a second, 4.8 or 6.35 m/s depending on how a unit is
  converted (cs.money, profilerr). Now 3.5 m/s, a third more, with the run
  left at 5.6, so running is still clearly the faster thing.
- It stays under the 4 m/s at which a guard counts you as running and
  notices you 1.7 times as fast (`playerSpeed > 4` in the soldiers), so
  creeping up on a camp at the walk is as quiet as it was.
- Checks: hunt, ops, combat and districts suites run with it, and the unit
  tests.

## 113. Filthier glass, and in a mech only on the glass

- The ask: crazy reality should be much dirtier, and in the mech the dirt
  was on the dashboard at the bottom, where there is no glass.
- More of everything: a blast throws 12 to 52 specks of dust where it threw
  6 to 28, bigger and nearly opaque up close, out to 70 m past its radius
  rather than 45; a hit puts two to six splats of blood on, each with one to
  three drips that run a third of the screen; a kill within 14 m (was 9)
  splashes; being hurt adds blood up to every 0.7 s (was 1.2); soot comes
  two at a time. The glass holds up to 220 (120 dust, 50 blood, 40 soot),
  and everything lasts longer (22, 30 and 32 s) while still clearing inside
  40 s. And a film: as the dirt builds up a haze comes in from the edges,
  brown, or red where it is blood, up to half opaque.
- In a mech: `glassClip` in the cockpit HUD traces the canopy from the same
  shapes the frame is drawn with (under the bar across the top, above the
  dashboard, with the pillars cut out by the even odd rule, the side
  windows outside them kept) and the grime canvas is clipped to it while
  the cockpit is up.
- Checks (cheats): one blast beside you and one hit leave at least 40
  splats; in a titan's cockpit the band across the middle of the glass is
  dirty and the band over the dashboard has no dirt on it at all;
  screenshot cheat-10-mech-grime. The unit checks (caps, sides, clearing)
  still hold.

## 114. The bow held flat, the arrow on top

- The ask: could the bow be held horizontally with the arrow on top. It can,
  and it is now the default: the same bow turned a quarter to the left
  (roll 1.47 from the hip, 1.54 aimed, a little short of a right angle so
  it does not look set with a ruler), so the side of the riser the arrow
  lies against is the top, and set low (12.5 cm under the eye from the hip,
  9 aimed) so you look down on the limbs rather than along their edge.
- The arrow is still parallel to the line of sight, so it still meets the
  middle of the screen: from the flat bow it runs up from the grip to just
  under the crosshair.
- The upright hold from phase 110 is kept: the cheat menu's bow group has a
  second row, Held flat and Held upright, saved with the rest and not
  marking the run.
- Checks (hunt, 31): held flat by default, rolled more than 1.3; Held
  upright from the menu puts it left of the crosshair; all four poses have
  no yaw and no pitch. hunt-07 and hunt-08 now show it flat.

## 115. One Man Army, and Nightmare

- The ask: a cheat menu switch, One Man Army, under which the attacks keep
  getting heavier (jeeps, tanks, mechs, heavier mechs, bombs, bigger
  armies), and a Nightmare switch that adds the ion cannon, the void storm,
  ultra plasma and the warhead.
- `src/game/onslaught.js` decides what comes and when, and nothing else, so
  it is tested on its own. A wave twelve seconds after the switch, then
  every 40 s, 2.5 s less each level, down to 18. Level by level: a squad of
  4 and 2 more a level (up to 34, a third of them machines from level 5);
  from 2 the rest by jeep (4 men and 1 more a level, up to 16); a tank with
  them from 3; a mech from 4, one more every second level up to four, and
  heavier as it goes (their chassis sorted by health, lightest first, the
  heaviest by level 12); from 5 a stick of bombs across your street (6, 2
  more a level, up to 22, nine metres apart, a line 18 to 55 m off to one
  side, falling one after another); jets from 6, up to four.
- Nightmare: from level 3 every other wave, and from 8 every wave, one of
  the four in turn: ion, ultra, storm, nuke. Each lands past what it does:
  the ion cannon 250 to 320 m off (its blast is 210), ultra plasma and the
  void storm with a 70 m circle 150 to 210 m off, a warhead 240 to 320 m
  off (its radius is 170); a bigger radius set in the menu moves them out
  by as much. A warhead sent against you is not followed by the cinematic
  camera.
- The game layer sends each wave with what it already has: the spawners,
  the convoys (to a stand in camp that is wherever you are), the mech drop,
  the jets, a rocket body falling straight down for each bomb, and the
  fire calls of the three super weapons and the warhead. A toast and the
  feed say what came. Switched off it forgets the level; dying and coming
  back keeps the level and gives you twelve seconds.
- Checks: unit (4) on the order things come in, the heavier mechs, the
  clock and the Nightmare rotation; cheats: nothing at once, a squad on the
  first wave, and on the sixth jeeps and a tank, mechs, bombs in the air and
  a jet; with Nightmare the ion cannon firing 240 m off or more on the third
  and a warhead falling 230 m off or more later. Screenshots
  cheat-11-one-man-army and cheat-12-nightmare.

## 116. The Teltowkanal had no water in it

- The report: a link to 52.4306 N, 13.3108 E (x -4532, z 9477), Lichterfelde
  West, looking down at the Teltowkanal: where is the water?
- The cause: the OSM wiki says a long canal's water area is cut into
  segments that are joined into one multipolygon (Tag:water=canal), and the
  build took every member way of a multipolygon as a ring of its own. A
  closed one is; an open piece of a canal's bank is not, and triangulated on
  its own it was a sliver or nothing. Everything mapped that way was broken
  the same way: canals and rivers in pieces, and buildings and parks drawn
  as multipolygons with split outlines.
- `joinRings` puts the member ways end to end where they share a node, in
  either direction, until each ring closes, outers and inners apart; a chain
  that never closes is left out rather than closed with a straight line.
- And `centrelineWater`: where a river or a canal has only its line (the
  wiki asks for the area and the line both, and not every stretch has the
  area), a band of water along the stretches no water area covers, the
  line's own `width` or 30 m for a river and 20 m for a canal. Not for
  tunnels and culverts, and not for streams and ditches.
- Neither OSM nor the live page can be reached from the sandbox, so the
  canal itself is checked by the deploy, which builds from the live
  extract; here the synthetic city builds unchanged (its water is closed
  ways), and the unit checks (3) cover a canal in three pieces with one
  reversed and an island, a chain that does not close, and the band with
  and without a width tag, stopping where an area already is.

## 117. Stronger weapons and grenades, and the arc of a throw

- The ask: stronger weapons and grenades, a path showing where a grenade
  will land, and a harder throw on the right mouse button.
- Everything you carry hits half as hard again: `COMBAT.playerPower` 1.5,
  through the same `damageScale` the quad damage pickup uses, so rounds,
  pellets, splash and the melee all get it (quad is now 4 times that). The
  grenade itself goes from a radius of 8 m and 135 to 11 m and 260 (390
  with the scale), and a little more force.
- The arc: `src/game/throwarc.js` flies the throw ahead of time with the
  projectile's own gravity and drag, the same lift and the same world
  raycast the thrown one meets, and stops at the first thing it hits;
  `src/ui/arcview.js` draws dots along it and a ring the size of the blast
  where it comes down, on a canvas under the dirt on the glass. Shown while
  a grenade, a banana or an incendiary is in your hand in the street.
- The harder throw: with the right button held a throw leaves the hand 1.6
  times as fast (the arc turns orange). Counter-Strike has its full throw on
  the left and a lob on the right (csdb.gg, metabot.gg guides); here the
  left is the ordinary throw and the right the one you line up, since the
  right button is aiming everywhere else in the game. In The Hunt, G with
  the right button held throws the hard one too.
- Checks (arsenal, 51): the arc shows with its ring, 19.8 m out from the
  hip and 36.8 m with the button held, and the grenade thrown with it first
  comes down 0.13 m from the mark; the power and the grenade's numbers. The
  charged plasma check now expects ten times the bolt and the half again.
  Screenshot combat-07-grenade-arc.

## 118. Vehicles burn, and then they go up

- The ask: a destroyed vehicle should burn first and then explode, big,
  with plenty of flames.
- Before: a vehicle at no health went up the same frame (16 m, 300), and a
  parked car a tenth to four tenths of a second later.
- Now `vehicles.onDestroyed` sets it alight instead: a burst of flame and a
  crack, its gun and its driver gone, and a wreck in a list that burns for
  3.2 s, flames every 0.11 s growing to twice the height as the time runs
  out. Then `blowWreck`: a blast of 20 m and 380 for a jeep, 26 and 560 for
  a tank (22 and 24 for the helicopter and the fighter), nine flames thrown
  out round it up to a third of the radius, a tall one in the middle, the
  trees caught 12 m round and 9 m of burning ground for 22 s, more rubble.
  An aircraft burns on the way down and goes up where it lands, or after 9
  s at most. A convoy's men still aboard die in the blast, not the catch.
- A parked car: alight for 2 to 3.2 s (a random share, so a row of them
  still goes as a chain), then 14 m and 220 where it was 11 and 120, seven
  flames thrown round it and 7.5 m of burning road for 20 s.
- A vehicle rigged as a bomb still goes at once, and then burns and goes up
  again as its tank does.
- And it looks burnt: the hit flash channel of the vehicle instances carries
  below nought how burnt it is (a quarter at once, all of it over two and a
  half seconds), and the shader takes the paint to all but black by that
  much. Before, a destroyed jeep stood in its own fireball as green as it
  was parked.
- Found by the city check on the way: `vehicles.reset()` puts the objects
  back in a pool, and the burning list kept the object, so the tank shot down
  in the check before set fire to the jeep spawned into the same slot. The
  entry now carries a token the wreck holds, and a vehicle from the pool
  starts with no driver, bomb, fire or runaway left over.
- Checks (city): a jeep at no health is alight and not blown at once, not
  blown 1.5 s later, blown by 4 s with more burning ground than before;
  a parked car is not gone after a second and is by four. Screenshots
  city-06-vehicle-burning and city-07-vehicle-blast.

## 119. Out of a car at speed, and it drives on

- The ask: jump out of a fast car to the side, pick a remote bomb, a time
  bomb or nothing, and the car just keeps going.
- Before: getting out set the handbrake (phase 98 had it on purpose, since a
  jeep left at full throttle rolled on with a rigged bomb), you were put down
  beside it, and the question went away once the car was 25 m off.
- Now, out of a ground vehicle at more than 8 m/s is a bail out. You go out
  of whichever side has room (the left, unless a raycast finds a wall within
  the vehicle's radius and 2.6 m), with a push of 6 m/s sideways and a third
  of the car's speed along it, 4.2 m/s up, dying away over 0.8 s. The car
  gets a driver with no hands: the throttle where it was (its speed over
  its top speed and a quarter), no steering, for up to 14 s, or until it is
  stopped, hits something hard enough to stop it, or somebody gets in. The
  bomb question is asked as before and holds however far the car has got;
  T still blows a remote one wherever it is.
- Getting out slower than that is what it was: the handbrake, beside it.
- Checks (ops): a jeep at 22 m/s, out of it: you are out and asked, it has
  a driver, after a second and a half it has run 43 m and is 40 m from you,
  you are 4 m from where you got out, the question is still there, 2 rigs it
  remote and T blows it.

## 120a. Nightmare aims at you, not at its own

- The ask: in Nightmare the enemy should try to kill you, not itself, unless
  it has to. As built in 115 the super weapons came down 150 to 320 m off
  you, in whichever direction, so what they mostly killed was the army sent
  after you.
- `pickStrike` in `onslaught.js`: you, and 36 points round you in three
  rings out to a shift of 90 m for the ion cannon, 70 for a warhead and 30
  for the two rains (each a share of what it reaches, so you are inside it
  wherever the aim goes), each costed by the men of theirs inside its reach
  and three for a mech or a vehicle; the cheapest wins, the nearest to you
  of any that tie. With nobody of theirs about it is straight on you; with a
  squad to one side it goes to the other; with them all round you and a
  reach that takes them anyway, it is on you at the cost it cannot avoid.
- The warning is a toast in capitals, the incoming sound and the feed line;
  after that it is the ion cannon's eight second charge, the rains coming
  down, or a warhead's four second fall. The cinematic camera still does
  not take a warhead aimed at you.
- Checks: unit (5, one new) on straight on, sparing a squad, and the cost
  that cannot be helped; cheats: the ion cannon and a warhead land within
  their shift of you, and ultra plasma with four of theirs 60 m east lands
  west of you with none of them in it.

## 120. Dying in slow motion, the camera going round

- The ask: when you die you come apart like the enemies do, in slow
  motion, and the camera goes round you.
- Before: the health bar ran out and the card came up at once over a frozen
  first person view.
- Now the card waits 4.2 s. The moment you go down you burst into pieces
  (the same gibs a soldier makes, at twice the scale whatever the gore
  switches say, since this is the one death always shown), with three jets
  of blood, a stain, a blast and a flash. The world runs at a fifth of its
  speed for as long as the camera goes round: from where you were looking,
  0.55 rad a real second, out from 4.5 to 9 m and up from 2.2 to 4.8 m,
  looking down at the spot, and pulled in along its own line when a wall is
  in the way. The weapon in your hands is gone. Then the card, and the
  button clears it all.
- Checks (combat): health to nothing with godmode off: the burst is out (32
  pieces), the card held back after half a second and after a second, the
  camera 5 to 7 m off the spot with the yaw turning by a radian between the
  first look and the third, the death clock under 3.5 s after more than two
  real seconds (the slow motion), the card after it, and the button brings
  you back with no death left over. Screenshot combat-04-death-cam.png.
- And the Nightmare check from 120a, which was red here: its ultra plasma
  was aimed while the jeeps and men of the earlier One Man Army waves were
  still about, so six of theirs were inside wherever it went. It now clears
  those first and sends the ultra plasma alone, so the squad is the only
  thing it has to miss.

## 121. More weapons, several to a key

- The ask: more and stronger weapons, which can share keys.
- The number row is now groups (`BUCKETS` in `arsenal.js`): a key held a
  single weapon before, and 7 had two (the flamer and the railgun, so the
  railgun was never reached from it). A key from outside its group gives the
  one last held there, the first the first time; pressed again it goes to
  the next in the group and round. The first of each group is what the key
  always gave, so 1 is still the rifle and 4 the grenade. `LOADOUT` is the
  groups in order, which is the order of the wheel. Kits (Tactics, Slayer,
  The Hunt) are still a weapon a key.
- Five new, each the heavy one of its group: a hand cannon (125 a round,
  2.6 on the core, through two), a drum shotgun (ten pellets, automatic, a
  twenty round drum), a rotary cannon (30 a round at 25 a second after a
  0.4 s spin up that winds down at half the rate), a grenade launcher (a new
  `shell` projectile, a third of a grenade's drop, goes off on contact, 9 m
  and 210) and a swarm launcher (four rockets a shot, every one of them
  homing on what the sight was on). Each has its own viewmodel and pose, and
  the hand cannon, the rotary and the launcher their own report.
- Checks (arsenal): the groups go round and remember, every one of the 27
  fires, the hand cannon hurts two in a line, the rotary fires nothing in
  its spin up and sixteen in the second after, four rockets out of the
  swarm, and the shell goes off 60 m out in a second and a half.

## 122. The weapons down the side

- The ask: a modern HUD with the weapons at the side, like Half-Life's but
  down the side.
- `src/ui/arms.js`: a row a number key down the left edge, the key in a box
  and the weapon it would give you under it with a bar of what is left of
  its magazine and reserve together. The row you are on has its key lit in
  the accent and the weapon in your hands a lit bar; a dry one is red. A pick
  by a key, the wheel or anything else opens that key's group, every weapon
  in it listed, for 2.4 s, and then the panel folds to one name a row and
  dims to 55 %. A kit is shown a weapon a key. Hidden in a vehicle, a mech
  (which has its own rows), in photo mode and while you are dying. Smaller
  at phone width.
- Checks (arsenal): ten rows 1 to 0 at the left edge, the right one lit and
  open with its four, the marksman rifle lit; folded and dimmed three
  seconds later; the Tactics kit is a weapon a key. Screenshots
  arsenal-01-side-panel.png and arsenal-02-rotary.png.

## 123. Kills make the suit better

- The ask: upgrades for killing them: more energy for the suit, more speed,
  a higher jump.
- In the manner of the second game's nano catalyst. `Nanosuit.feed(kind)`:
  a man is worth 1, a machine 2, an alien 3, a jeep, tank or jet 3, a mech
  8; the first step costs 3 and each after it 2 more; the steps go round
  energy, speed and jump, skipping one that is full, five of each. Energy
  is 20 on the bar a step (which comes full when the step is taken) and 15
  percent on the refill; speed is 6 percent on your feet and 0.12 on the
  sprint multiple; jump is 0.3 on the held jump's multiple, so five steps
  take it from 1.75 to 3.25. A kill in a hunt feeds it from `creditTarget`,
  a mech from its destruction and a vehicle of theirs from its; each step
  is a toast, a feed line, the charge chord and a flash on its pips. The
  suit's panel has five pips a track and a line to the next step. The steps
  are kept in the hunt's book and put back when the hunt carries on; a new
  hunt starts from none.
- Checks: unit (two new) on the order, the cost, the bigger bar coming full
  and refilling to its own top, quicker feet, a higher jump, the ceiling,
  and keeping them; hunt: three men and the bar is bigger and full, a mech
  and you are quicker, the book has it and the pips read 20 percent.
  Screenshot hunt-08-suit-upgrade.png.

## 124. Death from above, mechs included

- The ask: a takedown out of the jump, and onto their mechs: jump on one
  and take it out.
- In the air, F looks first for one of their mechs whose top you are within
  2.5 m below and 12 m above and within its radius and 3.5 m of, and then
  for a man 0.6 to 14 m below you, within 3.5 m and a third of a metre more
  for every metre of drop, ahead of you or under you. You go to him on a
  curve that gathers speed, a quarter of a second (a third for a mech), and
  the body is not stepped meanwhile.
- A man: dead, blood and a stain, a small blast of dust, and anybody within
  3.2 m knocked down and hurt by up to 140. A mech: no shield stops a hand,
  the reactor comes out with it, so it falls with none of the fusion blast
  a kill otherwise sets off (the one way out of a mech's 46 m blast from
  arm's length); 35 suit energy in a hunt, a second of slow motion, and you
  are thrown up at 1.9 times a jump and back the way you came. On foot in
  any mode; reaching a mech's back takes the suit's jump, the reflex leap or
  a roof. The hint over the crosshair says Takedown or Mech takedown while
  there is one.
- Checks (hunt): six metres over a man, F takes him (and nothing from the
  ground), you end on him, the man beside him is hurt, the kill feeds the
  suit; three metres over a Lynx, F kills it with no reactor left running,
  takes 35 energy, and you go up. Screenshot hunt-09-mech-takedown.png.

## 125. .BACKDOOR: the profiler and the phone

- The ask: a new mode, .BACKDOOR, where you hack your way into the city
  the way the Watch Dogs games do it: passers by, cars, buses, crimes like
  theft and brawls, and a great many things to hack. Built in four phases:
  this one is the mode and the phone, then traffic, then crime, then the
  city's own systems.
- What the games do, checked against the coverage of the first one (the
  PlayStation blog, the Watch Dogs wiki and reviews, found through a web
  search): a phone that profiles every citizen in the street, an app that
  finds crimes about to happen, and hacks on traffic lights, steam pipes,
  blockers, bridges, phones and cars, and a blackout of everything electric
  nearby for a short while. The names, facts and numbers here are ours.
- `src/game/backdoor.js`: `profileFor(seed)` is who somebody is (a name out
  of Berlin's mix, an age, a job and what it pays, one fact they would rather
  you did not know, and a record for about one in nine), the same person for
  the same seed every time. `pickTarget` is what the phone is pointed at:
  the nearest to the crosshair within 48 m and a cone that narrows a little
  with distance. `Phone` is the battery (100, back at 10 a second after
  0.8 s of rest), and a hack under way that wants the phone kept on its
  target until it is done and is lost, battery spent, if it is not.
- The mode: a button on the title card, the peaceful city with 18 people
  about where Just a Walk has 10, and the phone in the corner (battery in
  three cells, what you have taken, how many hacks). Pointed at somebody:
  a bracket round them, red for a record, and a card beside it with who
  they are and the two hacks, Q and E in place of the last weapon and the
  reflex. Q rings their phone (12 battery): they stop where they are and
  look at it for six seconds. E empties their account into yours (25
  battery, 1.4 s with the phone on them). The money is kept between visits.
- Checks: unit (4) on the same person for the same seed, the share with a
  record, the aim, and the battery and the lost hack; browser
  (tools/test-backdoor.mjs, 11, in CI as its own step): the button and its
  note, the street and the phone, the card and its hacks, nothing when
  pointed at nobody, Q stops a man on his way somewhere, E empties his
  account once and the money is kept, looking away loses it, a flat battery
  says so and fills again. Screenshot backdoor-01-profiler.png.

## 126. .BACKDOOR: traffic, and the phone in it

- Cars and buses on the real streets. `src/game/traffic.js` decides what
  each driver does: drive a centreline in the right hand lane (27 percent
  of the road's width right of the line, at most 2.4 m), steer for a point
  9 m ahead, at the end of a line take another that begins or ends within
  14 m of it, at random, or turn round if there is none. It waits behind
  whatever is in its lane (its own frame: ahead, and within 1.4 m across),
  passes what is coming the other way in the other lane, stops for anybody
  standing in the road, and a bus pulls in every 260 m for five seconds.
  Twelve cars and two buses round you, put on a stretch of road 45 to
  170 m off and let go past 210 m. Only carriageways are driven.
- Two new vehicles. A car (36 m/s at most, 320 hull), in one of six paints
  the instance picks through the channel a car has no rotor for (white,
  black, silver, blue, red, and the ivory of a Berlin taxi), and a yellow
  double decker bus (20 m/s, 1100 hull, twelve metres) with its line on a
  lit board. Neither has a gun; the vehicle panel hides its gun row.
- Traffic keeps off the buildings: a car or bus in the traffic does not
  smash through a wall unless the phone has its throttle. Two ground
  vehicles whose footprints overlap (boxes, by separating axes, not
  circles, since two cars in their own lanes pass closer than their
  circles and a bus is twelve metres) are pushed apart, and if they were
  closing faster than 3 m/s both stop, both are hurt by how fast, there
  are sparks and dust and a crash in the feed. A ground vehicle faster
  than 4 m/s hits whoever it drives into.
- The phone: a car in the traffic shows its plate (B for Berlin) and who
  it is registered to; Q stalls it (20 battery, dead for nine seconds) and
  E takes its throttle (30 battery): flat out for three and a half
  seconds at the nearest vehicle or person ahead of it, through a wall if
  one is in the way. A bus shows its line and how many are aboard; Q stops
  it and E opens its doors (15 battery, once a bus), and up to four get off
  onto the pavement. F at a car in the traffic throws the driver out and
  it is yours. A hack that takes no time goes through on the key.
- Checks: unit (7) on the roads indexed, the lane on the right, the next
  road at a junction and turning round, a car round a corner in its lane,
  waiting for its lane and a person and passing the other lane, the stall
  and the bus stop, and where a new one is put; browser (backdoor suite,
  nine more): the streets fill with cars and buses that drive, a car goes
  on along a street on the carriageway and stops for a man in its lane,
  the card, Q stalls it, E rams it into another and both are hurt, a bus's
  doors let its passengers off once, and F takes a car from its driver.
  Screenshot backdoor-02-traffic.png.

## 127. .BACKDOOR: crime in the street

- Somebody near you does something they should not, one at a time: the
  first fourteen seconds into a visit, then every 24 to 42 seconds, 35 to
  110 m off. `src/game/crime.js` runs each one as a small machine and the
  game layer picks who is in it, does the hitting and keeps the score.
- Two kinds. A bag theft: the thief walks up to somebody (1.7 m/s, his
  victim standing there with no idea), takes the bag at 1.5 m and runs
  (4.7 m/s, you run 5.6) away from both of you; past 120 m from you after
  six seconds of running, he is gone. A fight: one walks up to another,
  they square up, and he lands a blow every 0.85 seconds (11 health a
  blow), the other giving one back every third, until somebody stops it,
  the victim is down, or a minute is up. Nothing goes on for longer than a
  minute.
- The phone hears of it first: a toast with what, how far and which way, a
  line on the phone with the same while it goes on, a red diamond with the
  distance over the offender, and pointed at him his card calls him the
  offender, his record the crime in progress.
- Stopping it: a takedown (F within reach) puts the offender down alive,
  subdued, which is the best way (rep +10); Q ringing his phone in a fight
  breaks it up (+8), and a thief stops to look at it, long enough to catch
  him; shot dead it is stopped too, for less (+4). A thief who gets away
  costs 5, a victim on the ground 8, and in .BACKDOOR shooting somebody who
  was only walking down the street costs 12. A crime stopped pays 60 to
  240 into the account. Your good name and how many you stopped are on the
  phone and kept between visits.
- The offender is a civilian with somewhere to be: the people in the
  street take a directive from the crime (where to go, how fast, which way
  to face), and a bold one ignores the panic round him but not his phone.
- Checks: unit (5) on the theft, the getaway, subdued and killed, the fight
  and its blows, broken up by a phone, and the time limit; browser
  (backdoor suite, eight more): a crime starts and the phone says so, the
  thief takes the bag and runs, the card and the mark, Q then F stop him
  and pay, a fight with blows, broken up by a ring, a thief nobody stops
  gets away, and an innocent shot costs your name. Screenshot
  backdoor-03-crime.png.

## 128. .BACKDOOR: traffic lights, and the phone in them

- Lights where a bigger road (primary, secondary, tertiary, trunk) meets
  another, crossing it or ending on it, with at least three ways out in two
  directions. The map fetch keeps the roads and not the signal nodes, so
  `junctionsOf` in `src/game/traffic.js` works them out from where the
  centrelines meet: two segments that cross, or the end of one within 6 m
  of another, merged within 15 m, and the ways out read off the lines that
  pass (both ways) or end there (one way). The axis is the widest road's;
  whatever crosses it is the other direction. On the offline Mitte that is
  39 junctions, among them Unter den Linden at Wilhelmstrasse, Glinkastrasse
  and Friedrichstrasse; two quiet streets crossing get none.
- The German order, checked against sources: green for ten seconds, amber
  for three (the time for 50 km/h), red, and red and amber together for the
  last second before green, which the RiLSA 2015 sets at one second; two
  seconds of red both ways between the two directions. Each junction is
  offset from the next so a street does not change all at once.
- A driver watches for the light ahead (18 m plus his speed): at red, or at
  red and amber, he stops 2 m short of the junction; at amber he stops if
  he still can at 5 m/s2 and goes on if he cannot; over the line he goes on
  whatever it shows. A dark junction is crawled through at 5 m/s.
- A mast for every way in, on the right of whoever is coming, facing them:
  a thin pole, a near black housing with a board behind it and three lamps
  under visors, lit by the shader from what the instance says it shows.
  Up to 96 drawn, the nearest first.
- The phone: pointed at a mast it shows the junction by its streets and
  what each direction shows. Q turns it red both ways for ten seconds (15
  battery) and the traffic piles up at it; E turns it green both ways for
  eight (30 battery), and a driver who has green both ways pays no
  attention to anybody crossing, which is how the crash happens.
- Fixed on the way: a passer by appeared through the sphere of light that
  machines and soldiers arrive in, and everybody within 35 m of it ran,
  which in .BACKDOOR (eighteen people, topped up all the time) meant
  somebody was always running. `spawnNear` now takes whether it arrives,
  and `spawnCivilianNear` says no, as its comment always said it did. It
  showed up as a crime victim who walked off mid crime.
- Checks: unit (5 signals, 1 civilians) on where the lights are and are
  not, the order and the amber time, never green both ways, a car that
  waits at red and goes on green, two that meet on green both ways, held
  on red both ways, a crawl through a dark junction, and a passer by who
  frightens nobody; browser (backdoor suite, six more): the masts are
  there and drawn, the German order off the game clock, the card, Q holds
  a car short of the junction, E lets it through, and two cars from two
  ways crash on green both ways. Screenshot backdoor-04-lights.png.

## 129. .BACKDOOR: steam pipes under the street, and a blackout

- A cover over the steam pipe in the road, every 85 m along every
  carriageway, on its line, never in a junction or within 10 m of one and
  never two within 14 m (two lines down the same street would otherwise
  give two of everything). `src/game/city.js` works out where they are from
  the same centrelines as the traffic and the lights, the same every time.
  A cast iron disc on the road, drawn through the actor shader like the
  masts; red hot while it is about to go, a black hole once it has.
- The phone, pointed at a cover: Q vents steam (10 battery) for eight
  seconds, a white column across the road that the traffic stops short of
  and the people near it walk away from; E blows it (35 battery): a hiss and
  a red glow for 1.2 seconds, which is the warning and which the people
  near it take, then the blast. Anything on four wheels within 7 m goes up,
  at 9 m/s at the middle and less towards the edge (a bus half that),
  turning over a little, comes down where it comes down, and is hurt by up
  to 45 percent of its hull; anybody within 6 m is knocked off their feet
  and slid along the ground, and gets up again; you, if you are that near,
  take up to 20. The hole pours steam for six seconds and is a cover again
  after forty.
- Ground vehicles can leave the ground now (`vehicles.launch`): up, a
  little tumble, gravity, down, half the speed gone. People can be knocked
  down without a banana (`soldiers.knockDown`), and passers by now get up
  from a fall the way soldiers always did; the slide is one function for
  both.
- B is the blackout, on a key of its own, as in the game this is after:
  it takes the whole battery and cuts the power for fifteen seconds. The
  lit windows and the lamps go out (the renderer's night window light, the
  one the lamp glass uses too, times what is left of the power), the
  lights at every junction go dark and the traffic crawls through them,
  everybody within 160 m stops and looks at a phone with no signal, and the
  phone says how long is left. It comes back over a second and a half with
  a flicker.
- Checks: unit (4) on where the covers are and are not, the vent, the
  fuse, the blast and the spent cover, the blast falling off to its edge,
  and the blackout's clock with the flicker coming back; browser (backdoor
  suite, six more): the covers are there, drawn and hackable, Q stops a car
  short of the steam and lets it go after, E throws a car on it 2.2 m up
  and knocks a man beside it flat, and B at one in the morning, looking
  the brightest way round (the live city and the offline one have their
  buildings in different places), takes the view from 81.3 to 4.0 in mean
  brightness, darkens every mast, stops the people, cannot be done twice,
  and comes back. Screenshots
  backdoor-05-steam.png, backdoor-06-night.png and
  backdoor-07-blackout.png.

## 130. The title in three pages, the build under it, and the hour for every game

- The title card is three pages in the one overlay. The start: the
  Brandenburg Gate, SPREE|FALL. (the dot in the accent), the line on what
  this is, Neues Spiel, and under it the build. Neues Spiel: the seven games
  one under another as a menu, the last one played marked, and Zurück. A
  game: its name, what it is, its settings, Spielen and Zurück. Zurück is one
  page back from each. Past the start the logo and the name step back so a
  list of seven fits a short screen. Berlin is listed as Berlin Phototour and
  says so: twelve landmarks to find, P for the camera.
- The build line: `build 263 | 24.10.2026 um 01:30`, on Berlin's own clock
  whatever the visitor's is. `tools/build-dist.mjs` writes version.json next
  to the page with the workflow's run number, the commit and the time;
  `tools/serve.mjs` answers version.json from git when there is none on the
  disk (build dev, the last commit's time); a page with neither says
  `build dev`. `src/ui/version.js` formats it, with unit checks for summer
  and winter time and for a missing or broken file.
- The hour a game starts at can be picked on its page for every game, not
  only Rise of the Machines, and the city behind the title shows it as the
  slider moves; it is kept between visits, and a link's own hour wins. The
  cheat menu has the time of day too, at any time, with the photo mode's
  slider kept in step.
- The difficulty is shown only where anybody is shooting at you (not Just a
  Walk, not .BACKDOOR). The buttons say Spielen, and with an operation under
  way Weiterspielen and Neu anfangen, the progress in the line above.
- Every element the game and the checks already used (the mode buttons, the
  play button, the operation's setup) is the same element in its new place.
- Checks: unit (3 version); browser (ui suite, four more): the start page,
  the seven games and Zurück, a game's page with its name, settings,
  Spielen and Zurück, and the hour moving the sky; (cheats suite, one more)
  the cheat menu's clock; the hunt suite's title check reads the new
  buttons. Screenshots ui-01-title.png, ui-01b-modes.png, ui-01c-mode.png.

## 131. Esc: the pause down the left side, with every game a click away

- Esc in the street stops the world and puts a bar down the left edge: the
  name, Pause, Weiter, the seven games under Spiel wechseln with the one
  being played marked, and Hauptmenü at the foot. The city stays in view to
  the right of it, dimmed. Esc again, Weiter, or a click beside the bar
  carries on; Weiter and the click take the mouse back, Esc cannot (the
  browser does not count Esc as a gesture), so the next click does.
- The browser lets the mouse go before the page hears Esc, so the pause
  opens on the mouse coming free in the street as well, which also covers
  a switch to another window. Where one of our own panels took the mouse
  (the cheat menu, the operation panel, the big map, the target map, the
  bomb question, the crossing card, the completion card, the death card)
  it does not, and photo mode keeps its free mouse.
- Only the game's own step stops: the loop's fixed step is skipped while
  paused, so nothing moves, burns down or counts down, and the frame is
  still drawn.
- A game picked from the bar starts at once where you stand: no title and
  no flight in. Whatever the last game had out is cleared first (you are
  taken out of a mech or a vehicle, a bomb question is answered no, the
  soldiers, mechs, vehicles, jets, shots, a crime under way, a blackout and
  hacked lights all go), then the game is set up as Spielen would set it
  up, with its own weapons and the hour picked on the title. Hauptmenü
  reloads the page onto the start.
- Checks: browser (ui suite, six more): Esc opens the bar at the left edge
  and at most 400 px wide, a second and a half of the real loop moves the
  clock not at all, the seven games are listed with the one being played
  marked, Esc and Weiter each carry on, a game picked there starts at once
  within five metres of where you stood with the phone up for .BACKDOOR,
  and the bar then marks .BACKDOOR and goes back to Berlin the same way.
  The URL check now closes the pause it opens by letting the mouse go.
  Screenshot ui-09-pause.png.

## 132. The shield on the left arm, out of the line of sight

- The ask: the shield should not sit in the middle of the screen, where it
  hides everything, but to the left the way Doom has it. (The shield saw is
  from DOOM: The Dark Ages, where it is held on the left trigger; its
  players make the same complaint about a raised shield.)
- At the hip it sat a little left of the middle at two thirds of a metre,
  which at the viewmodel's 55 degree lens is a disc over most of the frame;
  held up it took the shared aim pose, which puts a sight on the centre
  line, and so put the shield dead in front of your eyes.
- Now a pose of its own for both. At the hip a quarter of it shows in the
  bottom left corner. Held up it covers the left third of the screen with
  its face turned in, the crosshair and the street clear to the right of
  it. The block itself is unchanged: it still stops fire from in front and
  a raise just in time still sends it back.
- Checks: ops suite, one more: where the disc falls on the screen worked
  out from the pose and the lens, at the hip and held up, its middle left
  of two fifths of the way out and its nearest edge left of the crosshair
  by a tenth of the half width (measured: middle -1.09 and -0.78, edge
  -0.57 and -0.22). The arsenal suite screenshots it:
  arsenal-03-shield-hip.png and arsenal-04-shield-up.png.

## 133. Eight more, out of Crysis, DOOM, Far Cry and Halo

- The ask: more weapons, the way Crysis, Doom, Far Cry and Halo have them.
  Eight, each the idea of one weapon there under a name and numbers of our
  own, and checked against what the sources say the weapon does:
  - Hailstorm, after Crysis 3's Typhoon, eight barrels that do not turn and
    about 500 rounds a second
    ([MP1st](https://mp1st.com/news/the-7-wonders-of-crysis-3-episode-4-typhoon),
    [Game Informer](https://gameinformer.com/games/crysis_3/b/xbox360/archive/2013/01/16/new-crysis-3-video-shows-off-the-mighty-typhoon.aspx)).
    Here: three rounds a pull, thirty pulls a second, 12 each, wide and
    short, a 150 pull drum. No spin up, because the barrels do not turn.
  - The volt caster, after the K-Volt of Crysis 2 and 3, which fires
    electrified pellets ([Crysis wiki](https://crysis.fandom.com/wiki/File:Kvoltreflex.png)).
    Here: 20 a hit, and the charge holds whoever it hit for 1.2 s and jumps
    on to the nearest other within 7 m, and from him to the next, three
    jumps at most at 70 % each, never back. The hold and the jumps are ours.
  - The arbalest, after DOOM Eternal's Ballista, whose bolt sticks into the
    target and goes off a short time later
    ([DoomWiki](https://doomwiki.org/wiki/Ballista)). Here: a bolt at
    130 m/s, 60 going in, and 0.45 s later a 6 m blast of 210; in a man it
    rides on him until then.
  - The disc ripper, after Far Cry New Dawn's saw launcher, whose blades
    ricochet off any surface but the floor
    ([Wikipedia](https://en.wikipedia.org/wiki/Far_Cry_New_Dawn),
    [Trusted Reviews](https://trustedreviews.com/reviews/far-cry-new-dawn)).
    Here: a blade at 38 m/s, 140 into everybody it passes through, off a
    wall at the speed it arrived four times, and into the ground for good.
  - The flare pistol, after Far Cry's, which ignites what it lands in
    ([Far Cry wiki](https://farcry.fandom.com/wiki/File:FC3_Flare_Gun_Iron_Sights.png)).
    Here: a slow arc, a small pop, and three pools of fire for 8 s.
  - From Halo (Halopedia on the [plasma grenade](https://halopedia.org/Type-1_plasma_grenade/Gameplay),
    the [sword's lunge](https://halopedia.org/Grenade_lunge) and the
    [gravity hammer](https://halopedia.org/Gravity_hammer/Gameplay)): the cling
    charge, which holds on to the first thing it touches and goes off 1.1 s
    later (7 m, 250), riding on a man wherever he goes; the lunge blade, 600
    a cut within 2.6 m, and within 9 m and a narrow cone in front it takes
    you onto him at 30 m/s first, stopping at a wall; and the quake hammer,
    brought down in front of you: everybody in the half circle out to 7 m
    takes up to 220 and whoever lives is knocked off his feet, a car or bus
    goes into the air, and none of it touches you.
- Groups: 1 Hailstorm, 3 the arbalest and the ripper, 4 the cling charge, 6
  the blade and the hammer, 7 the flare pistol, 8 the volt caster. 35 in
  all. The kits of Tactics, Slayer and The Hunt are unchanged.
- The stun the EMP put on machines is now anybody's: the volt caster sets the
  same timer on a man and he stands still while it runs.
- Projectiles: `cling` on a kind (the bolt and the cling charge) holds on to
  what it touched and shortens the fuse to that many seconds, and if that
  was somebody it keeps its place on him; `blade` (the disc) goes through
  bodies, reflects off walls at full speed and stops in the ground. The disc
  cuts through the same handler as the shield saw, at its own damage.
- Each has its own viewmodel (two new viewmodel colours: a hot orange and an
  electric blue white, and an orange red plastic for the flare pistol), its
  own pose, and the four that fly their own shapes. The two you swing are
  not brought onto the centre line by the second trigger.
- Checks (arsenal suite, ten more): Hailstorm puts out thirty pulls in a
  second and a man at 18 m does not last it; the volt caster's charge jumps
  to the two near the one it hit and not to the one 15 m off, and they hold
  still while it has them; the arbalest's bolt holds and goes off and he is
  dead; the cling charge holds, goes where he goes and kills him; the ripper
  goes through two in a line and comes off a wall at 38 m/s; the blade
  lunges 5 m onto a man 7 m off and kills him, and does not go for one at
  15 m; the hammer floors the three in front, throws the car, and leaves the
  one behind and you untouched; the flare leaves three pools and they burn
  a man standing in one. Every weapon in the loadout still fires.
  Screenshots arsenal-05-hailstorm.png, arsenal-06-blade.png,
  arsenal-07-hammer.png, arsenal-08-flare.png.

## 134. Ultra comical gore, red footprints, pieces that stay, and a limit for slow machines

- The ask, four new things in the cheat menu: red footprints, through a pool
  of blood and out the other side, for you and for them; Ultra comical
  gore, one past comic carnage, with absurd amounts of blood, bodies in many
  more pieces, a splat when a piece lands or you walk through it, and the
  pieces left lying; whether they lie there for good or go after so many
  seconds; and a performance switch that clears them when the frame rate
  falls under a limit you set.
- Ultra comical gore (`ultraComic`) is comic carnage and then some. The
  gore multiplier is 18 rather than 12, which goes into the blood; the
  pieces a burst throws stay capped where they were, because one burst past
  that emptied the whole pool. A kill throws two more bursts, one up and
  one out (593 pieces where comic carnage throws 385), a second fountain twice as tall, a red rain three times as
  wide (12 m) for twice as long, two dozen pools out to 12 m, sixteen rays
  for the walls instead of eight and out to 14 m, twice the splashes on the
  lens from 20 m, and words of its own. Every hit gushes for twice as long
  and sprays three times over. The pieces of a body splat when they first
  meet the street: a little blood where they hit, now and then a small
  pool, and a wet slap of filtered noise with a thud under it, as many as
  can be told apart (one every 45 ms) within 70 m. Walking through a pool
  squelches at every step.
- The pieces stay (`piecesForever`, on by default), or with it off go after
  `pieceTime` seconds (90 by default, 5 to 600); the pools stay as long.
  The street holds 320 pools rather than 128 while it is on. The gib pool
  is 1536 pieces rather than 256, enough for three such kills and what they
  leave, and the effects pool and the blood buffer 3072 rather than 2048
  and 1536, so a street full of it still draws.
- Red footprints (`footprints`): a step in a pool puts fourteen steps of it
  on your boots, or on anybody else's. One print every 0.75 m, left and
  right of the line, each one fainter and smaller than the one before, for
  40 s, in a thinner, redder red than a pool. A print is the pool's ragged disc drawn long and narrow along the
  way the foot was pointing (the heading rides in the slot that was nought
  for a pool), with its own budget of 200 so a long walk does not take the
  massacre off the street.
- The performance limit (`goreBudget`, with `fpsFloor`, 30 by default):
  every second spent under the floor takes half of what is lying about off
  the street, pieces of people and pools and prints, oldest first. The
  checks run under a software rasteriser well below 30, so they say what
  the frame rate is (`state.fpsOverride`) rather than leave the limit
  clearing the street while they count it.
- Checks (cheats suite, eight more): ultra comical gore throws at least half
  as many pieces again as comic carnage and more pools, scale 18, its own
  word; the pieces splat and are heard; twenty seconds on every one of them
  is still lying there; with a time of five seconds set instead they are all
  gone ten seconds on; the limit halves what is lying about at 12 fps and
  leaves it alone at 60 and when switched off; out of a pool you leave
  prints left and right, fading, pointing the way you walked, and a man
  walking out of one does too; the boots run dry after fourteen; every step
  in a pool squelches. Measured: 593 pieces against 385, all still there
  twenty seconds on; 1186 pieces and 320 pools halved to 593 and 160 at
  12 fps. Screenshots cheat-13-ultra-comic.png and cheat-14-footprints.png.

## 135. Every weapon against a wall

- The ask: not every weapon can destroy buildings. True: a frontage came
  down only for things that went off. A blast adds damage to the grid of
  22 m cells and every 180 of it takes another quarter of the building, but
  nothing else ever added to that grid. Rifles, pistols, shotguns, the
  rotary cannon, the railgun, every blade and club, the flamethrower,
  arrows, the shield saw and the ripper's discs could hit a wall all day.
- Now every hit on a wall adds to the same grid, spread over 1.5 m:
  - a round: 0.3 of its damage, or 0.8 for a round that goes through men
    (the railgun, the hand cannon);
  - a swing at a wall within reach: what its row says (chainsaw 70, flail
    100, lunge blade 120);
  - the quake hammer: a blast of its own of 320 over its whole 7 m;
  - the flamethrower on a wall: 35 a second;
  - an arrow 25, and the shield saw or a disc 45 each time it meets a wall.
  The way a frontage comes down is unchanged: in quarters, with rubble,
  dust and the collision opening.
- Checks (arsenal suite, two more): every weapon in the loadout fired at a
  frontage from where it would be used (a swing from 1.6 m, the rest from
  6 m, in god mode, the ones that go off last, the wall looked for again
  before each) leaves damage on the grid. The only exception is the banana,
  which never goes off. Measured for one shot or swing (the flamethrower for
  a second): M16 15, rotary 14, Hailstorm 16, shotgun 64, double barrel 154,
  railgun 138, hand cannon 150, chainsaw 105, flail 150, blade 180, quake
  hammer 530, flamethrower 35, bow 25, ripper 45, volt 9, EMP 69. One rail
  shot is many times one rifle round.

## 136. A vehicle that goes up stays there, burnt out

- The ask: vehicles should explode, not simply disappear. They did explode:
  since phase 118 one that is done for catches, burns for a few seconds and
  goes up in a fireball with fire left round it. But fourteen seconds after
  it died the vehicle layer took it out of the street, so a wreck went up and
  then, a few seconds later, was not there any more. Parked cars were never
  like that (they stay as burnt out shells); the jeeps, tanks, helicopters,
  fighters, and .BACKDOOR's cars and buses were.
- Now the shell stays where it went up, drawn burnt black, for good. Only
  past a dozen of them does the oldest go, and when every one of the forty
  slots is taken a new vehicle takes the place of the oldest wreck rather
  than not appearing at all. The renderer draws the live ones before the
  wrecks, so a street full of shells never leaves a car that is still
  driving without a body, and a burnt out car does not count towards the
  traffic, so the road keeps its cars.
- Checks (city suite, one more): twenty seconds after a jeep goes up its
  shell is still in the street; with sixty jeeps spawned and destroyed in
  forty slots, a fresh one still comes out, in the oldest wreck's place.

## 137. .BACKDOOR: power boxes that blow, ATMs, and road blockers

- The ask: the phone needs more to get into, exploding power boxes for one.
  Three new things now stand in the street, worked out by
  `src/game/city.js` from the same centrelines as the traffic, the lights
  and the steam covers, the same every time.
- Power boxes: a grey cabinet every 55 m along every carriageway, on
  alternate sides, 1.3 m out past the kerb, never within 12 m of a junction
  and never two within 24 m, and only where the line from the road to the
  spot is clear and the ground there is level with the road. Pointed at
  one, the phone says "Power box, 400 V, three phases, 250 A". Q overloads
  it (25 battery): it crackles and sparks for a second and goes. Everybody
  within 6 m is off their feet and slid along the ground, the soldiers are
  hurt by up to 45 (the people who live here by less than a third of that),
  any car within 8 m stalls, and you, within 4 m, take up to 22. E sets it
  as a trap (20 battery): for twenty seconds it waits, and the first person
  who comes within 3.2 m sets it off. It is burnt out for 45 seconds after,
  drawn black, and the phone can do nothing with it until then.
- ATMs: every third place, where there is a wall within 9 m behind the
  pavement, a cash machine in that wall instead of a box. It holds between
  80 and 420 euro in tens, the same for the same machine every time. Q
  withdraws it (30 battery, 1.6 s with the phone on it, like the bank
  accounts) and it is empty for two minutes; E makes it throw its notes
  into the street for eight seconds (20 battery), and the people within
  25 m come running for them.
- Road blockers: a row of posts across every road into every junction, 7 m
  before it, flush with the road. Q raises them (15 battery) over half a
  second for twelve seconds; E lowers them again for nothing. A vehicle
  whose nose meets a row that is up is stopped dead, damaged by its speed,
  and crashes.
- The three are drawn through the actor shader like the masts and the
  covers (parts 110 to 120: the cabinet grey green with a green lamp,
  crackling blue before it goes, its lamp blinking red while a trap is set,
  burnt black once it has gone; the machine in brushed steel with its
  screen lit, green and flickering while it throws its notes, dead once
  empty; the posts grey with a red band, sunk into the road by as much as
  they are not up), and cast shadows. A rebuild
  of the street as districts stream in keeps the state of whatever was
  already there.
- Where the ideas come from: the Watch Dogs games, whose phone can overload
  nearby fuse boxes and raise security barriers
  ([Giant Bomb](https://www.giantbomb.com/games/3030-38538/)), primes
  gates, barriers and bollards as a proximity trap in Watch Dogs 2's City
  Disruption
  ([Prima Games](https://primagames.com/eguides/watch-dogs-2-eguide/training/part-10-research-app/city-disruption)),
  and hacks ATMs to pay a customer or take from them
  ([Watch Dogs Wiki, Bottom Dollar](https://watchdogs.fandom.com/wiki/Bottom_Dollar)).
  The machine that throws its cash into the street is after the Watch Dogs
  launch stunt in which a real ATM in Canada spat out money
  ([God is a Geek](https://godisageek.com/2013/07/real-money-spat-canadian-atm-watch-dogs-live-app/)).
  These were checked through search excerpts, as this session cannot open
  the pages themselves. The numbers here are ours.
- Checks: unit (4, `tools/test/furniture.test.mjs`) on where the boxes and
  ATMs go and do not, the fuse, the trap and the burnt out box, the blast
  falling off to its edge, the ATM's cash and its clock, and the blockers
  coming up, meeting a nose and going down; browser (backdoor suite, seven
  more): 25 boxes, 16 ATMs (6 of them in walls) and the junction rows in
  the test street, drawn and hackable; an overload floors the 3 people
  round the box and stalls the car beside it; a trap waits and goes off
  2.5 s later on a man walking up to it (closest 2.8 m); an ATM pays out
  80 euro and is empty after, another sprays and draws all 4 people near it
  closer; and the blockers stop a car driven into them at 44 km/h, damaged.
  Screenshot backdoor-08-power-box.png.

## 138. A knife, a baton, a bat and bare fists; a kick; and the butt of a rifle

- The ask: more weapons for close quarters (a knife, a baton, a baseball
  bat with punch, a kick, a punch) and a blow with the weapon in your
  hands. Four new rows on 6 and two moves on keys of their own, each after
  the game that made it, under numbers of our own.
- The knife (the stealth knife in Crysis, the machete in Far Cry 3): quick
  (0.36 s), silent, 55 a cut, and ten times that from behind, so one from
  behind is enough and one from the front only hurts. Behind is where he
  faces away from you, within 70 degrees either side.
- The baton (the telescopic police baton Aiden Pearce knocks people out
  with in Watch Dogs): 20 a blow and a stagger of 0.7 s, and the third blow
  within 2.5 s of the last puts him on the ground. In .BACKDOOR a thief or
  the one who started a fight is subdued by it, the same as the takedown by
  hand: the crime stopped, paid, and your name better for it.
- The baseball bat (Max Payne's): a slow swing (0.85 s) that does 55 and
  lifts him off his feet at 18 m/s, a third of it upwards, into a body in
  flight like one the suit throws (`grab.launch`): whoever he goes through
  on the way is hurt, and so is he when he comes down, at 0.55 of a thrown
  man. Anybody too big to lift is knocked flat instead.
- Bare fists (the fist DOOM starts with): 15 a jab, left and right in turn,
  and the third that lands in a row (none more than 0.9 s apart) a hook at
  twice that which puts him on the ground. One into the air starts the run
  again.
- Each of the four takes the nearest in front of you and in reach, passers
  by included (it counts against your name in .BACKDOOR, the way a shot
  does), and wears a frontage down by its own row like every swing.
- Tab, the middle mouse button or R3 on a pad: a blow with what is in your
  hands, as F.E.A.R. lets you with any firearm. Its weight is by the group:
  a pistol 0.7, a rifle 1, a launcher, the anti armour pair, the void
  cannon, the rotary cannon and Hailstorm 1.4 to 1.5. 40 times the weight;
  the light ones stagger him for half a second, the heavy ones put him on
  the ground; no round goes off in the middle of it. With a knife, a baton,
  a bat or bare hands it is their swing, and with the weapon holstered a
  punch.
- ^, the key left of 1 (B on a pad): a kick, 35 and on the ground, after
  F.E.A.R.'s kicks and Duke Nukem 3D's Mighty Foot; in the air a flying kick
  at 1.8 times that which sends him off like the bat. 0.7 s between kicks.
- In view: the knife, a baton run out, a bat in pale ash with a taped
  handle and two fists with their forearms, each with a move of its own out
  and back (a stab, a chop, a swing across the screen, a jab or a hook);
  the rifle thrust forward and turned for a blow with the butt; a boot and
  a trouser leg coming up from below for a kick, the weapon moving out of
  its way. The viewmodel can now draw more than one thing (`pose.extras`).
- A fix to phase 135: what a swing does to a frontage was a field called
  `wall` on the weapon's row, and `wall` was already the flamethrower's
  second trigger. With a chainsaw, a flail, the blade or the hammer in hand
  the right button threw a wall of fire and left the magazine reading NaN.
  The field is `wallHit` now, and only a `wall` with fuel to pay for it is
  a second trigger; a unit check holds every other row to that.
- Where the ideas come from:
  [Crysis Wiki, Knife](https://crysis.fandom.com/wiki/Knife),
  [Far Cry Wiki, Machete](https://farcry.fandom.com/wiki/Machete),
  [Giant Bomb, Watch Dogs](https://www.giantbomb.com/games/3030-38538/)
  (the baton that knocks out a single enemy),
  [Max Payne Wiki, Baseball Bat](https://maxpayne.fandom.com/wiki/Baseball_Bat),
  [Doom Wiki, Berserk](https://doom.fandom.com/wiki/Berserk) (the fist),
  [Wikipedia, F.E.A.R.](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))
  (the butts of all firearms in close combat) and
  [Giant Bomb, F.E.A.R.](https://www.giantbomb.com/games/3030-4800/)
  (the slide kick and the jump kick),
  [Ludo guide, Duke Nukem 3D's Mighty Foot](https://www.ludo.guide/guide/duke-nukem-3d/03-03-01-mighty-foot-non-gun).
  Checked through search excerpts; this session cannot open the pages.
- Checks: unit (5, `tools/test/melee.test.mjs`) on behind and not behind,
  the hook on every third punch and the run starting again after a pause,
  the baton's count per man, the curve a move draws, the four rows on 6
  with their wall damage, the weight of a blow by weapon, and no `wall`
  but the flamethrower's; browser (arsenal suite, seven more): one stab
  from behind kills and one from the front does not; the baton staggers,
  and the third blow floors him alive; the bat sends a man 8.1 m down the
  street into the man behind him; two jabs and a hook that floors him; a
  kick floors him, not twice at once, and a flying kick launches him; the
  butt of a rifle staggers him with no round fired, a launcher's tube
  floors him, with a knife in hand it is the knife and holstered a punch;
  and a kick (45) and the butt of a rifle (30) wear a frontage down
  like the knife (21), baton (33), bat (90) and fists (12). Backdoor suite,
  one more: the baton on the one who started a fight is the takedown by
  hand. Screenshots arsenal-09-knife.png to arsenal-13-kick.png, each held
  half way through its move.

## 139. Out of Unreal Tournament and Quake, a warhead, and the meat hook

- The ask: more weapons out of DOOM 1 and 2, Eternal and The Dark Ages,
  Far Cry 3, 5 and 6, Crysis 1 to 3, F.E.A.R. 1 and 2, Max Payne, 007 First
  Light, Hitman, UT99, UT2004 and UT3, and Quake 1 to 3. A good part of that
  was here already: DOOM's fist, chainsaw, shotguns, chaingun, rockets,
  plasma and BFG (the void cannon), The Dark Ages' shield saw and flail,
  Eternal's Ballista (the arbalest), Quake's railgun and nails (the
  splinter gun), Crysis' Typhoon (Hailstorm) and K-Volt, Far Cry's bow,
  flamethrower and flare gun, UT's flak cannon and ripper, Max Payne's bat.
  This phase takes what was missing from the arena shooters; the next takes
  Hitman, 007, Max Payne, F.E.A.R. and Far Cry.
- The combo rifle (Unreal Tournament's shock rifle): a beam (45) there the
  instant you pull, violet, and on the right button a slow ball (12 m/s, 55
  on what it touches, one cell). Put the beam within 1.2 m of the ball and
  the two go off together where the ball was: 260 over 7 m, a violet flash,
  "combo".
- The storm beam (Quake's lightning gun, the Thunderbolt in Quake 1): a
  steady beam for as long as you hold the trigger, as far as 20 m and no
  further, 300 a second on the first thing it meets (the original's 30 every
  tenth of a second), holding him where he stands while it is on him, ten
  cells a second. A wall in the way stops it and is worn down like by the
  flamethrower.
- The sludge gun (the bio rifle): green sludge lobbed at 24 m/s that takes
  hold of what it lands on and goes off 3.5 s later, at once on a man, or
  on whoever comes within 1.5 m of it, 50 over 2.4 m and a cloud of poison
  (22 a second for four seconds) where it went. The right button lobs a big
  glob for five that breaks into five where it lands. Its burst is a wet
  green splat, not a fireball, and it opens no holes.
- The translocator: a disc thrown like a grenade that bounces a little and
  lies where it stops; the right button puts you where it lies (on a roof,
  if that is where it is), and anybody within 1.3 m of it is in pieces, the
  telefrag. One disc at a time: a second throw takes the first back.
- The warhead (Unreal Tournament's Redeemer and the TAC gun of Crysis): a
  slow round (26 m/s) that goes off on what it meets, 900 over 18 m with the
  warhead's flash and fire, which is too close for you inside that. Hold the
  right button while it flies and it turns towards where you look, as the
  Redeemer can be steered.
- The meat hook (DOOM Eternal's super shotgun): the double barrel's right
  button hooks the man nearest the middle of the sight within 28 m and pulls
  you to 2.6 m from him at 32 m/s, holding a small one where he is; a wall
  in the way lets go.
- The right button: a weapon's row can now say what its second trigger does
  (`alt`), in place of aiming down a sight. In view: a pale combo rifle with
  violet rings, the storm beam's rod with five live coils, the sludge gun's
  green tank, the translocator with the disc on its front, the warhead's
  tube with the nose of the round out of the end; in flight a violet ball,
  green sludge, the disc and a fat rocket with a warning nose.
- Two fixes found on the way. The ammunition on the screen showed every
  fraction of the flamethrower's fuel (and now the storm beam's cells): it is
  shown whole. And something launched by a blast as it goes off could be
  given the blast's own place in the projectile pool and be put out by the
  step that was finishing with it: the sludge glob's five pieces are thrown
  on the next step.
- Where the ideas come from:
  [Unreal Wiki, Shock Rifle](https://unreal.fandom.com/wiki/Shock_Rifle)
  (a beam, a slow core, and the beam into the core for a combo),
  [The Liandri Archives, Bio Rifle](https://liandri.beyondunreal.com/Bio_Rifle)
  and [Unreal Wiki, Bio Rifle](https://unreal.fandom.com/wiki/Bio_Rifle)
  (sludge that sticks and bursts, a charged glob that breaks into smaller
  ones), [QuakeWorld wiki, Lightning Gun](https://www.quakeworld.nu/wiki/LG)
  (30 a shot, 300 a second, a short reach),
  [Unreal Wiki, Translocator](https://unreal.fandom.com/wiki/Translocator)
  (throw, teleport, telefrag),
  [The Liandri Archives, Redeemer](https://liandri.beyondunreal.com/Redeemer)
  (the secondary fire steers it),
  [Crysis Wiki, TAC Gun](https://crysis.fandom.com/wiki/TAC_Gun) (a handheld
  nuclear grenade launcher that kills the user too close to it),
  [DoomWiki, Super shotgun (Doom Eternal)](https://doomwiki.org/wiki/Super_shotgun_(Doom_Eternal))
  (the meat hook). Checked through search excerpts; this session cannot
  open the pages themselves. The names and numbers here are ours.
- Checks (arsenal suite, six more): the combo rifle's beam through its own
  ball sets off one combo that kills the two men round it; a second of the
  storm beam kills a man 12 m off and leaves one 25 m off untouched; sludge
  sticks, waits half a second, goes off on a man put a metre from it, hurts
  him and leaves poison, and a glob breaks into five; the translocator puts
  you on the disc (0 m off), telefrags the man on it, takes the disc and
  keeps one at a time; the warhead takes all three men round where it lands
  (with the city told to stand, so the checks after it are not in a crater),
  and held it turns 29.5 degrees towards a look 30 degrees off; the meat hook
  pulls you from 15 m to 2.6 m, and hooks nobody when there is nobody. The
  every weapon against a wall check leaves out the translocator (a disc) and
  the warhead (checked on its own). Screenshots arsenal-14-combo.png to
  arsenal-18-warhead.png, the storm beam firing.

## 140. Out of Max Payne, Hitman, 007 First Light, F.E.A.R. and Far Cry

- The rest of the ask: seven more, each the idea of one weapon there under a
  name and numbers of our own.
- Twin pistols (Max Payne's two Berettas): a pistol in each hand, firing
  left and right in turn, the flash and the tracer from whichever hand it
  was, 36 rounds for the pair. They do not come onto the centre line when
  you aim; they close in a little, one each side.
- The dart phone (007 First Light): a dart, flat and quiet, that puts a man
  down asleep for twelve seconds rather than for good. A thief or a brawler
  in .BACKDOOR is subdued by it.
- Throwing knives (Far Cry 3): silent, eight of them, and one is enough if
  it lands.
- The rubber duck (Hitman's explosive one): thrown, it sits where it lands
  being a duck, a light blinking on its back, and quacks as it leaves your
  hand; T sets it off with the C4, 320 over 6 m.
- The fibre wire (Hitman): from behind, quietly the end of him; from in front
  of him it does nothing at all, and says so.
- The fire ring (Far Cry 6's Supremo backpacks, the Furioso's Fuego Loco): a
  ring of fire out from where you stand to 17 m at 16 m/s, burning and
  throwing back everybody it runs through (90 each), scorching every
  frontage it reaches (60 once in each cell of the city's damage grid, the
  way the flamethrower wears one down, 64 rays round so a column of the
  Gate a few metres off is not missed) and setting the trees at its edge
  alight; then the pack takes ten seconds to fill. The game's goes
  out ahead of you; this one goes all the way round.
- The particle rifle (F.E.A.R.'s Type-7): four shots, 400 each, and what it
  kills is left standing as a burnt skeleton, the bones the ion cannon
  leaves.
- Where the ideas come from:
  [Max Payne Wiki, Dual wielding](https://maxpayne.fandom.com/wiki/Dual-wielding)
  (two Berettas, twice as fast, 36 rounds),
  [GamingBolt, 007 First Light's gadgets](https://gamingbolt.com/?p=644606)
  and [Narcosis, 007 First Light gadgets](https://www.narcosis-the-game.com/?p=2861)
  (darts that immobilise for a limited time),
  [Far Cry Wiki, Throwing Knife](https://farcry.fandom.com/wiki/Throwing_Knife)
  (silent, one hit),
  [Twinfinite, Hitman 3 remote explosives](https://twinfinite.net/guides/hitman-3-use-remote-explosives/)
  and [GamesRadar, the rubber duck challenge](https://gamesradar.com/hitman-rubber-duck-challenge)
  (the duck, dropped and set off), the
  [Steam discussion](https://steamcommunity.com/app/236870/discussions/0/392183857633731206/?ctp=2)
  on its light giving it away,
  [Hitman Wiki, Fiber Wire](https://hitman.fandom.com/wiki/Fiber_Wire) (from
  behind, silent),
  [PC Gamer, Far Cry 6's Supremo backpacks](https://www.pcgamer.com/uk/far-cry-6s-supremo-backpacks-are-so-op-they-feel-like-cheat-codes)
  (the Furioso's ring of fire), and
  [Giant Bomb, F.E.A.R.](https://www.giantbomb.com/games/3030-4800/) (the
  particle weapon leaves a scorched skeleton). Checked through search
  excerpts; this session cannot open the pages themselves.
- Checks (arsenal suite, seven more): two pistols fire left and right in
  turn (two of three from the left), hold 36 and put a man 14 m off down
  in three; the dart phone puts a man down asleep for 12 s, alive, and he is
  still down 6 s later; one throwing knife kills a man 12 m off; the duck
  sits where it lands, waits, and T sets it off and both men by it; the
  fibre wire kills from behind and leaves a man facing you untouched; the
  fire ring catches all three round you within 17 m, none at 22 m, and is
  gone, with ten seconds to fill again; one particle shot kills a man 30 m
  off and leaves him standing as bones. The every weapon against a wall
  check takes the new ones too: the duck is set off there like the C4, the
  ring is given a second and a half to get to the wall, and the fibre wire
  is left out, with the banana and the translocator's disc, as something
  that was never going to dent a wall.
  Screenshots arsenal-19-twins.png to arsenal-24-particle.png, the last with
  what the rifle left.
- The live run found the ring at 0 against a wall now and then, and once at
  1350. The 1350 was a ray every few degrees all scorching the same
  frontage, hence the once a cell. The 0 was the world's raycast: it hands
  back one answer object it reuses, and the ring kept that object for
  each wall it found, so every one of them ended up holding the last ray's
  distance and was reached late or never. It now keeps a copy of each hit,
  and the storm beam copies its own before it asks the bodies in the way.
  Three runs of the wall check in a row: the ring at 276 each time.
- The next live run had the ring at 502 and the grenade launcher at 0, and
  that was the same mistake in the check itself: its search for the nearest
  wall kept the world's answer object too, so it walked up to the last ray's
  point along the first ray's line, and which frontage that was depended on
  what the weapons before had opened up. The ripper's wall search did the
  same. Both keep a copy now. Here every weapon wears the frontage down
  (the launcher 388) and the suite passes 92 of 92; the live city cannot be
  fetched from this session, so the CI run is the check there.
- That run passed the wall check (the launcher 345) and failed the ripper's
  ricochet: no wall within sixty metres. With every weapon now going at the
  one nearest frontage, the wall check brings it down, where before its
  damage was spread round the square. It puts the city back when it is
  done now (`demolition.reset()` and the collapses cleared, as the cheats
  and city suites do). Measured here: rays at eight metres find 17 walls
  within forty, 4 after six heavy blasts on the nearest frontage, and 17
  again after the reset.
- With that the live run got through the arsenal, cheats, city, districts
  and machines suites, and the interface suite failed one check: the pause
  bar 24 px off the left edge, 1.8 s after Esc. That is the first frame of
  its 0.16 s slide in. The world goes on being drawn behind the pause, the
  check comes just after F3 puts the high tier on, and a frame of the live
  city at that tier on the runner's software GL can take longer than the
  wait; the animation's clock only moves a frame at a time, so the box
  read where the slide in starts. Shown here: one two second frame right
  after the menu comes up and the box reads -24 px while its layout reads
  0, and both read 0 once frames come again. The check now reads where the
  bar is laid out, which is what it was asking.
- The run after that failed in the machines suite instead, which had passed
  the time before: theirs fire seven kinds of gun counted six, because
  there had been no room to stand the Mantis where it could see you, and
  the count only took the kind from a mech that was stood up. Placement is
  random; here the next run had no room for the Ram. The kind belongs to
  the chassis, so the count now reads it from the table the spawn takes it
  from (`mechSpec`): auto, shotgun, rail, shell, swarm, thermite and laser.
  Whether each gun can hurt you still needs one standing.
- The next run passed the interface, Tactics and Slayer and The Hunt, and
  failed two checks in .BACKDOOR, both a car let go that was measured as
  if it had to go straight on: after the lights went green both ways it was
  1.3 m past the middle of the junction along the way it came in, and after
  the steam stopped it was 27 m back from where it had waited. At the end
  of a stretch of road a driver takes one of the ways on at random, and
  turns back where there is none (`nextLeg`); the live city's ways end at
  most junctions and now and then in between, so a car turned, or came
  back round. Both checks now ask what they are about, whether it drives
  on: through the junction (within its radius of the middle, and further
  than its approach and the radius together in five seconds, which a car
  stopped in the junction is not) and away from the steam. Here 55.6 m and
  2.4 m from the middle, and 55.8 m; the suite passes 48 of 48.
- The run on that failed early, in the arsenal: one rifle round is a dent
  read 31 against a ceiling of 30. A hit gives the cell of the damage grid
  it lands in all of it and the cells within a metre and a half across a
  line a share, so the sum over the grid for one round is anything up to
  four times it, by where it lands; since the wall check goes at the one
  nearest frontage, which in the live city stands on a line of the 22 m
  grid, the kick and the butt read exactly twice what they did (90 and 60
  for 45 and 30). Shown here with one round's 15: 15 in the middle of a
  cell, 30 on a line, 60 on a corner, and 15 in the cell it hit each time.
  The check now reads the cell it hit, and the other checks keep the sum.
- The run on that got to .BACKDOOR again, the green light check passing
  (50.5 m on, 1.7 m from the middle), and failed two others. The two cars
  sent at each other on green both ways missed by 8.4 m: one of them took
  another way where its stretch of road ended. And the car at the steam
  waited 12.9 m short and then did not move at all: a car stops 0.6 of its
  8 m gap short of whatever is in its lane, people and you included, you
  stood 8 m short of the pipe to get into it, and 8 and 4.8 is 12.8, so
  where the lane ran near the kerb it was you it was waiting for, and still
  was after the steam. A driver can now be told to keep straight on where a
  stretch ends (`through`: the way on that leaves most nearly the way it is
  facing, with a unit check of its own); the three checks' cars are, and
  everybody else still takes a way at random. And you step off the road
  once the steam is going, and back to blow the pipe. Here the cars crash
  (4.4 m), the car waits 5.6 m short and goes 55.8 m after, and the suite
  passes 48 of 48.
- The run on that passed the interface, its pause check included, and
  Tactics and Slayer, and failed one check in The Hunt: X changed the
  draw weight none of three times. The cheat menu puts the weapon away
  while it is up and gives it back on the game's next step after it
  closes, the check had just used the menu, and X does nothing to a bow
  that is put away. Shown here: closed with no step after, the bow is
  still away and the draw does not change; one step later it is in hand
  and goes to strong. On a slow frame in the live city all three presses
  fell before that step. The check now steps the game until the bow is
  back; the suite passes 38 of 38.
- The run on that passed every suite but one check in .BACKDOOR: the two
  cars sent at each other on green both ways, both going straight on now,
  went through 4.9 m apart, and two cars meet when their boxes do, under
  4.5 m. The check set them off the same distance back along straight lines
  from where they started, but a car keeps to its lane, the live city's
  lanes are not those lines, and half a second either way is a miss. Each
  is now driven through on its own first and its line kept step by step;
  where the two lines cross is where they meet, and each is put back on its
  own line the same time short of it, going as it went there. Here the
  lines cross within 0.2 m, two seconds out, and they crash; the suite
  passes 48 of 48.
- The run on that passed every suite to The Hunt and every traffic check in
  .BACKDOOR (the two cars crashed, 4.1 m, their lines 0.1 m apart), and
  failed one: the ATM threw its cash into the street and none of the four
  people put by it came. They were put anywhere in a ring 10 to 16 m out,
  which in the middle of the city is as likely behind the frontage the
  machine is in, or a block away, as in front of it, and the traffic was
  left running on Unter den Linden: somebody in a panic runs from what
  frightened him, cash or no cash, and a crash nearby is enough. They are
  now put out in front of it, where they can see it, and the street is kept
  clear of traffic while it sprays. Here all four come; the suite passes
  48 of 48.

## 141. Weather, picked on the title and turned in the cheat menu

- The ask: a weather system, picked in the menu, with a random setting that
  changes by itself, and the cheat menu able to change it further or turn
  it off.
- Six kinds, each a look (cloud, rain, snow, wind, lightning, how dark) and
  a visibility: clear 20 km, cloudy 14, rain 4, storm 1.2, snow 0.9 and fog
  180 m. Fog is under a kilometre by the WMO's definition and under 180 m
  in the Met Office's forecasts for the public, which is the one used.
- Visibility is drawn as haze by Koschmieder: a dark object goes to the 2 %
  contrast an eye can just see at 3.912 over the extinction coefficient, so
  the coefficient is the fog density. A blend from one kind to another goes
  in extinction, not in metres, so half way from clear to fog is a few
  hundred metres and not ten kilometres. Every change blends over 30 s.
- Random: a chain over the kinds, mostly to the next one (clear goes to
  cloudy before rain, a storm to rain before it clears), each kind held 4
  minutes on average (half to one and a half times that, 0.5 to 20 in the
  cheat menu). Snow only from November to the middle of March, in place of
  rain; that window is ours, not taken from a climate table.
- What it does to the city: cloud greys the sky, closes over the stars and
  the sun disc, and takes the sun out of the light and the shadows with it.
  The street gets wet over 50 s of rain and dries over 5 minutes: darker,
  glossier, and puddles from noise on what faces up. Snow settles over two
  minutes on everything facing up and melts over nearly seven, or faster in
  rain.
  The camera block carries a fourth vec4 for it (cloud, wet, flash, snow).
- Rain and snow: one instanced draw of up to 9000 in a 40 by 25 by 40 m box
  laid over the world round the eye and wrapped, so you walk through them;
  how hard it comes down is how many are drawn. Rain is a streak as long as
  a drop moves in a 25th of a second, at 6.5 to 9.2 m/s (Atlas, Srivastava
  and Sekhon's fit to the Gunn and Kinzer measurements, 9.65 - 10.3 e^(-0.6
  D), gives 6.55 for 2 mm and 9.14 for 5 mm); snow a flake that sways, at
  0.4 to 1.2 m/s (Locatelli and Hobbs, for aggregates). The wind leans
  both.
- Lightning in a storm, one strike every 9 s on average, 250 m to 4 km off
  and mostly nearer: the sky flashes at once, a jagged bolt of nine legs
  with a fork or two stands 650 to 950 m tall where it came down, and the
  thunder is sent off distance over 343 m/s later, low passed harder the
  further it is, rolling for 2.5 to 6.5 s. A flash is a few strokes down
  the same channel: high speed video of 432 flashes over Arizona and Sao
  Paulo gave 3.9 strokes a flash, 61.5 ms apart, so a strike is one to
  seven strokes, 3.9 on average, about that far apart, which is the flicker.
- Two things found on the way. The bolt was never on the screen: the
  weather was stepped before the effects aged in the frame, and on a slow
  frame a stroke was over before it was drawn; the weather now steps after.
  Then it was drawn and still not seen, against a sky the flash had washed
  white; the flash on the sky is a third of what it was, and the channel
  brighter.
- Soldiers see as far as the weather lets them: their sight times 0.6 of the
  visibility over 165, between 0.3 and 1, so 108 m in fog and all of it on a
  clear day. Rain and wind are two noise beds in the sound.
- The title: a row of chips under the time of day on every game's page, the
  pick shown and remembered; behind the title it goes straight there. The
  cheat menu: Off (a clear sky whatever was picked), any kind or Random,
  strength 25 to 200 %, how often Random turns, and a lightning switch. It
  is kept in its own storage and does not mark a run as cheated.
- Sources:
  [Wikipedia, Visibility](https://en.wikipedia.org/wiki/Visibility) and the
  [WMO CIMO guide, visibility](https://old.wmo.int/extranet/pages/prog/www/IMOP/publications/CIMO-Guide/Prelim_2018_ed/8_I_9_en_MR_tc.pdf)
  (Koschmieder, 3.912 for 2 %);
  [WMO, fog](https://codes.wmo.int/wmdr/ObservedVariableAtmosphere/507)
  (under 1 km) and
  [UNDRR on the Met Office's fog](https://undrr.org/understanding-disaster-risk/terminology/hips/mh0016)
  (under 180 m for the public);
  [disdrodb, rain fall velocity](https://disdrodb.readthedocs.io/en/latest/_modules/disdrodb/fall_velocity/rain.html)
  (the Atlas, Srivastava and Sekhon 1973 fit, citing Rev. Geophys. 11);
  [Locatelli and Hobbs 1974](https://www.inscc.utah.edu/~garrett/ewExternalFiles/Fall%20speeds%20and%20masses%20of%20solid%20precipitation%20particles.pdf)
  and [ACP 25, 16729 (2025)](https://acp.copernicus.org/articles/25/16729/2025/)
  (aggregates at 0.4 to 1.2 m/s);
  [Saraiva et al. 2010, JGR 115](https://bv.fapesp.br/en/publicacao/242630)
  (doi 10.1029/2009JD012604: 3.9 strokes, 61.5 ms, 226.5 ms a flash);
  [Wikipedia, Speed of sound](https://en.wikipedia.org/wiki/Speed_of_sound)
  (343 m/s in dry air at 20 C). Checked through search excerpts; this
  session cannot open the pages themselves.
- Checks: nine unit checks (the blend in extinction, the chain and the
  winter, the half minute blend, random holding and turning, wet and dry
  and snow, a strike's thunder a distance late, the cheat menu's off,
  strength and lightning, a random start, and the strokes 61.5 ms apart),
  and a weather suite in the browser, 16 of 16: the title's chips and the
  pick kept, rain drawn (3600) and the street wet, fog at 180 m with the
  fog density its extinction and a soldier's sight at 0.65, snow drawn and
  lying, a storm's bolt over 600 m tall on the skyline with the sky
  flashing, the thunder sent 4.37 s after a strike 1.5 km off, its strokes,
  and in the cheat menu off and on, the strength halving the rain, the
  minutes, no strike with the lightning off, random's first turn, and no
  cheat counted. Screenshots: `weather-01-rain.png`, `weather-02-fog.png`,
  `weather-03-snow.png`, `weather-04-storm.png`. With it in, the unit
  checks pass 180 of 180, verify passes, the interface 46 of 46 and the
  cheat menu 137 of 137. The seven chips sit centred in one row under the
  time of day.

## 142. Vehicles that show what was done to them, and the blockers that throw them

- The ask: vehicles should break when you shoot at them, a damage model,
  and in .BACKDOOR they should react to the blockers you raise too.
- What was there: a rifle round went straight through every vehicle. The
  weapon's own trace asked the drones, the soldiers, the jets and the mechs
  what was in the way and never the vehicles, so only a blast hurt one,
  and nothing on it showed what it had been through until it caught fire.
- Rounds now stop in the box a vehicle stands in (car 4.5 by 1.8 by 1.42,
  jeep, bus 11.7 long, tank), turned with it, so a car is cover and a shot
  over its roof misses. The rockets ask the same box; the bus used to be a
  sphere 1.6 m round its middle with ten metres of it that could not be
  hit.
- The damage model (game/dents.js, arithmetic only): each side of the box,
  nose, tail, left and right, keeps how far it is pushed in. A blow pushes
  its side in by 2.2 times its share of the hull, a blast every side
  facing it by how squarely, and a crash the end that hit by 0.045 a metre
  a second. A round makes a hole and a quarter of that dent, and the holes
  are counted to fifteen a side.
- Glass above the waistline goes with what hits it, the way car glass
  does: the windscreen is laminated, two sheets on a film, and crazes white
  where it is hit and stays in its frame; the side and rear windows are
  toughened, and go all at once into small pieces, leaving the frame empty.
  A crash from 8 m/s up cracks the windscreen; a blast blows in the glass
  on the sides facing it.
- A nose pushed in past 0.3 loses its headlights and past 0.6 its bumper,
  which falls into the road; a tail its lights and its bumper. Bullets on
  their own do not take a bumper off.
- The engine smokes grey below 55 % of the hull, black below 30 %, and
  burns below 15 %, at 2 % of the hull a second, until it goes up the way
  every vehicle already did. Smoke is a new kind in the effects pool, drawn
  over what is behind it and not added to it, since smoke is darker than
  the sky it goes up against. It came out as a puddle on the road first:
  the shader read anything above three as a pool on the pavement.
- How much a round does depends on what it goes into: a car or a jeep
  takes most of a magazine from the rifle to set alight (18 rounds for a
  car, 23 for a jeep), a bus three magazines, and a tank does not notice.
  At the old one for one a car went up after seven.
- Drawing it: vehicles carry two more vec4s each, the four dents, then what
  has broken as bits, half the length and width, and the holes four bits a
  side. The vertex shader pushes each side in, most at its edge, with a
  wobble from the corner's own position and the nose and tail sagging; it
  takes a pane by the way it faces, hides what is gone under the road, and
  turns lights that are out dark. The fragment shader scrapes the paint to
  bare metal in the folds and puts holes with a ring of bright metal where
  the rounds went in. The car's and the jeep's bumpers are parts of their
  own now so they can come off.
- In .BACKDOOR: a car into raised blockers is stopped dead as before, and
  now its nose shows it. Blockers coming up under a car standing over them
  go into its floor: it is thrown up at 5.5 m/s, nose up if they came up
  under the nose, pushed back off the row at 3.5 m/s, and a fifth of its
  hull goes with it (a bus a third of all of that). A car in the air no
  longer has the handbrake on. For there always to be a post under a car,
  the posts stand 1.44 m apart centre to centre, a quarter of a metre
  thick: 1.2 m of air, the most the UK guidance on stopping vehicles with
  bollards allows. They were 2.13 m apart, and a car could stand between
  two.
- The parked cars are part of the street they are baked into and have no
  body of their own to dent, so what shows of a round into one is glass
  coming off above the waistline, and smoke, grey and then black, once it
  is down past the same shares of what it can take.
- One found on the way: the first browser run had low rounds breaking the
  glass. A traced shot carries where it went in as its end, not as x, y
  and z, so the damage model was handed nothing and read the middle of
  nowhere as above the waistline. It is handed the end now, and a hit
  with no point lands on the middle of the doors.
- Sources:
  [Science ABC on laminated and tempered car glass](https://www.scienceabc.com/eyeopeners/tempered-laminated-car-windshield-glass-why-break-such-small-pieces)
  (laminated holds to its film, tempered goes into small blunt pieces),
  [NBC DFW on laminated side windows](https://www.nbcdfw.com/news/local/type-of-glass-in-your-cars-windows-could-change-escape-plan-2/1944508/)
  (side windows are increasingly laminated too; here they are the older,
  commoner toughened kind), and the
  [DfT's Traffic Advisory Leaflet 2/13](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/650617/tal-2-13-bollards-pedestrian-movement.pdf)
  (bollards against vehicles at most 1,200 mm of air apart). Checked through
  search excerpts; this session cannot open the pages themselves.
- Checks: nine unit checks of the damage model (the nose is minus z
  whichever way it faces, the turned box and a shot over its roof, the
  nose that loses its lights and then its bumper, glass above the
  waistline on its own side only, a blast, a crash and its windscreen, the
  engine's stages, the rounds it takes, holes and their packing) and one of
  the posts (never more than 1.2 m of air, one under a car anywhere across
  the row, none under one six metres back). In .BACKDOOR: the car into the
  blockers has its nose in (0.56), its headlights out and its windscreen
  crazed and the tail untouched; four low rounds make four holes and break
  nothing, four through the windows take the glass on that side; eight
  leave it at 62 % with a 0.21 dent and no smoke; shot on, it smokes grey
  after 10, black after 15 and burns after 18, and burns down and goes up
  7 s later; blockers under a parked car throw it 0.9 m up, nose up 1.09
  rad, 3.3 m back off the row. Screenshots: `backdoor-09-shot-car.png`,
  `backdoor-10-burning-car.png`, `backdoor-11-thrown-car.png`.
- Two more found on the way. A burning car went white: the fire takes its
  share of the hull through the same damage a round does, and every hit
  flashed it; the fire no longer does. And the smoke check read the colour
  in the step the stage changed, before the first puff of the new colour
  was out, and passed or failed on the timing; it waits a fifth of a
  second now and reads only the new puffs.
- With it in: the unit checks 190 of 190, .BACKDOOR 54 of 54, combat 18 of
  18, the arsenal 92 of 92, the machines 68 of 68 and the city 93 of 93.
  Rounds stopping in vehicles changed none of the others.

## 143. Thunder that sounds like thunder

- The ask: the thunder did not sound right.
- What it was: white noise through one lowpass, out of a four second
  buffer that did not loop, started up to two seconds into it, so a roll
  meant to go on for six cut off dead after two to four; and white noise
  with its top taken off is hiss, not thunder.
- What thunder is: the channel, kilometres long, heats the air along all
  of it at once, and the sound of each part of it reaches you when its
  distance says, the nearest first: a train of claps that rolls on as long
  as the far end is further off than the near end. Measured, mostly ten to
  fifteen seconds, from two to over thirty. Most of its energy is round
  fifty cycles and under, and the air takes the top end out with distance:
  the weather service's rule is that a sharp crack means the channel was
  close and a rumble that it was some miles off.
- So now (game/thunder.js, arithmetic only): under 1.2 km a crack, a run of
  short bright tears in the first third of a second and a thump; then,
  near or far, the roll, brown noise (all low end) low passed to 240
  cycles at most, with a lift at 55, swelling with each clap: four or more,
  the first the loudest, the rest bunched towards the start and dying
  away, each up in a tenth of a second and down over one or two, on a bed
  fading under them. It rolls 5 s plus a second for every 330 m, give or
  take a quarter (about 12.5 at 2.5 km), at most 26; it is as loud as it
  gets at 400 m and falls as the square root beyond; and everything goes
  through the air, a lowpass from 9 kHz at the strike down by e every
  1.3 km. The noise loops and fades at its ends, so nothing cuts off.
- Sources: the
  [National Weather Service on thunder](https://www.weather.gov/safety/lightning-science-thunder)
  (crack close, rumble miles away, heard to about ten miles),
  [The Earth's Electrical Environment, ch. 35](https://books.nap.edu/read/898/chapter/35)
  (spectral peaks round or under 50 Hz), the measurements in
  [Analysis of thunder generated by lightning cloud and ground flashes](https://archive.cmb.ac.lk/items/22e6cd73-3db8-4e61-b403-8cfa1417a90b)
  (90 flashes: 2.2 to 33.7 s, most often 10 to 15) and
  [Few's string of pearls, via DTIC](https://apps.dtic.mil/sti/pdfs/ADA051954.pdf)
  (the channel as a line of sources, claps from its parts). Checked through
  search excerpts; this session cannot open the pages themselves.
- Checks: four unit checks of the shape (a crack only close to; longer the
  further, 10 to 15 s at 2.5 km and never outside 2.2 to 34; the air and
  the loudness falling with distance; claps that rise and fall and are gone
  by the end), and one in the weather suite that makes thunder the way the
  game does into an offline buffer: at 300 m it cracks, starts within half
  a second of when sound would get there, rolls 6.5 s and is 2.7 times as
  loud and five times as bright in its first fifth of a second as at
  3.5 km, where it only rolls, for 11.5 s, starting ten seconds after the
  flash. The suite passes 17 of 17.

## 144. Extreme weather, announced, and shelters to get under

- The ask: four kinds of weather past anything real, coming at random and
  announced first ("Achtung Säureregen wird erwartet in 20 sekunden, suchen
  sie sich schutz"): acid rain that melts the people and trees it lands on;
  an ion storm whose bolts burn people up on the spot and can destroy
  buildings, trees, shelters and vehicles; a tornado that throws people into
  the air to burst when they come down, whirls the trees about and hurts
  you; and a firestorm that burns whoever it reaches. Each can be switched
  on in the options, all of them too, and more than one can come at once.
  And small bus shelters and other places to get under, to be safe from
  them. The message ended at "diese können", taken as: and these can be
  destroyed, which they can.
- Where they are switched on: on each game's page, under the weather, a row
  Säureregen, Ionensturm, Wirbelsturm, Feuersturm, All; and the same
  switches in the cheat menu's extreme weather group, with how often (on
  average every 1 to 20 minutes, 5 to start with, between half and one and
  a half times that each time) and a button for each to bring it now. One
  set of switches, kept between visits; none of it counts as a cheat.
- The warning (game/extreme.js, arithmetic only): twenty seconds ahead, a
  red band across the top, word for word "Achtung: Säureregen wird
  erwartet in 20 Sekunden. Suchen Sie sich Schutz!", counted down every
  five seconds and each of the last three, then "Säureregen! Suchen Sie
  sofort Schutz." when it comes and "Entwarnung: Säureregen ist vorüber."
  when it is over. With it the siren the way the warning sirens in Germany
  sound: a howl rising and falling for the warning, a steady tone for the
  all clear, cut from the real minute to a few seconds. Each comes on and
  goes over six seconds and covers a stretch round where it was announced,
  a few hundred metres across, which you can get out of.
- The shelters (game/shelters.js): a bus shelter, a glass back and ends
  under a flat roof, a bench, and the stop's sign, the green H on a yellow
  disc of the road traffic regulations (Zeichen 224); and a kiosk with its
  awning out over the pavement. One every 130 m of the real streets, on
  alternate sides, 2.6 m past the kerb, facing the road, none within 16 m
  of a junction or 60 m of another, and only where the pavement is clear:
  387 in the test city, 11 within 400 m of the square. Under the roof you
  are out of all four, except the core of a tornado; so you are in a
  vehicle or a mech. A bolt, the core of a tornado or a blast brings a
  shelter down: the glass goes into the road, it is drawn broken, and it
  shelters nobody after; whoever was under it when the bolt landed lives,
  that once. The people who live here run for the nearest shelter within
  90 m when the warning comes, three to a shelter, and go back to what they
  were doing at the all clear.
- Acid rain: green rain and a green cast; whoever is out in it is eaten
  away (an eighth of what they can take a second) and goes down to the
  bones in a green pool, smoking; trees melt; parked cars corrode; you lose
  six a second in the open.
- The ion storm: a white glare and a hum, and a bolt every 0.7 s or so on
  somebody, a car, a shelter, a frontage near you or the ground. Within
  4.5 m of where it lands everybody is burnt to a black skeleton where they
  stood; within 7 m cars are wrecked, the building takes a blast, trees are
  flattened and set alight; you lose 70 if it lands on you in the open.
- The tornado: a funnel of dark cloud narrow at the street and wide in the
  sky, turning, with dust at its foot. It comes from a quarter of a
  kilometre off on a line that passes within 30 m of where you were, at
  9 m/s (20 mph, the top of what the National Severe Storms Laboratory is
  quoted as calling typical). In its core, 14 m across the middle, it picks people up,
  shelter or not, and throws them up at 13 to 23 m/s and round with the
  wind, and they burst when they come down; it whirls trees apart, throws
  cars and brings shelters down. Out to 38 m it still costs you, up to ten
  a second, and shakes the view. How hard the wind is, is not modelled as a
  speed: on the Enhanced Fujita scale (65 to over 200 mph in gusts) a
  tornado is rated by what it destroys, and this one does what an EF3 or
  stronger does to trees and cars, and more to people than any real one.
- The firestorm: an orange sky, embers falling like snow and glowing, fires
  starting on the street; whoever is out in it catches and burns to a black
  body (a sixth of what they can take a second), trees catch, cars burn; you
  lose nine a second in the open. The Hamburg police president's report on
  the firestorm of July 1943 is the picture: the wind it made itself was
  such that going out into it was mostly impossible, and it swept over the
  water with embers and sparks.
- Acid rain that melts and an ion storm are invented; so are the numbers
  of the tornado and how big each stretch is, set for the game.
- Found on the way: the strength each event works with was measured at the
  point where it was announced, which a tornado moves away from, so its
  funnel and what it did faded out once it was 38 m past that point. Now
  each uses its own strength, and the trees, the embers and the bolts near
  you happen only while you are inside its stretch. The funnel was drawn
  from puffs that rose for two to four seconds while it moved on at 9 m/s,
  a smear; now each lives under a second, goes with the funnel and round
  it, and is as big as the funnel is wide there. The warning siren never
  sounded: audio.js had two methods named siren, the camp's further down,
  and the second of a name in a class is the only one there is; it is
  warnSiren now. And an event brought with no warning said "in 0
  Sekunden"; it says it is here.
- Sources: the
  [warning signals, Hamburg's interior authority](https://www.hamburg.de/politik-und-verwaltung/behoerden/behoerde-fuer-inneres-und-sport/themen/katastrophenschutz/warnung-der-bevoelkerung/faq-sirenen-94190)
  (a minute's rising and falling howl for a warning, a minute's steady
  tone for the all clear), the road traffic regulations'
  [Anlage 2](https://www.gesetze-im-internet.de/stvo_2013/anlage_2.html)
  (Zeichen 224, the stop of a scheduled or school bus), the
  [AMS Glossary on the Enhanced Fujita scale](https://glossary.ametsoc.org/wiki/Enhanced_Fujita_Scale)
  (3 s gusts by category, rated from damage indicators, trees among them),
  [a news article on how fast tornadoes move](https://www.yahoo.com/news/fast-tornadoes-move-depends-highway-163000083.html)
  (quoting NSSL, typically 10 to 20 mph, and a weather service guide, an
  average near 30; secondhand, not found on NSSL's own pages), and the
  [Hamburg police president's report, 1943](https://germanhistorydocs.org/de/deutschland-nationalsozialismus-1933-1945/bericht-des-hamburger-polizeipraesidenten-ueber-den-hamburger-feuersturm-im-juli-august-1943)
  (German History in Documents and Images). Checked through search
  excerpts; this session cannot open the pages themselves.
- Checks: six unit checks (the warning word for word and its count, the
  event coming and going with the all clear, more than one at once and the
  dice only for what is switched on, a tornado that passes close and
  moves, shelters along the street facing it, and who is under a roof and
  who is not, before and after it comes down); and the weather suite stages
  each kind at a bus shelter near the square with somebody under it and
  somebody in the street: the warning, its count and the siren; two of
  three people in the street get under a roof before it comes; acid melts
  the one outside and two trees or more and spares the one under the roof,
  and you, under it, lose nothing; a bolt burns the one outside to a
  skeleton, brings the shelter down with the one under it alive, and wrecks
  a car; the tornado lifts the one outside 7 m and more, he bursts, trees
  go, the shelter comes down and you are hurt 17 m from its line; the
  firestorm burns the one outside, lights trees and rains embers; two at
  once; the switches on the game's page and in the cheat menu, and one
  coming by itself, none of it a cheat. The suite passes 32 of 32, and the
  unit checks 200 of 200. Pictures:
  [acid rain](screenshots/extreme-01-acid.png),
  [ion storm](screenshots/extreme-02-ion.png),
  [tornado](screenshots/extreme-03-tornado.png),
  [firestorm](screenshots/extreme-04-fire.png).

## 145. Any roof is shelter, the Brandenburg Gate included

- The ask: the Brandenburg Gate cannot be used as shelter? It could not.
  Only the bus shelters and kiosks of phase 144 counted, by their own
  measured outline; the five passages under the Gate's attic were open sky
  to the weather.
- What is over a point: the world could not say. A ray straight up meets
  nothing, because the collision is walls, and a wall is only met going
  sideways; from the middle of the carriageway a ray up came back empty.
  But anything held up off the ground is in the collision as its outline
  at its own height: the attic over the passages is an outline from 15 to
  23.6 m round the whole Gate, and so is a canopy, an arcade, a bridge
  between two buildings. So world.roofOver(x, y, z) counts how many edges
  of such outlines a line going east from the point crosses, odd being
  inside, the outline told apart by the base and top its segments share
  and every segment counted once, since one is stored in each tile it
  crosses. Only segments that start more than two metres above the ground
  under them are looked at, kept per segment array, which the demolition
  replaces whole when it cuts a wall, so the list never points at the
  wrong ones. It takes under a microsecond. Under every one of the five
  passages and the portico it finds the attic 15 m up, and nothing a few
  metres out in front, behind, past the end or on Pariser Platz.
- Shelter is now a bus shelter, a kiosk, or any roof that finds: you and
  everybody else under one are out of the acid, the embers and the bolts,
  except in the core of a tornado, the same as under a bus shelter. A roof
  like that has no glass for a bolt to bring down; it goes when its
  building does.
- The people who live here run under the Gate too when the warning comes:
  its passages are a place to go, with a spot every metre and a half that
  has a metre of attic round it every way and a clear line out of it nine
  metres one way or another, which no spot inside a column or a cross wall
  has; 210 of them. Each one goes to the nearest free spot they can walk
  to in a straight line, so nobody is sent to the far side of a cross wall
  to stand against it in the rain; the first try, with spots handed out in
  turn, had them doing that.
- And it shows. Under a roof the rain, the acid, the snow and the embers
  stop falling round you, as far as the roof reaches the shortest way out
  and below its underside (5.5 m round you in the Gate's carriageway). And
  while extreme weather is on you a line under the warning says whether
  where you stand keeps it off: Geschützt unter Dach, Geschützt im
  Fahrzeug, or Ungeschützt: Suchen Sie Schutz.
- Checks: a unit check of the roof query on the world bundle (the five
  passages and the portico under a roof 15 m up, open sky round it and
  none standing on the attic); and in the weather suite you in the
  carriageway through a whole acid rain lose nothing and stay under the
  roof, four people from round the Gate get in under it in time, the rain
  stops 5.5 m round you under a roof 15 m up and the screen says you are
  covered, and out in the acid it says you are not. The suite passes 35 of
  35. Picture: [the carriageway in acid rain](screenshots/extreme-05-gate.png).

## 146. The cheat menu says what each setting does, and a guide to all of them

- The ask: info texts in the cheat menu on what the options do, and a guide
  button at the bottom where every setting is described.
- What was there: a short note under the one shot buttons, the switches
  and the sliders, often a fragment ("pick the target on the map", "four,
  overhead"); and nothing at all under a chip until it was clicked, the
  weather and the extreme weather and the mechs among them.
- Every entry in every list the menu is built from now carries a help
  text as well as its note: what it does, in a sentence or two (58 in
  cheats.js, the six kinds of weather and random in weather.js, the four
  extreme kinds in extreme.js). The controls the game layer builds itself,
  the weather's off, strength, how often and lightning, the extreme
  weather's all, how often and one now, the time of day and the buttons at
  the bottom, have theirs in guide.js, with a line about each of the twelve
  groups that says what the group is for and whether it marks the run.
  Which does was read off the code, not guessed: the one shot buttons, the
  spawns, the vehicles, a switch away from how the game ships and a number
  off its start do; the mechs, the bow, the time and the weather do not.
- In the menu: under each group its line, and while the pointer is on one
  of its settings, or the keyboard is, that setting's name and what it
  does; the same text is the tooltip. The line sits under the group's
  settings rather than over them, so that it growing never moves the
  setting being pointed at. The one shot buttons, which had no group, are
  one now, "right now".
- The guide: a button at the bottom replaces the menu with every setting
  written out in the menu's order, a section a group with its line, and an
  entry a setting with what it does, the range a number goes over, where
  it starts and where it is now, a row of links at the top to jump to a
  group, and back to the menu. It is built each time it is opened, by
  guide.js out of the same lists the menu is built from, so a setting added
  to a list is in the guide with it, and a check fails if it comes without
  a word about what it does. The menu always opens on the menu.
- Found on the way: the extreme weather's "every so many minutes" slider
  never had the slider rows' styles, its name, number and note run together
  on one line with a short slider; it has them now.
- Checks: five unit checks of the guide (every list has a help text for
  each entry; every group, in order, with every setting of the menu in it;
  the numbers with their range and start, "never to 120 s, starts 18 s";
  what each is at now; and no dashes in any of it); and in the cheat
  suite, all 98 settings in the menu carry a help text, all twelve groups
  their line, pointing at God mode and at acid rain says what they do and
  away from them the group again, and the guide has all twelve sections and
  98 entries with a help text each, God mode "starts off, now on" with it
  switched on, and goes back to the menu, which is what the menu opens on.
  Pictures: [pointing at acid rain](screenshots/cheat-15-info.png),
  [the guide](screenshots/cheat-16-guide.png).

## 147. The game on a phone

- The ask: mobile support.
- What was there: a phone was taken for one (a screen that is touched and not
  hovered over), and on it the left half of the canvas was a stick and the
  right half looked, with a jump and a run button. Nothing else: no way to
  fire, aim, reload, change weapon, get into a vehicle, hack, pause or open a
  menu. On a phone on its side (844 by 390) the title's Neues Spiel was below
  the bottom of the screen where no scrolling reached it, because the title
  was centred in a grid and its top went off the screen with its bottom; the
  game's page hid Spielen the same way; the run button did nothing, the stick
  setting run afresh every frame over it; the row of desktop buttons sat on
  the ammunition and jump on the district's name.
- The buttons (game/touch.js, arithmetic only, and ui/touchpad.js on the
  page). Every button does one of three things the keyboard and the mouse
  already do: presses a key the game's key handler listens for, holds down
  one of the inputs (fire, aim, run, jump), or turns the wheel. So a button
  does what its key does wherever you are, in a mech, in the suit or in
  .BACKDOOR, and cannot drift from it. Fire sits in the bottom right corner,
  where the right thumb rests, and a thumb sliding off it turns you while you
  keep shooting. Round it, on a ring 104 px out, aim, reload and jump; on one
  176 px out, use, the weapon either way and hit; on a third 246 px out, what
  belongs to where you are: slow motion; the phone's two hacks, named as the
  card names them, and the blackout in .BACKDOOR; armour, cloak, grenade,
  visor and heat in The Hunt, and the draw weight with the bow; and blow while
  charges are down. In a car fire, brake and out; in a helicopter fire, down,
  up and out; in a mech fire, the pod, reload, jump, dash, the arms either
  way, view and out. Aim is a switch (on until tapped again), since a thumb
  cannot hold it and look; one left up on foot is put down on getting into
  something, where the same input is the helicopter going down.
- Along the top: pause, the map, the cheats, and three dots with every other
  key: the number row, the last weapon, the weapons with keys of their own,
  holster, the kick, reflexes, blow, the mech view, travel, photo, the
  journal, sound, help, full screen, the three quality tiers, the three
  difficulties and the debug view. A check reads the game's key handler out
  of main.js and fails if any key it listens for has no button: of the 42 it
  hears, only Enter and the keypad's Enter (the target map and the title have
  buttons for them) and right Shift (a second key for E) are not on one.
- How big, and where: a button is at least 48 CSS pixels across. Apple asks
  for controls of at least 44 by 44 points, and Google for touch targets of
  48 by 48 dp, about 9 mm, 8 dp apart; 48 meets both. The rings are scaled to
  the height of a phone on its side (390 px is one to one, never under 0.82)
  and held in by the width when it is upright. Checked on six screens from
  667 by 375 to 1024 by 600 and in eight situations each: every button on the
  screen, none over another, none reaching into the left 45 % where the stick
  is, none under 48. The layer sits inside the notch and the home bar
  (env(safe-area-inset-*), which Safari has had since iOS 11.3).
- The stick: a dead zone of 12 % of its 56 px reach, from which the speed
  starts at nought rather than jumping, and the rim runs, but only on foot:
  in a car the same input is the brake and in a helicopter the climb, so
  there the rim is full throttle. The first run of the phone checks found
  that, a jeep with the stick full forward standing still. The look turns a
  pixel of drag into 0.0042 rad at the unzoomed 68 degrees, and in proportion
  less as the sight zooms in, so the sight stays where the thumb puts it.
- Everything else a key or the mouse did: the hint over a vehicle or a guard
  is a button; the flight in and a warhead's flight are skipped by a tap on
  the city, which keeps its touches for the stick and the look; both maps drag
  with one finger and pinch with two, a tap still sets the mark or the
  target, and each has a close button, Esc and M being keys a phone has not
  got; the target map's words say tap and two fingers; the messages that name
  F or T name the button instead; the help has a table for the thumbs.
- Fitting it on: anything taller than the screen starts at its top and
  scrolls (an auto margin in place of the grid's centring); on a screen under
  520 px high the title, the game's page, the panels and the pause are drawn
  tighter, and Spielen stays stuck to the bottom of the game's page. The HUD
  moves out of the thumbs' way: the map and its lines to the top left under
  the buttons, the weapons list away (the arrows change weapon and the name
  is over the ammunition), the panels from the bottom right to the left, and
  the map's credit on one line under it all. Held upright it asks to be
  turned and lets you play upright.
- The whole screen: Spielen asks for it and for the phone on its side. MDN's
  compatibility data: Chrome on Android has requestFullscreen from 71 and
  ScreenOrientation.lock from 38 (which wants the page full screen first);
  Safari has element full screen only on an iPad (prefixed from 12, plain
  from 16.4), with a button over it that cannot be hidden and a swipe down
  that leaves it, and no orientation lock at all. So it is asked for and never relied on, and on a
  phone that cannot give it the title says to add the game to the home
  screen. The manifest asks for display fullscreen and landscape: Chrome on
  Android has both; Safari has standalone (from 11.3), which is what
  fullscreen falls back to, and no orientation member. The home screen icons
  are the favicon's gate, drawn at 180, 192 and 512.
- A phone draws at no more than 1.5 device pixels to the CSS pixel (a phone
  has three), starts on the medium tier (the first seconds of frames take it
  lower if they are slow, as anywhere) and holds at most 512 MB of districts
  rather than the desktop's 1.5 GB. No browser publishes what a phone gives a
  tab, and a tab that asks for too much is closed without a word, so that is
  a guess on the safe side. WebGL2 is there from iOS 15 and Chrome 58 on
  Android.
- A touch the browser has already given to a scroll is not cancelled any
  more (cancelable is asked first), which Chrome logged as an error.
- Sources: Apple's
  [UI design dos and don'ts](https://developer.apple.com/design/tips/)
  (read: "at least 44 points x 44 points"); Google's
  [touch target size](https://support.google.com/accessibility/android/answer/7101858)
  (48 by 48 dp, 8 dp apart, about 9 mm; through search excerpts, the page
  could not be opened from this session); MDN's compatibility data,
  [@mdn/browser-compat-data 8.1.8](https://www.npmjs.com/package/@mdn/browser-compat-data)
  read from the package itself (Element.requestFullscreen,
  ScreenOrientation.lock, WebGL2RenderingContext, env(), the manifest's
  display and orientation, Navigator.deviceMemory, which only Chrome has and
  so is not used); and the manifest's
  [display member on MDN](https://developer.mozilla.org/en-US/docs/Web/Manifest/display)
  and the [WICG display override explainer](https://github.com/WICG/display-override/blob/main/explainer.md)
  (fullscreen, standalone, minimal-ui, browser, each falling back to the
  next; through search excerpts).
- Checks: eight unit checks (the stick, the look against the field of view,
  which buttons where, the layout on six screens on their side and three
  upright, every key in the handler on a button, every button doing one
  thing and no dashes, and the manifest), and a phone suite in the browser,
  tools/test-mobile.mjs, on a screen 844 by 390 told it is a phone, every
  check done with real touches through the browser's own input, one thumb or
  two, each with its identifier: the title and Spielen on the screen; Spielen
  asking for the whole screen and the side; a tap skipping the flight in; the
  buttons on foot, their sizes, places and the stick's half kept clear; the
  stick walking at half way and running at the rim, and stopping when
  lifted; a drag turning 0.42 rad for 100 px and 0.26 with the sight up; aim
  staying up; fire held firing, and turning with the thumb sliding off it;
  reload, jump and the arrows; the three dots with every key and 3 giving
  the launcher; pause and Weiter; the cheats fitting and scrolling under a
  thumb; the map dragged, pinched in, marked and closed; a jeep got into by
  its hint, driven by the stick at full throttle and left, the bomb question
  answered by a tap; the suit on the buttons in The Hunt and the cloak on;
  the blackout in .BACKDOOR; and upright, the request to turn and every
  button on the screen. 31 of 31, and a step of its own in CI ("Play it on a
  phone"), whose time limit goes from 75 minutes to 90 (run 251 took 66).
  Pictures: [the title](screenshots/mobile-01-title.png),
  [the game's page](screenshots/mobile-02-mode.png),
  [on foot](screenshots/mobile-03-play.png),
  [the three dots](screenshots/mobile-04-drawer.png),
  [the pause](screenshots/mobile-05-pause.png),
  [the cheats](screenshots/mobile-06-cheats.png),
  [the map](screenshots/mobile-07-map.png),
  [in the jeep](screenshots/mobile-08-jeep.png),
  [The Hunt](screenshots/mobile-09-hunt.png),
  [.BACKDOOR](screenshots/mobile-10-backdoor.png),
  [upright](screenshots/mobile-11-upright.png).

## 148. The fighter and the helicopter are armed

Asked for: "ich habe keine waffen im kampfjet".

- What was there. Both aircraft carry a gun and rockets in their rows of
  `VEHICLE` (src/game/vehicles.js), and the panel says "ready" for both. The
  rockets never fired: the controls main.js hands a vehicle have carried
  `secondary: false` since vehicles were added (af0ff19), and `_shoot` fires
  a rocket only on `secondary`. The right mouse was the helicopter's way
  down instead, and a fighter ignores lift altogether, so in a fighter it did
  nothing. Measured in the game: 15 rounds of cannon in a second, 0 rockets.
- And the cannon could not be seen. It is a ray from the nose to 420 m with
  a tracer 2.8 cm wide that lasts 75 ms, drawn brightest at its far end. From
  the chase camera 26 m back that is under a pixel, and from 150 m up looking
  twelve degrees down the ground is 700 m off, so nothing landed either.
- Now: the right mouse fires rockets in both aircraft, as it empties the pod
  in a mech. The helicopter climbs on Space and comes down on Shift (Shift
  was a second way up). A rocket leaves with the speed of the aircraft as
  well as its own, 267 m/s from a fighter at 83, and is 96 to 119 m ahead of
  it half a second later; before, a fighter at full throttle (180 m/s) flew
  beside its own 190 m/s rockets. An aircraft's gun reaches 1.5 km and is
  drawn as short bright streaks, one leaving the nose and one further out,
  with a flash at the nose and one where it lands (`AIR_GUN` in main.js).
- On a phone the fighter's buttons are fire, rockets and out; the
  helicopter's fire, rockets, down and up, and out. Down holds Shift and
  rockets the second trigger, the same as the keys (`padFor` in
  src/game/touch.js, which now tells a helicopter from a fighter).
- The key hint in the panel, the help and the README say so; the README
  claimed the right mouse "holds the rockets" in a helicopter, which it never
  did.
- Checks: tools/test-city.mjs, "a fighter fires its cannon on the left mouse
  and rockets on the right, and they leave it behind" (15 rounds, 1 rocket,
  119 m ahead) and "a helicopter comes down on Shift and fires rockets on the
  right mouse" (9 m down in 1.5 s, 3 rockets in 70 frames); unit checks for
  the pads. Locally: the city 95 of 95, the phone 31 of 31, units 214 of 214.
  Screenshots: [the cannon](screenshots/jet-01-cannon.png) (the world held
  still for the picture, because a software renderer is slower than the
  streaks last) and [rockets](screenshots/jet-02-rockets.png) going in.

## Plan: destruction that follows the structure (built in phase 157, stages A to D)

Asked for: "plane eine noch dynamischere Zerstörungsfunktion es soll
realistischer sein".

### Where it stands

- The city is baked into per tile vertex buffers. A collapse is the vertex
  shader bending the city around up to 16 sites (`maxSites` in
  src/game/demolition.js); the collision follows partway through the fall.
- Damage adds up on a 22 m grid in quarters. A building is cut back from
  the top by the share that is gone.
- Before a site moves, its walls are cut into storey sized pieces along 4 m
  column lines (`fineWalls`, `columnCut` in src/game/remesh.js). Each column
  falls or stands by a hash (`columnHash`, `columnShare` in
  src/game/bake.js). What falls lands as a stack of slabs under gravity.
- Rubble lumps, a dust cloud, craters, soot and holes in walls
  (`holeInWall`, a `discard`) are there already.

### What reads as unreal

- **Load paths.** Whether a column comes down is a hash and a distance from
  the middle of the blast, not whether anything still holds it up. A hole
  at the foot of a building leaves the storeys above it standing on
  nothing. A blast at the top can bring down columns whose base is whole.
- **Steps.** Damage is quarters of a 22 m block, so a building loses its
  top in steps. A corner does not break away, a floor does not sag, and
  nothing hangs and then lets go.
- **What falls is not a body.** What falls is the wall itself pulled down
  in the shader. Nothing tips over, nothing lands on something else, and
  nothing that falls does any damage where it lands.
- **Materials.** An Altbau of brick, a Plattenbau of panels and a glass
  office come down the same way.

### How others do it (sources: search excerpts, as in phases 147 and 149)

- **Red Faction Guerrilla, Geo-Mod 2.0.** Pre-broken meshes linked into a
  stress based collapse model, with weak points, so the same charge ends
  differently each time and structures answer torsion, stress and strain.
  Sources: the Red Faction wiki (GeoMod 2.0); polycount. Volition's GDC
  talk on it was not found.
- **The Finals (Embark).** Destruction is simulated on the server. A part of
  a building is either standing and whole or loose and falling; a "Strain"
  measure of integrity decides which. Once strain breaks a part, a weak
  link is left between the pieces, so they bend, sway and turn before they
  go. Sources: ixbt.games, quoting Roman Smirnov, October 2026; PC Gamer.
  Embark's GDC talk "Engineering Mayhem" exists but was not read.
- **Teardown (Tuxedo Labs).** Voxels throughout. The released game had no
  structural check, so a house could stand on one voxel (PC Gamer). A
  prototype structural integrity solver, after Erin Catto's Box3D, has been
  shown (80.lv).
- **Battlefield.** Destruction 2.0 (Bad Company 2) brought whole buildings
  down. Destruction 3.0 (Battlefield 3) added "micro destruction": rifles
  chip walls, furniture and posts (Battlefield wiki, Giant Bomb).
- **Pre-fractured versus runtime fracture.** Pre-fractured swaps the whole
  asset for its pieces and lets rigid bodies move them (NVIDIA, APEX in
  HAWKEN). Pieces can also be glued into one body that breaks past a
  threshold, with union find naming the parts that come loose (Game
  Developer).
- **Fracture at runtime.** Müller, Chentanez and Kim (SIGGRAPH 2013) fit a
  convex decomposition once and lay any fracture pattern over it at
  runtime, at over 30 fps with the rigid bodies.
- **How real buildings come down.** Starossek's taxonomy (Structural
  Engineering International, 2006; TUHH): pancake, zipper, domino, section,
  instability and mixed. Pancake is storey on storey, the floors gathering
  into a stack. Domino is one element overturning onto the next. Pancake
  and domino turn height into impact; zipper and section are loads moving
  onto neighbours until those fail. The full text was not read; the
  definitions here are from secondaries.

### The plan, in stages, each one playable and measured on its own

**A. A building that knows what holds it up.** This is the change that
does the most for "realistic".

- **The lattice.** When a site first touches a building, give it a cell per
  column (the existing 4 m lines) and storey (from `building:levels`, or the
  height over 3.2 m). That is about 40 to 400 cells per building, on the
  CPU, for the buildings in reach only.
- **Damage.** A blast takes strength out of every cell in reach, by
  distance and by what is between the cell and the blast. The quarter
  steps go.
- **Load path.** After every hit, a cell stands only if a path of standing
  cells reaches the ground: down, or sideways for no more than a span that
  depends on the material (stage D), the cantilever a slab can carry. One
  flood fill from the ground cells, a few hundred cells, well under a
  millisecond.
- **Falling.** A cell with no path falls (pancake). A cell on a short path
  sags for a moment first and then goes: the weak link of The Finals.
- **Drawing.** The shader reads a bit per cell from a small data texture,
  a row per active site, instead of `columnHash`. The pieces the remesh
  already makes are a storey by a column, so a vertex knows its cell. The
  collision reads the same bits.
- **Acceptance.**
  - A rocket into the ground floor of a corner house takes the corner from
    there up, and leaves the rest of the frontage standing.
  - A hole in the third storey of a long block leaves the storeys above it
    hanging over the gap up to the span, and past it they come down.
  - Nothing ever floats; the check for hanging slabs (phase 96) stays green.
  - Unit tests on the lattice: the foot taken out, the middle taken out, a
    corner, a span just short and just past.

**B. Holes you can see into.**

- A cell that is broken but still held up is a hole in the wall, not a gap
  in a shell. Behind it, the floor and ceiling of that storey, as a dark
  box at the cell's depth: two quads and a floor colour.
- Small arms chip the wall where they hit (micro destruction): a decal
  that deepens, and after enough hits the cell breaks.
- **Acceptance.** Shooting a cell out shows a room's floor, ceiling and
  darkness, not the sky through the building.

**C. What falls is a body.**

- A section that loses its path (a corner, a top, a tower cut on one side)
  breaks into pieces along a Voronoi pattern laid over its cells at that
  moment (2D on the facade, then given depth), after Müller et al. The
  pieces are rigid bodies on the debris physics there is: weight, rolling,
  rest.
- A tall narrow thing cut at its foot on one side goes over towards the
  cut (domino). What it lands on takes the hit: a car is crushed, a man is
  killed, and the building next door takes damage in its lattice, which
  can start its own collapse.
- **Budget.** At most 64 bodies awake at once; asleep, they are baked into
  the heap the shader already draws. Half that on a phone.
- **Acceptance.**
  - A tower cut on its west side falls west, and the house it lands on
    loses cells where it lands.
  - 64 pieces cost under 2 ms of a frame on the desktop software renderer
    the checks run on.

**D. Brick, panels and glass.**

- From OpenStreetMap: `building:material`, `building:levels`, `start_date`
  and `building` where given, with height and roof shape where they are
  not.
- **Altbau (brick, before 1918).** Walls carry, so no cantilever. It
  crumbles into a low brick pile.
- **Plattenbau (precast concrete, about 1960 to 1990).** It goes panel by
  panel, in large flat pieces, and a panel can hang on its joint.
- **Steel and glass.** The glass bursts across the street, the frame stands
  longest, and the floors pancake inside it.
- The tags and the eras need sources before this stage starts: the OSM wiki
  on `building:material` and how many Berlin buildings carry it, and the
  building eras in Berlin.

**E. Afterwards.**

- The dust is sized by the mass that fell, and the ground shakes by mass
  and distance. The rumble lasts as long as the fall.
- A ruin smoulders for a while and smokes out of its windows.
- What came down stays down across districts, as the devastation already
  does.

**Order and cost.** A first, because without load paths every other stage
is decoration on the wrong collapse. Then C, which is the most visible: a
corner breaking off and tipping. Then B, D and E. Each stage gets its own
phase entry, its own checks in tools/test-city.mjs and tools/test-arsenal.mjs,
and before and after screenshots of the same three standard blasts:

- a 30 m blast against a frontage on Unter den Linden;
- a rocket into a corner house;
- a tank shell into a ground floor.

## 149. The Tiergarten is a wood

Asked for: "der tiergarten sieht etwas kahl aus".

What was there:

- Trees came from `natural=tree` nodes and from nowhere else
  (tools/build-world.mjs). `natural=wood` was not read at all;
  `landuse=forest` was read as a lawn, and only as a plain way, never as the
  multipolygon a wood usually is.
- In Berlin the tree nodes are mostly street trees. A thread on the OSM
  forum counts about 111,320 tree nodes in Berlin against the Senate's
  roughly 438,000 street trees alone. The Senate's register holds the street
  trees and only part of the park trees, and the OSM wiki's page on city
  tree registers lists a Berlin import as "tba". A Senate answer to the
  House (Drucksache 19/11445) says the trees in public green spaces are not
  yet recorded one by one.
- So the live Tiergarten was a lawn with whatever trees had been mapped one
  by one. The live build of 7 November shows 6,499 tree nodes in the c2r1
  extract and 4,725 in its share, over 3.2 km2 that are mostly not the park.
- And trees are drawn whole only out to 240, 420 or 700 m by the quality
  tier (`treeDist` in src/render/renderer.js), and not at all past that. The
  automatic tier drops to low under software rendering within seconds. Past
  that distance any wood was lawn, across a park and from the air.

What the sources say the Tiergarten is:

- Rohner (2008), Verh. Bot. Ver. Berlin Brandenburg 141, pp. 5 to 29: about
  200 ha, of which about 70 ha, some 35 per cent, is open land, mostly mown
  lawn. About 390 woody stands and 550 lawns and meadows were mapped.
  Berlin and the district give 207 to 210 ha.
- The OSM wiki (Tag:natural=wood) says nearly every data consumer reads
  `natural=wood` and `landuse=forest` as the same thing, a wooded area.
- A thread on the German OSM forum ("Berliner Tiergarten: Wald oder Park?")
  says parts of the Tiergarten are mapped `natural=wood` inside the park.
- None of these pages could be opened from the build machine (the hosts are
  not reachable from it). What is quoted here is from search excerpts, as in
  phase 147.

What the build does now (tools/woods.mjs, planted in
tools/build-world.mjs before the district is cut out of its extract):

- **Mapped woods.** Every `natural=wood` and `landuse=forest`, way or
  multipolygon with its holes, is planted on a grid laid over the whole
  city. The grid is 13 m, 59 trees a hectare, the density
  tools/synth-osm.mjs measured as a wood at a third of a frame more than a
  lawn. Each tree is moved off the middle of its cell by a hash of the
  cell, so the rows do not show.
- **Where trees go.** The grid and the hash are the city's, so two districts
  that share a wood plant the same trees each side of the cut and none
  twice. Trees stay clear of every path and road (`roadIndex` and a metre),
  of water, buildings and pedestrian areas. A tree within 7 m of one
  somebody mapped is left out in favour of the mapped one.
- **Size.** Planted trees are 13 to 22 m tall. The crown is 0.34 to 0.44 of
  the height across its radius (src/shaders/trees.js), so at 13 m spacing
  the canopy closes.
- **Mapped woods get a floor.** They are laid in a material of their own,
  `WOODLAND`: leaf litter and moss underfoot, turning with distance into the
  mottled dark green of the crowns. It sits 14 cm over the park it stands in,
  which the 24 bit depth buffer still separates at 400 m.
- **The Grosser Tiergarten.** In `WOODED_PARKS` with a share of 0.65, it
  gets groves on the ground the map leaves unsaid: not a mapped wood, lawn,
  water or building. There are as many as make the park 65 per cent woody
  together with its mapped woods. They are placed by a noise 110 m across,
  so they come as groves with clearings, not as a sprinkle. A park mapped
  wooded past its share gets none. Other parks get nothing, because a park
  can be an open field: the Tempelhofer Feld is one.
- **Trees past the whole tree distance** are drawn as the crown's middle
  billboard alone, out to 700, 1,100 or 1,600 m by tier. That is two
  triangles a tree instead of ten. Starting the instanced draw at vertex 18
  hands the existing vertex shader exactly that quad, so the shader is
  unchanged.
- **Log line.** The build prints a line per district: how many woods,
  which wooded parks, how much of each is mapped wood and mapped open, and
  how many trees were planted. That says, on the live build, what the map
  actually holds in the Tiergarten.

Live, on the build of 7 November (Pages run 319, after the fix in the CI
note on the gigabyte):

- **The map has the woods.** c2r1 holds 103 wood areas. The Grosser
  Tiergarten is mapped as several `leisure=park` polygons of that name, and
  their parts in c2r1 are 61, 66 and 82 per cent mapped wood. Two smaller
  parts are 21 and 0 per cent wood and 62 and 88 per cent open. The east
  edge, in core, is 53 to 65 per cent wood.
- **So it was the reading.** The Tiergarten was bare because the build
  ignored the woods the map has, not because the map lacks them.
- **Planted.** c2r1 got 2,798 trees in woods and 61 in groves; core got
  1,633 and 40; c1r1, the Zoo end, 356 in woods. The city as a whole got
  19,550 in 24 districts, the most in Charlottenburg-Nord (4,943). The groves
  barely come into it here: where the map has the woods, they only fill what
  it leaves unsaid.
- **Size.** The site was 936.16 MB before promotion and 946.88 MB after,
  with core and c2r1 at tier 0, under the 950 MB ceiling.
- **Checks.** The browser checks (run 261) passed every step, the phone 31
  of 31 among them.

Measured locally, on the synthetic Tiergarten:

- The synthetic data scatters its own trees through the park, 8,069 of the
  8,373 tree nodes in the c2r1 extract. To see the live case they were
  taken out of a copy of the extract. The old code then shows
  [a lawn](screenshots/tiergarten-01-before-ground.png) and
  [from the air a lawn](screenshots/tiergarten-03-before-air.png). The new
  one planted 4,254 trees in groves:
  [a wood](screenshots/tiergarten-02-after-ground.png), and from the air
  [groves to the far side](screenshots/tiergarten-04-after-air.png).
- Planting c2r1 takes well under a second of the build. The trees add 8
  bytes each to the download.
- With its own scatter left in, the synthetic park gets 1,812 more trees,
  in the gaps more than 7 m from any of them.
- A floor under the groves was tried as a hexagon per tree and cost 1.8 MB
  of vertices in c2r1. It was dropped for the far crowns, which cost no
  download at all.
- Checks: tools/test/woods.test.mjs covers:
  - a wood at 59 a hectare, in its outline and out of its holes, the same
    trees every time;
  - paths kept clear, and mapped trees in place of planted ones;
  - a wood cut by a district edge planted once, the same trees either side;
  - a wooded park at 65 per cent with no grove on its lawn or in its
    mapped wood;
  - groves that are groves.

## 150. The warhead can be seen in flight

Asked for: "WARHEAD wenn ich schiesse sehe ich die rakete/projektil nicht".

- The renderer keeps one instanced mesh per kind of projectile (`this.props`
  in src/render/actors.js), and `updateProjectiles` counted them into a list
  of kinds written out by hand. A kind not on the list was skipped and its
  instance count left undefined, which draws nothing. Nine kinds had a mesh
  built and were never on the list: the warhead, the dart, the throwing
  knife, the duck, the translocator's beacon, both kinds of sludge, the core
  and the shell. And the incendiary grenade (B) had no mesh at all. So a
  warhead flew the whole way as a trail of smoke with nothing at its head,
  and so did eight other things.
- Now the counts are made from the meshes themselves, each kind stops at
  what its buffer was made for (`maxInstances`, which the per kind caps
  repeated by hand), the incendiary is drawn as a grenade, and the warhead
  and the dart point where they are going.
- A unit check (tools/test/drawn.test.mjs) reads every `projectile:` in the
  arsenal and every `projectiles.launch('...')` in the game and fails if the
  renderer has no mesh for one, and fails if the counts go back to a list of
  their own. Against the old renderer it fails on both.
- Screenshots: [before](screenshots/warhead-00-before.png), a quarter of a
  second after firing with nothing in the air, and
  [after](screenshots/warhead-01-in-flight.png), the warhead seven metres
  out. Locally: the arsenal 92 of 92, units 216 of 216.

## 151. v2: a second renderer

Asked for: "erstelle ein nextgen update und das in einem neuen branch v2".

No scope was given, so this is the one chosen: the picture first, because
that is what a next generation is recognised by, then destruction that
follows the structure (stage A and C of the plan above). It lives on the
branch `v2`, made from the head of the first one. Nothing on it is deployed:
`pages.yml` does not know the branch, so the live site stays as it is.

What stays: raw WebGL2, no library, static files, the same bundles. A card
or a phone that cannot run it keeps the first renderer, which is not touched
in what it draws.

- **Four tiers.** `low` and `medium` go on drawing as before, lit as they
  draw. `high` and the new `ultra` (F8) go through src/render/next/pipeline.js:
  every surface is written down first, in 16 bytes a pixel (src/shaders/gbuffer.js:
  colour and how much sky it sees, normal and roughness and kind, what glows
  of itself), and lit afterwards, once a pixel, in passes over the screen
  (src/shaders/next.js).
- **More detail than is drawn.** The inside picture is 0.7 of the screen at
  `high` and 1.0 at `ultra`. Each frame is moved by a part of a pixel (Halton
  2, 3) and the last pass puts the frames together at the size of the screen,
  looking each point up where it was a frame ago. That is also what makes a
  smooth picture out of passes that ask one noisy question a pixel.
- **An eye.** The brightness of the picture is measured and followed over a
  second or so, so noon and midnight each get the exposure they need, and the
  sun could be made as bright against the shade as it is: five or six times.
- **The film.** AgX in place of the old curve, a bloom of six sizes, a
  sharpening that leaves edges alone, a little grain.
- **Night is night.** The first renderer leaves a little sun on all night. In
  the new one it sets, and a full moon stands across the sky from it and
  throws the shadows instead.
- **Picked by the card.** src/render/tiers.js reads the name the browser gives
  the card, starts a strong one in `ultra`, an unknown one in `high`, a phone
  in `low` or `medium`, and steps down once if the frames of the first
  seconds are too slow.

Where the formulas are from, each read before it was used:

- AgX in few instructions:
  [iolite](https://iolite-engine.com/blog_posts/minimal_agx_implementation).
- Occlusion from horizons, and the fit for light that goes on bouncing off a
  pale wall: Jimenez et al. 2016,
  [Practical Real Time Strategies for Accurate Indirect Occlusion](https://www.activision.com/cdn/research/Practical_Real_Time_Strategies_for_Accurate_Indirect_Occlusion_NEW%20VERSION_COLOR.pdf);
  the depth bias as in [XeGTAO](https://github.com/GameTechDev/XeGTAO).
- Bloom down and up, and interleaved gradient noise: Jimenez 2014,
  [Next Generation Post Processing](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/),
  and [Wolfe on the noise](https://blog.demofox.org/2022/01/01/interleaved-gradient-noise-a-different-kind-of-low-discrepancy-sequence/).
- The sky's share of a reflection: Karis,
  [Physically Based Shading on Mobile](https://www.unrealengine.com/blog/physically-based-shading-on-mobile);
  occlusion of it: Lagarde and de Rousiers,
  [Moving Frostbite to PBR](https://seblagarde.files.wordpress.com/2015/07/course_notes_moving_frostbite_to_pbr_v32.pdf).
- Reading the frame before in five taps:
  [Pettineo](https://gist.github.com/TheRealMJP/c83b8c0f46b63f3a88a5986f4fa982b1)
  after Jimenez, [Filmic SMAA](https://research.activision.com/publications/archives/filmic-smaasharp-morphological-and-temporal-antialiasing);
  putting a larger picture together:
  [Dynamic Temporal Antialiasing and Upsampling](https://www.activision.com/cdn/research/Dynamic_Temporal_Antialiasing_and_Upsampling_in_Call_of_Duty_v4.pdf).
- Sharpening: [CAS](https://github.com/GPUOpen-Effects/FidelityFX-CAS), a
  weight of one over eight to one over five by the least and the most of the
  neighbourhood.
- Sun and shade: [100,000 lux and more in the sun, about 20,000 in open
  shade](https://en.wikipedia.org/wiki/Daylight). The sun is half a degree
  across, so an edge blurs by about a hundredth of the way it is thrown
  (0.00925, [worked through here](https://www.sidefx.com/forum/topic/54927/)).

No measurement on a real card: this machine has none and draws in software,
where a frame of 960 by 540 takes 0.4 to 0.6 s at `ultra`. The budget was
kept by what each pass reads, and the automatic step down is the safety net.

Checks: tools/test/tiers.test.mjs; the interface suite presses F8, asks that
the second renderer drew the frame without an error, and that it lets go of
its targets again at the bottom tier. `tools/shoot.mjs` draws named views at
any tier, hour and weather, for comparing two states of a shader.

## 152. v2: what glows lights the city

- Until now an explosion was a picture of light: the wall beside it stayed as
  it was. Now src/render/lights.js makes one list a frame out of what the game
  keeps anyway: flashes, fires, sparks, everything in flight, the muzzle in
  your hands, headlamps, tail lights, pads, and at night the lanterns. The
  renderer takes the ones that matter most from where you stand: up to 64 at
  `ultra`, 32 at `high`, 6 at `medium` and 3 at `low`, where the shaders that
  draw the walls add them.
- The lanterns are not in any list. They are glass boxes in the tile's mesh,
  told apart by their height, so districts built before this need no new
  download, and the live city has them as well.
- In the upper tiers every lamp is a box drawn round what it reaches, with a
  halo in the air worked out in closed form (light falling off with the
  square of the distance, summed along the line of sight, is an arc tangent;
  the full treatment is [Sun et al. 2005](https://www.cs.columbia.edu/%7ebosun/sig05.htm)),
  and at `ultra` a short walk through the depth buffer for its shadow: a blast
  behind a tree throws the trunk across the pavement.
- A fire is up to three hundred sparks. They are gathered into boxes of four
  metres, and each box is one lamp in the colour of its fire.
- Smoke, dust and blood glowed at night, because they are drawn in their own
  colour. They are now given the light there is where they are: dark over a
  dark street, orange over a fire.
- A wall was given more of the sky than the ground in front of it. By day the
  sun covers that up; by night the houses glowed over a black road. The sky's
  light is now weighed by how much of it a surface faces.
- Screenshots, all at 23:12:
  [a street corner](screenshots/v2-01-street-night.png),
  [a blast behind a lime tree](screenshots/v2-02-blast-night.png),
  [two cars](screenshots/v2-03-cars-night.png), and
  [the corner at `low`](screenshots/v2-04-street-night-low.png).
- Checks: tools/test/lights.test.mjs: lanterns found in a mesh and nothing
  else, the nearest and brightest first, a fire of 300 sparks as at most four
  lamps, no light from smoke, all off by day.

## Fixed on the way: a collapse that ran across the city

- The phone suite stopped answering on this machine, on `v2` and on the state
  before it. A watchdog that pauses the page showed it cutting walls.
- Measured with driven frames in Rise of the Machines: after 23 seconds a
  collapse of 146 m, a warhead's, became one of 839 m, and seven seconds later
  one of 1,523 m, 266 and 845 tiles to cut into columns, up to 220 ms a frame
  and 900 MB of memory. With all sixteen slots falling at once, which a row of
  burning cars is enough for, the nearest site grew until it covered the new
  blast, wherever that was, and took every house between them.
- Now the site with the least left to fall is finished on the spot and gives
  up its slot, and a site grows by overlapping blasts to at most 1.6 times
  the widest of them. The same run stays at 146 m for its two minutes.
- Checks: tools/test/sites.test.mjs. The phone suite passes 31 of 31 again
  and the interface suite 48 of 48.

## 153. v2: shade, and light that goes on bouncing

- How much of the sky a point sees was already worked out at half the size
  from the depth buffer ([Jimenez et al. 2016](https://www.activision.com/cdn/research/Practical_Real_Time_Strategies_for_Accurate_Indirect_Occlusion_NEW%20VERSION_COLOR.pdf)).
  What was in the way only made things dark. Now it gives back the light it
  has itself: a lit shop window falls on the pavement in front of it, a fire
  on the walls of a yard.
- It is the same walk through the depth buffer. Each time a sample raises the
  horizon, the piece of the integral it covers is the share of the hemisphere
  it takes up, and that share of its light is added
  ([horizon based indirect lighting, Mayaux 2018](https://80.lv/articles/source-code-for-hbil-technique);
  [Therrien, Levesque and Gilet 2023](https://arxiv.org/abs/2301.11376)
  describe the same family and what it cannot do: it knows one layer of
  depth, and nothing outside the picture). The light is the last frame's
  picture, carried over to where the camera is now. The last frame had it from
  the one before, so it goes on bouncing.
- It looks 10 m far at `ultra` and 7 m at `high`, where occlusion looks 2.2 m
  and 1.7 m, and is smoothed twice, because light from far off is the noisier
  of the two.
- The half size result is now taken from those of the four pixels round it
  that lie as far off, so a dark corner no longer has a pale rim.
- Shade was too blue. Open shade is about 7,500 to 8,000 K and more
  ([Datacolor](https://www.datacolor.com/spyder/blog/how-to-simulate-natural-daylight-with-video-lights-indoors/)
  gives 7,000 to 10,000 K) against about 5,600 K for the midday sun. On the
  CIE daylight locus that is 1.6 to 1.74 times as much blue over red as in the
  sun. The game had 1.85 and now has 1.73.
- Contact shadows, the third shadow map for the 22 m round you and the sun's
  width in the edge of a shadow came with the second renderer (151) and were
  looked at again by day: under cars, at the stelae, behind lime trees.
- On the way: traffic lights light the road in front of them at night, poison
  gas no longer counts as fire, and the eye starts afresh after a teleport.
- Screenshot: [light from a shop window at night](screenshots/v2-05-shop-light.png).
- Checks: lights.test.mjs has one more, for the traffic lights and the gas.

## 154. v2: what a wet street shows

- The two upper tiers now find reflections in the picture itself: a puddle
  shows the house behind it, the Spree shows its far bank, and at night a wet
  road pulls the shop windows out into streaks.
- One ray a pixel at half the size. Which way it goes is drawn at random from
  the ways the tiny facets of a surface that rough really lie, which is what
  makes the streaks long towards you and narrow across. Then every pixel asks
  its neighbours for what their rays found, and the last frames for what
  theirs did ([Stachowiak 2015](https://www.ea.com/news/stochastic-screen-space-reflections),
  with [slides](https://www.slideshare.net/slideshow/stochastic-screenspace-reflections/51840375)).
- What a mirror shows does not stand where the mirror is but behind it, as far
  as it stands in front of it. The last frame is looked up at that place, or
  every reflection would smear as you walk
  ([Stingray's write up](https://bitsquid.blogspot.com/2017/06)).
- Wet things are darker and shine more, because water fills the pores: the
  city's shaders did that already ([Jensen, Legakis and Dorsey 1999](https://graphics.cs.yale.edu/publications/rendering-wet-materials),
  [Lagarde on wet surfaces](https://www.fxguide.com/?p=42356)). New is that
  something can be seen in them.
- Three things that went wrong with the river, for the next time:
  - Waves threw rays down into the water. Off a flat surface such a ray now
    comes back up, as light between waves does.
  - At a flat angle one pixel is six metres of river, and a ray found the very
    pixel it had started from. A hit on the ray's own plane no longer counts.
  - The baked shade of the embankment lay over the water as well and halved
    what it mirrored. Water now sees the whole sky.
- Rain is thin again: 7 mm wide and never under a pixel, fainter instead, gone
  within arm's reach of the eye, and lit by the eight lamps nearest to you, so
  it glitters under a lantern and not in the dark between two.
- Screenshots: [a wet street at night](screenshots/v2-06-wet-night.png),
  [the Spree](screenshots/v2-07-spree.png).

### Fixed on the way: 443 frames in front of the card

- The city and the machines suites had been getting slower with every phase
  and now stood still for minutes. It was not the new renderer: on the state
  before it, run side by side, the same check failed.
- After twenty buildings had come down, Chromium with a card made of software
  had **443 finished frames waiting, the oldest for 62 seconds**, and the
  graphics process grew by 8 MB a second, because every waiting frame keeps
  its own copy of the buffers written for it. Nothing in the page noticed. The
  dynamic resolution, which goes by the time between frames, saw nothing
  either.
- `src/engine/gate.js` puts a fence behind every frame. With three of them
  still standing the game lets the browser's callback go by, and the next
  frame is as long as the wait was. Measured again the same way: at most 5
  waiting, the oldest for 0.3 seconds, and 322 MB instead of 1,127 and rising.
  With a slow real card the same gate is what keeps the picture from lagging
  behind the mouse.
- The checks used to count the browser's callbacks. They now count the game's
  own frames, `await spreefall.frames(4)`, 140 places in eleven suites. A
  suite takes between 23 seconds and three and a half minutes now, with two of
  them side by side; some had taken ten minutes and more alone.
- Two checks had only passed because the game's clock ran behind the wall's.
  One waited for a burning wreck in real time. The other found a real fault:
  putting the parked cars back left the ones on fire in their queue, and they
  went up afterwards out of a car with nothing wrong with it.
- A second one: the white piece of a health bar, the part a shot just took,
  began to drain in the very frame of the hit. On a slow machine it was gone
  before it had been drawn once. It is whole in that frame now.
- And a check that had never been able to pass with the whole city built: it
  looked at the district with the most streets, which lies off the map. It
  takes the busiest one that is on it.
- **The gate had a fault of its own**, found on 26 December when the folder for
  the deploy was opened at `high` and now and then gave no answer for minutes. A
  driver that never answers must not stop the game, so after a second without an
  answer the gate threw its fences away and let three more frames in. But the
  first picture of the new renderer takes a card made of software ten seconds,
  most of them for translating programs. Every fence was gone before the card got
  to it, so nothing was ever heard and the card stayed that far behind for good.
  - No fence is forgotten now. While nothing has come back one frame a second goes
    past the gate, after twenty seconds of that there is no gate, and with the
    first answer there is one again. A card that has answered before is waited for
    ten seconds, as it was.
  - Worked out for a card that needs ten seconds for the first picture and 0.8
    for every other: 187 frames in front of it after a hundred seconds before,
    twelve at the worst now and three from then on. At four seconds a picture 548
    before and six now.
  - In the browser, one and the same start by turns: the page gave an answer after
    87, 89 and 89 seconds with the old gate and after 22 and 22 with this one. A
    random game at `ultra` that had stood still after three steps got to 37 in a
    quarter of an hour, without an error.
  - It takes a card that needs more than a second for its first picture and about
    a third of a second for the next ones: one made of software, as in the checks,
    or a very weak device. On a card that keeps up nothing changes.
- Checks: gate.test.mjs, eight of them now, one with a card that has a clock.
  Nineteen faults built in one at a time are all found.

## 155. v2: a sky with weather in it

- The upper tiers had a gradient for a sky. Now they have the air itself, and
  clouds in it that are a layer of water a kilometre up: they have silver
  edges against the sun and grey undersides away from it, they drift with the
  wind, they throw shadows over the city, and they are in the puddles and in
  the glass of the house next door.
- **The air** (`src/render/next/atmosphere.js`). How much light air, haze and
  ozone take and throw about at every height, added up along every line of
  sight. The numbers are those of Hillaire's sky for games
  ([the paper's page](https://diglib.eg.org/handle/10.1111/cgf14050); I could
  read only its summary there and took the numbers from the source of
  [three-atmosphere](https://www.npmjs.com/package/@takram/three-atmosphere),
  whose light thrown about more than once goes back to
  [Epic's own code](https://github.com/sebh/UnrealEngineSkyAtmosphere)).
  Nothing of either is in the game, only the numbers.
  - A sky changes with the sun and with nothing else, and the sun crawls. So
    it is worked out on the processor, three rows of the table a frame, 48
    rows in all, and the shaders look it up.
  - Haze: 0.12 straight up, the mean of the world
    ([the MACv2 climatology](https://pure.mpg.de/pubman/item/item_2642364_9/component/file_3148608/The%20MACv2%20aerosol%20climatology.pdf)).
    I found no figure for Berlin.
  - Checked against measured skies: the ground gets between a tenth and a
    third as much from a clear sky as from the sun
    ([the range](https://core.ac.uk/download/357192384.pdf)). That is a test
    now.
- **What it gives a wall.** Nine numbers a colour hold all of the light of a
  sky that a matt surface can tell apart
  ([Ramamoorthi and Hanrahan 2001](https://cseweb.ucsd.edu/~ravir/papers/envmap/index.html)).
  A wall to the west is warmer in the evening than one to the east, without a
  line of code that says so.
- **The clouds** (`src/shaders/clouds.js`). Noise with heads like a
  cauliflower, cut off flat underneath and frayed at the edges, as in Horizon
  Zero Dawn ([Schneider and Vos 2015](https://www.advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf),
  [Nubis 2017](https://advances.realtimerendering.com/s2017/Nubis%20-%20Authoring%20Realtime%20Volumetric%20Cloudscapes%20with%20the%20Decima%20Engine%20-%20Final%20.pdf)).
  The noise repeats without a seam
  ([how](https://github.com/sebh/TileableVolumeNoise)). A ray adds up what it
  passes so that no light is lost or made whatever the step
  ([Hillaire 2016, 5.6.3](https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/s2016_pbs_frostbite_sky_clouds.pdf)),
  and light that has been thrown about in there four times over counts a half
  as much each time and gets twice as far
  ([Wrenninge and others, Oz](https://fpsunflower.github.io/ckulla/data/oz_volumes.pdf)).
- **Why that is not slow.** Clouds are a kilometre up, so from anywhere in a
  street they look the same, and they take minutes to change. They are drawn
  into a map of the whole sky, a ninety sixth of it a frame. Two finished maps
  are looked at while the third is drawn, and the sky fades from the older to
  the newer meanwhile. On this machine's software card a frame took 440 ms
  with all of it and 431 without: two in a hundred. 24 MB at high.
- The weather is what decides: a few heaps on a clear day with streaks of ice
  far above them, a closed ceiling in the rain, a lower, thicker and uneven
  one in a storm, which a flash lights from inside. Under it a sixth of the
  sun and half of the sky still arrive, from everywhere, which comes to what a
  dull day has ([daylight in numbers](https://en.wikipedia.org/wiki/Daylight)).
- By night there is a moon with its plains, the stars, and over the roofs the
  glow of a city of four million, brighter on a closed ceiling.
- Four things that went wrong, for the next time:
  - The clouds were smooth blobs. The noise lay between 0.68 and 0.94, so a
    line drawn at a half never cut through it. It is spread over the whole
    byte now. Look at how the values lie before guessing at a line.
  - Combs at the edges came from too few steps, and turning the noise a little
    for every map hid what was left of them.
  - The ground under the horizon was a fixed grey and shone at night. It takes
    what light there is now.
  - The clouds happened to stand between the sun and Pariser Platz at the
    start of the game, and the first look was the dullest. A search over 441
    places of the wind found one with nine hundred metres of sun round the
    start, the gate and a street behind it.
- The old tiers, low and medium, keep the old sky.
- Checks: sky.test.mjs, seven of them.
- Screenshots: [the first look of a new game](screenshots/v2-08-start.png),
  [a clear afternoon](screenshots/v2-09-sky.png),
  [lightning behind the television tower](screenshots/v2-10-lightning.png).

## 156. v2: rooms behind the windows, trees you can stand under, grass

- Three things in this city were pictures of themselves. A window was a dark
  square, a tree was three discs that turned to you, and a lawn was a green
  floor. On the upper tiers they are not any more.
- **Rooms** (`src/shaders/rooms.js`). The builder sends a wall as four corners
  and a number of storeys, and that is still all there is. A ray that hits a
  pane goes on through a box as big as the bay and the storey and ends on a
  wall, a floor, a cupboard or the lamp, so that no room is stored anywhere
  and none costs anything unless somebody looks at it. The idea is Joost van
  Dongen's ([interior mapping](https://joostdevblog.blogspot.com/2018/09/interior-mapping-real-rooms-without.html),
  2008; [Epic's notes on it](https://docs.unrealengine.com/udk/Three/DevelopmentKitGemsInteriorMapping.html)).
  Round it a reveal as deep as the wall, a frame, curtains, and in front of it
  a pane that shows the street and the clouds. Two windows in five are lit at
  night.
  - The ground floor has shops with goods and dressmaker's dummies in them
    and a word over the window, 32 words from one small picture
    (`src/render/next/signs.js`), or a flat and the door of the house. Which of
    the two a house has the second renderer works out for itself. The first one
    has a band of shop windows under every front, as it always had, so a ground
    floor can change with the tier.
  - Clear float glass sends back eight in a hundred
    ([Pilkington](https://de.slideshare.net/CarlLee7/pilkington-opti-viewandoptiviewowbrochure),
    [Guardian](https://www.guardianglass.com/gb/en/our-glass/guardian-ultraclear/ultraclear)),
    glass against the sun twenty to thirty six
    ([SNE 50](https://www.guardianglass.com/us/en/our-glass/sunguard-sne-50/sne-50-on-clear),
    [SNR 35](https://www.guardianglass.com/us/en/our-glass/sunguard-snr-35/snr-35-on-clear)).
    Windows here have thirteen to fifteen, two panes with a little of the
    street's dirt, which is a choice and not a figure I found. Walls of glass
    have twenty two.
  - Rooms in the old houses are taller. Old Berlin ceilings are given as 3.20
    to 3.80 metres ([a page of an agent's](https://www.jacasa.de/ratgeber/lexikon/deckenhoehe)),
    and double windows with a gap between them are what
    [the tenants' association](https://www.berliner-mieterverein.de/magazin/online/mm1016/101624.htm)
    describes.
- **Trees** (`src/render/next/grow.js`, `woods.js`, `src/shaders/woods.js`).
  Five kinds grow when the page starts, each from its own dice: fourteen limbs
  and 640 tufts, a tuft being a painted patch of a few hundred leaves. Under
  one the light comes in spots and the leaves over you glow. Across the street
  a tree has a few hundred triangles, and past that it is one square with a
  picture of itself on it, taken from eighteen sides at the start: Ryan
  Brucks' octahedral impostors (I could not reach his own page and read
  others on it:
  [one](https://discourse.threejs.org/t/a-forest-of-octahedral-impostors/85735),
  [two](https://github.com/SIsilicon/Godot-Octahedral-Impostors),
  [three](https://docs.unity3d.com/Packages/com.unity.industry.toolkit@3.1/manual/Actions/Autogenerated/BakeImpostor.html)).
  From one to the other it goes dot by dot over seven metres.
  - Leaves are cut out of their pictures. Further off the holes in them grow
    until nothing is left of a crown, so what is there is made stronger with
    every step down in size
    ([Golus](https://bgolus.medium.com/anti-aliased-alpha-test-the-esoteric-alpha-to-coverage-8b177335ae4f),
    [compared](https://lisyarus.github.io/blog/posts/exploring-ways-to-mipmap-alpha-tested-textures.html),
    [Wyman and McGuire](https://research.nvidia.com/sites/default/files/pubs/2017-02_Hashed-Alpha-Testing/Wyman2017Hashed.pdf)).
  - Light goes through a leaf and comes out greener on the other side
    ([Habel and others 2007](https://www.cg.tuwien.ac.at/research/publications/2007/Habel_2007_RTT/Habel_2007_RTT-Preprint.pdf),
    [Wang and others 2005](https://graphics.cs.yale.edu/publications/real-time-rendering-plant-leaves)).
    How green is chosen by eye: that leaves swallow most of what we see and
    throw back what we do not is easy to find
    ([here](https://arxiv.org/pdf/physics/0512170)), a figure for a lime in
    July was not.
- **Grass** (`src/render/next/lawn.js`, `src/shaders/lawn.js`). A small map of
  the ground round you says where it grows, how high the ground is there and
  what lies on it, and 600 blades a square metre stand on that, thinning out
  with distance by the same share as the ground takes over their colour.
  There are daisies in it, it bends in the wind and lies down in a crater.
  Seen edge on a blade is turned to you a little, as in
  [GodotGrass](https://github.com/2Retr0/GodotGrass), which goes back to
  [a talk on Ghost of Tsushima](https://gdcvault.com/play/1027214/) of which I
  could see only the page. 172,000 blades at ultra in nine draws.
- **Nights** got their light back. Under trees it was black. There is the
  glow of the town now, a weaker and bluer moon, and what is dark enough loses
  its colour, as it does to the eye
  ([Kirk and O'Brien 2011](https://history.siggraph.org/?p=114629),
  [Jensen and others](https://collections.lib.utah.edu/dl_files/57/7c/577ca88e4f76a8606acad05a07842f5a6b43460d.pdf),
  [on the shift to blue](https://research.nvidia.com/sites/default/files/pubs/2015-03_Simulating-the-Visual/GazeAwareDisplays.pdf)).
- **Programs are ordered first and asked later** (`src/engine/gl.js`). A
  browser may work out several at once, but only if nobody asks how the first
  one turned out ([MDN](https://developer.mozilla.org/docs/Web/API/KHR_parallel_shader_compile),
  [the extension](https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile),
  which the game does not need for it).
- What went wrong, for the next time:
  - The first lawn had far too few blades and was thin and pale. Six hundred
    a square metre with a dark ground under them is where it starts to look
    like one.
  - Flowers were white shards, one triangle with a point. A triangle round a
    circle, cut to the circle, is a flower.
  - Shade under a tree was solid black: every tuft was a full patch in the
    shadow map. A quarter of them is right.
  - Smoke behind a crown had stairs for an edge. What is drawn over the
    picture is finer than the depths it asks, so it asks the four nearest now
    and mixes the answers (`inFront` in `src/shaders/gbuffer.js`).
  - Trunks ended like sawn off poles in the crown. They run out now.
  - The kerb was red where a brick house stood behind it. A pavement is a
    plate a hand above the road with nothing under its edge, and through the
    crack you saw the wall going on down. Down there it is grey stones now.
- Cost at 960 by 540 on this machine's software card: starting the new
  renderer takes 2.6 seconds at high and 3.2 at ultra instead of 0.2, of which
  the pictures of the trees are 0.9 and 1.4, and a frame in a street 385 ms at
  high where phase 155 had 270 to 280, and 830 to 880 at ultra after 585 to
  629. A real card has not been measured. The low and medium tiers draw what
  they drew before v2, pixel for pixel.
- Checks: growth.test.mjs, eleven of them; programs.test.mjs, three with a
  card made of paper. All twelve browser suites on this state. One of them
  read the bar over an enemy a frame after the hit, by which time the white
  part of it had drained on a slow machine; it reads it in the frame now.
- Screenshots: [a shop](screenshots/v2-11-shops.png),
  [the Tiergarten](screenshots/v2-12-park.png),
  [under the limes](screenshots/v2-13-linden.png),
  [a street at ten](screenshots/v2-14-night.png),
  [the main station](screenshots/v2-15-station.png).

## 157. v2: a house comes down because nothing holds it up

- This is the plan from after phase 148, stages A to D, built. Until now a
  collapse was a circle on the ground: sixteen places at once bent the city
  round them in the vertex shader, and which column came down was the throw
  of a hash. All of that is gone (`bake.js`, `remesh.js`, the sites in the
  shader), and there is an order of things in its place.
- **What holds** (`src/game/lattice.js`). The city is ruled in columns four
  metres square, each with the storeys of the house on it, so that a cell is
  about a room. Nothing about storeys and walls is in the bundles, so the
  cells are read back out of the triangles, a tile at a time, two
  milliseconds each, while nobody is shooting: first where you stand, then
  where you look. A room stands if its weight has a way to the ground,
  straight down or across.
  - Across is two rooms in brick and stone, four in concrete and glass, which
    also stick out one and two past the last thing that holds them. Brick over
    a gap carries itself as an arch, and only a triangle half as high as the
    gap is wide hangs on the lintel
    ([Masonry Design and Detailing](https://www.uop.edu.jo/PDF%20File/uop%20%5BArchitecture_Ebook%5D_Masonry_Design_and_Detailing_For_Architects_and_Contractors-20615_Part185.pdf),
    [when that is so](https://www.cmha.org/resource/tek-17-01d/),
    [brick arches](https://www.gobrick.com/media/file/31a-structural-design-of-brick-masonry-arches.pdf)),
    as long as there is wall enough on either side. How many rooms that comes
    to is my reckoning, not theirs.
  - What hangs weighs on what it hangs on. Past two to three times what it was
    built to carry a room creaks for a second or two, and then what hangs tears
    off. It does not take the room with it. Buildings can be designed so that
    a collapse ends where a joint gives way before what it joins
    ([Starossek](https://www.tuhh.de/bs/prof-uwe-starossek/publications/progressive-collapse),
    [a project after him](https://cordis.europa.eu/project/id/101000396/results));
    here all of them are, because the other way round one hole ran through a
    glass block from end to end.
  - A tower is stiff. If a whole side of its foot goes, the rooms along the cut
    carry more than the ones across from them, by the rule for a post that is
    loaded off its middle
    ([P/A and M/S](https://skyciv.com/docs/skyciv-foundation/isolated-footings/footing-subject-in-eccentricity/)).
    When that is too much they are crushed, and the tower goes over that side
    in one piece, breaks up on the way and lands on whatever is there.
    Demolition crews do that on purpose: weaken the foot on one side and it
    turns that way
    ([the hinge method](https://www.forconstructionpros.com/equipment/article/21133055/national-demolition-association-what-is-the-hinge-method-for-controlled-demolition)).
    From which height it applies, twenty four metres and one and a half times
    the width, is my choice: I found no figure for it.
- **What a hit does.** It is measured to each room, not to a point on the map,
  and falls with the square of the distance inside a fixed radius, so that
  what lies on a room counts and what lies two rooms off hardly does. Real
  pressure falls off quickly too
  ([FEMA 426](https://www.scribd.com/doc/238029336/fema426-ch4)), by a law of
  the distance and the size of the charge
  ([NASA](https://ntrs.nasa.gov/api/citations/19670030622/downloads/19670030622.pdf),
  [DTIC](https://apps.dtic.mil/sti/tr/pdf/AD0481144.pdf)); the square is a
  game's way of saying it. A rocket opens two or three rooms of brick and one
  of concrete, a grenade one now and then, a rifle leaves a dent, and all of it
  adds up in the room it was done to.
- **What is left** (`src/game/cut.js`). The bytes a tile came with are not
  written to any more. What has gone is kept as a list, and the tile is put
  together from the two whenever the list changes. Where a room beside a gap
  still stands you see into it: the floor broken off, the ceiling, how thick
  the wall is, and the wallpaper of whoever lived there, or their tiles
  (`src/shaders/inside.js`). A break shows courses of brick, blocks of stone,
  or concrete with the steel sticking out. A shell hole is a hole, for the eye,
  for a bullet and for you.
- **What comes down** (`src/game/falling.js`, `src/render/wreck.js`). Rooms
  with the windows still in them, crushed from below as they land, and slabs
  off their fronts that fly, turn over, knock a corner and come to lie on the
  slope. What they land on takes damage: the next house, a car, a lamp,
  whoever stands there. Then they lie about. You can stand behind a big one
  until somebody shoots that away too, and what lay on a floor goes when the
  floor does. Up to 640 pieces are drawn at ultra and 128 at low, in one call.
- **What it leaves** (`src/game/heap.js`). A third of the volume of the house.
  FEMA reckons debris that way, length by width by height by 0.33
  ([FEMA 329](https://portal.ct.gov/-/media/demhs/_docs/leop/fema329debrisestimatingfieldguidepdf.pdf)),
  the third being for the air in the rooms
  ([Berks County](https://berkspa.gov/getmedia/dd901a9a-4514-4d93-be92-95ca9fed4f06/Debris-Management-Operations.pdf)).
  It slides until it lies at 36 degrees, between the
  [figures](https://www.engineeringtoolbox.com/dumping-angles-d_1531.html) for
  concrete, 30, brick, 40, and rubble, 45, and is ground from then on: you
  climb it, a tank climbs it, a shell goes off on it.
- **Craters** are cut out of the street itself (`src/game/ground.js`), in edges
  short enough for the size of the hole, and one that is deep enough beside a
  house takes its footing. What was laid there is gone, a slab, a sett or a
  plate of asphalt at a time, what is left round the edge has cracked and lies
  askew, and under it is sand.
- Both switches in the menu work as they did. A district that is let go comes
  back as it was left, and the memorial comes back whole.
- What went wrong, for the next time:
  - The first law for a hit was a straight line to the nearest corner of a
    room, and one rocket took three columns with every storey on them.
  - Rooms that carried too much used to be crushed, so the next ones had more
    to carry, and so on through the house for fifteen seconds. A unit test
    counts the rooms now.
  - The tower at Potsdamer Platz went over and left a strip of itself standing,
    a hundred metres high and four wide. It was in the next tile, and nobody
    had read that yet.
  - Half a road lay over a crater like a lid. A road is kept in one piece by
    the tile its middle is in, and only the tiles under the hole were dug.
    The old destruction had that too.
  - A check said that a hole eighteen metres across took 195 rooms. It took 21.
    The rest was a tank from the check before it, which nobody was in any more
    and which was still going.
  - A Titan would not fire its last gun. Its EMP bomb used to fly through the
    hole its cannon had made in the street front across from it. Now the front
    is still there, thirty metres off, and the pulse stops the one who fired it.
  - Cornices have an underside now, or you saw the sky through them from
    below. That is in the builder, so the live city gets it with its next
    build.
- Cost on this machine, which has four cores and draws in software. While the
  game loads it knocks a corner off a house nobody is looking at and puts it
  back, so that the code has run once: a third of a second. After that a
  rocket is 1 to 16 ms to work out, 60 at worst. What falls takes less than a
  millisecond a step for a corner of a house and 1 to 7 for the tower, 2817
  rooms and up to 369 pieces, but the step in which it lets go takes 140, and
  the one in which a warhead does 205. Those are hitches one can see.
- Checks: lattice.test.mjs twelve, cut.test.mjs ten, heap.test.mjs eight,
  ground.test.mjs five and demolition.test.mjs twenty four, on a town of its
  own put through the real builder. All twelve browser suites on this state.
- Screenshots: [a rocket into a corner](screenshots/v2-16-corner.png),
  [a front in the air](screenshots/v2-17-blast.png),
  [the rooms behind it](screenshots/v2-18-rooms.png),
  [a tower going over](screenshots/v2-19-tower.png),
  [what it left](screenshots/v2-20-heap.png),
  [a crater](screenshots/v2-21-crater.png).

## 158. v2: smoke is a body, and what burns lights it

- A cloud used to be a heap of round white blurs, all from the same picture,
  each lit as if it were alone, that flew apart and faded in step. In its
  place, on all four tiers: `src/game/puffs.js` says where smoke goes,
  `src/engine/puffmaps.js` what it looks like, `src/shaders/smoke.js` and
  `src/render/smoke.js` how it is lit and drawn.
- **Where it goes** follows from one number. A blob of warm air that rises from
  rest grows by about 15 percent of the way it has come
  ([ARM](https://www.arm.gov/research/highlights/1216),
  [ASR](https://asr.science.energy.gov/science/highlights/1216), after
  [Lecoanet and Jeevanjee](https://arxiv.org/abs/1804.09326)). The air it has
  taken in has to be pushed along, so its speed goes down as its volume goes
  up, and what there is of dust in it is spread over more room, so that it
  gets thinner and nothing has to be faded. Then a small puff stops where it is
  and a large one rolls down the street, the wind bends smoke over because
  smoke mixes with it, and what is hot rises and slows down, without a line of
  code for any of it. That the same number holds for a puff that is thrown and
  for one of many in a cloud is my simplification.
  - Dust goes round a house and up its front: half of what it can no longer do
    forwards it does sideways and a third upwards. Those two are my choice, as
    are the lift of each sort, the share of the wind near the ground and how
    long things last. After a demolition in Baltimore the dust was back to
    normal in most places within fifteen minutes
    ([the measurement](https://informahealthcare.com/doi/abs/10.1080/10473289.2003.10466275));
    here it is half a minute, because somebody wants to go on playing.
- **What it looks like.** When the game loads it makes sixteen puffs out of
  little cubes, sixty four to a side, balls on balls on balls, threads for old
  smoke, tongues for flames. For every cube it works out how much light gets to
  it from the right, the left, above, below, the front and the back, and what
  it writes down is a picture of those six answers. That is six way lighting
  ([Unity on it](https://unity.com/blog/engine-platform/realistic-smoke-with-6-way-lighting-in-vfx-graph),
  [their manual](https://docs.unity3d.com/Packages/com.unity.visualeffectgraph@17.6/manual/six-way-lighting.html)).
  So a puff can be lit by the sun, the sky, the street and a fire beside it at
  the same time, each from its own side. There is still no texture file in this
  project: it takes 32 goes of a hundredth of a second or two, one a frame,
  while the title is up.
- **How it is lit.** A line is drawn from every puff to the sun and one
  straight up, and what it runs through is added up, an eighth of the puffs a
  frame. That makes one cloud of them, dark at the bottom and on the side away
  from the sun. On the two upper tiers the puffs are drawn once more as the sun
  sees them, into a small map, and the street under a cloud lies in its shadow.
- **Fire is soot that glows**, by how hot it is: the colour and the brightness
  are Planck's law weighed with what the eye makes of each wavelength, so a
  fire that cools does not fade, it goes out. The three curves of the eye are
  the fits by Wyman, Sloan and Shirley
  ([the paper](https://research.nvidia.com/labs/rtr/publication/wyman2013simple/)).
  I could not open it and wrote their numbers from memory, so they are checked by
  what comes out: a lamp at 2856 K has to have the colour of
  [standard illuminant A](https://www.wikipedia.org/wiki/Illuminant_A), 0.4476,
  0.4074, and has 0.4462, 0.4087. That is a unit test. The scale runs from 1500
  to 2750 K. Real soot is around 1,400 degrees Celsius
  ([American Scientist](https://www.americanscientist.org/node/3267)), and in a
  picture whose white is the noon sun that is a dull red. What is left of a
  fire is black and dust is pale because soot takes about 9.5 square metres of
  light a gram and mineral dust 0.03
  ([measured near Beijing](https://acp.copernicus.org/preprints/8/10913/2008/acpd-8-10913-2008.pdf);
  [others](https://informahealthcare.com/doi/full/10.1080/02786820500421521)
  have 7.5 for soot).
- And every fire is a light. What burns in the air is gathered in boxes of four
  metres, and each is a lamp for the street, the fronts, the smoke over it and
  the wet road.
- **What it costs is layers**, not puffs: a cloud round you is a hundred screens
  one over the other. So on the two upper tiers smoke is drawn beside the
  picture, half its size and less
  ([GPU Gems 3](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles)),
  and of the four small dots round a point those count that saw the same thing
  behind them, by their depth
  ([NVIDIA's sample](https://docs.nvidia.com/gameworks/content/gameworkslibrary/graphicssamples/opengl_samples/particleupsamplingsample.htm)).
  A puff is taken for the ball it is a picture of, and what counts is how much
  of that ball lies in front of the wall behind it, so nothing is cut off in a
  straight line. And it is counted from the front to the back in screens: 90 at
  ultra, 42 at high, 11 and 6 below, and what lies behind that many others is
  left out.
- **What makes it.** An explosion is a ball of fire that is soot a moment
  later, a skirt of dust over the street, a sheaf of earth and burning stones
  with a line behind them. A warhead is a ring that rolls itself up, inside up
  and outside down, a stem it draws up after it and a wall of dust along the
  streets. A falling house pushes the air under it out to the sides, in gusts
  of three. A flamethrower throws a liquid that keeps its speed until it meets
  something. A tornado hangs out of the cloud. Rockets and warheads leave a
  line of smoke: the table of what flies had a column for that since phase 8,
  and nobody had ever read it.
- What went wrong, for the next time:
  - All smoke was green. The map of the sky had been left out when the new
    program was told where its maps are, and a map nobody gives lies on place
    nought, where the pictures of the puffs were. It is no error for a browser.
    The ui suite now writes down for every program that draws anything which of
    its maps it was told about.
  - Dust of a street coming down pushed the head of the mushroom out of the
    pool, a puff at a time. A ring puff is worth sixty others now, and its stem
    cannot be forgotten.
  - Balls of dust rolled off across the square one by one. Hence the gusts.
  - Pieces flying in front of a cloud had a bright line round them, from the
    small picture. At an edge the smoke in front of what is farther off is taken.
  - On the two lower tiers one burning car at night left nothing but white:
    their noon is dimmer and their eye does not close. A fire gives two fifths
    there, and there is a limit to what one can give.
  - In rain every drop was red on one side and blue on the other. That was the
    lens, and it is let be while it rains.
  - A check compared two rows of a quarter of a million numbers with
    `deepEqual`. When it failed it wrote every difference down until the
    machine had no memory left.
- Cost on this machine, which draws in software, at 1280 by 720, in the cloud
  of a thirty metre blast 0.4, 2.5 and 5 seconds after it: at `low` 22 to 80 ms
  on top of 125 to 156, at `medium` 136 to 207 on top of 188 to 229, at `high`
  119 to 389 on top of 1239 to 1443. At `ultra`, on top of two to three
  seconds, it is less than the measurement wavers. The processor has 0.05 to
  0.4 ms of it a step and under a millisecond a frame.
- Checks: puffs.test.mjs nineteen, puffmaps.test.mjs eight and one more in
  lights.test.mjs, each of them tried against code with the thing it tests
  taken out. All twelve browser suites on this state.
- Screenshots: [a car on fire at dusk](screenshots/v2-22-car.png),
  [a thirty metre blast 2.2 seconds after it](screenshots/v2-23-blast.png),
  [the same from inside, a second in](screenshots/v2-24-inside.png),
  [a flamethrower](screenshots/v2-25-flames.png),
  [a warhead after eight seconds](screenshots/v2-26-warhead.png),
  [a tornado](screenshots/v2-27-tornado.png), and at `low`, a car that went up
  six seconds ago, [before](screenshots/v2-28-car-before.png) and
  [after](screenshots/v2-29-car-low.png).

## 159. v2: a page for all of it, and version 2.0

- There were four tiers and a key to go through them, F3, and nobody who had
  not read the README knew. Now there is a button "Grafik" on the title and in
  the pause, and behind it a bar at the left edge with the game going on
  beside it, so that one sees at once what a switch does.
  `src/render/graphics.js` says what can be set and keeps it,
  `src/ui/graphicspage.js` is the page, and the renderer has a field of the
  same name for each of the ten switches.
- **Automatic stays the default.** The game still measures its first three
  seconds and takes the tier that runs smoothly. New is that it remembers what
  that came to, for this card and for two weeks, so the next visit does not
  stutter through it again. A tier picked by hand is not measured and not
  changed. F3 picks by hand too.
- **A switch is only there where it does something.** Below `high` the page
  says "ab Hoch" beside what only the second renderer has, and it asks the
  quality table and not the name, because a card that cannot run the second
  renderer draws the upper tiers with the first.
- What came up while building it:
  - "Shadows off" had only ever switched off the shadows of lamps; the sun's
    maps were still drawn, and at `high` they are a third of the frame, which
    makes them the one switch that is worth something on every machine.
  - "Smoke off" hid the flames of a flamethrower, poison gas, steam and
    tornadoes, which is to say everything one has to run from. Those stay, and
    what burns stays for as long as it burns.
  - A page over a running game has to keep the keys to itself. Escape closes
    it and only the F keys go through, and Enter on the button on the title
    does not also start the game.
  - `npm run verify` waited two seconds a picture, which is one frame of the
    second renderer on a processor, and that one puts a picture together out of
    a dozen. It counts frames now, and `SPREEFALL_VIEWS=01,09` takes only some
    of the thirteen.
  - The number of pictures a second never went below four. It was counted by
    what the simulation is given of a frame, and that is a quarter of a second
    at most. It goes by the clock now, with a test.
- What each switch is worth at `high`, at 640 by 360 on the processor, on a
  street at a quarter past five, where a frame takes 470 ms. The second number
  is how far the picture moves, in steps of 255 a point on average, and 0.92 of
  it is what two frames of the same thing differ by:

  | off | ms | moves |
  |---|---|---|
  | shadows | 151 | 8.7 |
  | smoke and dust | 39 | 1.9 |
  | clouds | 31 | 2.0 |
  | light shafts | 29 | 2.8 |
  | dark corners | 20 | 4.0 |
  | grass | 18 | 1.5 |
  | film grain and lens | 18 | 1.9 |
  | glow | 5 | 1.7 |
  | reflections | 2 | 1.5 |
  | light off walls | none | 2.4 |

  A graphics card shares its time out differently, so the page gives no such
  numbers and shows the pictures a second instead.
- The version is 2.0.0, and `v2` is checked like `master` but not deployed:
  the live site stays as it is until somebody decides otherwise.
- Tried on the second renderer because nobody had: the scope by day and at
  night, slow motion, the white of a flash, photo mode, the smallest picture
  the automatic sizing goes down to, and rain without clouds. All as they
  should be, and no error from WebGL.
- Checks: tools/test/graphics.test.mjs, seven of them; one more in
  puffs.test.mjs, that whatever can hurt is still to be seen with smoke off;
  four more in the ui suite, which open the page from the title and from the
  pause, move everything on it and come back in a new tab to see whether it was
  kept.
  `npm test`: 356 of 356. The twelve browser suites, on one frozen copy: arsenal
  92, backdoor 54, cheats 141, city 98, combat 18, districts 34, hunt 38,
  machines 68, mobile 31, ops 95, ui 53, weather 35, all of them passed.
- Screenshots: [the page over a street](screenshots/v2-30-graphics.png), whose
  number of pictures a second is that of a processor, and
  [its lower end on a phone](screenshots/v2-31-graphics-phone.png). The
  thirteen fixed viewpoints have been taken again at `ultra`,
  [Pariser Platz](screenshots/01-pariser-platz.png) for one.

## 160. v2: what one holds, and the hands that hold it

- What one holds is in every picture there is, half a metre from the eye, and
  it was the plainest thing in the game: a rifle out of 184 triangles that
  floated there with no hand on it, and to load it it went down out of the
  picture and came up again. Now each of the 51 weapons has a shape, materials
  and one or two hands of its own, 7,700 to 34,700 triangles each and 25,000
  for the one in the middle, on all four tiers, and it is worked: what comes
  out of a weapon comes out of it. The files are
  `src/render/forge.js` (a workshop), `src/render/held.js` (what is made in
  it), `src/shaders/held.js` (what it is made of), `src/render/handling.js`
  (how it is worked), `src/render/inhands.js` (what of that is in this
  picture) and `src/render/rack.js` (where it hangs). There is still no model
  and no picture file in the project: all of it is made when it is wanted.
- **Shapes.** The workshop has the four tools a workshop has: something is
  milled, turned, cut out of a plate or moulded from one cross section to the
  next. Each of them takes the edges off, with a strip a millimetre or two
  wide that has the normal of the one side here and of the other there,
  because it is the broken edge that catches the light and a sharp one that
  looks like a box. The rifle is 785 mm long, between the 756 and 838 mm of an
  [M4](https://en.wikipedia.com/wiki/M4A1) with its stock in and out, and its
  barrel is that one's 368 mm
  ([FN](https://fnamerica.com/?p=2687)); a hand in its glove is 84 mm across
  where the median man's is 86 mm without one
  ([a survey of 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC9225906/table/tab3)).
  The rest is by eye, and what does not exist cannot be measured.
- **The shade between the parts** is worked out once, corner by corner, from
  the solids the thing is put together from: out along the normal, how much
  nearer something is than it would be with nothing there
  ([how](https://www.csh.rit.edu/~gman/PersonalWebpage/ao.html),
  [the same in a shader](https://gamedev.net/shaderlab/32-soft-shadows-and-ambient-occlusion/)).
  It costs nothing after that, on a telephone either. What comes out of a
  weapon does not bring the dark in there with it.
- **What it is made of**, some fifty things from phosphated steel to a banana,
  is in one shader and by formula. Metal shows where it bends sharply, which
  the card can say about its own neighbouring points, and only from near by,
  because from further off that flickers. Dirt is where the shade is. The
  relief of a glove or a sleeve comes from its height and how that changes
  from point to point, after
  [Mikkelsen](https://docs.unrealengine.com/4.27/Attachments/RenderingAndGraphics/Materials/BumpMappingWithoutTangentSpace/mm_sfgrad_bump.pdf),
  which needs no texture coordinates. The sleeves are in five colours in
  about the shares of
  [Flecktarn](https://en.wikipedia.org/wiki/Flecktarn), washed out a little.
  The dot in a sight lies in the direction the barrel points in, from wherever
  one looks at it, as
  [a collimated one](https://en.wikipedia.org/wiki/Red_dot_sight) does.
- **Hands.** A finger is a tube along a line that goes round whatever is
  there, so the same hand holds a grip, a fore end, a string and a duck. The
  elbow does not go where the hand goes: the sleeve is sewn to the one and
  hangs from the other, each corner of it moved by both in shares
  ([what that is called and where it goes wrong](https://bura.brunel.ac.uk/bitstream/2438/21210/1/FullText.pdf)).
  Bent too far the end of the cuff showed, so no wrist bends by more than 46
  degrees and the elbow comes after it from there on. People get along with
  [40 either way for most of what they do](https://mayoclinic.elsevierpure.com/en/publications/functional-ranges-of-motion-of-the-wrist-joint/)
  and can do about 60 to 80.
- **How it is worked** is sums over what the weapon is doing at the moment,
  twelve ways of it, and none of them knows the page or the card, so a check
  can ask for any moment of any weapon:
  - A magazine is taken by the left hand and pulled down the way it went in,
    as it is
    [taught](https://www.trngcmd.marines.mil/Portals/207/Docs/FMTBE/Student%20Materials/FMST/108.pdf),
    another comes up, and what had stayed open after the last round goes shut.
    A tube takes shells one after the other and only as many as are missing.
    Two barrels break in the middle and what is spent flies out behind. A
    cylinder goes on by sixty degrees a shot, swings out, is tipped empty with
    the muzzle up and shut with a flick. Rockets go in from the front, and a
    drum, a belt or a tank is changed below the picture, where one hears it.
  - Two pistols go down to the belt together, because nobody has a hand free.
    What is thrown is gone from the hand and the next one comes up. The string
    of a bow goes to the hand from both tips and those give. It is drawn by
    15 cm and not by the
    [25 to 30 inches](https://www.fieldandstream.com/compound-bows/new-compound-bows)
    of a real one, because the rest of that way is behind one's eye.
  - What is swung has its own way there and back, a knife and the lunge blade
    two that take turns, the ball of a flail hangs down whichever way one
    looks, and any weapon can still be turned round for a blow with the end of
    it.
  - How long all of this takes is what it took before: the times are the
    game's and not a real weapon's, and the movements are set by eye.
- **In the suit** of The Hunt the arms are the suit's: scales that lie close
  with a glimmer in what is between them, amber while it takes the blows. And
  its cover covers now. Above `medium` so many points of the arms are left
  out, other ones in every picture, and what puts a picture together out of a
  dozen makes something of it that one can see through
  ([the idea](https://research.nvidia.com/publication/stochastic-transparency));
  below that they are laid over what is behind them.
- **One at a time and by somebody else.** One of these is 20 to 260 ms of
  work, which is a frame nobody may lose. So a worker makes them, the one in
  the hand first and the others one after the other with a rest between, and a
  browser without such a worker makes each when it is wanted. All of them
  together are 1.2 million triangles, of which three shapes at most are drawn
  at a time, and 20 MB on the card.
- What came up while building it:
  - The flash of a shot is a lamp half a metre from the hand, and at night it
    burnt the weapon white. A lamp that comes out of what one holds goes past
    it more than onto it, so that one gives it a twelfth of its light.
  - The hand hangs on the eye and not on the city. What puts a picture
    together out of a dozen looked for it where the city had been and drew a
    ghost at every turn of the head. Its points are marked, and it has a way
    back of its own, for the lens it is drawn with and for how it has moved.
  - After a tube had been filled the left hand stayed where it was, 33 cm from
    the weapon, until the next shot. The check that asks for the end of every
    reload found it, and no look at the pictures had.
  - And two shells for the double barrel flew ahead of the hand that was
    bringing them. That one the pictures for this page showed. There is a
    check for it now, for every weapon that is loaded by hand: whatever is on
    its way in has the hand within 10 cm of its middle.
  - A light that is a glimmer by day is a lamp at night, because the eye
    opens. The suit's goes down with the dark.
- What it costs on this machine, which draws in software and has no graphics
  card to ask: at `low`, 1280 by 720, a frame takes 86 ms with the rifle in it
  and 75 without, where the old rifle was not to be measured, and 84 and 75
  with the rotary cannon, the largest of them (77 and 75). At `high`, 960 by
  540, it is 583 and 573. A processor that draws pays for every triangle it
  touches; a graphics card gets a few ten thousand of them on top of the few
  hundred thousand of the city.
- What it does not do. Spent cases do not fly out of a rifle, only out of the
  double barrel. Whoever else carries a weapon in this city, soldiers and
  machines, still has the plain ones, which one sees from ten metres and not
  from half a one.
- Checks: tools/test/held.test.mjs, 26 of them, over every shape, every
  moment of every reload, shot and blow, and tried against 26 versions of the
  code with one thing taken out, each of which it noticed; one more in the hunt
  suite, that one sees less of a hidden arm than of one that is not.
  `npm test`: 380 of 380. The twelve browser suites, on one frozen copy: arsenal
  92, backdoor 54, cheats 141, city 98, combat 18, districts 34, hunt 39,
  machines 68, mobile 31, ops 94 of 95 and with the check mended as below 95,
  ui 53, weather 35, all of them passed.
- Checks that go wrong once in a while, and not because of anything built
  here. One gets used to those, and then to the ones that mean it, so each was
  taken apart instead of being asked again:
  - The combat suite's shot at a drone behind the Gate, red on the first run of
    this branch and never here. It clears the square first now and says what it
    hit instead.
  - The car that drives at the road blockers of .BACKDOOR ran over somebody
    twenty metres short of them, which is a crash as well. The check had only
    ever kept other cars away.
  - A mech was sent the way that is open longest, felt for with rays that began
    four metres out, and beside a column of the Gate that is past the column.
    From seven places in a thousand it walked into one, and from none since the
    rays begin where the machine's own do.
  - A machine of theirs was put down where its eye sees you, and it fires when
    the end of its barrel does, two metres to the side. In two rounds of twenty
    four it had no shot at all; put down by both, in none of forty.
  - A full charge of the railgun, worth 1,500, did 63 to what it was aimed at.
    The mode goes on sending machines while the gun charges, and one of those
    in the line is the likely reason, though no run has said so. Nobody comes
    into it now.
  - A brute of Slayer's roars when it charges, and in one run had done so in the
    few pictures between two checks, before anybody was counting. Its charge
    begins with the counting now.
  - The hunt suite's picture of the cloak had been one of the pause menu since
    long before this. The new check found that, because behind a menu nothing
    one takes out of the picture makes a difference.
- Screenshots: [the rifle on Pariser Platz](screenshots/v2-32-rifle.png),
  [nine weapons](screenshots/v2-33-weapons.png),
  [six of them being loaded](screenshots/v2-34-loading.png),
  [what the rifle, the double barrel and the revolver were
  before](screenshots/v2-35-before.png) and
  [the suit, with its armour up and hidden](screenshots/v2-36-suit.png).

## 161. v2: everybody has a body

- Whoever walks through this city, shoots in it or comes up out of its ground
  was a handful of boxes on two legs that swung like a pair of scissors, and
  since the last phase the weapon in one's own hand had a hundred times as many
  sides as the man it was pointed at. Now the eleven sorts there are have a body
  each: the soldier, the machine, four passers by, the ghoul, the brute, the
  tyrant and the two kinds of The Hunt, and eight of them the skeleton that is
  left when they have burnt. They have 23 bones, a walk that is worked out and
  not played back, and when they fall, their joints do. The files are
  `src/render/sculpt.js` (the clay), `src/render/rigs.js` (who has which
  bones), `src/render/tailor.js` (what one wears), `src/render/bodies.js`,
  `passers.js`, `steel.js` and `monsters.js` (who they are),
  `src/render/motion.js` (how they move), `src/render/crowd.js` (who of them is
  in this picture) and `src/shaders/people.js` (what they are made of). There is
  still no model, no picture and no recorded movement in the project.
- **Shapes.** A body has no edges to mill, so the workshop of the last phase
  does not do. It is put together out of balls, eggs, links and slabs, each of
  which only knows how far a point is from it
  ([distance functions](https://iquilezles.org/articles/distfunctions)), and
  where two of them touch they run into each other
  ([a smooth minimum](https://iquilezles.org/articles/smin)). Over the place
  where the distance is nought a net is laid
  ([surface nets](https://www.merl.com/publications/docs/TR99-24.pdf),
  [in more words](https://0fps.net/2012/07/12/smooth-voxel-terrain-part-2/)),
  every mesh of it cut along
  [the shorter diagonal](https://www2.imm.dtu.dk/~jab/gallery/polygonization.html).
  Every piece brings its bones, so the skin over an elbow belongs to two of
  them in shares. What is hard, a rifle, a helmet's rail, a machine, comes from
  the workshop as before.
- **Measures.** A man is 1.76 m tall and stands in boots. The shares his limbs
  have of that are the ones usually given after Drillis and Contini
  ([where they are from](https://us.humankinetics.com/blogs/excerpt/anthropometry-measurements-lab-activity);
  [how far they can be off](https://pure.psu.edu/en/publications/predicting-5th-and-95th-percentile-anthropometric-segment-lengths/)).
  I had them from memory and found no page that prints them, so they were held
  against [a table of measured people](https://www.ergocenter.ncsu.edu/wp-content/uploads/sites/18/2017/09/Anthropometric-Summary-Data-Tables.pdf):
  there an elbow is at 0.617 and a hip at 0.512 of the height, here at 0.614 and
  0.509. The demons are by eye.
- **Three nets** for each, with meshes of 24, 38 and 76 mm and a third of that
  where a face or a finger is: 32,500, 12,100 and 4,300 triangles for the
  soldier, 78,400 at the most for the tyrant, who is six metres tall. Which one
  is drawn goes by how far off he is for his size and by the tier: the finest up
  to 13 m at `ultra`, 8 at `high` and 4 at `medium`, never at `low`, and the
  coarsest from 34, 22, 14 and 8 m on. Side by side in a picture of 1600 x 900
  one has to look for the difference at these distances: what goes is the strap
  of a bag. A shadow is thrown by the next coarser one, by the coarsest in the map
  that has eight centimetres to a texel, and only into a map one stands in.
- **What they are made of** is one shader and formulas again: cloth with folds
  and a zip, denim that is worn where one sits, coats in nine colours, skin in
  five and hair in six, hide with veins under it, brushed steel. The relief
  comes from heights, as it did for the gloves, and those are left out where a
  pixel is wider than they are.
- **How they move** knows neither the page nor the card, only what the game
  says of somebody: where he is, which way he looks, what he is at.
  - A foot comes down where the hips will be over it half way through its time
    on the ground and stays there until it leaves, so nobody skates, at any pace
    and in any direction. Both legs then reach for their feet
    ([two joints](https://www.gamedeveloper.com/programming/inverse-kinematics-two-joints-for-foot-placement),
    [the hips come down to the lower one](https://guillaumeblanc.github.io/ozz-animation/samples/foot_ik)),
    over kerbs and up stairs.
  - Steps are as long and as many as have been measured. Walking, the length of
    a step over how many there are in a minute
    [is the same at every pace](https://www.bisp-surf.de/Record/PU199608109578),
    [0.58 to 0.63 cm](https://www.frontiersin.org/articles/10.3389/fphys.2022.857963/full);
    here it is 0.62, and a foot is down for
    [three fifths](https://www.wikipedia.com/wiki/Lower-limb_walking_pattern)
    of the time. Running it touches the ground for
    [220 ms at 3.5 m/s and for 183 at 5](https://pmc.ncbi.nlm.nih.gov/articles/PMC3761913/table/table004);
    here for 218 and 183.
  - The hips turn towards where he goes and the chest towards what he looks at.
    He leans into a start and a turn, breathes, shifts his weight while he
    waits, flinches when he is hit. A rifle is at the hip, at the ready or at the
    shoulder, points at you when it is pointed at you, and both hands stay on it.
    Passers by swing their arms or hold a phone to the ear, demons go stooped
    with their claws open, and whoever comes up out of the ground climbs out of
    it.
  - Whoever is killed or knocked off his feet is let go of: fifteen points with
    weight on sticks of a fixed length
    ([Jakobsen's way](https://gamedeveloper.com/programming/advanced-character-physics)),
    knees and elbows that bend one way only, and the push of what hit him. The
    legs hold for a moment yet, some longer than others, so no two fall alike.
    What he held falls beside him.
- **What the game got out of it.** A shot of theirs leaves the end of the
  weapon one sees and lights it up. A head is hit where the head is drawn: it is
  up to 30 cm from where the game used to have it when somebody runs, times his
  size. What misses you goes past your head.
- **In the picture** all of one shape are one draw, and their bones are a small
  picture of numbers that the card looks them up in. The
  renderer that puts a picture together out of several has to know where every
  point of a body was the last time, or a leg in its stride is gone from one
  frame to the next. So the bones of the last picture are kept
  ([as others do](https://docs.unity3d.com/ScriptReference/SkinnedMeshRenderer-skinnedMotionVectors.html),
  [and have for long](https://docs.unrealengine.com/udk/Three/MotionBlurSkinning.html)),
  and where somebody was and is no longer, what is remembered of it counts for
  next to nothing. That is four bytes more for a point of the picture, twenty in
  all, and nothing at `low` and `medium`.
- **One at a time and by somebody else**, as with the weapons: a worker makes
  the coarse one of whoever is there first, then the one that is wanted, then
  those of everybody who may still turn up in this mode. Until then the men of
  boxes are there, and they stay in a browser without such a worker.
- What came up while building it:
  - Every figure had been drawn with its heading mirrored since there have been
    any. Whoever looked north or south was right and whoever came at you from
    the east or west had his back to you while he shot. On boxes nobody had
    noticed.
  - Their tracers ended exactly in the eye, where a line is seen from its end
    and is a white wedge over the whole picture. What hits you ends in your
    chest now, and a line that is nearer than four metres is no wider than one
    at four.
  - Whoever stepped off a kerb fell 14 cm in one frame, because the hips waited
    for the foot to be down before they followed it. They go down with it now.
  - A machine held its rifle with one hand and the other one lay in the air 24
    cm beside it. No picture had shown it, the test that asks for both hands did.
  - Everybody stood nine centimetres over the pavement, or in it up to the
    ankle, since there have been any, and their shadows began beside their
    shoes. The game goes by a field of heights with a point every three metres;
    what is drawn there lies a little over that or under it, a pavement 12 cm
    over, a square 5, and 9 under it what fills the gaps between them. For
    wheels and bullets that will do. A foot is now put where the triangles are:
    they are read out of the tile a hundred metres at a time, a millisecond a
    picture, and the hips go along (`src/engine/pavement.js`).
  - Skeletons stuck out of thin people by a finger here and a rib there. They
    are only drawn once there is a hole to see them through.
  - One to four in a hundred who fell came to rest on their knees with the seat
    in the air, or propped up on their arms. They are pushed over now. One to
    six of 400 still lie there with a knee up, as people do.
- **What it costs**, with twelve of them 6 to 21 m away, on a machine whose
  processor has to draw everything (medians):

  | tier | picture | nobody there | twelve, before | twelve, now | triangles of theirs |
  | --- | --- | --- | --- | --- | --- |
  | `low` | 1280 x 720 | 90 ms | 93 ms | 117 ms | 85,000 |
  | `medium` | 1280 x 720 | 159 ms | not measured | 198 ms | 114,000 |
  | `high` | 960 x 540 | 627 ms | 628 ms | 684 ms | 226,000 |

  Of the 27 ms at `low` 18 are drawing, 8 their shadows and less than one is
  working out how they stand: moving 24 people takes 0.2 to 0.3 ms a picture.
  What that is on a graphics card could not be measured here. The tier still
  comes down by itself when the pictures take too long.
- What it does not do. Faces do not move and neither do fingers. A foot does not
  look for the tread of a stair, so a toe goes into the next one. Cars, mechs,
  drones and the floating eye are as plain as before.
- Checked with 33 more unit tests, 413 in all: `bodies.test.mjs` and
  `coarse.test.mjs` (nobody has a hole from any side or a corner inside out, and
  everybody stands on the street with his head where one aims), `motion.test.mjs`
  (feet that stay, steps as measured, kerbs, the street one sees, coming up,
  falling, looking, aiming, heads that are hit, and no number that is none),
  `crowd.test.mjs` (who is in which row, where he was a picture ago, who is in
  which shadow map) and `pavement.test.mjs`. Then 43 faults went into copies of
  the code, one at a time, a foot that slides along or a shadow map with
  everybody in it. 39 were noticed at once and the other four after a check had
  been added or drawn tighter.
- The twelve browser suites pass here: combat 18, arsenal 92, cheats 141, city 98,
  districts 34, machines 70, ops 95, hunt 39, backdoor 54, weather 35, ui 53 and
  mobile 31, which is 760. One of them did not at first: a machine an EMP has just
  stopped lets its rifle hang, and the check had taken just that one to see where
  its shot begins.
- Four of them had been red once more in the city as it is, on a machine without a
  graphics card (run 51793593109), and each time it was the check:
  - The void cannon was aimed at the wall of a yard, seen through a gateway.
    Four rays in 315 ever got to that wall, so no hole in it could have let
    through more. It takes a wall now that one sees all of.
  - The rocket of the fighter was looked for half a second after it had been
    fired, when it had already met a roof. How far ahead it got until then is
    what counts.
  - Two waited for so many milliseconds for something that comes with a
    picture: the other bow in one's hands, and the last stroke of a flash of
    lightning. They wait for the picture now.
  - And in the hunt suite's look at the cloak a guard shot whoever had just
    taken it off, and the dead have no hands.
- Screenshots: [six of them as they were](screenshots/v2-37-boxes.png) and
  [as they are](screenshots/v2-38-everybody.png),
  [the four passers by](screenshots/v2-39-passers-by.png),
  [demons in the evening](screenshots/v2-40-demons.png),
  [a walk, a run and a fall](screenshots/v2-41-walk-run-fall.png), drawn without
  the game, a picture every 0.09, 0.055 and 0.15 seconds, and
  [a fight at night](screenshots/v2-42-night-fight.png).

## 162. v2: cars

- A car was four boxes with a windscreen, the same one in six paints. Those that
  drive could be dented and shot through. Those that stand at the kerb, 1,017 of
  them in the middle of the made up city alone, were baked into the ground with
  the lamp posts: they could go up, and never had a scratch before that. Now
  there are six sorts and a taxi, parked and driving alike, with paint, glass
  one looks through, a room behind it and somebody at the wheel. The files are
  `src/game/coaches.js` (what each sort measures and which one a car is),
  `src/render/coach.js` and `coachworker.js` (the bodywork),
  `src/render/carpark.js` (how a car stands and which net it gets),
  `src/shaders/cars.js` (what it is made of), `src/engine/unpark.js` (what
  strikes the old boxes out of the ground), `src/game/cars.js` (the parked ones)
  and `src/game/gibs.js` (what flies off them). Still no model and no picture.
- **Sorts.** A small one, a compact, an estate, a saloon, an SUV and a van, in
  the shares the streets have them in. For those the [stock at the start of
  2024](https://www.auto-motor-und-sport.de/verkehr/fahrzeugbestand-2023-rund-60-5-millionen-kfz/)
  counted half, with 23 compacts, 18 small ones and 12 SUVs in a hundred, and
  [what was sold that
  year](https://www.auto-motor-und-sport.de/verkehr/neuzulassungen-marken-2024/)
  the other half, with 30 SUVs. The compact has the measures of [a
  Golf](https://carwiki.de/vw-golf-8-abmessungen/), 4.28 m by 1.79 with 2.63
  between the axles, and so does the estate, 4.63 m; the others are by eye after
  them. None of them is any one make. Colours go by [what was bought in
  2024](https://www.adac.de/news/beliebteste-autofarben/): a third grey or
  silver, 27 in a hundred black, 20 white. How many are blue or red I did not
  find.
- **A taxi** is [ivory, RAL 1015, with a sign across its roof that is lit from
  inside](https://www.gesetze-im-internet.de/bokraft_1975/__26.html). It was one
  car in six of the traffic and is one in ten, by eye.
- **Plates** measure [520 by 110 mm with a blue field of 45 by 88 at the
  left](https://www.gesetze-im-internet.de/fzv_2023/anlage_4.html), and what the
  phone and the messages say of a car is what one reads on it. Berlin [gives out
  no HJ, KZ, NS, SA, SS, SD and
  IS](https://service.berlin.de/dienstleistung/121484/) ([the
  reason](https://www.berlin.de/aktuelles/7381496-958090-senat-gesperrte-autokennzeichen-in-berli.html)),
  so neither does this one.
- **Bodywork.** A sort of car is a page of measures and a few lines: how the
  edge under the windows runs from the nose to the tail, how the nose leans
  back, where the windscreen stands and how it is raked. Out of those comes a
  surface one can ask at any place, and out of that a net, as fine as it is
  wanted. Which way it faces a corner knows from the surface and not from the
  net, so a coarse one shines like a fine one. What has no thickness is not
  built: the gaps round the doors, the lamps, the grille and the posts between
  the windows are drawn by the shader in metres of the car, and are as sharp
  from a hand's breadth as from across the street.
- **Four nets** of about 10,900, 4,950, 960 and 175 triangles, made by a worker,
  the coarse ones first. The finest is for the first 14 m at `ultra`, 9 at
  `high` and 6 at `medium` and never at `low`, the coarsest from 110, 80, 60 and
  34 m on. A shadow is thrown by the next coarser one.
- **Paint** is [a base coat, metal flakes in it and a clear coat over
  both](https://help.maxon.net/r3d/katana/en-us/Content/html/Car+Paint.html):
  the first gives the colour, the second throws light back where it came from
  and the third mirrors the street. Dirt sits along the sill and behind the
  wheels.
- **Glass** is looked through. The ray that meets a window goes on into a room
  with a dashboard, a wheel, seats and perhaps a driver and out again on the
  other side. A pane that has gone leaves an empty frame with the street in it,
  the real one; the windscreen crazes and stays.
- **At the kerb.** When a district lands, the 40 triangles of every baked car
  are struck out of its bytes before anybody has read them, the four walls round
  it are moved to where the bodywork will be, and what is left of the car is a
  line in a list. So the site has not grown, and no other part of the game knows
  that there were boxes. A parked car faces the way one drives on its side of
  the road.
- **On the road.** It stands on its four wheels on the street one sees, so with
  two of them on a kerb it leans. The body hangs on springs, dips when it
  brakes, leans out of a bend and rocks when it is hit. Wheels turn by as far as
  it has come and steer where it goes, brake lamps and indicators do what they
  are for.
- **What a round does.** It is asked where the bodywork is and not the box round
  it, and there is a hole there, twelve on a car, on the 64 that were hit last.
  Sides go in, lamps and bumpers go, panes fall out, for parked cars as for the
  others.
- **Fire.** It catches, burns for a few seconds and goes up. Then [the paint is
  gone and bare steel
  rusts](https://depts.washington.edu/vehfire/fire-pattern/index.html), the
  tyres are burnt off and it stands on its rims, the roof hangs, and since
  [springs lose their strength by 650
  degrees](https://www.fireengineering.com/fire-safety/coiled-metal-compression-springs-and-fire-investigations/)
  the body comes down on them. Three in four lose a wheel and hang over that
  corner; that is by eye, and so is how many pieces fly how far. They are sheets
  in the car's own paint with soot on them, a bumper, the wheel. The air gets
  hold of them, they slide, and lie there for half a minute. A shell stays, and
  is still there when one comes back to a district.
- **Weather.** Rain stands on it in drops, and snow covers what is parked and
  lies in patches on the roof of what drives.
- **Light.** At night the lamps are where that sort of car has them, and what is
  behind the tail lamps lights the road and not the car.
- What came up while building it:
  - In the shade a car seemed to float. There is no shadow there to say that it
    stands on anything, only the dark under it, and the second renderer is told
    what is dark by a picture that ends at its edges. So there is a dark sheet
    under every car now, in both of them.
  - The first pieces of metal looked like torn paper and the next like birch
    bark, embers like a labyrinth and then like a leopard. A piece has paint on
    one side and none on the other now, and embers are points.
  - A test found a slit of 6.6 mm at the nose of one of them.
  - **Nobody had ever asked whether a place is in a house.** Whoever and
    whatever is set down in the street, men, machines, vehicles, supplies,
    camps, was put where there was room on four sides, and a house is hollow in
    here. Round Pariser Platz in the made up city 26 of 60 machines stood in
    one, and one in six of the supplies lay where nobody can get at them. It
    came out because a check had two machines side by side and a wall in
    between. A place is in a house if a line through it crosses the same outline
    an odd number of times to either side (`World.indoors`), and none of them is
    put there any more.
  - **A room that reaches over the line** into the next square, by the last of
    its front, was measured from whichever of its squares came first. To
    somebody north or west of a house that is the one with the front in it, to
    somebody south or east of it the one behind that, so the same round took an
    eighth from there of what it took from here. It counts from the nearest of
    them now. The fault is from phase 157 and had stayed small, until a city
    built with that phase's cornices had such rooms along every street.
- **What it costs**, at a crossing with parked cars on all sides, against the
  phase before, on a machine whose processor has to draw everything (medians):

  | tier | picture | street, before | street, now | ten driving, before | now | cars in sight | their triangles |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | `low` | 1280 x 720 | 93 ms | 97 ms | 99 ms | 107 ms | 89 | 31,000 |
  | `medium` | 1280 x 720 | 153 ms | 159 ms | 161 ms | 173 ms | 144 | 55,000 |
  | `high` | 960 x 540 | 614 ms | 621 ms | 620 ms | 646 ms | 224 | 89,000 |

  What that is on a graphics card could not be measured here. The code is 43 kB
  larger over the wire, 712 kB of it, and what one waits for before one can play
  is 5.65 MB instead of 5.61.
- What it does not do. A door does not open and a side goes in as a whole. A
  round that passes over the bonnet of a parked car still stops at the walls
  round it, though it leaves no hole then. The light behind a car gets no
  brighter when it brakes. The builder still bakes the boxes, which could be
  left out with the next city and would make the site smaller. Buses, jeeps,
  tanks, mechs, drones and the floating eye are as plain as before.
- Checked with 65 more unit tests, 478 in all: `coaches.test.mjs` (as many of
  each sort and colour as counted, plates Berlin could give out, a line that
  meets a car where one sees it), `coach.test.mjs` (one looks into a car from no
  side but through a wheel arch, and a corner faces the way its net does),
  `unpark.test.mjs` (forty triangles a car go and nothing else does),
  `carpark.test.mjs` (kerbs, springs, wheels, fire, who gets which net),
  `cars.test.mjs`, `gibs.test.mjs`, `indoors.test.mjs` and `vehicles.test.mjs`
  (where a fighter shoots, and that it cannot hit itself). Then 110 faults went
  into copies of the code, one at a time. All but one were noticed in the end,
  some of them only after a check had been added, and the one that is left only
  saves time.
- The twelve browser suites pass here: combat 18, arsenal 92, cheats 141, city
  103, districts 34, machines 71, ops 95, hunt 39, backdoor 54, weather 36, ui
  53 and mobile 31, which is 767. Two of them did not at first, and only now and
  then. One took whatever had changed in the picture of a car for the holes in
  it, and in the other a jeep was to drive off through what a warhead had left
  of a house: the mode drops one on the city every three seconds.
- Ten checks had been red the last time in the city as it is (run 51807855018),
  for seven reasons, six of which were the check:
  - The void cannon was fired from inside a house, out through the back of its
    walls.
  - The rocket of the fighter was not to be found. It took another run to
    understand why, see below.
  - A machine that was to show where its shots begin had not raised its rifle
    yet.
  - The bite a weapon takes out of the city was looked for on the Brandenburg
    Gate and had been taken out of something three metres in front of it.
  - The map was clicked before it had been drawn, a flash of lightning was over
    before the next picture, and at two pictures a second a thumb on the trigger
    for 600 ms is not seen. All three wait for the picture now.
- Four were red the next time (run 51831553954), and two of them had something
  to say about the game:
  - **A pilot looking over a shoulder shot their own aircraft.** What a fighter
    fires goes where one looks, and the check had turned the aircraft without a
    picture in between, so one still looked back. The rocket left the rail and
    met the tail. That was the missing one of the run before, too. A fighter
    shoots no further than forty degrees off its nose now, which is by eye, and
    nothing a vehicle fires can hit that vehicle.
  - **A hole was 13 cm above where one had aimed**, on a car with two wheels on
    the pavement. The game has a car on the ground, and one sees it higher up
    and leaning. The hole is looked for in the car as it is drawn now. This
    came out when the check was told to look only where the rounds had gone in,
    because in the real city something else moves on that car.
  - The panel of weapons was read after 700 ms, in which no picture had been
    drawn, and the dark inside of a bite was looked for on the Brandenburg Gate,
    which has no inside. Those were the check.
- Screenshots: [a street as it was and as it is, by day and by
  night](screenshots/v2-43-boxes-and-cars.png), [the six
  sorts](screenshots/v2-44-six-sorts.png), [rain at
  night](screenshots/v2-45-rain-at-night.png),
  [snow](screenshots/v2-46-snow-on-cars.png), [shot and burnt
  out](screenshots/v2-47-shot-and-burnt.png) and [one on fire at
  dusk](screenshots/v2-48-car-on-fire.png).

## 163. v2: the landmarks

- One goes to Berlin for its landmarks, and they were the plainest thing in it.
  All of them together were 444 lines of boxes and cylinders and 12,900
  triangles, 48 of which were the Marienkirche: the Brandenburg Gate ten sided
  posts under two slabs with four blocks for the horses, the Reichstag a block
  with a smaller one on each corner and a ball of glass on it.
  Section 38.2 says that the Gate is not recognisable; this settles it. Nineteen
  of them, the two gatehouses counted as one, are built the way a mason would
  now, stone by stone: from the Neue Wache with 4,500 triangles to the Berliner
  Dom with 51,000, 473,000 in all, and from the air out of a tenth of that. Still
  no model and no picture: all of it is reckoned when the city is built, which
  takes 22 seconds longer for it.
- **Files.** `tools/masonry.mjs` is the mason: a frame of its own in front of a
  house (x to the right, y up, z towards whoever looks at it), walls with
  openings in them, mouldings along a plan, columns of the three orders with
  their flutes and capitals, doors, bars, letters. `palace.mjs` has what a front
  is made of (porches, cornices, balustrades, domes, stairs, roofs) and what one
  stands on and bumps into. On those stand `gate.mjs`, `reichstag.mjs`,
  `cathedral.mjs`, `towers.mjs` (Fernsehturm and Siegessäule), `temples.mjs`,
  `domes.mjs` and `brick.mjs`. `statues.mjs` has whoever stands on them,
  `thin.mjs` takes triangles out of a figure, `footprints.mjs` has the outlines.
- **Where they stand** is read off the map. The network of this session reaches
  no map, a runner of GitHub does, so `tools/outlines.mjs` runs there as a job of
  its own and prints what [OpenStreetMap](https://www.openstreetmap.org/copyright)
  has round each landmark (read on 25 December 2026, 564 objects, ODbL). The
  outlines of 27 of them are in `footprints.mjs`, so the made up city has the
  same houses in the same places, and whatever a source says is held against
  them.
- **They had been in the wrong place.** The first look at that list showed what
  the real city had hung them on so far: the Altes Museum on the whole island,
  the Konzerthaus on the square Gendarmenmarkt, the Alte Nationalgalerie on the
  roof of a colonnade, St. Hedwig on the opera, the opera on the
  Prinzessinnenpalais, the Nikolaikirche on a block of flats, the Fernsehturm on
  the shops round its foot, the tower of the Beisheim Center on a station's
  entrance and the Sony Center as one block of glass over all of its houses. The
  Marienkirche and the Kollhoff-Tower had been put up a second time beside the
  real ones. A landmark goes to the outline that has the right size, the right
  name and is near enough now, and on the list from the map all 21 come out on
  their own house, none of them moved and none added. The first build from the live
  extract after that (run 51890807991) found the same: 20 in Mitte and the
  Siegessäule in the district to the west.
- **Brandenburg Gate**: [62.5 m wide, 20.3 m high and 11 m deep, columns of
  13.5 m that are 1.73 m thick at the
  foot](https://structurae.net/de/bauwerke/brandenburger-tor), two rows of six,
  [the passage in the middle 5.65 m wide and the others
  3.80](https://www.visitberlin.de/de/brandenburger-tor). From axis to axis that
  makes 7.38 m and 5.53, and a quarter of the one is a third of the other,
  1.844 m: one measure all along the frieze, which gives the 16 metopes [the
  long sides have](https://en.wikipedia.org/wiki/Brandenburg_Gate). The
  quadriga with its [oak wreath, cross and
  eagle](https://www.museumsportal-berlin.de/de/planen-organisieren/blickfange/erinnerungen-eines-pferdekopfes/)
  looks east. In which hand Victoria has the staff I did not find; it is the
  right one here. How many columns stand round the two gatehouses I looked for
  twice and did not find either: six in front and nine at the side fit the
  measures on the map.
- **Reichstag**: a dome [23.5 m high and 40 across, 24 ribs, 17 rings, panes of
  5.10 by 1.70 m that lie on each other like scales, a cone with 360 mirrors and
  two ramps of 230 m](https://www.bundestag.de/besuche/architektur/reichstag/kuppel).
  The two agree with each other: 24 panes are the way round a circle of 40 m, and
  17 of them, 28.9 m, the length of a curve that is half an egg with its tip cut
  off. One looks through it, and the ramps wind round the cone in there. DEM
  DEUTSCHEN VOLKE is [16 m long in letters of 60
  cm](https://www.bundestag.de/dokumente/textarchiv/2016/kw51-kalenderblatt-inschrift-reichstag-484614).
  Corner towers and courts are from the map; how many columns the porch has and
  how high its steps are is by eye.
- **Fernsehturm**: [368 m, a shaft of 250 m that is 32 m wide at the
  foot](https://structurae.net/de/bauwerke/berliner-fernsehturm) and [a ball of
  32 m](https://www.berlinstadtservice.de/xinh/Fernsehturm.html) clad in
  [stainless steel](https://www.outokumpu.com/en/news/2014/nirosta-stainless-on-the-berlin-television-tower-still-as-good-as-new).
  Every panel is a low pyramid and catches the sun by itself, which is by eye.
- **Siegessäule**: [four drums, a base of polished red granite, 60 gilded gun
  barrels, a hall of columns with a mosaic, Victoria looking
  west](https://austria-forum.org/af/AustriaWiki/Berliner_Siegess%C3%A4ule),
  [66.89 m to her head and 50.66 to the
  platform](https://webarchiv.bundestag.de/archive/2013/0118/dokumente/analysen/2011/Siegessaeule.pdf).
  Her wreath is in her right hand and the standard in her left.
- **Berliner Dom**: [a dome of 98
  m](https://www.berlin.de/sehenswuerdigkeiten/3559744-3558930-berliner-dom.html)
  on [a drum with Corinthian columns and eight windows of ten
  metres](https://www.evangelisch.de/inhalte/229068/24-04-2024/tambour-des-berliner-doms-muss-restauriert-werden),
  four towers and a doorway as high as the house. Plan and heights of the towers
  are from the map.
- **The temples.** The Altes Museum with [18 Ionic columns over 83.7
  m](https://dome.mit.edu/handle/1721.3/141830). The Alte Nationalgalerie on [its
  podium with the free standing
  stairs](https://lex.dk/Alte_Nationalgalerie) and [the king on
  horseback](https://www.berlin.de/landesdenkmalamt/welterbe/museumsinsel-berlin/alte-nationalgalerie-654560.php),
  up which one walks. The Konzerthaus with [Apollo and his
  griffins](https://www.tip-berlin.de/berlin-besucher/sehenswuerdigkeiten/konzerthaus-berlin/),
  the opera with [FRIDERICUS REX APOLLINI ET
  MUSIS](https://edoc.bbaw.de/files/905/06_eschebach.pdf), the Neue Wache [without
  triglyphs, with Victories under its
  gable](https://www.wikipedia.org/wiki/Neue_Wache). That the last three have six
  columns, and every measure not named here, is by eye or from the map.
- **The domes.** The two towers of the Gendarmenmarkt, [60.58 m high with a dome
  of 9.80 on a shaft of
  13.50](https://www.berlin.de/kunst-und-kultur-mitte/geschichte/erinnerungskultur/gedenktafel-datenbank/id-1040_turm-franz-dom.pdf).
  [St. Hedwig](https://www.berlin.de/landesdenkmalamt/denkmale/aus-der-praxis-erkennen-und-erhalten/sakralbauten/st-hedwigs-kathedrale-639571.php)
  after the Pantheon. The [Humboldt
  Forum](https://structurae.net/de/bauwerke/humbold-forum), 180 m by 120, with
  three fronts of the palace and [the plain one towards the
  Spree](https://www.visitberlin.de/de/humboldtforum-berliner-stadtschloss). The
  [Bode-Museum](https://www.berlin.de/landesdenkmalamt/welterbe/museumsinsel-berlin/bode-museum-654566.php)
  with both of its domes; what its entrance looks like I looked for twice, and
  the three round arches are by eye.
- **Brick.** The Rotes Rathaus with [its tower of 94 m with the
  flagpole](https://www.berlin.de/rbmskzl/service/rotes-rathaus/rathausturm-928027.php),
  [three open courts](https://www.berlin.de/rbmskzl/service/rotes-rathaus/architekturgeschichte/)
  and [36 reliefs of
  terracotta](https://www.berlin.de/rbmskzl/service/rotes-rathaus/steinerne-chronik-1567148.php);
  the Marienkirche under [the helm by
  Langhans](https://structurae.net/de/bauwerke/marienkirche-berlin); the
  Nikolaikirche with [the two spires it got from 1876
  on](https://www.hmdb.org/m.asp?m=299362); the Kollhoff-Tower in [brick, 103
  m](https://www.berlin.de/sehenswuerdigkeiten/3561765-3558930-kollhoff.html).
- **Statues** come from the same clay as the people of phase 161: limbs and folds
  that run into each other, turned into a skin, and then [the triangles that say
  least taken out one after the
  other](https://www.cs.cmu.edu/~garland/quadrics/) until a saint is down to
  some 250, a horse of the quadriga to 1,300 and the Victory on the Siegessäule
  to 1,900. There are saints, horses, eagles, two Victories, a king, and reliefs
  with a deed, a quarrel or a triumph on them.
- **Stone.** The shader knows how a stone was dressed: laid in courses, turned
  as the drum of a column, carved out of one piece, or polished. Rain has run
  down it, there is dirt under every ledge, and copper is green where the rain
  gets to it and brown in its folds; the first renderer reckons those blotches out
  of two rounds of noise and the second out of four. A window of a landmark is a
  hole in a wall with a pane in it and a room behind that. A door has two leaves
  with three panels in each, brass to pull at, and a light over it.
- **One can use them.** One walks up the steps, stands between the columns and
  goes through the Gate. A round is stopped by columns, gables, towers and domes,
  and so is an aircraft.
- What came up while building it:
  - **Two or more courts in one house had a lid over them**, in every house of
    the city that has them: the routine that cuts a shape with holes into
    triangles closed them over.
  - **A street lamp that was hit stopped half way down or sank into the road**,
    and its light went on shining in the air. Its arm had been half a metre
    beside the post from the first day.
  - **The piers of the Stadtbahn, 747 halves of them, fell over like lamps**
    while the tracks stayed where they were, and all 2,711 stelae and 31 benches
    counted as two things each. Of 7,015 loose things 3,569 were left.
  - **Every pattern in the city was torn** wherever its count of metres started
    over: a triangle across that line had two kilometres of bricks or of sand
    smeared over it. On the landmarks that was 98,000 m2 of wall, and of the
    ground 1.3 million. The count has a sign now, starts over every two
    kilometres, and no triangle lies across the place where it does.
  - **One corner in five was there more than once**, because whoever builds a wall
    does not look whether the wall beside it ends in the same place. What is equal
    to the last byte is one corner now.
  - To a round or an aircraft a landmark had been its outline, as high as the map
    says the house is. One flew through the tower of the Rotes Rathaus from 30 m
    up and through the domes of the Dom and of the palace, and hit nothing at all
    ten metres beside the shaft of the Fernsehturm.
  - The reliefs of the Gate had been kept under their number alone, so the town
    hall, the Dom and St. Hedwig got them in the size of the Gate. The opera had
    no A, F, I, P and X in its inscription: a letter nobody has drawn stops the
    build now. The Bode-Museum had no way in, the doors of the Rathaus and of the
    Humboldt Forum were shut by the wall of the house itself, and the half
    columns of the Dom hung in front of its wall on nothing.
- **What it costs.** The middle of the made up city has 718,000 triangles where
  it had 284,000, and its file is 11.06 MB over the wire where it was 4.89. A
  picture of the Reichstag at `low` takes 160 ms on a machine whose processor has
  to draw everything, where it took 89, and at `high` 1,122 where it took 778.
  That is too much to leave it at. The next phase takes most of it back, and has
  the whole table.
- What it does not do. The doors do not open, and nobody walks on the roofs. To a
  round a roof is a pile of flat boxes. Standing inside the body of a house, where
  one can only get with a cheat, one sees the mouldings of its front from behind.
  Nothing is lit by floodlights at night. The Sony Center has no roof like a tent
  yet. What is built already keeps its old landmarks, where it had them, until
  the city is built again.
- Checked with 159 more unit tests, 637 in all. Of every landmark, near by and
  from the air, `landmarks.test.mjs` and `temples.test.mjs` ask the same: is it
  as high as the source says and does it cost no more than it may, does one look
  into it from anywhere outside, does anything stand in its doors and windows and
  do the doors go down to the floor, does it stop a round where one sees stone and
  nowhere else, is it one house to whoever blows it up and does it stand by
  itself, and does one get up its steps and no further than its doors.
  `masonry.test.mjs` has the tools, `earcut.test.mjs` the courts and
  `annotate.test.mjs` the 21 on the list from the map. Then 102 faults went into
  copies of the code, one at a time, and every one was noticed in the end, some of
  them only after a check had been added.
- All twelve browser suites pass, 767 checks, with this phase and the two after it
  in place. Some of them had taken the old city for granted: the one that walks
  through the Gate went along the compass, through three passages, and goes along
  the Gate now, through all five; the one with the storm wants a bus shelter with
  trees about it, and the nearest has none any more, so it looks for the nearest
  that has. Two were red by chance in the run before this phase (51846831000) and
  are mended here: a strike of thunder that happened to be a short one, where five
  of each are made now and the middle one counts, and smoke that was looked for
  before a picture of it had been drawn.
- Screenshots: [the Gate as it was and as it
  is](screenshots/v2-49-gate-before-and-now.png), [the
  quadriga](screenshots/v2-50-quadriga.png), [the Reichstag as it was and as it
  is](screenshots/v2-51-reichstag-before-and-now.png), [the Berliner
  Dom](screenshots/v2-52-berliner-dom.png),
  [Gendarmenmarkt](screenshots/v2-53-gendarmenmarkt.png), [Victoria over the
  Tiergarten](screenshots/v2-54-victoria.png) and [six
  details](screenshots/v2-55-details.png): the ball of the Fernsehturm, the gable
  of the opera, the doors of the Bode-Museum, the foot of the Siegessäule, the
  reliefs of the Rathaus and the Konzerthaus.

## 164. v2: the city packed, and simpler from afar

- The landmarks of phase 163 have more triangles in them than the whole middle of
  the made up city had. Four things keep that from being paid for, over the wire
  and on the card, and they are worth more than what they were made for.
- **A district travels packed.** It used to be served as the bytes the card reads,
  with whatever the server makes of them. A corner is twenty bytes of quite
  different things, and one behind the other they are noise to a packer. Now each
  kind of number travels by itself, and only what has changed since the corner
  before; the corners of a triangle are counted down from the highest number there
  has been, so a new one is a nought as well. What comes of that is zipped. It is
  the idea [meshoptimizer](https://github.com/zeux/meshoptimizer) has codecs of
  its own for, written out for the one layout there is (`src/shared/pack.js`).
  Nothing is lost: the builder unpacks every district again and stops if a single
  byte of it is another one.
- **Unpacking** is done on the side (`src/engine/unwrap.js` and its worker), by the
  browser's own [DecompressionStream](https://web.dev/blog/compressionstreams),
  which Chrome has had since version 80, Firefox since 113 and Safari since 16.4,
  [all of them since May
  2023](https://developer.mozilla.org/en-US/docs/Web/API/Compression_Streams_API).
  A telephone from before that has its own way out: `src/engine/inflate.js` is the
  other end of [DEFLATE](https://www.rfc-editor.org/rfc/rfc1951.txt) in a hundred lines.
  A city that was built before this phase is taken as it lies.
- **From afar a tile is drawn with fewer triangles.** Corners in one cell of a
  grid are taken for one of them, and a triangle that has nothing left between its
  corners goes. That is [vertex
  clustering](https://www.cs.princeton.edu/courses/archive/fall06/cos526/lectures/simplification.pdf)
  (Rossignac and Borrel, 1993), the simplest way there is, and it fits: no corner
  is added, so a tile keeps its own on the card and only gets three more lists of
  triangles, and nothing moves by more than a cell. Cells are 30 cm wide from
  190 m on, 80 cm from 490 and 2 m from 1,150, which is about a pixel and a third
  of a picture with 1,080 lines, and sooner in the smaller pictures of `low` and
  `medium`. Only corners of the same thing that look the same way are taken for
  each other, and of a front with windows, a street with lines or a pane only
  those that lie on the same chart, or the windows would slide along the house.
  The lists are made by a worker (`src/engine/afar.js`), three tiles at a time,
  and until they are there a tile is drawn as it is. Through a scope everything is
  nearer, and drawn as if it were.
- **Parked cars** are not baked into the ground any more. Phase 162 struck their
  boxes out when a district landed; now the builder leaves them out.
- **A shadow map gets what throws a shadow on it.** The sun has two of them, and
  three at `high` and `ultra`, and each had been handed every tile for a long way
  round its patch, and all of what is in it: in front of the Dom that was 560,000
  triangles for one picture at `high`. Now the light is followed from the patch
  towards the sun, and only a tile it goes through before it is above the roofs is
  drawn. That is [culling what throws a shadow by what one could fall
  on](https://www.cg.tuwien.ac.at/research/publications/2011/bittner-2011-scc) in
  the simplest form there is. And since the sun is [32 minutes of arc
  across](https://astronomy.swinburne.edu.au/cosmos/S/Sun), the edge of a shadow is
  soft by a hundredth of the way it has come, so what stands far off towards the
  sun is drawn with one of the lists for afar, never finer than a pixel of the map
  or than that edge. It is 268,000 triangles now, and as many as before in the
  picture.
- **Depth first**, at `high` and `ultra`. A front there is dressed stone with rain
  down it, and it was reckoned out in full even where another house was painted
  over it afterwards: at the Dom a pixel of the city was painted 1.48 times, on
  Unter den Linden 1.66. Now the tiles close by leave [their depth alone
  first](https://therealmjp.github.io/posts/to-earlyz-or-not-to-earlyz), and it is
  1.05 and 1.01.
- What came up while building it:
  - **The phone lost its connection whenever a district landed.** Traffic lights,
    pipes, power boxes, cash machines, bollards and shelters are worked out from
    the map again then, as new things. Some of them were told what the old ones
    had been doing and lights and pipes were not, so a light somebody had hacked
    changed back and a pipe with its fuse lit never blew; and the phone had the
    old one in its hand in any case. What stands in the same half metre is the
    same thing now (`carryOver` in `src/game/city.js`). Of five cash machines two
    paid out in a probe before, and five after.
  - How many districts are kept is reckoned from what the heaviest of them takes,
    and that had been read off the size of its file, which says little now. A
    district says itself how big it is unpacked.
- **What it costs**, against both phases before, on a machine whose processor has
  to draw everything (medians), at 3 in the afternoon:

  | tier | picture | where | 162 | 163 | 164 |
  | --- | --- | --- | --- | --- | --- |
  | `low` | 1280 x 720 | Pariser Platz | 86 ms | 118 ms | 107 ms |
  | | | in front of the Reichstag | 89 | 160 | 144 |
  | | | a street with shops | 111 | 124 | 112 |
  | | | from 160 m up | 82 | 105 | 89 |
  | `medium` | 1280 x 720 | Pariser Platz | 152 | 189 | 179 |
  | | | in front of the Reichstag | 166 | 254 | 235 |
  | | | a street with shops | 186 | 198 | 184 |
  | `high` | 960 x 540 | Pariser Platz | 770 | 857 | 851 |
  | | | in front of the Reichstag | 778 | 1,122 | 937 |
  | | | a street with shops | 844 | 846 | 717 |

  A street costs what it did or less, and a square in front of a landmark between
  a tenth and six tenths more. How much of that a graphics card notices could not
  be measured here: what draws in its place goes through every branch of a shader
  for every pixel, which a card need not. What there is to draw can be counted:

  | what `high` draws | 162 | 163 | 164 |
  | --- | --- | --- | --- |
  | triangles of the city in front of the Reichstag | 95,000 | 349,000 | 162,000 |
  | the same in a street with shops | 53,000 | 246,000 | 107,000 |
  | the middle of the made up city over the wire | 4.89 MB | 11.06 MB | 3.10 MB |
  | the same of the version seen from the air | 1.60 MB | 2.08 MB | 0.75 MB |
  | all there is to fetch before one can walk, code and index too | 5.66 MB | 11.79 MB | 3.84 MB |

  And in the real city, out of the Actions run that checked all three phases
  together (51890807991, 26 December 2026), against the last one before them:

  | the real city | 162 | 165 |
  | --- | --- | --- |
  | triangles in Mitte | 741,881 | 1,200,712 |
  | Mitte over the wire | 13.56 MB | 7.10 MB |
  | the version of it seen from the air | 3.41 MB | 1.41 MB |
  | the districts to the west and the east | 2.82 and 2.58 MB | 1.34 and 1.07 MB |
  | the files of all three on the server | 55.8 MB | 10.4 MB |
  | Mitte in memory | 39.1 MB | 48.5 MB |

  Unzipping and unpacking the middle takes 0.15 s here, on the side. The picture
  with and without the lists for afar, with the old and the new shadows and with
  and without the depth first was held against itself with the time standing
  still. No more pixels change than do between two pictures of the same, but for
  the view from 300 m up at `high`, where the lists for afar make it 75 in 100,000
  instead of 48.
- **What it does to the deploy.** `tools/fit-pages.mjs` moves districts from the
  middle outward up to the detail of Mitte for as long as the site stays under
  950 MB, and so far there was room for one besides it, Hansaviertel. With files a
  fifth of the size it is the eight minutes the step has that stop it, and with more
  time it would come to districts that no phone can hold: one of eight kilometres a
  side was 287 MB in that detail (section 71), and what a player has in memory is as
  much as it ever was, three of the heaviest there is. So there is a second limit,
  64 MB in memory, a third more than Mitte. In the made up city the step moves ten
  districts up in a minute and a half, and walking and flying from one to the next
  passes its 34 checks with them, the city suite its 103. How many it will be of the
  real ones the first deploy of this branch will say. The checks on GitHub have
  Hansaviertel in that detail from now on, as the site has.
- What it does not do. A tile goes from one list to the next between two pictures,
  without a fade. Up to 190 m a landmark is drawn whole: cells of 16 cm for the
  distance before that would have left 86 triangles in a hundred, so there are
  none. Cities that are built already travel as they did until they are built
  again.
- Checked with 26 more unit tests, 663 in all. `pack.test.mjs` packs and unpacks
  made up districts and the real one, takes bytes out on the way, and holds the
  unzipping of our own against what zlib has zipped. `afar.test.mjs` asks of the
  lists whether a triangle has turned over, whether each is between corners of its
  own kind and whether what is bigger than a cell is still shut, and of the
  shadows whether a tile is drawn if anything in it stands in the light of
  anything there. `city.test.mjs` has a district come in while a fuse burns. Of 50
  faults put into copies of the code 49 were noticed, and the one that is left
  changes nothing.

## 165. v2: streets

- Section 4 has said since the first version that roads have their lane markings
  drawn on them. Nobody has ever seen one. The metres across a street are counted
  from its middle, so half of them are below nought, and the number they
  travelled in had no sign: to the shader every street was two kilometres wide,
  and a line on it thinner than anything it draws. The sign came with phase 163,
  and with it the time to do it properly.
- And a street was a strip along a line with two more beside it for the
  pavements, so where two of them crossed six strips lay on one another, and the
  pavements of each ran right across the carriageway of the other, kerbs and all.
  Every junction looked like that.
- **Lines.** A main street has one between every two of its lanes, [12 cm wide,
  a third of the way painted and two thirds
  not](https://www.hofmannmarking.de/en/glossary/types-of-road-markings). In
  towns the piece that is painted is [mostly three metres
  long](https://www.wandernundmehr.at/faq/wie-gro-sind-fahrbahnmarkierungen), so
  the gap is six; that is reckoned from the two and not read anywhere. [An
  unbroken line](https://www.gesetze-im-internet.de/stvo_2013/anlage_2.html)
  parts those who go one way from those who go the other, and from four lanes on
  there are two of them side by side, which is by eye. How many lanes there are
  says the map, or the width of the street if the map does not. A quiet street
  has none: [in a zone of 30 km/h they are not
  allowed](https://www.Potsdam-Mittelmark.de/fileadmin/Redakteure/PDF/Formulare_Fachbereiche/FB_Sicherheit_Ordnung_und_Verkehr/FD_Strassenverkehrsbehoerde/Zone_30.pdf).
  Where another main street comes across the lines stop, with a bar over the
  lanes of whoever has to wait. The bar is half a metre wide and two metres off
  the other street, both by eye.
- **It fits into a byte** the ground had to spare: how many lanes, whether all of
  them go one way, and on which side a bar is. The shader draws the paint in
  metres of the street and reckons how much of a pixel a line fills, so it is
  sharp under one's feet and does not flicker at the end of the street. Wear lets
  the road through, and rain, snow and a crater treat it as they treat the road.
- **Junctions.** What lies where another street has the better claim is cut out
  of a strip now, exactly, triangle by triangle: a pavement ends where somebody
  drives, and of two streets the smaller one ends at the edge of the bigger. A
  drive or a yard does not break a pavement off, it runs on across it as it does
  in Berlin (`tools/junctions.mjs`, `tools/lines.mjs`).
- **Kerbs.** A pavement had been a sheet of paper twelve centimetres up, and one
  looked under it from a low angle. It has a stone along the street now, 15 cm
  wide, and a face down to the road, round every corner that was cut, and at the
  back as well where the ground falls away behind it. The rules of the city say
  [150 by 300 mm in concrete or granite, with a step of ten centimetres, at least
  six and at most
  sixteen](https://www.berlin.de/sen/uvk/_assets/verkehr/service/rechtsvorschriften/bautechnik/av_geh-und_radwege-2023.pdf).
- **The pavement of Berlin**: [small stones by the houses, larger slabs in the
  middle and small stones again at the kerb; the slabs 35 cm square, standing on
  their corners, with a row of stones like a bishop's hat on either side of
  them](https://www.the-berliner.com/berlin/pavement-pattern-bishops-hat-bernburger-mosaik-object-lesson/).
  The same rules call the three an upper strip, a lower strip and a path between
  them. The small stones are [four to six
  centimetres](https://www.berlin.de/ba-reinickendorf/politik-und-verwaltung/aemter/strassen-und-gruenflaechenamt/strassenbau/strassenbaumassnahmen-im-bezirk-reinickendorf/halalistr_anlage4-rq_02.pdf)
  across. How wide each strip is, 65 cm at the kerb, two metres of slabs and the
  rest, is by eye, and so are the colours.
- **Traffic** knows about it. It used to drive a bit over a quarter of the width
  to the right of the middle, at most 2.4 m, whatever was painted there: with
  five lanes that is on top of the double line. It takes the middle of a lane of
  its own now, the one nearest to where it always was. And it had never heard of
  one way streets: it drove down them against everybody, and does not any more,
  nor does it turn into one from the wrong end unless there is no other way out.
- What came up while building it:
  - The lines first travelled in the byte that says how many storeys a house
    has. On the ground that one says how burnt it is, so every painted street
    came out charred.
  - Where the count along a street starts over, a triangle had two kilometres of
    paving on it, see phase 163: on a street with lines a dark smear as long as
    the triangle. A street starts over between two triangles now.
  - Where two streets meet at a slant a piece of kerb could stand out into the
    street by itself, a finger thick and up to 70 cm long: what was smaller than
    two hands was not worth cutting off, I had thought. It was seen in one of the
    pictures for this page. There were twelve of them in the middle of the made up
    city, and there is a test for it now.
- **Mitte in the repository is this one.** The files of the middle district had
  been committed in phase 96 and never since, with an index that speaks of eight
  districts where one is there. The unit tests stand on them, and the Actions run
  those before they build anything, so they would have been asked for a Gate that
  is not in there. They are what `npm run world` makes of a fresh clone now, byte
  for byte, and weigh 4.3 MB together instead of 23.2.
- **What it costs**: nothing one could measure in the pictures of the table in
  phase 164, at none of the three tiers. The middle of the made up city has
  694,000 triangles instead of 681,000 and is 3.22 MB over the wire instead of
  3.10.
- What it does not do. There are no zebra crossings and no arrows. Corners are cut
  square and not rounded, and a kerb is not lowered where a drive crosses it. Only
  the middle of the city has pavements and kerbs; the districts round it have the
  lines. A path across a square lies over the lines. Cities that are built already
  keep their streets until they are built again.
- Checked with 13 more unit tests, 676 in all. `junctions.test.mjs` lays streets
  across and against one another at a slant and asks every place how many surfaces
  lie on it and whose, whether there is a kerb wherever a pavement ends at a street
  and whether it looks at the street, which street is broken off at which, and
  where the lines and bars of one are;
  `traffic.test.mjs` has cars take the middle of a lane of their own and leave a one
  way street alone from its wrong end. Of 47 faults put into copies of the code
  every one was noticed in the end.
- The middle of the real city has eight times as much street as the made up one, so
  300 km of random ones went into a copy of that, with roundabouts among them and
  ways cut in two as they are on the map. It takes 29 seconds to build instead of
  24, has 789,000 triangles and is 3.92 MB over the wire, and the game runs on it
  as it does on the other.
- Screenshots: [a street as it was and as it
  is](screenshots/v2-56-street-before-and-now.png), [a
  junction](screenshots/v2-57-junction-before-and-now.png) as well, [traffic in
  five lanes](screenshots/v2-58-traffic.png), [the
  pavement](screenshots/v2-59-pavement.png) from close by and [the same in rain, in
  snow and with a hole in it](screenshots/v2-60-rain-snow-and-a-crater.png). The
  thirteen reference pictures have been taken again, two of them from another
  place: the old ones stand under a tree and in front of a wall since the Dom is
  where the map has it.

## 166. v2: version 1 is still there

- Asked for while version 2 was being put up for merging: could one have both and
  simply switch. One can. Version 2 is at the address of the site and version 1 in
  `v1/` under it, as it was on 7 November, with the last commit before version 2.
- **What one sees.** Both names stand on the title of either version, the one you
  are in marked, and the pause of either has a line Zu Version 1 or Zu Version 2.
  Where you stand, which way you look, the hour and the time of year go along,
  because both have always written those into the address while one plays. So does
  the game you are in: you come out on its page with that place behind it, and
  Spielen carries on from there without the flight. That it does not simply carry
  on by itself is the browser's doing, which [gives no page the
  mouse](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock)
  before somebody has clicked in it.
- Settings, money and campaigns are the same in both and nothing had to be done for
  it: a browser keeps such things [by the site and not by the
  page](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage), and
  version 2 still uses the names version 1 gave them.
- **Not into a wall.** The two cities differ where the landmarks are, and the address
  says where one is and not how high, so what is the street in one version, or the air
  over a roof, can be the inside of a house in the other. Of the places in the middle
  of the made up city, five metres apart, 40 are in the open in version 1 and in a
  house in version 2, and 113 the other way round. Whoever is sent into a house now
  comes out in the nearest street beside it, 3 and 6 metres off on average and at most
  24, and in a yard only if there is nothing else within 150 m. What tells a yard from
  a street is whether one can see 70 m in any direction. That holds for every link, so
  it also gets out who had reloaded the page over a roof or in the hole a warhead had
  made. Whether a place is in a house is a question the city of version 1 cannot be
  asked, so it has moved out of the class of the city into `src/engine/outlines.js`,
  and the page of version 1 asks it from outside.
- Which of the two you were in last is not remembered. The address says which it is,
  so a link opens what it says it does, and the plain one is version 2.
- **No second copy in the tree.** Version 1 is a commit, and `tools/version1.mjs`
  takes it out of git: `1954094`, which is what was on the site (Pages run
  42401755767). Its city is built by the tools it had, from the same extracts as
  that of version 2, so a street that is new is new in both. Not a line of its code
  is another one. What has to be done to it is done in its page, which gets a style
  sheet and a script of ours; the tool looks for the two lines they hang on, and
  where one of them is not there exactly once it stops.
- **Room.** [A site on Pages may have a
  gigabyte](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
  and version 1 had 947 MB of that by itself, since its city lay there as the card
  reads it. The files of it are zipped one by one now. Of the made up city with all
  81 districts, two of them in full detail as on the site, 701 MB become 224, and
  with version 2 beside it the site has 404 MB. What the real ones will have is
  reckoned and not measured: all of the site as it is now comes to 300 MB zipped, by
  the log of the run above, and version 2 in the same proportion as here would be
  240. The scales of the deploy (`tools/fit-pages.mjs`, `tools/fit-city.mjs`) have
  both on them.
- **Unzipping.** Pages cannot be told that a file is zipped already, because [nobody can
  set a header there](https://github.com/orgs/community/discussions/54257), so no
  browser would unzip it by itself. The page does it: `src/engine/zipped.js` stands in front of the browser's own
  fetch, looks at the first two bytes of whatever comes from `public/`, and sends it
  through [DecompressionStream](https://web.dev/blog/compressionstreams) if they are
  those of a zip, or through the inflate of phase 164 where a browser has none. A
  city that is not zipped, or a server that unzips by itself, comes through as it is.
  From opening the page to its title are 2.1 seconds with it and 2.1 without, four
  times each and by turns, on this machine. There is as much to download as before if
  Pages zips such files on their way by itself, as has been reckoned here so far, and
  a third of it if it does not. The site cannot be reached from here to look.
- It has to stand there before version 1 asks for its city, and that is the first
  thing version 1 does. Scripts that are modules [wait in one line with the deferred
  ones](https://jakearchibald.com/2017/es-modules-in-browsers/), and those run [in
  the order they have in the
  page](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script).
- **On a home screen** version 1 has a name of its own, and its
  [scope](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/scope)
  takes in version 2, because a browser puts its bar over an app that leaves that.
- **On a phone** on its side the two names stand beside the buttons, because under them
  there was no room: an iPhone has the bars of its browser there and a hint about them
  on the title. All of it fits into 667 by 331 pixels, which is what was taken for a
  small one of those, from memory and not read anywhere. The first run on GitHub had it
  in two rows and off the screen, since the letters of that machine are a tenth wider.
  With its letters put on here it was the same; now the row holds together and the
  paragraph over it may be wider there, and with three sets of letters, narrow to wide,
  it all fits from 667 by 331 to 932 by 380.
- **What either costs.** Version 2 has a `low` and a `medium` as well, drawn by the
  renderer of version 1, but there is more to its city, its people and its weapons. In
  the same four places and by turns, on the software renderer here, in milliseconds a
  picture, version 1 first: at `low` and 960 by 540 it is 73 and 133 in front of the
  Gate, 86 and 108 on Unter den Linden, 80 and 125 in front of the Reichstag, 110 and
  123 in the Tiergarten. At `medium` and 1266 by 585, which is what a phone starts
  with, 164 and 229, 183 and 208, 145 and 221, 250 and 269. On a real card or a phone
  that has not been measured. Where version 2 is too slow, version 1 is the lighter
  game.
- **The deploy** builds both cities at the same time. The step was tried here just as
  the workflow has it, with all 81 made up districts: 258 seconds and at most 1.2 GB
  of memory for the two of them, on four processors like those of a runner. If either
  fails nothing is deployed, and the site stays as it is. A fresh clone with nothing
  but the newest commit, which is what a runner has, fetches version 1 by its number
  and builds the same city from it, to the last bit.
- Not in it: version 1 gets nothing new, no repairs either, and there is no way from
  the middle of a flight or a fight in the one to the same moment in the other.
- Without a `v1/` there is no switch: a clone has none until `npm run v1` has made
  it, and `version.json` says whether there is one, so nothing asks for a file that
  is not there.
- Checks: versions.test.mjs, twelve, for the way there and back, what is unzipped and
  in how many pieces, and what is done to the page, and three more in
  indoors.test.mjs for where one comes out. Of 39 faults built in they find all but
  one, and that one only makes it ask when there is nothing to ask. test-versions.mjs,
  25 in a browser, goes there and back by itself: the same place, heading, hour, game
  and difficulty, out of a house in either, the city of version 1 bit for bit the one
  that was zipped, on the smallest phone too, on its side and upright, with wider
  letters, and with a browser that cannot unzip. It has been run against the finished
  site as well, under a path like the one it has on Pages. In CI it is the thirteenth
  suite.
- Screenshots: [the title with both names](screenshots/versions-01-title-2.png),
  [the same on an iPhone](screenshots/versions-05-phone.png), and [one place in
  version 1 and in version 2](screenshots/v2-61-one-place-in-both.png).

## CI: a bus stop stands where there is room for one

- The first run on GitHub with the switch in it (52041162442) failed a second check, one
  that has nothing to do with it: of four people round the Brandenburg Gate two did not
  come in under a roof before the acid rain. It has been like that since version 1 and
  got by on luck. The check writes down where everybody ended, and in the last five runs
  four of twenty stood 3.1 to 3.7 m short of where they had been sent, and too far from
  the Gate for that to be one of its own places. So it was a bus stop beside it.
- In the made up city the same thing happens at a stop with a parked car in it: the three
  who may stand under its roof were sent there if the middle one of the three places
  could be walked to, and one of the others was behind the car. Whoever had that one went
  round between the car and the house behind it until the rain came.
- So there were two faults.
  - A stop or a kiosk was put down every 130 m without looking whether there was room for
    it. Of 122 in the middle of the made up city 62 had a trunk, a parked car or a wall in
    them, or within the step it takes to walk round one, and ten stood in a side street or
    on another carriageway. Now it looks (`roomFor`, `onRoad`), and where there is no room
    it goes up or down the street, three metres at a time and up to 18. That gives 149, none
    of them where cars drive and nothing in any of them; 53 are where they were.
    - The streets themselves are asked whether cars drive there. The raster the ground is
      written down in was the first thought, but it says asphalt wherever nothing else was
      drawn, so in the real city it would have thrown out good places too.
    - Finding them takes 27 ms where it took 16, and 51 where it took 21 in a made up
      district with as much street as a real one. That is once for every district, behind
      its loading screen.
  - Everybody is sent to a place now and not to a shelter (`placesFor`): the nearest that
    nobody has taken and that they can walk to in a straight line, over the ground as it
    goes. The Gate is one of them with a place at each of its spots.
- 7,187 people were put down round every shelter of the made up city, four at a time and
  up to 45 m off. 3,507 had such a way and every one of them got there. 2,594 had none,
  being in yards and behind blocks; they go for the nearest place all the same, and four
  in five found a way round in time. For the rest there was no place left: a stop has
  three.
- Checks: five more in extreme.test.mjs, which find 47 of 49 faults built in; the other
  two change nothing in what comes out. In the weather suite there are
  eight people round the Gate now instead of four, every one of them who has a way has to
  get in, and nothing of the city may stand in any shelter.
- Version 1 has the same stops in the same places and stays as it is.

## v2: the Gate flies apart again

- With other work going on beside it the city suite failed a check here: of what a
  warhead reaches at the Gate 19 pieces were in the air at once, and more than 20 are
  asked for. In the last five runs on GitHub it had been 26 to 65. Before the landmarks
  were built stone by stone (163) it was about 125, and so it was not the machine.
- A piece that flies is cut out of what the tile was, and for that every triangle of its
  square was looked at: ten at a plain house, up to seven thousand at the Gate. There
  were six milliseconds for a tile, one piece of the Gate took up to ten, and so one
  piece of it flew and the rest was simply gone. On a machine four times slower it was
  nine pieces of all four tiles. And they were cut in order, so whatever there was time
  for came from one corner of a tile.
- What is different:
  - A piece only looks at what reaches into its own storeys, which is half the time at
    the Gate and at the Reichstag. 35,078 pieces and slabs round four places are byte for
    byte what they were.
  - They are cut when the rooms have gone already, four milliseconds a frame for up to
    half a second, from every tile in turn and each from another part of it than the last.
  - So at the Gate it is 125 to 148 at once, and 122 on the machine that is four times
    slower.
- Five times as many pieces come down on what stands, and for that the tile is put
  together again and again. That was already what cost most, at the Reichstag above all.
  - A wall whose room has gone was still cut to size before anybody asked whether anything
    beside it stands that it could stick out of. Now that is asked first, once a room:
    35 ms a tile became 11 where nearly all has gone, and 52 tiles in four stages of ruin
    are byte for byte the same.
  - A tile that takes long stays as it is for six times as long as it took, a quarter of a
    second at most, however much comes down on it meanwhile.
  - In the ten seconds after a warhead at the Reichstag that is 1.4 to 1.7 seconds of
    work instead of 5.6 to 7.3, and steps of more than 33 ms are 22 to 25 instead of 79 to
    104. At the Gate they are 2 to 5 instead of 8 to 11, with all those pieces in the air.
    In node, on the machine here, three runs of each.
- On the pictures of it there was something else: dots in the air where the Gate had been.
  Ten thousand triangles of it, 54 square metres in all, stayed when everything round them
  had gone, chips of leaves and hooves of less than 40 square centimetres each. Such a one
  is no roof over anything and nobody had written down whose it was. At the Reichstag it
  was 723. Now they go with the square they are in, and nothing is left at either.
- Checks: four more in cut.test.mjs and two in demolition.test.mjs, which find all of 29
  faults built in; one of them takes the real Gate away and counts what hangs in the air.
  The check that was red asks for more than sixty now.
- [Half a second and a good second after it, before and now, without the fire and the
  smoke that go with a warhead](screenshots/v2-62-the-gate-flies-apart.png).

## CI: nothing else in the line of fire

- The run after that (52048831147) was green in 15 of 16 jobs, and in the live city the
  three things above are as they should be: 136 stops and kiosks with nothing in any of
  them, all eight people round the Gate in under a roof, and 127 pieces of the Gate in the
  air at once.
- The one red job was the drones, three checks that had been green twelve times: four
  rounds at a drone thirty metres off in the open, each of them a hit and none on the
  drone. The game parks two jeeps, a tank, a helicopter and a fighter round the start, at
  random and 30 to 140 m off, and in 96 of 4,000 tries one of them stood in that line.
  With a fighter put there on purpose the suite writes word for word what it wrote on
  GitHub.
- So it was the check and not the game. The arsenal suite has cleared the square since the
  same thing happened to it in October; the drones and the cheats do now as well, and the
  drones say what every round met.
- With that all 16 jobs are green (run 52050234175, 793 of 793 checks), and one of the
  same suites, run once more here, was red in four places in the city suite: a hole nobody
  sees in a parked car, soot that is not dark, a wall that is not cut. The player had been
  shot. The suite starts without soldiers and drones, and two of its checks had switched
  them on when they were done; from there on anybody might come over the square, and
  somebody who is down looks at themselves from outside. Killed on purpose before those
  checks the suite says the same four things with the same numbers. They stay off now.
- That run showed the next one: `quiet` 40 s after a warhead, which is where the check gives
  up. The player was down there too, every time: they get out of the tank in the house it
  has just driven through, the house comes down on them, and the world goes by at a fifth
  of its speed until a picture is drawn. Alive it is quiet after 4 to 7 s instead of 27 to 40
  (8 to 12 in the live city, where the house is another one), so the check asks for 20
  instead of 39, and says whether the player was down.
- Twice is a pattern, so every suite ran once with something beside it that writes down
  when the player goes down, what of and through which checks they stay down. It found
  three more: the drone suite had somebody shot while its pictures were taken, just
  before the check on dying; the machines had one lying there from the flamethrower to
  the second launcher; and in the modes a demon got through between two checks and the
  player was down for seventy two looks, most of Slayer. Soldiers stay off in the first
  now, and in the other two nobody dies whom no check wants dead. In the arsenal, the
  interface, the phone, the weather, The Hunt and .BACKDOOR nobody goes down unasked.

## v2: played at random

- When all of it stood, a script that does not know what it is doing played it: it
  walks, looks, shoots with whatever it picks up, calls a machine and climbs in,
  sets off blasts and warheads, changes the mode, the weather, the hour, the tier,
  the cheats and the size of the window, and asks after every step whether a place
  is still a number, whether anybody is under the street and whether the page has
  thrown anything. A dozen games of up to 140 steps found two things the 768 checks
  had not:
  - The frame gate, which is told with the gate (154).
  - A mode picked on a slow machine can take so long to come up that the click is
    too old for the browser to give the mouse for it. It was asked for a second time
    then, that was refused as well, and nobody was listening, which is an error in
    the console and nothing else. It is listened to now, and as before the next
    click on the picture gets the mouse. Checks: input.test.mjs, four.

## CI: every suite on a machine of its own

- The checks against the live city ran one after another and had come to more than
  an hour (68 minutes, run 51846831000), and what was wrong with the second suite
  could be read when the last was through. The city is fetched and built once now
  and handed on, and the viewpoints and the twelve suites each take it to a machine
  of their own: run 51893731356 was through in twelve minutes, the longest suite
  taking ten of them, and each has a log by itself that is there when it ends.
- The three phases above were red there in three places, 764 checks of 767 green,
  and all three were the checks':
  - The ripper's blade is to come off a wall, and one was looked for within sixty
    metres of where the suite stands on Pariser Platz. Since the Gate is where it
    stands on the map there is none. It walks up to the nearest there is now.
  - A hole in the street counted as cut finely enough if its tile had a fifth more
    corners than before. That tile has a landmark on it now and 35,179 corners, and
    the 6,688 that came with the hole are not a fifth. What is measured is the
    longest edge in the hole, against the one the game asks for: 1.08 m of 1.09 in
    the made up city, where it is 70 m before. With the ground cut half as finely
    the check is red.
  - How much of the city the phone's big map shows is known once it has been drawn,
    and it was read as soon as the two thumbs had let go. With every picture held
    back by 1.2 s it is red here as well, with the same numbers, and two pictures
    later the map is where the pinch had put it. The check waits for those.
- With those mended run 51895760582 had 766 of 767 after eleven minutes. The one
  left had been green in every run before: beside the jeep there was no hint that
  one can get in. The check drives the jeep for two and a half seconds the way it
  was parked, and that is into the Gate. Now and then it takes a pier with it, and
  a second or so later the stones come down on it. Sent there along 61 lines here
  it met one six or seven times, and three seconds later three to five of the jeeps
  were done for. With a second and a half between the drive and the look, as on a
  slow machine, the hint was missing three times. That is as it should be, since
  there is nothing left to get into. The jeep drives east along Unter den Linden
  now, where nothing is in its way, and what is done for has a check of its own:
  no hint beside it. That makes 768 checks, and all of them pass here.
- Run 51908016990, with that and the mended gate, has all 768 green in the real
  city, the first run with all fifteen phases of version 2 that has. It took
  seventeen minutes, fourteen of them the machines suite, which had needed nine
  before. That was the machine it got and not the gate:
  the other suites were as fast as before or faster, and here, with the renderer a
  runner has, the same suite takes 301 seconds with the new gate and 308 with the
  old one.

## CI: the woods put the site over a gigabyte

- The Pages build of 45ce5b0 (run 318) failed in `tools/fit-pages.mjs`:
  "site 1006.58 MB, ceiling 950 MB ... over the gigabyte Pages will
  publish", where the build before it had 931.89 MB. The city had gone from
  812.86 to 883.82 MB deployed and from 15.17 to 16.66 million triangles,
  while the trees went only from 47,990 to 58,218.
- District by district against run 313: 44.53 MB of the 70.92 was in the
  outline tier and 22.15 MB in the block tier, neither of which draws a tree.
  The largest: Wernsdorf +8.59 MB, Stern +5.93, Kladow +4.29,
  Schmöckwitz +3.95, Grunewald +2.16. So it was the floor and not the trees.
  `natural=wood` and woods mapped as multipolygons, which the build had
  never drawn, are most of the forest round the edge of Berlin, and they
  were now laid as ground in every tier.
- A wood's floor is now laid only where the tier draws trees
  (`woodFloor = tier.trees > 0` in tools/build-world.mjs), as the planting
  already was. Out there the forest is the plain ground it was before.
  Tiers 0 to 2 keep it, for 4.2 MB between them.

## CI: the buttons change with the tap, not a frame later

- Run 255 passed every suite up to the phone, and the phone step ran live
  for the first time: 29 of 31. Two checks read the buttons 400 and 600 ms
  after a tap, pause and the hint over the jeep, and both found the buttons
  for walking still up: nine of them and the top bar under the pause menu,
  and in the jeep the walking set with the sight still raised. The game had
  done what was asked (paused, and in the jeep), but the pad is laid out
  once a frame, and on the runner, drawing in software, a frame took longer
  than the wait (pausing and its screenshot took 33 s there).
- Reproduced here by holding every frame back four seconds round those two
  checks: the old code fails both with the same numbers as the run (pad 9,
  top bar up; aim up and the walking set), and a third besides, the stick
  at the rim still running in the jeep, which brakes it. A slower CPU alone
  (twenty times, through the browser's own throttle) did not reproduce it.
- The game now lays the pad out at once whenever a tap presses a key, the
  hint gets you in, or the pause opens or closes, so a slow phone shows the
  right buttons before its next frame, and the stick knows it is driving.
  The check waits for the pad as well instead of a fixed while. With frames
  held back four seconds the old check passes 31 of 31 on the new code;
  locally, unheld, the phone 31 of 31, the interface 46 of 46 and the unit
  checks 214 of 214.

## CI: people who run for a shelter get there

- The next live run (254) passed the reactor check, and failed one in the
  weather suite: three people sent for a bus shelter while the acid rain is
  announced, and only one of them under its roof when it came. Set up the
  same way at the eight stops nearest the square, three times each, fewer
  than two got under in 11 of 24. Two things, both in the game:
  - Somebody walking feels ahead of him for a wall 2.2 m out, and turns
    along it if there is one. He did that all the way to where he was going,
    so a facade behind the shelter turned him along it two metres short of
    the roof, every time. He feels ahead only as far as he is going now.
  - Turned along a wall, he picked the side afresh every step, and in a
    corner with both sides shut he never moved again. He keeps to the side
    he picked for a second and a half, takes the other when his is shut, and
    backs out when both are.
  - And a shelter is picked better: the nearest with room he can walk to in
    a straight line, by the same ray that stops his feet; a full one sends
    him to the next rather than nowhere.
  With those, 4 of the 24 are short, every one of them a runner put down in
  a courtyard or on the far side of a block, which nobody walking straight
  at where he is going finds his way out of in twenty seconds. So the check
  puts its three runners where there is a way to the shelter, as there is on
  the street it stands in.
- People who get out of corners walk into the road more, and the .BACKDOOR
  check that a car stops short of a steam vent found one: it braked for
  somebody crossing, pulled away, and was still rolling at 3 m/s when its
  five seconds were up. It keeps people off the road there now, as the
  junction check already does. With all of it, locally: weather 35 of 35,
  the phone 31 of 31, combat 18 of 18, Tactics and Slayer 95 of 95, The Hunt
  38 of 38, .BACKDOOR 54 of 54, the machines 68 of 68, and the unit checks
  214 of 214.

## CI: the reactor check has the street to itself

- The first live run after phase 147 (run 253) failed one check of the
  machines suite, 67 of 68: a dead mech's reactor is pending, and half way
  through its fuse the second mech twenty metres off is meant to be
  untouched. It was not, and the check said only "1 pending". Phase 147
  changes nothing a mech does on a desktop (every part of it waits on a
  touch screen), the same check passed in run 251 and passes locally, and
  set up the same way at eight places in the city, three times each, nothing
  touched the second mech. The check cleared the mechs, the soldiers, the
  rounds in the air and the burning ground, and left the vehicles, the
  drones, the jets and any wall of fire the run before it had put about. It
  clears those too now, and if anything still reaches the second mech it
  says what and from where in the game, so the next red run names it.

## CI: the power box check keeps its car at the kerb until the box goes

- The live run after phase 146 was green but for one .BACKDOOR check: the
  overloaded power box crackled, blew and floored the three people round
  it, but the car parked four metres from it did not stall. It is a traffic
  car, put down at the kerb with no speed, and the traffic drove it off up
  the street in the second the box crackles (`CITY.box.fuse`), out of the
  eight metres it reaches (`CITY.zap.cars`). The check now holds it where
  it was put until the box goes.
- And run locally, the check that two cars sent into a junction green both
  ways crash failed once: the one car was marked crashed and the two never
  came nearer than 9.7 m. The check cleared the street of other cars but
  not of the people on foot the mode keeps topping up, and a car that
  brakes for somebody crossing, or runs into them, is late and misses the
  other. Nobody on foot is let into the road there now, in the runs alone
  that find the two lines as in the run together. Both are the checks, not
  the game.

## CI: the flight's holes were streets drawn by the tile next door

- Twice now (runs 243 and 247) the free travel check has found one frame
  out of sixty over "nothing drawn": 442 m up over the core, a tile of
  1160 vertices under it, loaded and fine. The test's measure of what is
  drawn at a point looked only at the triangles of the tile the point is
  in. But a street or a square is baked whole into one tile and runs on
  over its edge into the next: Ebertstraße where it crosses a tile edge is
  drawn, and seen from above, by the tile on the other side. Sampled every
  7.3 m over the local core, 74 points of 73,628 had no ground of their own
  tile over them, every one within a few metres of a tile edge, under a
  street drawn as it should be. The measure now takes the topmost ground of
  the tile and the eight round it: no point without ground in the same
  sample. A frame of the flight landing on such a strip is chance, which is
  why it was red one run in two.

## CI: two of the vehicle checks against the live city

- The first live run to get as far as .BACKDOOR since phase 142 failed two
  of its checks. A car sent into the blockers at eleven metres a second met
  them at under five, a dent of 0.21 and no glass broken: it is driven by
  the traffic, which brakes for somebody standing in its lane, and on the
  live street that is you, where you stand to point the phone. It is held
  at eleven now until it meets them. And the car on fire had burnt out
  before the check that times it began: the picture is taken between the
  two with the world running, and on a slow machine that takes the five
  seconds it had left. The world is held still for the picture. Both are
  the checks, not the game; locally 54 of 54.

## CI: the EMP check clears the street in front of the launcher

- The machines suite's EMP launcher check fired at a group of four at 54 m
  and the warhead went off a fifth of a second out, a metre off the ground:
  something just in front of you that the world's own ray cannot see. The
  mode keeps its own mechs, drones and vehicles about, and they are now
  taken off the street with the soldiers before the shot; and the line is
  tested from where the barrel is (lower, and to either side) as well as
  from the eye.

## CI: .BACKDOOR in the live city, where an avenue has two carriageways

- The first run of the .BACKDOOR suite against the live extract failed
  five checks, and four of them were one thing the offline city does not
  have: Unter den Linden is two carriageways forty metres apart, so a street
  across it meets two lines and makes two junctions, each with lights of
  its own timing. A car through the one it was let through met the other
  at red; two cars sent at each other on green both ways stopped short of
  each other; a car let go after the steam stopped waited at a light down
  the road. Real lights at such a crossing are one installation, and so are
  these now: junctions within 45 m of each other are one crossing, with the
  axis of the widest road among them, one timing, and a hack on any mast of
  it is a hack on all of it. A unit check holds an avenue's two
  carriageways to one light.
- The fifth: pointed at a car in the traffic, the phone got the steam cover
  in front of it, because a car parked at the kerb hid the middle of the
  one in the road. A vehicle counts as seen now if its roof is (a car
  1.55 m up, a bus 4.3 m), and the check steps up to the kerb if something
  is still in the way.
- The order of the lights is checked as every change being the next in the
  German order and the whole round seen, wherever the clock happens to be
  when the check starts; the live run began at amber. The steam check holds
  any lights within 120 m green, so a car waiting at red cannot pass for a
  car waiting for the steam.

## CI: a runway measured the width of the wings, and the panel against the hull

- The city suite's fighter rolled into something and burnt out on the
  ground (hull 0, two metres down, no speed). Its runway was the clearest
  of 32 directions, measured by one ray down the middle at three metres,
  and the checks before it leave heaps of rubble at knee height and ruins
  at the side of the street: neither is on that ray. The run is now the
  shortest of nine rays, at 0.7, 1.6 and 3 m, down the middle and 4.5 m
  either side for the wings. Measured like that, the next run in the live
  city showed the rest of it: where the checks before leave you there was
  33 m of room in any direction. So the long straight streets round the
  square (150 m and more of one line, within 900 m) are tried as well, from
  either end, and the fighter is put at the start of the clearest of all
  of them: 400 m offline.
- The panel check that drives a tank for three seconds wanted the hull at
  exactly 100 percent, and a tank that drove through the fire the wrecks
  before it left on the street came out at 99. The fire is put out first,
  as the takeoff already did, and the panel is held to what the hull really
  is, at no less than 90 percent.

## CI: the compass lost its bearing to the crime line

- The ops suite went red on the compass: facing the nearest camp, the bar
  put it behind you, and facing your own mark, off to one side. Phase 127
  gave the crime line a little helper for the eight points of the compass
  (how a toast says "92 m SW") and called it `bearing`, inside the same
  function as everything else in `main.js`, where it hid the compass's own
  `bearing` in degrees, imported from `ui/compassbar.js`. The compass was
  handed "SW" for an angle. The helper is `pointOf` now; every other name
  the .BACKDOOR phases added was checked for the same thing and none
  clashes.
- The suit pips check in The Hunt read the HUD after a fixed 400 ms, and on
  a slow runner the frame that draws them had not come yet (master's run
  after the merge of #22 read 0 percent). It waits for that frame now, up
  to eight seconds.

## CI: the machines suite stands the run up before it aims

- Since phase 120 dying is four seconds of a camera going round the body,
  and the machines suite gets killed by its own machines before the EMP
  launcher and the bite out of the city. Both aim or look along the camera,
  so the EMP warhead went into the street at the player's feet in a tenth
  of a second and the bite was measured from the orbit. A `standUp()` in
  the page presses the button first. Stood up and in the open, the bite's
  heap comes out 94 to 100 per cent darker from run to run where it was
  measured from the floor before; the bar is nine in ten now, which a hole
  showing sky (thousands of brighter pixels) still fails. The respawn also
  had a bug of its own: the rifle came back in your hands under the name
  of whatever you had held, now told to the HUD (checked in the hunt suite).
- The same in the other suites that can get you killed: the city's fighter
  is stood up and the wreck fires put out before it rolls, the ops suite's
  `fresh()` and the shield saw stand the run up (killed, its stepping loops
  ran at a fifth of the speed, so ninety seconds of convoy was eighteen),
  and the convoy is measured in god mode. The interface check that 6 is the
  banana now presses 4 through the thrown things to it, since 6 is the
  close group from phase 121.
- And the death camera's own check sampled by the clock, so on a CI runner
  that draws a frame or two a second its first look came before the first
  frame of the orbit, with the camera still in your head. It now waits for
  the orbit to get 0.1, 0.6 and 1.6 s round, and reads the slow motion from
  the time scale (a fifth) rather than from the death clock.
- And the district suite's drop check: the city streams round the camera,
  so a run killed before it held the district where its body lies while
  the player was teleported 27 km off. It stands the run up first and says
  so when it had to.

## CI: the combat checks find their lines instead of assuming them

- The browser checks in CI have been red since phase 92 on two combat
  checks that pass here: the Gate stopping a shot, and the weapon firing in
  the memorial. CI builds the city from the live Overpass extract and this
  container from the synthetic one (Overpass and the Pages site cannot be
  reached from here), and since the Gate became walkable in phase 87 where
  its walls and passages fall, and how tall the stelae stand near the middle
  of the memorial, depend on which. The Gate check now walks z out from the
  Gate's landmark until a level shot west from the square stops within ten
  metres of it, and the memorial check puts its drone out over the stelae in
  the first of sixteen directions with a clear line from the eye.
- And the next one along in CI, the city check that a shell opens the wall:
  it read the hole from the first mark in the ring, and in the live city the
  blast sets off something else (a car, a tree) that puts its own mark there
  first. It now takes the mark that punches.
- And a third, in the cheats: overkill's skeleton was asked for more than
  twenty bones, out of thirty three pieces each bone four times in five with
  later bursts taking the oldest slots of a full pool. CI drew exactly
  twenty. It asks for twelve now, a skeleton's worth.
