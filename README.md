# SPREE|FALL

An open world first person shooter set in a real reconstruction of central
Berlin, running from a single link in a browser. You spawn on Pariser Platz
facing the Brandenburg Gate, and you can walk east down Unter den Linden to
Museum Island and the Fernsehturm, south to the Holocaust Memorial and Potsdamer
Platz, and north to the Reichstag and the Spree. Reconnaissance drones hunt the
same streets, and every shot is traced through the real geometry of the city, so
a column of the Gate stops a bullet exactly where the column stands.

Every building, street, path, tree, river and rail line is generated from
OpenStreetMap data by a pipeline in this repository. The renderer, the physics,
the sound and the data pipeline are all written from scratch.

**No game engine. No 3D library. No runtime dependency of any kind.**

| | |
|---|---|
| Rendering | raw WebGL2, own shaders, own matrix maths, own scene graph; two renderers, one that a phone can run and one with weather in the sky, light that bounces and wet streets that mirror (see [Graphics](#graphics)) |
| Physics | own capsule character controller against a 2D segment world |
| Combat | own hitscan raycasting against the same world, own flight AI |
| Audio | raw Web Audio API, every sound synthesised at run time |
| Map data | OpenStreetMap, parsed and triangulated by our own code |
| Shipped as | one HTML file, JS modules, one bundle per district, no backend |
| Extent | Berlin, out to the city boundary, 1,718 km2 in 81 districts, one in memory at a time |
| Payload | the code, the index and the district you are standing in: 4.01 MB over the wire for the city built here, 0.73 MB of it the code; about 7.9 MB with the real Mitte in its place |
| Difficulty | easy, normal and hard, with shields that come back |
| Third party code at run time | none |

## Try it

```
npm install          # only Playwright, and only for the tests and screenshots
npm run fetch        # download the OSM extract for the box, cached in data/raw/
npm run world        # build public/world.bin and public/world.json
npm run serve        # http://localhost:8080/
```

`npm run test` runs the pipeline unit tests, `npm run verify` takes the fixed
screenshots in a headless browser and fails on any console error, `npm run
test:ui` drives the whole game layer through a real browser, `npm run
test:combat` fights drones in one and checks the damage, the cover and the
memorial's force field, `npm run test:versions` goes from version 2 to version 1
and back, and `npm run clip` records the walk. `npm run build` writes a `dist/` folder that can be copied onto GitHub Pages,
Cloudflare Pages, or any static host. There is nothing to run on the server.

A fresh clone has Mitte and nothing round it. Three checks, two in `npm run
test:districts` and one in `npm run test:cheats`, want to go into the district next
door: `npm run world:offline` makes all 81 up and builds them, in about five minutes.

### All of Berlin at full detail, on your own machine

The deployed city has the detail of Mitte in the middle and in as many districts
round it as the deploy gets done (see below). On a machine of your own every
district can be built at tier 0, with the block tier for the fast travel
flight to pass over:

```
npm run world:full   # fetch every district with the full set of tags, then build
npm run serve
```

| | |
|---|---|
| Fetch | two hours or so, nearly all of it waiting on Overpass; districts bigger than three kilometres a side are asked for in pieces |
| Build | about half an hour; the biggest district needs about 3.5 GB of memory |
| Disk | about a gigabyte in `public/`, reckoned from Mitte; it was five to eight before a district travelled packed |
| Browser | a desktop with its own graphics card; the game holds three of the biggest district at once, up to 1.5 GB |

The deploy builds the standard city and then moves districts up to tier 0 from
the middle outward, for eight minutes, as long as the site stays under 950 MB,
because GitHub Pages will not publish one over a gigabyte, and none that takes
more than 64 MB in memory, because a phone has to hold three of them
(`tools/fit-pages.mjs`). `--profile=` on `tools/fetch-osm.mjs` and
`tools/build-world.mjs` picks the city; `--tier=` and `--over=` set one
district by hand. A comparison of the same street at either tier is in
`docs/screenshots/tier-01-standard.png` and `tier-02-full.png`.

## The title

The start page is the name, a line on what this is, **Neues Spiel**,
**Grafik**, and the version and build it is (`Version 2.0 | build 263 |
24.10.2026 um 01:30`, Berlin time: the run number and the time of the Pages
build, or `dev` and the last commit on a local server). Neues Spiel lists the seven games (Berlin Phototour, Rise of
the Machines, Just a Walk, Tactics, Slayer, The Hunt, .BACKDOOR); picking one
opens its page with what it is, what can be set for it (the time of day it
starts at and the weather for every game, the difficulty where anybody is
shooting, an operation's settings), **Spielen** and **Zurück**. Zurück is
always one page back. The time of day and the weather can be set in the
cheat menu as well, at any time.

**Esc** in the street pauses: the world stops and a bar runs down the left
edge with **Weiter**, **Grafik**, all seven games (one click starts it where
you stand, with no title and no flight in) and **Hauptmenü**. Esc again
carries on.

### Version 1 and version 2

Version 1, the game as it was on 7 November 2026, is on the same site, in
[`v1/`](https://bjoern-sellnau.github.io/ld-spreefall/v1/). Under the buttons on
the title of either is **Version 1 | Version 2**, and in the pause of either
**Zu Version 1** or **Zu Version 2**. You come out where you stood, looking the
same way at the same hour, on the page of the game you were in; **Spielen**
carries on from there. Where the other version has a house in that place, you come
out in the street beside it. Settings, money and campaigns are the same in both.
Version 1 is the lighter of the two: on the processor here, which has to draw for
itself, a picture at `low` takes 1.1 to 1.8 times as long in version 2.

A clone has only version 2 at first. `npm run v1` takes version 1 out of the git
history, builds its city with the tools it had and puts it in `v1/`, a few seconds
for Mitte; from then on `npm run serve` has the switch, and `npm run build` takes
it along.

## Controls

| | |
|---|---|
| W A S D, arrow keys | walk, at 3.5 m/s |
| Shift | run, at 5.6 m/s |
| Space | jump onto kerbs and low walls |
| Mouse | look, with pointer lock |
| Touch | a stick on the left, look on the right, and buttons for the rest: see On a phone below |
| Gamepad | left stick walks, right stick looks, A jumps, L3 runs |
| P | photo mode: hides the interface, unlocks the clock, saves a PNG |
| M | enlarge the map, on the streets around you; click it to set a mark the compass points to, click the mark again (or right click) to take it off |
| N | sound on and off |
| H | help |
| Esc | pause, with every game a click away; Esc again carries on |
| 1 to 0, again for the next, or the mouse wheel | a group of weapons a key, in the manner of Half-Life: 1 rifles, 2 shotguns, 3 launchers, 4 thrown, 5 pistols, 6 close, 7 fire, 8 energy, 9 anti armour, 0 void |
| 7 8 9 0 | railgun, plasma rifle, flak cannon, splinter gun |
| Z | flamethrower, right mouse throws a wall of fire that runs across the ground |
| B | incendiary bomb |
| (anything thrown) | while it is in your hand a dotted arc shows where it will fly and a ring the size of its blast where it first comes down; warmer and brighter for the harder throw |
| X | EMP, which stops the machines where they stand |
| E, or right Shift | reflexes: the city slows and you do not; in The Hunt, E is the suit's cloak |
| Space while reflexes run | a leap, paid for out of the same meter |
| F5 F6 F7 | difficulty: easy, normal, hard |
| C | the cheat menu |
| F | get into the nearest vehicle, or out of the one you are in; a silent takedown on a guard who has not seen you; a finisher on a demon that reels. Getting out asks whether to rig the vehicle as a bomb: 1 a time bomb of ten seconds, 2 a remote one for T, 3 no. Out of a car or a tank at more than 8 m/s you dive clear out of the side (the side with room) and it drives on without you, foot still down, for up to fourteen seconds or until something stops it, and the question waits however far it has gone |
| R | reload; with the bow in hand, the head on the next arrow: plain, fire, poison or explosive |
| J | in Tactics and Slayer, the journal: every district, and the camps or nests given back, or given back harder |
| driving | W forward, S back, A D steer, Shift brake, left mouse fires; drive into a wall fast enough and you go through it |
| flying | it flies where you look; W S throttle (a fighter holds it), A D turn, left mouse the gun, right mouse rockets; a helicopter climbs on Space and comes down on Shift |
| F4 | debug overlay |
| V | free travel: pick a place on the map and fly there |
| Q | back to the weapon you had before; in The Hunt, the suit's armour |
| T | blow the C4 you have put down, and every vehicle rigged with a remote bomb |
| Left mouse, or RT on a pad | fire |
| Right mouse, or LT on a pad | aim down the sight; with a grenade, a banana or an incendiary in hand, the harder throw, 1.6 times as fast, nearly twice as far |
| G | holster the weapon, for walking and for photographs; in The Hunt, a grenade off the belt |
| Tab, or the middle mouse button, or R3 | hit with what is in your hands: the butt of a rifle, the grip of a pistol, the tube of a launcher; a knife, baton, bat or bare hands are swung |
| ^ (left of 1), or B on a pad | a kick; in the air, a flying kick |

| `spreefall.debugMode(n)` in the console | 1 material, 2 normals, 3 uv, 4 world position, 5 material id, 6 detail fade, 7 view distance |
| F1 F2 F3 F8 | quality tier: low, medium, high, ultra; it stays that way the next time (see [Graphics](#graphics)) |

### On a phone

On a screen that is touched and not hovered over the game puts the keyboard
and the mouse on the glass. Your left thumb comes down anywhere on the left
half and that is a stick: half way out walks, the rim runs (in a vehicle the
rim is full throttle, not the brake Shift is there). The right half looks, and
a drag turns you less the further the sight is zoomed in. Fire is the big
button in the bottom right corner, and a thumb that slides off it turns you
while you keep shooting. Round it, on two rings: aim (it stays up until you
tap it again), reload, jump, use, the weapon before and after, and hit. Further
out, what belongs to where you are: slow motion; the phone's two hacks (named
as the card names them) and the blackout in .BACKDOOR; armour, cloak, grenade,
visor and heat in The Hunt, and the draw weight with the bow; brake in a car,
rockets, up and down in a helicopter, rockets in a fighter, the rocket pod,
dash and view in a mech, and out;
and blow, while there are charges down. Along the top: pause, the map, the
cheats, and three dots with every other key: the number row, the weapons of
their own, the kick, travel, photo, the journal, sound, help, full screen,
quality and difficulty. Every button sends the key it stands for, so it does
what the key does wherever you are, and a check reads the game's key handler
and fails if any key has no button.

The hint over a vehicle or a guard is a button too. Both maps drag with one
finger and pinch with two, a tap sets the mark or the target, and each has a
close button. The title, the game's page (Spielen stays on the screen however
far its settings run), the pause, the cheats and the help fit a phone on its
side and scroll. Held upright it asks to be turned, and lets you play upright.
Spielen asks for the whole screen and turns it on its side where the browser
allows that, which Chrome on Android does and Safari on an iPhone does not; on
an iPhone the title says to add it to the home screen, where it opens with no
browser round it. A phone draws at no more than one and a half device pixels,
starts a quality tier down and holds at most half a gigabyte of districts.

![On a phone: the stick, the fire button and the rings round it](docs/screenshots/mobile-03-play.png)
![The three dots: every other key](docs/screenshots/mobile-04-drawer.png)
![The Hunt on a phone: the suit on the buttons](docs/screenshots/mobile-09-hunt.png)

Getting within 40 m of one of the twelve landmarks slides in a card with its
name and a sentence of history. Find all twelve and you get a completion screen
with the time taken and the distance walked. The URL always carries your
position, heading and time of day, so a link opens exactly the view you were
looking at.

## Graphics

There are two renderers in here. The first is the one this game was built
with: it draws every surface with its light on it, once, and a phone can do
that. The second came with version 2. It writes down first what every point of
the picture is made of, and works out the light afterwards, in two dozen passes
over the screen, which is how it can afford clouds that throw their shadow over
the city, light that goes on bouncing off a pale wall, a wet street that mirrors
the shop across it and sixty lamps at once.

| Tier | Key | What draws | Meant for |
|---|---|---|---|
| Niedrig | F1 | the first renderer, at 0.72 of the screen each way | phones and old machines |
| Mittel | F2 | the first renderer at 0.9, with smooth edges, a glow round what is bright, more lamps and more trees | tablets and older laptops |
| Hoch | F3 | the second renderer at 0.7, put together to the full size out of several frames | laptops |
| Ultra | F8 | the second renderer at the full size, with grass twice as far out, more smoke, finer shadows and a shadow from every lamp | a strong card |

**Automatisch** is where it starts: a phone at medium, a browser that has to
draw with the processor at low, a card known to be strong at ultra, anything
else at high. Then the first seconds are measured, and a tier that is too slow
is given up for a lower one. What it came to counts for two weeks on that
card, so the next visit does not stutter through it again. A tier picked by
hand, on the page or with its key, is never taken back.

**Grafik**, on the title and in the pause, opens all of it down the left edge,
with the city beside it drawn as it is set at that moment: the tiers, the
resolution from half to all of what the tier has, whether the picture may be
drawn smaller for a while when it stutters, and a box for each of these.

| Box | Without it | From tier |
|---|---|---|
| Schatten | nothing throws a shadow of the sun or the moon | low |
| Rauch und Staub | dust, smoke and the clouds of a blast are gone; fire, poison gas, steam, tornadoes and the cloud of a warhead stay, because one has to see those | low |
| Schein um helles Licht | lamps and fires end where they end | medium |
| Wolken | the sky is only air | high |
| Spiegelungen | wet streets, windows and the Spree show the sky and not the city | high |
| Lichtstrahlen im Dunst | the sun comes through no gaps, and lamps have no halo | high |
| Dunkle Ecken und Fugen | every corner has all of the sky | high |
| Licht, das Wände zurückwerfen | shade has only the colour of the sky | high |
| Gras | lawns are painted on | high |
| Filmkorn und Linse | no grain and no fringe of colour at the rim | high |

A card or a driver that will not take the second renderer draws the upper
tiers with the first, as well as that can. How it all works, and where every
formula is from, is in [docs/PLAN.md](docs/PLAN.md), 151 to 158.

## Staying alive

**Shields first.** A layer over your health that takes the hit, comes back on
its own after a few seconds out of the fire, and breaks with a sound you will
learn to dread. The shot that empties it spends only what the shield had left,
so the break is a warning rather than a wound, and you get the moment after it
to find a wall.

**Going down is not a cut to a card.** You come apart the way they do, the
world drops to a fifth of its speed, and the camera goes round what is left of
you for four seconds, wider and higher as it goes, before the card comes up
over it.

**Three difficulties, chosen on the title screen or with F5, F6 and F7.** They
change the size of the shield, how long the quiet has to be before it comes
back, how hard everything out there hits, and how straight it shoots. On easy
your health comes back too, which is most of what makes it easy.

**Reflexes, on E.** The city drops to a third of speed and you do not: your
aim, your trigger and your feet all stay on the real clock, so a magazine goes
three times as far and a burst that was going to hit you is something you can
walk out of. The meter drains while it is on and fills when it is not.
Jumping while it runs spends a slice of it and throws you most of a storey up.

**Things lying in the street.** Thirty odd pads scattered over walkable
ground, found by asking the world where a person could actually stand rather
than by anyone authoring a list of coordinates. Run over one and it is yours;
it comes back on a timer, so the map is something you learn to move around.

The enlarged map opens on seven hundred metres of city around you rather than
on all forty six kilometres of it, and at that range it writes the street
names along the streets, from the `name` on the way in OpenStreetMap. A name
goes on every two hundred and forty metres of road and only if nothing has
already been written where it would go, with the main roads offered their
places first, which is how a paper map does it too. The wheel takes it out to
the whole city and in to a hundred and forty metres across; the names fade out
on the way out, at about a metre to the pixel.
Ammunition fills the weapon in your hands and tops up the rest of the loadout.
A medical kit puts fifty five back. Then the three that have a clock on them
and a chip on the interface counting it down:

| | |
|---|---|
| Quad damage | everything you fire hits four times as hard, for 22 s |
| Ultrashield | an overshield well above your normal maximum, for 26 s, then it bleeds back down rather than vanishing |
| Overload | you fire almost twice as fast and reload in under half the time, for 18 s |

The map marks every pad that is up, in the colour it glows in on the street.

## The shooter

**The targets are drones, not people.** This is a reconstruction of a real city,
with the Reichstag, the Cathedral and the Memorial to the Murdered Jews of Europe
standing where they really stand. Human targets in it would be grotesque. Flying
ones are also the more interesting problem: a quadrotor moves in three dimensions,
has to find its way around buildings it can see, and has to lose you when you
break line of sight.

**The memorial is under a force field.** It used to be a weapons free zone; now
the fight can go anywhere, and within 100 m of the middle of Peter Eisenman's
field nothing can be damaged. A blast there or one that reaches into it brings
no stele down, digs no crater, sets no tree alight and leaves no scorch mark,
while the street outside the circle comes down as it would anywhere else. The
field is a low dome of hexagons, faint until something lands on it and then lit
from the point of the hit outward. It is enforced for the walls, the ground,
the picture of both and what you bump into, and the combat test checks each.

What is under the hood:

- Shots are hitscan through the real world. `World.raycast` walks a DDA across
  the 100 m tile grid, tests the collision segments as vertical quads and then
  marches the ground height field, at about 4.3 microseconds a ray. The world is
  tested first and the drones only within that distance, so cover is not a
  special case, it is the same geometry you are standing on.
- Ten things to carry, on the number row or the mouse wheel: an M16, a pump
  shotgun that throws eleven pellets, a rocket launcher, grenades, C4 you place
  and blow with T, a banana, a railgun that goes through everyone in the line, a
  plasma rifle whose bolts bounce round a corner, a flak cannon that fills a
  doorway with shrapnel, and a splinter gun whose darts chase. The last four are
  the arena tradition, which the deathmatch shooters of the nineties built;
  the names and the numbers are ours. Each one is a row in
  `src/game/arsenal.js`, because every difference between a rifle and a shotgun
  that the game cares about is a number.
- The number row is groups, the way Half-Life has it: every key holds a few
  weapons of a kind and pressing it again goes to the next, and coming back to
  a key gives you the one you last had there. The first on each key is what
  that key always was. 1 is the M16, the marksman rifle, a rotary cannon (six
  barrels, spins up for 0.4 s and then puts out twenty five rounds a second),
  the bow and Hailstorm; 2 the pump, the double barrel, a drum shotgun that
  fires as fast as you can hold it, and the flak cannon; 3 the rocket
  launcher, a swarm launcher (four rockets a shot, each after what the sight
  is on), a grenade launcher (lobbed a long way, goes off on what it meets),
  the arbalest and the disc ripper; 4 the grenade, the incendiary, the
  banana, C4, the cling charge, the translocator, throwing knives and a
  rubber duck; 5 the suppressed pistol, a hand cannon
  whose round goes through one man into the next, two pistols and the dart
  phone; 6 the chainsaw, the flail, the shield saw, the lunge blade, the
  quake hammer, the knife, the baton, the baseball bat, bare fists and the
  fibre wire; 7 the flamethrower, the flare pistol, the sludge gun and the
  fire ring; 8 plasma, the railgun, the splinter gun, the volt caster, the
  combo rifle and the storm beam; 9 the mech killer, the EMP and the particle
  rifle; 0 the void cannon and the warhead.
- Eight of those come out of Crysis, DOOM, Far Cry and Halo, each the idea of
  one weapon there under a name and numbers of our own. Hailstorm (Crysis 3's
  Typhoon): eight stacked barrels, three rounds a pull thirty times a second.
  The volt caster (the Crysis K-Volt): whoever it hits holds still, and the
  charge jumps on to the next two within seven metres. The arbalest (DOOM
  Eternal's Ballista): the bolt goes into a wall or a man and goes off a
  moment later. The disc ripper (Far Cry New Dawn's saw launcher): a saw
  blade through everybody in the line and off the walls, four times. The
  flare pistol (Far Cry): alight where it lands. And from Halo: the cling
  charge sticks to what it hits and rides on him; the lunge blade takes you
  nine metres onto a man and cuts him down; the quake hammer floors
  everybody in the half circle in front of you and throws the cars.
- Four for arm's length, after the games that made each one. The knife
  (Crysis, Far Cry 3's machete): quick and silent, and one from behind is
  enough. The baton (the telescopic one Aiden Pearce carries in Watch Dogs):
  a blow staggers a man, the third in a row puts him on the ground, and in
  .BACKDOOR a thief or the one who started a fight is subdued by it. The
  baseball bat (Max Payne): a slow swing that lifts him off his feet and
  sends him eight or ten metres down the street, through whoever is standing
  behind him. Bare fists (DOOM): jabs left and right, and every third in a
  row a hook that floors him. Each one takes the nearest in front of you,
  passers by included, and wears a wall down a little.
- Five out of the arena shooters, and the meat hook. The combo rifle (Unreal
  Tournament's shock rifle): a beam there the instant you pull, and on the
  right button a slow violet ball; put the beam through the ball and the two
  go off together, seven metres across. The storm beam (Quake's lightning
  gun): a steady beam of electricity as far as twenty metres, holding still
  whoever it is on and killing him in well under a second. The sludge gun
  (the bio rifle): green sludge that sticks where it lands and goes off a
  few seconds later, at once on a man, or on whoever walks up to it, and
  leaves poison behind; the right button lobs a big glob that breaks into
  five. The translocator: throw the disc, and the right button puts you where
  it lies, and whoever was standing on it is in pieces. The warhead (the
  Redeemer, and Crysis' TAC gun): a small nuclear round, slow enough to
  watch, that takes everybody within eighteen metres; hold the right button
  while it flies and it goes where you look. And the double barrel has DOOM
  Eternal's meat hook under it now: the right button pulls you to the man in
  the sight, up to twenty eight metres off.
- Seven out of the stealth and action games. Two pistols (Max Payne's
  Berettas), firing left and right in turn. The dart phone (007 First
  Light): a quiet dart that puts a man down asleep for twelve seconds.
  Throwing knives (Far Cry 3): silent, and one is enough. The rubber duck
  (Hitman): it sits where it lands with a light blinking on its back until
  **T** sets it off with the C4. The fibre wire (Hitman): from behind, the
  end of him; from the front, nothing. The fire ring (Far Cry 6's Supremo
  backpack): a ring of fire out from where you stand to seventeen metres,
  and then ten seconds to fill again. The particle rifle (F.E.A.R.'s
  Type-7): one shot, and he is left standing as a burnt skeleton.
- And two things you can do whatever is in your hands. **Tab** or the middle
  mouse button hits with it, as F.E.A.R. lets you with any weapon: the butt
  of a rifle staggers a man without a round going off, the grip of a pistol
  is quicker and lighter, the tube of a launcher or the rotary cannon puts
  him on the ground; a knife, a baton, a bat or bare hands are swung, and
  with the weapon holstered it is a punch. **^** (the key left of 1) is a
  kick that puts him on the ground, and in the air a flying kick that sends
  him off down the street like the bat.
- Down the left side of the screen is what you carry: a row a key with the key
  in a box and the weapon it would give you, the row you are on lit, a bar of
  ammunition under each name, and the group you just picked from opened out
  for a couple of seconds before the panel folds back and dims. In a mode with
  a kit of its own it is the kit, a weapon a key.
- And on the wheel, past those, a void cannon: a slow green ball that reaches
  out to everybody within sixteen metres of where it is going, sends a tendril
  to everybody within forty eight of where it lands, and cuts a hole eighteen
  metres across into the frontage it hits. The joke is the oldest one in the
  arena shooters; the name is ours.
- Hold the sight on something with the launcher and it locks, and the rocket
  chases what it locked rather than where you were pointing when you fired.
- Recoil kicks and comes back. The view carries the climb as an offset and gets
  it back as the spring settles, keeping only the small share each weapon is
  allowed to keep, so a burst walks instead of stranding your aim in the sky. A
  full magazine of the M16 peaks about five degrees up and leaves two behind.
- Grenades, rockets, C4 and bananas are real objects with gravity that bounce
  off the actual walls of actual buildings, because they collide against the
  same raycast the bullets use, and against whoever is standing in the way: the
  first version of the rocket flew through the man it was aimed at and went off
  on the wall behind him. A blast damages everything inside its radius that it
  can see, including you. C4 sticks where it lands and waits.
- Everything hostile in sight carries a bar over its head: soldiers and
  machines, drones, jets and their mechs, never a passer by and nothing of
  yours. It goes from green to red, and the part a hit just took off stays
  white for a moment before it drains, so a connect shows on the bar as well
  as on the body. The nearest twenty four get one, and only those a wall
  does not hide.
- Drones patrol, pursue, attack and evade. They steer with four horizontal probes
  and a ground clearance term, so they do not fly into walls, and they re-test
  line of sight every 0.22 s rather than every frame, on a rota, so the cost is
  spread across frames instead of spiking whenever the sky fills up.
- Fighter jets arrive at threat three. They do not hover: one comes in from
  half a kilometre out, aims at where you are going rather than where you are,
  fires on the pass, breaks off, and comes round again in a wide turn. You
  cannot chase it, only be ready for the next run. Every second pass it drops a
  missile that chases you slowly enough that moving is an answer.
- Soldiers walk the same streets. They advance, take an angle on you, fire in
  bursts and lose you when you break line of sight, testing that line of sight
  from their eyes to yours through the real geometry. And they slip on a banana, which lays them out for
  three and a half seconds.
- Holding ground raises the threat tier, which raises how many of them are in the
  air at once, from six to fourteen. Integrity regenerates after a pause, and
  going down clears the sky, drops the threat by a tier and puts you back on
  your feet where you fell.
- Buildings take damage in two stages. Every explosion marks the wall it went
  off against: soot spreading with a ragged edge, the render darkened and
  roughened, the specular killed, and the lit windows inside the mark blown
  out. Enough explosions in the same place and that part of the building comes
  down, which has its own section above. The sixteen most recent marks are kept
  and the oldest is overwritten, because a fragment shader that loops over an
  hour of accumulated damage is a fragment shader nobody can afford.
- The scene is drawn into a target that shrinks when frames get expensive and
  grows back when they are cheap, between roughly half and full resolution. It
  is driven by the wall clock between frames rather than by how long our own
  draw calls took to return, because a GPU signs for the work and finishes it
  later: fed the latter, a machine at four frames a second thinks it has
  headroom. The interface never scales.
- The pads are placed once, at load, from wherever you came into the city. A
  candidate has to be inside the world, out of the memorial, clear of anything
  within arm's reach in six directions, and 45 m from every other pad; ninety
  tries per pad and whatever sticks is the map. Each is drawn as one instanced
  mesh per kind, fourteen centimetres proud of the collision height because the
  street that is drawn is not the height field that is collided against, and
  only within 260 m, where the fog has them anyway.
- Every sound is synthesised: for the shot, a millisecond and a half of raw
  noise for the leading edge, a noise burst through a swept bandpass for the
  crack, low passed noise for the boom under it, a falling sine driven into a
  soft clip for the thump, and two darker echoes off the facades across the
  street; a rotor bed whose level and pitch follow the nearest drone; and two
  different confirms for a hull hit and a core hit.
- The muzzle flash is a new shape every shot: a ragged star across the end
  of the barrel and a short plume along it, white in the middle and orange
  to deep red at the edges, cut out of two crossed planes and a disc by the
  shader, gone in about four frames, and lighting the front of the gun while
  it lasts.

## Cheats

Press **C**. Everything here is off by default except the two destruction
switches, which are the game as it ships, and all of it is remembered between
visits.

The menu says what each setting does. Under every group a line says what the
group is for and whether it marks the run; point at a setting, or tab to it,
and the line says what that one does. The **guide** button at the bottom
replaces the menu with every setting written out, group by group: what it
does, the range a number goes over, where it starts and where it is now, with
a row of links to jump to a group and a way back to the menu.

![Pointing at acid rain in the cheat menu](docs/screenshots/cheat-15-info.png)
![The guide behind the button at the bottom](docs/screenshots/cheat-16-guide.png)

| | |
|---|---|
| All weapons | every magazine and every reserve in the loadout, full |
| Reload everything | tops up what you are carrying |
| Drop a nuke | opens a map of the city; click where you want it, then confirm |
| Ion cannon | three beams in a ring, then the middle one |
| Ultra plasma | as many plasma balls from orbit as you like, over a circle, from a side and at an angle you set |
| Void storm | the void cannon's ball from orbit, by the dozen, set the same way |
| Soldiers, Drones, Jets | brings a section, a flight or a pair out around you |
| God mode | nothing hurts you, though you are still told which way it came from |
| Infinite ammunition | the magazine never reaches the bottom |
| Nuke rain | one falls somewhere in the city every few seconds |
| No drones | they stop coming, and whatever is up leaves |
| Cinematic warheads | the camera follows one down and circles the hole |
| Slow motion blasts | the world drops to a crawl for a few seconds after anything large |
| Buildings can be destroyed | on as the game ships; off leaves every frontage standing whatever lands on it |
| Ground can be cratered | on as the game ships; off keeps the street level under a warhead |
| Tear enemies apart | a killing hit takes them to pieces instead of laying them down |
| Ragdoll | they fall with the momentum of the shot rather than on a timer |
| Blood | hits spray |
| Ultra gore | the three above, considerably more of it |
| Ultra gore, and then some | the same again, set where the pools run out, and bodies thrown across the street |
| Overkill | every kill an execution: the skeleton out of the body, pieces raining down, a fountain, a word across the screen |
| Comic carnage | overkill drawn as a comic book: bright red blood by the bucket from every hit, heads that pop, blood rain, splashes on the screen, the word in yellow |
| Ultra comical gore | comic carnage past all sense: far more blood, a body in half as many pieces again, every piece landing with a splat and staying where it falls, and a squelch at every step through a pool |
| Red footprints | walk through blood and you leave red footprints for fourteen steps, fading, and so does anybody else |
| Pieces stay for good | on as it ships: with ultra comical gore the pieces lie there for good; off, they go after the time on the slider (5 to 600 s, 90 to start with) |
| Performance limit | while the frame rate is under the limit on its slider (10 to 60, 30 to start with), half of the pieces, pools and footprints lying about are cleared every second, oldest first |
| Slow motion on the last kill | killing the last one standing within sixty five metres drops the world to a crawl |
| Show what a building has left | the damage on the frontage you are aiming at, and how much more it takes |
| Extreme enemies | a camp or hunting ground that calls for help gets wave after wave of it, as many as the waves setting says (a slider and a box to type the number in, 1 to 50, 6 to start with), 20 s apart instead of 38 and two more men in each; a Slayer nest holds that many waves of demons, each past the third a little bigger |
| Crazy reality | the screen gets filthy: dust off every blast near you, dozens of specks at once, from the side it went off and settling low, blood when you are hit (from that side, and it runs in up to three drips) or a kill is close, soot from fire at your feet or the flamethrower, and a brown or red film in from the edges as it builds up; in a mech only the canopy gets it, not its frame or the dashboard; it clears by itself in half a minute or so |
| One Man Army | wave after wave, the first twelve seconds after it is switched on and then every forty, coming closer together: a squad on foot, then bigger squads and jeeps, a tank from the third, a mech out of the sky from the fourth (the light ones first, the walking fortresses and the eleven metre one by the twelfth), steel among the men, a stick of bombs across your street from the fifth, jets from the sixth, and bigger armies every wave |
| Nightmare | One Man Army, and from the third wave the city's super weapons on their side, in turn: the ion cannon, ultra plasma, a void storm and a warhead, every other wave and from the eighth every wave; each is aimed at you, moved off you only as far as it takes to leave out their own men, mechs and convoys, and only kills its own when there is no point near you that spares them. A warning and the time it takes to charge or fall are all you get |

A run with any of them moved off what the game ships with is marked `cheated`
on the interface, and the end screen says so. Switching them back does not
clear the mark.

The two destruction switches are separate because the two halves of a blast
are separate: a warhead with the buildings switch off digs its crater in a
square where every frontage is still standing, and with the ground switch off
it brings the block down onto a street that stays level. Both are honoured by
the picture and by the collision, which are put together from the same list, so
what you walk on is always what you can see.

What the seven gore switches actually are:

- **Tearing apart** replaces the death animation with its absence. There is no
  body to fall, so the soldier leaves the fight at once and a dozen chunks
  arrive in their place. Each chunk is a rigid body with a spin, built from one
  mesh drawn instanced, with its size and what it is made of carried per
  instance; that is why twelve different looking pieces are still one draw
  call. They collide against the real walls while they are moving fast and
  against the ground height field once they are not, which is a deliberate
  trade: a raycast per chunk per frame with forty in the air is half a
  millisecond nobody here has.
- **Ragdoll** throws the whole figure with the momentum of the shot: it leaves
  the ground, lands and slides to a stop. For the game that is one rigid body.
  What you see of it has joints: a man who is let go of is fifteen points with
  weight on sticks of a fixed length, his knees and elbows bend one way only,
  and he lies the way he fell. That much is so with the switch off as well.
- **Blood** is dark and heavy and gone in half a second, with a mist that hangs
  for a moment. It is nearly black rather than bright red, because blood on a
  grey street at four in the afternoon is, and the bright version looks like
  paint.
- **Ultra gore** is a multiplier over the other three rather than a fourth
  effect, which is both what it means and the only way to make it feel like
  more rather than different.
- **Ultra gore, and then some** is that multiplier again, set at the ceiling
  of what there is to spend: a hundred and thirty drops a spray instead of
  seventy six, stains out to five metres, and a shot that throws a body
  across the street rather than onto its back. It is the one gore switch that
  does not tear anybody apart, and that is on purpose: coming apart is the
  absence of a death, so there would be no body left to throw. Turn the
  tearing switch on as well and you get both, with a hundred and twenty
  pieces on a single body.
- **Overkill** is the switch above it, which needed bigger pools first: two
  hundred and fifty six pieces, two thousand sparks. Every kill comes apart
  whatever else is on, the skeleton leaves the body the way the round was
  going, a second burst goes up and rains back down, a fountain stands where
  they were for nearly three seconds, the walls round them are sprayed, and
  the clock stops for half a second while a word is stamped across the
  screen, counting a run of kills inside three seconds.
- **Comic carnage** is overkill drawn as a comic book. The blood is a
  bright comic red in drops twice the size, every hit gushes, a head shot
  that kills takes the head, every kill brings a red rain down over the
  street round it and a taller, longer fountain, the word is yellow with a
  red outline, a kill close to you throws splashes on the screen, and the
  walls round a kill are left with the blood running down them.
- **Ultra comical gore** is the one past that, on purpose absurd: two more
  bursts a kill, one up and one out, a second fountain twice as tall, a red
  rain twelve metres wide for four and a half seconds, two dozen pools round
  it and the walls out to fourteen metres. Every hit gushes for twice as
  long. Every piece splats when it lands, and you hear it; they stay where
  they fall (or go after the time you set), and walking through it
  squelches.
- **Red footprints**: a step in a pool puts it on your boots, and on anybody
  else's, for fourteen steps, left and right, fainter each time.

And the last kill:

- **Slow motion on the last kill** waits until the one you just killed was
  the last one on his feet within sixty five metres, and then runs the world
  at a quarter speed for a little over two seconds. It fires on
  that kill and no other, because a flourish on every kill is not a flourish,
  it is a stutter, and there is five seconds between them. Your own machine
  does not count as company, and neither does a body still falling: a soldier
  with no health left is on his own time already. A fight going on two
  streets away is somebody else's.

And the warhead:

- It is dropped, not fired. You pick the target on a map of the whole city,
  with the blast radius drawn at its real size so you can see what is inside
  it before you commit. The wheel zooms and holds whatever is under the
  cursor, dragging moves the window, and the first click arms rather than
  fires: it tells you how far away it is and how many targets are inside the
  circle, and warns you when one of them is you. Enter releases it, Esc takes
  it back. It comes in from four hundred and thirty metres up and takes about
  three seconds, so you hear it coming and you can watch it arrive.
- The blast is a hundred and seventy metres and everything in it that the
  fireball can see takes four thousand damage falling off with distance,
  including you. The fireball is fifty five metres above the crater and that
  matters: a blast centred on the cobbles has line of sight to nothing at all,
  because the first thing the ray meets is the street it started on. A building
  between you and it is still a building.
- The sound is three things in sequence and arrives late, at a third of a
  kilometre a second: the crack, a sub tone falling for most of a second, and a
  roll of noise that takes eight seconds to go away. The roll is the part that
  sells the size.
- **A warhead can go anywhere, the memorial included, and the memorial's force
  field takes what lands on it.** The map draws the field. That nothing under it
  can be damaged is the one line in the project that no switch in this menu
  moves.

**Cinematic warheads.** With that switch on, releasing one hands the camera
over. It leaves you where you are standing, takes a station beside the fall
line a hundred and fifty metres to one side, and tracks the thing down; the
world starts near real time and eases to a fifth of it as the bomb comes in,
because holding a three second fall at a fifth of speed for all of it is
fifteen seconds of watching an object get smaller. When it goes off, the
camera circles the impact and climbs away from it, and the city comes back up
to speed underneath. Space gives you back the controls. The simulation runs
throughout: the drones are still flying and the buildings still come down,
you are simply not the one looking.

**The ion cannon.** Picked on the same map. Three columns of light come down
in a ring fifty eight metres across and walk round the target for eight
seconds, speeding up the whole time, and anything they pass over burns: a
soldier caught by one loses the cloth and the webbing and what is left
standing is a blackened skeleton with the embers still in it. Then the ring
stops, holds for a second, and the middle fires: two hundred and ten metres
of everything, which is bigger than a warhead and the largest thing in the
game. It goes through the same blast path as everything else, so the
buildings come down, the trees catch and the collision opens up the way they
would from a grenade.

**A mech's reactor.** Every mech carries a fusion reactor, and killing the
machine does not kill the reactor: it runs away for a few seconds, blue
sparks pouring out of the wreck and a chord rising under them, and then goes
up as a small atomic blast in electric blue and neon green, forty six metres
of it, which takes the street and any machine standing in it. Your own gives
you five seconds once you have been blown clear of it.

**Ultra plasma.** Picked on the same map, with four sliders beside it: how
many balls (the slider goes to three thousand and the box under it takes any
number), how wide the circle is, which side they come in from and how far
off the vertical. The circle and an arrow for the way in are drawn on the
map, the arrow the longer the flatter they come. After you fire the system
charges for four seconds, a chord climbing six times over with the tremolo
speeding up, and then the balls come down: the plasma rifle's bolt three
times across, cyan, with a streak behind it, at a hundred and twenty metres
a second, bouncing twice like the rifle's and going off on the third thing
they meet. They come thirty a second at first and a hundred and forty after
six seconds, and never more than four hundred and eighty in the air at
once; the rest wait their turn, so a hundred thousand costs nothing until
they are falling.

**Blast plasma.** A box under the sliders, and the same thing on the plasma
rifle: hold the second mouse button for ten seconds and the next bolt is the
hard kind. It does not bounce, it goes off on the first thing it touches and
it does ten times the harm, and it burns a very bright orange where the
ordinary bolt is cyan, so you can tell from the street which one is coming.
The charge shows under the crosshair and is lost if you let go early.

**Void storm.** The same map and the same four numbers, kept apart from ultra
plasma's, with the void cannon's ball coming down instead of a bolt: up to
six hundred of them, never more than forty eight in the air, after six
seconds of charge. Each one reaches out at everybody it passes on the way
down and lands the way the cannon's own shot does, a green flash the width
of a street and a tendril to everybody in reach that a wall does not hide.

The skeleton is real geometry rather than a texture: a skull, a spine, ribs, a
pelvis and every long bone, of whoever it is, the demons too. It moves with the
bones that move the body, so it is in the same pose, and it is drawn as soon as
the fire has eaten a hole to see it through.

## Spree Fall Tactics

A mode on the title card, in the manner of the outpost games: armed camps
across the city, to be taken one at a time. Pick one district or all of
Berlin, the district you start in (the game flies you there) and how many
camps a district holds; camps are put down on open ground the first time a
district is in memory, always in the same places, and the campaign is kept
in the browser. With one under way the play button says so (Continue, and
how many are taken) and a second button beside it starts a new operation,
or a new hunt, from nothing. Dying and coming back clears the street but
not the camps: they stand down and are manned again in full, never counted
as taken because nobody is left standing in them.

- A camp is a ring of sandbags with tents, crates, a flag, a siren and a
  radio on a table with a mast. Within 280 m it is manned: five guards and
  one more a level, half of them sentries looking out, machines among them
  from level three.
- A guard has to notice you: inside his cone of vision, slowly, faster the
  nearer and the faster you are; behind him he does not see you at all. The
  top of the screen says how seen you are. Once one is sure, the siren goes
  2.6 seconds later unless you kill him first. A rifle shot is heard 130 m
  off, an explosion 240 m; a guard who sees a body goes to look.
- With the alarm on and the radio standing, help comes in two waves. Shoot
  the radio (or blow it up) and nobody else is called.
- The help drives in: four men to a jeep, up the streets from a couple of
  hundred metres out on the far side of the camp, red on the map and with a
  health bar. They jump down twenty metres short of you and leave the jeep
  standing, yours to take. Shot up on the way in they bail out where they
  are; blown up, they go with it. When it is serious (the second wave, or a
  camp at level two or more) a tank comes behind them, stops where it can
  see you and shells you every five seconds. Where no street comes near
  enough they still come out of a sphere.
- Take a camp without the siren ever sounding for the bonus (a switch in
  the setup). The journal on J gives the camps back, or gives them back a
  level harder, with more men and more points.
- The number row is the quiet three first: a suppressed pistol, a bow whose
  arrows drop and stay where they go in, and a suppressed marksman rifle
  with a scope; then the M16, the shotgun, the rocket launcher, grenade, C4,
  banana and railgun. F behind a guard who has not seen you is a takedown.
- Every camp has an alarm box on the siren's pole. Shoot it, blow it up or
  put an arrow in it and the siren cannot be sounded: they still fight when
  they see you, but nobody is called and the camp still pays the bonus for no
  alarm. Break it while the siren is going and it stops.

## Spree Fall Slayer

The other new mode, in the manner of the demon shooters: every district has
nests, and the presence there is broken when they are dead. One district or
all of them, a start district, how many nests, and bosses on or off.

- Walk up to a nest and it wakes: demons come out of red portals round it
  in waves, never more than eight at once, fodder first and the heavy ones
  after, until the wave is spent. Three waves; with bosses on, the last nest
  in a district keeps a fourth with a tyrant in it. Run and the nest calls
  them back and waits.
- Ghouls throw fire and claw, brutes charge, gazers float and spit fire,
  and the tyrant is three and a half times a man and throws fire in volleys.
- The last nest of the whole operation keeps one more wave after the
  tyrant's: the Warlord, nine metres of hide and iron on goat legs with a
  rocket arm. Only its heart takes a hit in full; the rest takes a third.
  Close in, it brings both hooves down and a ring runs out along the ground:
  jump it. Hurt past two thirds and past a third it calls its own and gets
  faster. Its name and a long bar sit at the top of the screen while it is
  near, and the cheat menu can bring one out any time.
- The number row: a double barrel, the M16, the plasma rifle, rockets, the
  railgun, a shield saw you throw (it leaves your hand, the world slows while it flies, it cuts through and comes back; held up
  on the second trigger it stops fire, and raised just in time it sends it
  back), a flail, a chainsaw (fuel by the size of what it cuts, ammunition
  everywhere when it does, and the fuel comes back slowly), flak and the
  void cannon. A demon low on its feet reels and glows; F finishes it, and
  gives you thirty health.

## Spree Fall: The Hunt

The third operation, in the manner of the nanosuit shooters: hunting grounds
held by squads in black, on the same camps as Tactics underneath (the
stealth, the alarm, the radio, the alarm box and the help that drives in),
and you in a suit with one bar of energy that everything it does runs on.

- **Q** armour: most of a hit (80 percent) goes into the energy instead of
  into you, at a little over half a point of energy a point; a little slower
  on your feet, and a trickle of energy while it is on.
- **E** cloak: a moment to come up, and then a guard looking straight at you
  does not see you until he walks into you (3 m). It drains faster the faster
  you move. The **bow** fires from it for 22 energy and leaves it up; any gun
  fired from it drops it and empties the suit.
- **Shift** is the suit's sprint, 1.75 times a run, while the energy lasts.
  **Space** held puts the suit's strength into the jump and goes about four
  times as high. **F** with one of theirs in reach takes him by the throat
  and holds him up in front of you, off his feet and with your gun away,
  for 12 energy and 5 a second while you hold him (a grunt is fine, a
  stalker or anything bigger is not). Hold the trigger to wind up a throw,
  up to 0.9 s for the hardest, and let go: he flies at 11 to 30 m/s, and
  whoever he goes through on the way is hurt by how fast he was going, and
  so is he when he lands or hits a wall. F again lets him drop. What is too
  big to lift gets a punch instead, for 30 energy.
- **G** throws a grenade off the belt without putting away what is in your
  hands, out of the grenades you carry.
- **B** the visor: a narrower view with a scan over the middle; hold one
  of theirs there for half a second and he is tagged, and the tag (a red
  marker with the distance) stays over him wherever he goes, through walls
  and with the visor down, for as long as he lives.
- **N** Nano Vision: the city goes cold and blue and whatever of theirs is
  in sight shows white and orange, for 6 energy a second.
- **X** with the bow the draw weight: medium, strong (1.6 times the damage,
  faster, carries a man back along the arrow's line, slower to draw again)
  and light (quicker, weaker). **R** goes through the heads, and the bow now
  has a fifth, in every mode: a shock arrow that puts down and hurts
  whoever is within five metres of where it lands.
- The energy comes back by itself 1.4 s after the last thing that drew on it.
  Run it out and whatever was on goes off, and it will not come back on for
  a moment.
- **Kills feed the suit.** Every kill of theirs in a hunt leaves nano
  catalyst (a man 1, a machine 2, one of their aliens 3, a jeep, tank or jet
  3, a mech 8), and enough of it buys a step: the first at 3, each after it
  2 more. The steps go round energy (20 more on the bar, which comes full,
  and 15 percent faster back), speed (6 percent on your feet and more on the
  sprint) and jump (0.3 more on the held jump's multiple), five of each. The
  suit's panel shows five pips for each and a line towards the next step,
  and the hunt keeps them when you come back to it.
- **Death from above.** In the air with one of theirs under you, **F**
  takes him: you are on him in a quarter of a second, he is dead and
  whoever is within three metres of him is knocked down and hurt. Come down
  on the back of one of their mechs (the suit's jump, the reflex leap or a
  roof gets you up there) and F tears its reactor out for 35 energy: it
  falls with no fusion blast, and you are thrown clear. It works on foot in
  any mode; the suit is what gets you high enough.
- You start with the bow in your hands. The number row is bow, rifle,
  suppressed pistol, marksman rifle, shotgun, grenade, C4, rocket launcher,
  railgun, banana. A ground cleared without anybody raising the alarm pays
  1800 on top of the 1200 it is worth.

- **Theirs.** Every third man at a ground is a grunt of theirs: their
  shape, a dark shell with blue light in the seams, the same rifle and the
  same eyes as a guard, 300 health. A stalker or more (one, and one more a
  level, three at most) waits by the middle, turning about, and does not
  move until the ground knows you are there, it sees you within 26 m, or it
  is hurt; then it comes fast, charges across open ground and its blow
  throws you into the air. From level one, and at the last ground held in a
  district, a tall walker of theirs stands over it: its ping is an EMP that
  hurts everyone within 50 m through the armour and empties the suit,
  modes and all, for 2.5 s. The ground is not clear while it stands.
- Every ground cleared ends the hunt on its own card, with how many of
  theirs you killed.

Where the ideas come from, for the record: the first game had four suit
modes, armour, speed, strength and cloak; the second and third kept armour
and cloak as modes on Q and E and made the strength and the speed things the
suit does when asked; the third added a bow that can be fired from the cloak
for a share of the energy rather than all of it; the aliens of the second
are infantry grunts, quick stalkers that knock you into the air, and a tall
tripod walker whose ping is an EMP reaching fifty metres; the first game's
strength mode threw objects and enemies, and a grab held longer before the
release throws harder; G is the grenade in the series' default keys
([Wikipedia: Crysis](https://en.wikipedia.org/wiki/Crysis),
[Wikipedia: Crysis (video game)](https://en.wikipedia.org/wiki/Crysis_(video_game)),
[Siliconera on the nanosuit](https://www.siliconera.com/how-crysis-2s-nanosuit-makes-you-feel-like-a-superhero/),
[Steam: Crysis key bindings](https://steamcommunity.com/app/17300/discussions/0/846960481952725653/?ctp=2),
[Crysis wiki: Ceph](https://crysis.fandom.com/wiki/Ceph),
[Crysis wiki: Armor](https://crysis.fandom.com/wiki/Armor),
[Game Informer on the bow](https://gameinformer.com/games/crysis_3/b/xbox360/archive/2012/06/06/crysis-3-bringing-a-bow-to-a-gunfight.aspx),
[Crysis 2 Remastered PC controls](https://www.magicgameworld.com/crysis-2-remastered-pc-controls/)).
The numbers and everything else here are ours.

![Cloaked in front of a guard](docs/screenshots/hunt-01-cloak.png)
![The visor, one tagged](docs/screenshots/hunt-02-visor.png)
![Nano Vision](docs/screenshots/hunt-03-nano.png)
![A grunt and a stalker at a hunting ground](docs/screenshots/hunt-04-ceph.png)

### Two bows

The bow in your hands has two looks. In The Hunt it is the **Tech Bow**, a
compound bow for a man in a nanosuit: a riser in black carbon with its
middle cut away, split limbs short and steep, a cam at each tip with the
cables running between them, a stabiliser, and a strip of cyan light down
the riser that flares as the arrow goes. Everywhere else it is the
**Tactic Bow**, a takedown recurve: an olive riser with windows cut in it,
long black limbs that curl forward at the tips, the stock two pin sight
with bright fibre ends, a rest and a short stabiliser. The HUD names the
one you hold. The cheat menu's **Bow** row puts either in your hands in
every mode, or leaves it to the mode; it is a look, so it does not mark the
run. What a bow does (heads, draw weights, the cloak) is the same in both.

Both are held flat, on their side across the bottom of the view with the
arrow lying on top of the grip, or, with the cheat menu's **Held upright**,
the way an archer holds one: upright in the left hand, left of the
crosshair. Either way the arrow lies along the line of sight, so it points
at the crosshair from the hip and aimed alike. Crysis 3 aims its bow by the crosshair and a trajectory line
([Kotaku](https://kotaku.com/video-games-have-become-obsessed-with-bows-and-arrows-5991211)),
and an archer draws to an anchor at the face with the arrow just under the
aiming eye
([Human Kinetics](https://us.humankinetics.com/blogs/excerpt/using-the-side-of-face-anchor));
the pose itself is ours.

They are ours, drawn from what the two game bows are described as: the
hunter's composite bow of Crysis 3, with an adjustable draw weight
([Game Informer](https://gameinformer.com/games/crysis_3/b/xbox360/archive/2012/06/06/crysis-3-bringing-a-bow-to-a-gunfight.aspx),
[GamesBeat](https://gamesbeat.com/crysis-3-review/)), and the Far Cry 3
recurve with its two pin stock sight
([Far Cry wiki: the bow in first person](https://farcry.fandom.com/wiki/File:FC3BD_Bow_First-Person_View.png)).
The two pictures given as the brief could not be fetched from here, so
nothing is copied from them.

![The tech bow in The Hunt](docs/screenshots/hunt-07-tech-bow.png)
![The tactic bow, chosen in the cheat menu](docs/screenshots/hunt-08-tactic-bow.png)

## .BACKDOOR

The city runs on one network, and your phone has a way into it. Nobody is
hunting you here: it is the peaceful city, with nearly twice as many people
in the streets as Just a Walk, and a phone in the corner with a battery in
three cells and what you have taken so far.

- **Point it at somebody** and it profiles them: a bracket round them, red if
  they have a record, and a card with their name, age, job and what it pays,
  and one thing about them they would rather you did not know. The same
  person is the same person every time you look.
- **Q** rings their phone: they stop where they stand and look at it for a
  few seconds. **E** empties their bank account into yours, which takes a
  moment and wants the phone kept on them; look away and it is lost, and the
  battery with it. What you take is kept between visits.
- **Traffic.** Cars and yellow double deckers drive the real streets round
  you in the middle of a lane of their own, leave one way streets alone from
  the wrong end, take the next street at the end of one, keep their distance,
  stop for anybody standing in the road, and the buses pull in every so often.
  One car in ten is a taxi, in ivory with a sign on its roof. Pointed at a
  car, the phone shows its plate and who it is registered
  to: **Q** stalls it dead in the road, **E** takes its throttle and sends it
  flat out at whatever is ahead of it. Pointed at a bus: **Q** stops it,
  **E** opens its doors and lets its passengers off.
  Two that meet crash, and a car hits whoever it drives into. **F** at a
  car in the traffic throws the driver out and it is yours.
- **Crime.** Every half minute or so somebody near you snatches a bag and
  runs, or starts a fight. The phone tells you what, how far and which way,
  and marks the offender. Take him down by hand (**F**) and he is subdued,
  ring his phone (**Q**) and a fight is over or a thief stops long enough to
  catch, or shoot him, for less. Stopping one pays and raises your good
  name; one that gets away, a victim on the ground, or an innocent shot
  lowers it.
- **Traffic lights** at the junctions of the bigger roads, in the German
  order (red, red and amber, green, amber), and the traffic stops for them.
  Pointed at a mast, the phone shows the junction and what each way shows:
  **Q** turns it red both ways and the traffic piles up, **E** turns it
  green both ways and nobody gives way to anybody.
- **Steam pipes.** A cover in the road every so far: **Q** vents steam
  across the road and the traffic stops for it, **E** blows it after a
  second of hiss, and whatever is standing on it goes up in the air and
  whoever is near it is knocked off their feet.
- **Power boxes** on the pavement: **Q** overloads one, and after a second
  of sparks it blows, knocking everybody round it off their feet and
  stalling the cars beside it; **E** sets it as a trap that goes off on the
  first person who walks up to it.
- **ATMs** in the walls: **Q** withdraws what is in one, **E** makes it throw
  its notes into the street, and the people near come running.
- **Road blockers** at the junctions: **Q** raises a row of posts out of the
  road, and a car that drives into them is stopped dead; **E** lowers them.
- **B** is the **blackout**: the whole battery for fifteen seconds without
  power. The windows and the street lamps go out, the lights at the
  junctions go dark, and everybody stops to look at a phone with no signal.
- The battery pays for every hack and fills again by itself once you leave
  it alone.

Where the ideas come from: the Watch Dogs games, whose phone profiles every
citizen in the street and hacks the city's traffic lights, steam pipes,
fuse boxes, barriers, bollards, ATMs, phones and cars, and can black out
everything electric nearby for a short while. The people, names, facts and numbers here are ours. The lights keep
German time: three seconds of amber where the limit is 50 km/h, and one
second of red and amber before green, as the RiLSA 2015 sets it.

## The end of an operation

When every camp or nest in the operation has been taken, a card says what it
came to (taken, quiet ones, level, score, time) and asks what next: a new
operation on the same settings, or back to the main menu.

## The memorial

The Memorial to the Murdered Jews of Europe stands under a force field. From
outside nothing reaches it. Standing inside it you can break it like anything
else in the city, and the moment you step out it stands again, every stele,
every metre of ground. It can be destroyed; it will always come back.

## Just a Walk

A third mode on the title screen, next to Berlin and Rise of the Machines.
Nothing is sent after you: no soldiers, no drones, no jets, no machines, and
the whole of the city to walk about in. The cheat menu still brings anything
out by hand, and what it brings out is a real enemy with a real fight in it;
it simply is not replaced when it goes down. The mode is remembered between
visits, because it is a choice about what you came for rather than a setting.

## The people who live here

In Just a Walk the streets have somebody on them. They are soldiers in the one
sense that matters to the game, which is the walking, the ground under them and
the capsule you can hit; everything else about them is about fifteen lines.
There are four sorts of them, in a jacket, in a coat with a bag, in a hooded one
with a rucksack and somebody older with a cap and a beard, no two in quite the
same colours or of the same height, and they walk from somewhere to somewhere
else. A
shot inside seventy metres, a blast, or anything arriving in a sphere of light
sends every one of them running straight away from it for seven seconds, and
then they go back about their business. They are not in the fight, nothing
counts them as a contact, and nobody is hunting them.

## How they arrive

Nobody walks round a corner into this fight. A sphere of light stands on the
street for a moment, a shell of it falling inwards rather than blowing out,
with arcs crawling up off the pavement and a scorch mark left under it, and
the soldier comes up through the street into it. For the second that takes he
is under the pavement, blind and harmless. A machine arrives the same way, in
a sphere the size of the thing inside it.

## Vehicles

Four of them stand near the spawn when the city loads, a fresh set is parked
around you each time you cross into a district, and the cheat menu will put
one wherever you are. On foot, standing next to one puts **F** and its name on
the screen; empty ones are squares on both maps. **F** gets you into the
nearest, and out of the one you are in. The camera goes to a chase view behind
it, because the inside of a tank is not a thing this project is going to
model, and the gun fires wherever you are looking.

Whatever you are in has a readout: what it is, what is left of its hull, how
fast it is going, whether the gun is ready, and in the air how far it is to
the ground. The bar goes amber under a third and red under a sixth, and one
line underneath says what is about to go wrong.

**W** is forward, **S** back, **A** and **D** steer, **Shift** brakes. When
you climb in, the view turns to face the way the hull is pointing, and while
you steer it turns with the hull, so forward is always into the screen. Before
that the camera kept the heading you had on foot, which meant a tank parked
across your line of sight drove off sideways or straight past you when you
pressed forward: the hull was going nose first the whole time, but what you
saw was a tank reversing.

| | |
|---|---|
| Jeep | 24 m/s, light, a mounted gun on the back |
| Tank | 12 m/s, two and a half thousand health, one shell every two and a half seconds |
| Helicopter | hovers; Space climbs, Shift comes down, a gun and a rocket every half second |
| Fighter | 180 m/s, and it stops flying below 38; a cannon out to 1.5 km and a rocket every 0.9 s that leaves with the fighter's own speed |

Destroyed, none of them goes up at once. It catches, burns for three
seconds with the fire climbing higher, and then the tank goes: a fireball
20 to 26 metres across (the tank the biggest), fire thrown out all round it
and left burning on the street for twenty seconds. An aircraft shot down
burns on the way down and goes up where it hits. A parked car does the same
on a smaller scale: two to three seconds alight, then 14 metres of blast
and its own fire on the road.

Both aircraft fly where you look. The mouse, or A and D, turn the view, and
the aircraft turns its nose onto it as fast as it can, banking into the turn
on its own; W and S are the throttle. A fighter turns harder the faster it is
going and only lifts its nose off the road once it has the speed to fly.

They divide into two kinds rather than four. Something with wheels follows
the ground, refuses a kerb taller than it can climb, leans into a slope, and
loses its steering as it speeds up, so a jeep at full throttle cannot turn on
the spot. Something with rotors or wings does not: the helicopter's thrust is
up out of its own rotor disc so pitching forward is what makes it go forward,
and the fighter's lift comes out of going fast, which is why below its stall
speed it falls instead. Everything else between the four of them is numbers
in one table.

Both kinds collide against the same world as everything else: the ground
height field under the wheels and the collision segments in front of the
bumper, from the same raycast the bullets use. They can be shot at, they
catch fire and they go up.

### What they show of it

Everything with wheels or tracks keeps a damage model, and shows it.

- A round stops in the bodywork of a car and in the box anything bigger
  stands in, so a car is cover and a shot over its roof misses. It leaves a
  hole with a ring of bare metal round it where it went in, twelve on a car
  and up to fifteen a side on the others, and pushes the panel in only a
  little. Above the waistline it takes the glass with it.
- The windscreen is laminated, two sheets on a plastic film: hit, it
  crazes white and stays in its frame. The side and rear windows are
  toughened and go all at once into small pieces, leaving the frame empty.
- A blast pushes in every side facing it and blows their glass in. A crash
  pushes in the end that hit, 4.5 % of it for every metre a second, and
  cracks the windscreen from eight metres a second up. A nose pushed in
  past 30 % loses its headlights and past 60 % its bumper, which falls into
  the road, and the same for the tail.
- Under 55 % of its hull the engine smokes grey, under 30 % black, and
  under 15 % it is on fire and burns down by itself until it goes up.
- It takes most of a magazine from the rifle to set a car or a jeep
  alight, about three for a bus, and a tank does not notice.
- A car that has gone up is a shell: no paint, no glass and no tyres left on
  it, down on its rims, and three in four have lost a wheel. What flew off it
  lies about.
- All of that goes for the cars at the kerb as well, and a burnt one is still
  there when you come back to that part of town.

In .BACKDOOR the road blockers take part: a car driven into them is stopped
dead and its nose pushed in, and blockers coming up under a car standing
over them go into its floor and throw it, nose up, back off the row. The
posts stand no more than 1.2 m apart, so there is always one under a car.

![Shot, and burnt out](docs/screenshots/v2-47-shot-and-burnt.png)
*One that has been shot at, and what a fire leaves of the next.*

![Thrown by the blockers](docs/screenshots/backdoor-11-thrown-car.png)

## Free travel

Press **V**, or the travel button. The same map comes up, you pick a place,
and the camera takes you there: straight up off the street until the district
is under you, across at two to four hundred metres where you can read the
streets going by, and down on the far side. The city stays live the whole way,
so the drones are still up and the rubble is still where it fell.

A cut would be cheaper and would throw away the one thing this project has,
which is a city laid out the way the real one is. Flying it means you arrive
knowing roughly where you are, which is what a map on its own never tells you.
Nothing is off limits: walking into the memorial has always been allowed, it
is firing there that is not.

## The weather

Each game's page has the weather under the time of day: **Clear**,
**Cloudy**, **Rain**, **Storm**, **Fog**, **Snow** or **Random**, and it is
remembered between visits. Random holds what it has for four minutes or so
and then turns, mostly to the kind next to it (a clear sky clouds over before
it rains, a storm eases to rain before it clears), and snows only from
November to the middle of March, where it takes the place of rain. Every
change blends over half a minute.

- Cloud greys the sky, takes the sun and its shadows out of the light, and
  closes over the stars.
- Rain falls round you as streaks at six and a half to nine metres a second;
  the street darkens, goes glossy and stands in puddles as it gets wet, and
  dries over five minutes after.
- Snow falls as flakes that sway, at under half a metre to a little over one,
  and settles white on everything that faces up; rain washes it away.
- Fog closes the view to 180 m, and a soldier sees you no further than the
  weather lets him: a little over a hundred metres in fog, and the whole of
  his sight on a clear day.
- A storm throws lightning: the sky flashes at once, a bolt hundreds of
  metres tall stands on the skyline where it came down and flickers as the
  strokes come down it again, and the thunder arrives three seconds a
  kilometre later: close to, a sharp crack and a tearing and then the roll;
  from a few kilometres, a low roll in claps for ten seconds and more.

The cheat menu's **weather** group turns it further: **Off** for a clear sky
whatever was picked, any kind straight away, or Random; how strong it is,
from a quarter to twice as much; how often Random turns, from half a minute
to twenty; and whether a storm throws lightning. None of it counts as a
cheat.

![Rain at the Brandenburg Gate](docs/screenshots/weather-01-rain.png)
![A storm, and the bolt standing behind the Gate](docs/screenshots/weather-04-storm.png)

### Extreme weather

Under the weather on each game's page, and in the cheat menu's **extreme
weather** group, four kinds of weather past anything real can be switched
on, each on its own or **All**. Then they come at random, on average every
five minutes (one to twenty in the cheat menu), more than one at once if the
dice say so, and the cheat menu can bring each one now. Each is announced
twenty seconds ahead with a red band and the siren, rising and falling the
way the warning sirens in Germany do: "Achtung: Säureregen wird erwartet in
20 Sekunden. Suchen Sie sich Schutz!", counted down, and given the all clear
with a steady tone when it is over. It covers a stretch some hundreds of
metres across round where it was announced.

- **Säureregen**, acid rain: green rain under a green sky; whoever is out in
  it is eaten down to the bones in a green pool, trees melt, cars corrode.
- **Ionensturm**, an ion storm: bolts every second or so, on people, cars,
  shelters, the walls round you; whoever is within a few metres is burnt to a
  black skeleton where they stood, and what it lands on is wrecked, the
  building included.
- **Wirbelsturm**, a tornado: a funnel that comes from a quarter of a
  kilometre off and passes close; whoever it takes is thrown into the air
  and bursts on landing, trees are whirled apart, cars thrown, and near it
  you lose health.
- **Feuersturm**, a firestorm: an orange sky raining embers; whoever is out
  in it catches and burns, trees catch, cars burn.

Shelter is a roof: a bus shelter (glass, a bench and the stop's green H on
yellow) or a kiosk's awning, one every hundred and thirty metres or so of
street where the pavement has room for it, the passages of the Brandenburg
Gate, any other roof over the way
(a canopy, an arcade), or the inside of a vehicle or a mech. Under it you are
out of all four, except the very core of a tornado; the rain stops round you
there, and a line under the warning says whether where you stand keeps it
off. The people who live here run for the nearest shelter when the warning
comes, the Gate included. A bolt, a tornado or a blast brings a bus shelter
or a kiosk down, and then it shelters nobody.

![Acid rain at a bus shelter](docs/screenshots/extreme-01-acid.png)
![Dry in the Brandenburg Gate's carriageway](docs/screenshots/extreme-05-gate.png)
![A tornado coming down the street](docs/screenshots/extreme-03-tornado.png)

## Destruction

A house comes down because nothing holds it up any more, and only that part of
it. The city is still baked into per tile vertex buffers at build time and the
bundles still know nothing about storeys or rooms, so the game reads them back
out of the triangles while nobody is shooting: the city is ruled in columns
four metres square, each with the storeys of the house on it, which makes a
cell about a room.

- **A room stands if its weight has a way to the ground**, straight down or
  across to the next column that does: two rooms in brick and stone, four in
  concrete and glass. Brick arches over a gap, concrete slabs stick out a
  little past what holds them. Shoot the corner out of a ground floor and the
  corner above it comes down and the rest of the house stays. What hangs on a
  room that cannot carry it makes it creak for a second or two, and then it
  tears off.
- **Damage is done to rooms, and it adds up.** A rocket opens two or three
  rooms of a brick house and one of a concrete one, a grenade one now and
  then, a burst of fire leaves dents and holes, and five rockets into one
  front take it apart where they land and nowhere else.
- **You see into what is left.** Where a room beside a gap still stands there
  is its floor, broken off, its ceiling, how thick the wall is, and somebody's
  wallpaper. The break shows bricks, blocks of stone, or concrete with the
  steel sticking out of it. A shell hole is a hole for the eye, for a bullet
  and for you.
- **What falls is a body.** Rooms come down with the windows still in them and
  are crushed from below as they land; slabs of the front fly, turn over,
  knock a corner and come to lie on the slope. They take the next house with
  them if they hit it, or a car, or whoever is standing there. A tower whose
  foot has been shot away on one side goes over that side in one piece.
- **It leaves a heap**, a third of the volume of the house, which slides until
  it lies no steeper than rubble does. It is ground from then on: you climb
  it, a tank climbs it, a shell goes off on it. The larger pieces on top are
  cover until somebody shoots them away too.
- **Holes in the street** are cut into the ground itself, in edges short enough
  for the size of the hole, from a metre or so across to the thirty six metres
  of a warhead. The slabs, setts or asphalt are gone from them, what is left
  round the edge has cracked and lies askew, and under it is sand. A deep one
  beside a house takes its footing.
- **The bytes a tile came with are never written to.** What has gone is kept
  as a list and the tile is put together from the two whenever the list
  changes, the picture and the walls you bump into from the same one. A
  district you leave and come back to is as you left it.
- The memorial does not come down, unless you are inside its field to do it,
  and it is whole again when you have gone.

Where the numbers come from, what is a source and what is a choice, and what
went wrong on the way is in `docs/PLAN.md`, phase 157.

## Smoke, dust and fire

A puff of smoke is a body, not a blur. When the game loads it builds sixteen of
them out of little cubes and works out, for each, how much light comes back from
the right, the left, above, below, the front and the back. When one is drawn, the
light that is really there is taken apart the same way: the sun, as far as the
houses and the rest of the cloud let it through, the sky above, the street below
and the fire beside it.

- **It goes where smoke goes.** A puff takes in the air it is pushed through, so
  it grows by fifteen parts in a hundred of its way, slows down and thins out.
  From that alone a small one stops where it is and a large one rolls down the
  street, the wind bends a column over, and what is hot rises. Dust goes round
  houses and up their fronts.
- **Fire is soot that glows**, in the colour and at the brightness of something
  that hot, and a moment later it is only soot. Every fire is also a lamp: it
  lights the street, the fronts, the smoke over it and the wet road.
- **A cloud is one thing.** It is dark underneath and on the side away from the
  sun, and at the two upper tiers it throws a shadow. Walk into it and it closes
  round you.
- A warhead's cloud is a ring that rolls itself up and draws its stem after it,
  with a wall of dust going out along the streets. A house coming down pushes the
  air under it out to all sides. A rocket leaves a line across the sky, a
  flamethrower throws a liquid that burns, and a tornado hangs out of the cloud it
  comes from.
- There is only as much of it as the machine can take: what is counted is how
  many screens of it lie one over the other, from the front, and what nobody
  would see behind all the rest is left out.

Where the numbers come from is in `docs/PLAN.md`, phase 158.

## Trees burn

Anything that goes off sets light to the trees around it, over a radius
getting on for twice the blast, because fire spreads and a blast does not.
A tree that catches browns, then blackens, then either bursts or goes over,
and which of those it does is decided by the tree.

All three thousand seven hundred trees are drawn from one instanced call with
no mesh data and no per tree storage, so a fire cannot be a list of burning
trees in a buffer somewhere. It is a circle on the ground with an age: eight
of them, as eight vec4s. Every tree inside one runs the same timeline off its
own seed, so one goes up at three seconds and its neighbour stands for eight,
and the edge of a fire catches about two seconds after the middle. The crown
shrinks as the leaves go and glows at its edges while they are going, because
a burning canopy is lit from the inside and the outline is the part that
reads at a distance. A tree that topples rotates about its base in the
direction its own seed picked, accelerating, and the shadow goes over with
it.

The JavaScript side runs the same seed arithmetic, so the flames come off
real trunks and the crack of one going over happens on the tree that is going
over. The two sets of timings are written out twice and have to agree; that
is the price of not uploading anything.

## Fire you carry, and a wall of it

The flamethrower is on Z. The primary is a stream rather than a shot: a cone
two dozen metres long that drains fuel by the second instead of by the round,
sets light to whatever is in it and goes on burning it afterwards. The second
trigger throws a wall. It is a line of fire eleven metres across that leaves
you and runs away at a jogging pace, following the ground as it goes, up a
kerb and down into a crater, burning what it passes over and leaving the road
itself alight behind it for eleven seconds. The wall is not geometry: it is made
of the same burning puffs as every other fire here.

The incendiary bomb on B is the same idea thrown: a modest blast and then a
ring of burning pools, so a street is on fire for the next half minute rather
than for the frame of the explosion. The EMP on X is the opposite of all of
it, and it only matters in one mode.

## Rise of the Machines

A second way to play the same city, picked on the title screen along with the
time of day. The sky goes the colour of a dead screen, warheads come down
every two or three seconds somewhere on the skyline, and the things on the
street are steel skeletons with one red eye each, which hum while they look
for you and fire a beam from the end of their rifle when they find you. Nothing
in it is a new enemy
type: a machine is a soldier with a different body, a different gun and no
skin, because the soldier already knows how to take cover behind a real wall
and how to lose you when you break line of sight, and that behaviour is the
expensive part. The EMP stops every machine inside thirty four metres for
seven and a half seconds and leaves it standing there taking quadruple damage,
which is the whole tactic: stop them, then take them apart.

It is a mode and not a cheat, so a run in it is not marked as cheated.

## Mechs

Eight metres of walking gun platform, theirs and yours. A mech is not a
vehicle: it walks, so it follows the ground and steps over kerbs, and its legs
turn slowly while its torso turns fast. The torso is where the guns are, so it
can walk one way and shoot another, and that split is most of what makes one
feel like forty tonnes rather than like a car.

**Yours** comes out of the cheat menu and you climb in with **F**, the same
key as everything else. W A S D walks it, the mouse aims the torso and the
legs chase the torso, the left mouse is a chaingun, the right mouse throws a
salvo of six rockets, **Shift** dashes and **Space** jumps. The landing is a
weapon in its own right: forty tonnes arriving opens the road and takes apart
whatever is standing in eleven metres of it. The camera hangs behind the
shoulders, because the thing worth looking at here is the mech. **Y** puts
you in the cockpit instead: from in there your own mech is not drawn at all,
so it never fills the screen with the back of its own head, and what you see
is the inside of it, drawn over the view: the canopy frame, a dashboard with
a radar that turns with the torso and the systems (hull, shield, weapon,
rounds, pod, dash), a heading tape, brackets on what of theirs is in sight
with the distance to the one nearest the middle, and glass that cracks as
the hull goes. Back over the shoulder, or out of it, and the mech is drawn
again.

**Theirs**, the Reaper, walks in from two hundred metres, closes to about
forty, sidesteps rather than standing still, and fires five rounds then waits
two seconds. Rockets only past fifty five metres. Rise of the Machines keeps
two of them on the streets; the cheat menu will drop a pair wherever you are.

There are ten of them, and the cheat menu has a row for yours and a row for
theirs. Yours is the one the next titanfall brings; theirs is the one that
comes for you, from the menu and in Rise of the Machines, and can be random,
a new throw for each one that arrives.

| | |
|---|---|
| Warden | the all rounder: chaingun, rocket pod, a dash and a shield |
| Bruin | heavy brawler: slow, broad, a shotgun fist and a big shield |
| Heron | tall marksman: long legs, a railgun on the shoulder, thin armour |
| Lynx | light raptor: reverse knees, very fast, a long dash, little armour |
| Bastion | walking fortress: shoulder shields, a cannon, the biggest shield |
| Hornet | missile boat: two racks of ten, jump jets that clear a roof |
| Colossus | eleven metres: slow as a tram, a landing that flattens a square |
| Mantis | four legged spider: low, wide, climbs what the others cannot |
| Ram | chicken walker: no arms, a head full of guns and a charge like a train |
| Wraith | faceted and dark: fast, a beam on the arm, a shield that comes back quickly |

Each carries its own weapons, and no two the same. Yours switches between
its arms with the number keys or the wheel; theirs fires its own gun and a
rocket pod:

| Chassis | yours carries | theirs fires |
|---|---|---|
| Warden | chaingun, 40 mm cannon, EMP bomb | a chaingun in bursts |
| Bruin | Leadwall, thermite launcher, car bomb | a shotgun |
| Heron | plasma railgun, power laser | a railgun, one bolt every three seconds |
| Lynx | chaingun, car bomb, Stinger | a fast chaingun, long bursts |
| Bastion | 40 mm cannon, 88 mm flak, EMP bomb | a cannon |
| Hornet | Stinger, 88 mm flak | a swarm of small rockets |
| Colossus | 88 mm flak, 40 mm cannon, thermite launcher | flak shells, four at a time |
| Mantis | thermite launcher, power laser, car bomb | thermite canisters |
| Ram | 40 mm cannon, Leadwall | twin shells |
| Wraith | power laser, plasma railgun, EMP bomb | a beam held on you |

And every one of yours carries a Void Maw after its own arms: the void
cannon's ball nearly twice across, two in the magazine and six seconds to
reload, which reaches out at whoever it passes from 26 m rather than 16,
lands with a 34 m blast for 1200 rather than 24 m for 700, and sends a
tendril for 900 to everybody within 70 m who can be seen from where it went
off.

Each one is a row of numbers in `src/game/chassis.js` (size, where its hips
are, speed, turn, armour, shield, jump, dash, the landing, where its guns
are and which arm weapon it arrives holding) and a shape in
`src/render/mechmeshes.js` built round the same numbers. Yours wears the
chassis' own colour and theirs all wear gunmetal with red trim, which is how
you tell them apart across a square whatever they are.

Each chassis is one mesh and one instanced draw call, and the walk, the torso
turn, the pitch, the stride bob and the fall are all in the vertex shader,
which splits the mesh at that chassis' hip line; the spider's legs go in
diagonal pairs, each about its own root.

## The city is eighty one districts

Mitte at full detail is 3.22 MB over the wire and 6.5 square kilometres;
Berlin out to the city boundary is 1,718 square kilometres of lattice, and at
Mitte's detail that would be hundreds of megabytes. So the city is cut into
districts, built one at a time, thinned with distance from the middle, and
exactly one of them is in memory while you play. What a player waits for is
one district, not the city.

**The box.** The playable area is the Land of Berlin: 52.3380 to 52.6760 N,
13.0880 to 13.7620 E, which is 45.7 km by 37.4 km. That extent is the one two
independent sources give, an OpenStreetMap talk-de posting and the EPSG
registry's area of use for EPSG:3068, the Berlin Soldner grid. The city proper
is about 891 of those square kilometres; the rest of the box is Brandenburg,
and the districts that fall entirely in it come out nearly empty, which costs
almost nothing and keeps the lattice regular. The Ringbahn box, from the four
stations at its corners, is still in the code: it is no longer the edge of the
world, it is the line the detail tiers are measured from.

**The cut.** One tile grid, 458 by 375 tiles of 100 m, covers the whole thing.
A district is a rectangle of that grid. The lattice is deliberately irregular:
near the middle a district is about one and a half kilometres across, because
that streams in quickly and the detail there is high; out past the ring they
are four kilometres and past that eight, because a district is one Overpass
query and one build and nobody wants four hundred of either. The cuts land on
grid lines, so the districts partition the city exactly and nothing overlaps: a
building belongs to the district its middle is in and is built once, and roads,
parks and water are clipped at the boundary so neither side draws the other's
half. Each district is fetched from Overpass with a margin around it, so a wall
standing on a boundary arrives whole in both.

**The tiers.** Detail falls off with distance from the middle.

| tier | where | districts | what it carries |
|---|---|---|---|
| full | Mitte | 1 | every building, landmark models, stelae, windows, pavements with kerbs, 33 point height field |
| near | next door | 4 | buildings over 40 m2, simplified footprints, windows, 17 point field |
| block | out to the ring | 19 | buildings over 120 m2, flat roofs, no windows, driving roads only, 9 point field |
| outline | the rest of the city | 36 | buildings over 250 m2, 5 point field |
| sketch | the edge of the box | 21 | buildings over 600 m2, the shape of a place rather than a place |
| overflight | a second build of tiers 0 to 2 | 24 | buildings over 250 m2, all of them boxes, 200 m ground, for a fast travel flight to pass over |

**The streaming.** `World` holds an index of all eighty one and the bytes of
as many as fit: the one you are in, every one within nine hundred metres,
nothing past 2.6 km, and a ceiling of six districts and 128 MB. Tile records
carry their index in the global grid and a reference to the district buffer
their offsets point into, so the collision, the height field, the raycasts and
the renderer all carry on addressing the city by tile index and do not know
which file the bytes came from, or which of the two builds of that district it
is. Walking across a boundary is a step rather than a wait: the neighbour comes
down while you are still walking towards it, and the one behind you stays. The
loading screen is still there for arriving somewhere that is not in memory,
which is a fast travel or a link rather than a walk. The map is the whole city
whatever is loaded, drawn from the index, dim for the ones you do not have, and
you can zoom from a street out to all of Berlin and back.

**The flight.** Free travel crosses the city at four hundred metres a second,
which leaves a district a few seconds between coming into reach and going
past, and its own bundle does not arrive in that. So the streamer asks for the
overflight build instead, and looks up the line of the flight rather than in a
circle. The destination is the exception: it is fetched at the district's own
tier the moment you pick it, and the landing holds in the air until it is
there. The moment the flight ends, every district held at the overflight tier
is let go, so a walker can never reach one and no two districts you can walk
between are at different tiers.

**What it weighs.** All of Berlin at these tiers is 304 MB deployed and 107 MB
over the wire, measured on 13 October 2026 with every one of the eighty one
districts built from the live extract: 102,691 buildings over 1,717 square
kilometres, which is 0.062 MB of download per square kilometre. That was before
woods and landmarks, and before a district travelled packed; it has not been
weighed as a whole since. None of it is what a player downloads. What comes down
before you can walk is the code, the index and the district you are standing in:
4.01 MB for the city built here.

**It travels packed.** A corner of the city is twenty bytes of quite different
things, and one behind the other they are noise to a packer. So each kind of
number travels by itself, and only what has changed since the corner before
(`src/shared/pack.js`), and what comes of that is zipped. Nothing is lost by it:
the builder unpacks every district again and stops if one byte is another. Mitte
is 3.22 MB that way, where it would be 10.63 as it lies in memory with a zip over it.
A worker takes it apart while the loading screen is up, in about 0.15 seconds.

**It is simpler from afar.** Past 190 metres a tile is drawn with fewer
triangles between the corners it has, past 490 and 1,150 with fewer still, so
that nothing is off by more than about a pixel. The lists for that are worked out
by a worker when a district lands (`src/engine/afar.js`), and nobody downloads
them.

There was a hard ceiling on that number, 25 MB a district, carried over from
the brief. It is gone. It never bound anything, because the biggest district
is a third of it, and holding detail back against a figure that was never
reached is the wrong way round: the test is whether the thing is playable,
which is a wait you will sit through and a frame rate you can move in. A
ceiling is still there for anyone who wants one, and then it does fail the
build, because a limit nobody acts on is not a limit: `npm run fit -- --budget=12`.
`npm run fit -- --whole=25` still cuts the city down to what fits as a whole.
`npm run weigh` prints the table of districts, `npm run fit` prints what you
wait for, and `.github/workflows/city.yml` builds from the live extract and
publishes both.

## Two cities, and which one you are looking at

The sandbox this was built in denies every OpenStreetMap host, so the local
build runs on the offline fallback described below. The deploy has no such
limit: GitHub Actions fetches the live Overpass extract on every push, and the
site at the link above is built from it. They are not the same city.

| | offline fallback | live OSM |
|---|---|---|
| Source | 1.85 MB of generated OSM XML | 33.21 MB from overpass-api.de |
| Buildings | 1,624 | 3,135 |
| Street | 41.8 km | 340.8 km |
| Trees | 7,003 | 7,514 |
| Stelae | 2,711 | 2,711 |
| Triangles | 694,205 | 1,200,712 |
| Over the wire | 3.22 MB | 7.10 MB |
| In memory | 27.43 MB | 48.50 MB |

Mitte alone, both of them, measured on 26 December 2026. Before the landmarks were
built stone by stone and a district travelled packed, the live one had 741,881
triangles and was 13.56 MB over the wire.

Everything this project knows about Berlin that OpenStreetMap does not is in
`tools/berlin-facts.mjs`: how high and of what kind the landmarks are, the
card texts, and the size and count of the stelae; `tools/footprints.mjs` has their
outlines, as OpenStreetMap had them in December 2026. `tools/annotate.mjs` attaches
those facts to whatever extract the build was handed, and it prefers the real
feature every time: the one that has the right size and the right name and is near
enough. On the live extract it finds all 21 landmarks and gives them their proper
shapes on their real footprints, and hangs the stelae field on the memorial outline
that OSM already draws. Only where the data has nothing does a surveyed footprint
get used as it stands.

This matters more than it sounds. Every piece of curated content rides on those
facts, including the force field: the game finds the memorial through the
landmark card, so without this pass the deployed city would have no memorial,
no stelae and no field over them at all, which was exactly the state of it
until the build log was read.

## What is real and what is generated

This matters, so it is spelled out rather than glossed over.

**Relief on the frontages.** A cornice under the eaves on anything over nine
metres, and a band over the shop windows where the ground floor is a shop.
Both are bands rather than mouldings: two quads an edge, the face you see and
the underside the sun never reaches, and it is the second one that does the
work, because the shadow line under a projecting band is what makes a frontage
read as relief. Only in the middle, where you walk: it costs a quarter of the
triangles of that district and is only worth that from the pavement.

**A shell opens the wall it goes off against.** For good, and in the
collision as well as in the picture: the room behind it is there to be seen
and to be shot through. How that works is under Destruction above.

**The city streams.** Walking into another district used to be a card and a
wait. The neighbour now comes down while you are still nine hundred metres
inside your own, and crossing is a step: three districts and 26 MB held
walking east out of Mitte, with the one behind you still there when you turn
round. The card is still there for arriving somewhere that is not in memory,
which is a fast travel or a link rather than a walk.

**Roofs everywhere, and they were cheaper than flat ones.** The ring and the
outskirts had flat roofs because the tier table said a pitched roof costs four
more vertices per metre of frontage. Measured, it is the reverse: a flat roof
here is a cap plus a parapet, and a parapet is two triangles for every edge of
a footprint. Turning the roofs on took the city from 875,427 triangles to
869,559 and from 15.88 MB to 15.85, and gave the ring a skyline of red tile,
slate and copper.

**Windows everywhere, not only in the middle.** The ring and the outskirts
used to be blank walls, because the tier they are built at had the window
shader switched off. It costs nothing: the flag is one bit on the vertex and
the pattern is a fragment shader reading the building's own storey count, so
the city is the same 875,427 triangles and the same 15.88 MB either way. What
had to come first was a fade: the facade is the one pattern in this renderer
made of hard edges rather than smoothsteps, so once a pixel covers a storey it
now draws the average of a frontage instead of a pattern nobody can resolve.

**The street you are standing in.** Named under the crosshair, faint while
you walk and up for four seconds when it changes. Measured to the road
centreline rather than to a map label, because a label is a point every two
hundred and forty metres and the nearest one is routinely on the next street
over; a junction is a tie and the tie goes to the wider road.

**Surfaces with real maps.** Ten tiling maps built when the page loads, out
of the same noise the shader used to run per pixel, handed to the card as one
array texture with a mip chain and anisotropy on it. They are not albedos: the
colour of a wall comes from the palette and the colour of a road comes from
the shader, so a map carries the slope, a multiplier on the albedo and how
buried a point is in its own relief, all worked out from one height field per
material. The structure stays procedural, because a road knows where its own
centre line is and a texture does not; what the maps add is grain that
survives distance, since the card averages a mip chain down for free and a
fractal noise run per pixel has to be faded out instead. Still nothing
downloaded: 2.6 MB of bytes computed in a fifth of a second.

**What you hold.** Every weapon has a shape of its own and hands on it, some
25,000 triangles of both, and there is no model file either: a small workshop
(`src/render/forge.js`) mills, turns, cuts and moulds each one when it is
wanted, takes the edges off it and works out the shade between its parts. And
it is worked. A magazine leaves with the hand that pulls it, shells go in one
after the other and only as many as are missing, two barrels break in the
middle, a cylinder swings out, a string is drawn and the limbs of the bow give.
In the suit of The Hunt the arms are the suit's, and with its cloak on you see
through them and through what they hold.

**Who is out there.** Soldiers, machines, passers by, demons and what comes down
in The Hunt have a body each, up to 78,000 triangles of it, and there is no
model and no recorded movement behind them either. They are put together out of
simple solids that run into each other where they touch (`src/render/sculpt.js`),
on 23 bones, and how they walk is worked out while they do it: a foot that is
down stays where it is, steps are as long and as many as have been measured of
people, the hips turn to where one goes and the chest to what one looks at. A
rifle is held with both hands and points at you before it goes off, and the shot
leaves the end of it.

**The cars.** Six sorts, from a small one to a van, in the shares and the colours
they have on German streets, and taxis. A sort is a page of measures and a few
lines, out of which a coachbuilder (`src/render/coach.js`) makes the bodywork
while the game runs, in four finenesses. Gaps, lamps and grilles are drawn on it
by formula, so they are sharp from a hand's breadth. The paint has flakes under a
clear coat, a window is looked through into a room with seats, a wheel and whoever
drives, and the plates are ones Berlin could give out. A car stands on its four
wheels and its body on springs: it leans on a kerb, dips when it brakes and rocks
when it is hit. Those at the kerb are the same cars as those that drive past.

**The landmarks.** Nineteen of them are built the way a mason would, by
`tools/masonry.mjs` and what stands on it: walls with openings in them, mouldings,
columns of the three orders with their flutes and capitals, doors, domes, letters.
Each is as large as its sources say, from the Gate with its quadriga, its metopes
and its two gatehouses to the ramps in the dome of the Reichstag, the mosaic of the
Siegessäule and the king on his horse in front of the Alte Nationalgalerie. The
statues are modelled out of the same clay as the people. The shader knows how a
stone was dressed, what the rain has done to it and where copper turns green. You
walk up the steps, stand between the columns and go through the Gate, and a round
is stopped by stone where you see stone and by nothing else. Which measure is from
which source, and what is by eye, is in [docs/PLAN.md](docs/PLAN.md), phase 163.

**What stands on the street.** Lamp posts every forty five metres, alternating
sides the way they do here, cars parked at the kerb down the quieter streets,
and a bench or a bin at the odd corner. None of it is in the map: OpenStreetMap
knows where the roads are and how wide they are, and the furniture is placed
off that, at a fixed step along the centreline with the kerb worked out from
the width, so two builds put the same lamp in the same place. It is what makes
a street read as a street rather than as a corridor between two walls. Lamps
and cars carry collision that matches what is drawn, down to the car being a
rectangle the length of a car rather than a square the width of one, and
nothing stands inside anything else: a piece that would land on a car, a lamp
or a tree is dropped, which is 178 of them across Mitte. It costs 75,000
triangles there, against 188,000 for the city it stands in, and it is on in
the middle tier only, like the relief.

**Woods are planted.** A tree in OpenStreetMap is a node, and in Berlin the
nodes are mostly street trees; a wood is an area (`natural=wood` or
`landuse=forest`), and the build used to read none. What the map says is
wooded is now planted on a grid laid over the whole city, 59 trees a hectare,
13 to 22 metres tall so the crowns close, clear of the paths, the water and the
buildings, and around any tree somebody has mapped. The Grosser Tiergarten,
which is about two thirds woody ground (Rohner 2008), gets groves where the map
leaves its ground unsaid, until it is that wooded. Past the distance trees are
drawn whole, they are drawn as their crown alone out to 0.7, 1.1 or 1.6 km by
the quality tier, so a wood stays a wood across a park and from the air. See
[before](docs/screenshots/tiergarten-03-before-air.png) and
[after](docs/screenshots/tiergarten-04-after-air.png).

**The shape of a building is what OpenStreetMap says it is.** Height or
levels, `building:part` pieces instead of the envelope around them,
`min_height` for a volume that starts above the street, and the roof: its
shape (flat, gabled, hipped, pyramidal, skillion, mansard, dome and the
synonyms for each), its height or its levels, which way its ridge runs, which
way a single slope falls, and its material and colour snapped to the four
roof tones the shader carries. A tag nobody has set falls back to what most
of Berlin has, which is a flat roof with a parapet on it.

**Surveyed, from the map.** Every street centreline and its width and surface,
every landmark footprint and its height, the course of the Spree and the
Spreekanal, the outlines of the Tiergarten, the Lustgarten, Monbijoupark and the
Marx-Engels-Forum, the line of the Stadtbahn viaduct, the positions of the
station entrances, and the outline of the memorial. All in WGS84, projected to a
local metric plane centred on the Brandenburg Gate.

**Generated, from that data.** Everything you actually see. There are no
downloaded textures and no downloaded models anywhere in this project:

- Facades are generated in the fragment shader from a per building random seed
  and the building's own storey count, so a five storey block gets five rows of
  windows in its own rhythm, with shopfronts on the ground floor and lit windows
  at night.
- Landmarks are reckoned out stone by stone when the city is built, on the outline
  the map has of them: see above.
- The 2711 stelae of the Holocaust Memorial are placed on Eisenman's grid inside
  the real outline, on an undulating floor sampled from smooth noise, so the
  field rises past your head as you walk into the middle of it.
- Main streets have lines between their lanes and a bar where one has to wait,
  painted by formula from a byte the ground carries; quiet ones have none. A
  pavement has a granite kerb, small stones at the kerb and by the houses and
  large slabs on their corners between them, as Berlin lays it, and it stops where
  another street crosses. Water animates two wave trains and reflects the sky;
  trees are instanced billboards with a real trunk.
- Water comes from the water areas in the data, a long canal or river put
  together from the pieces it is mapped in, and where a river or canal has
  only its centreline, a band of water its width (the `width` tag, or 30 m
  for a river and 20 m for a canal) along it.
- Where the map gives a `building:colour`, that colour is used. Where it does
  not, a colour is picked from a Berlin palette of ochre, cream, grey, sandstone
  and red brick.
- Landmarks carry a clear zone, so the generated blocks cannot wall in the
  things people came to look at. Without one the Reichstag ends up behind a row
  of flats, which is exactly what happened the first time.

**The fallback, and why it exists.** `tools/fetch-osm.mjs` is a complete Overpass
client with retry and backoff, and it is what runs when a network is available.
The sandbox this project was built in denies every OpenStreetMap host at the
egress proxy, so `tools/synth-osm.mjs` exists as a fallback: it writes an OSM XML
document in exactly the same schema from a table of real, hand transcribed Berlin
coordinates in `tools/berlin-facts.mjs`, and fills the gaps between those streets
with generated perimeter blocks in the Berlin pattern. `data/raw/source.json`
records which of the two produced the cached file. Nothing downstream of the
parser can tell the difference, so pointing the pipeline at a live Overpass
response changes nothing else.

## How it is built

```
tools/
  fetch-osm.mjs      Overpass client, retry with exponential backoff, caching
  synth-osm.mjs      the offline fallback dataset, in the same OSM XML schema
  berlin-facts.mjs   the surveyed coordinate table
  footprints.mjs     the outlines of the landmarks, read off the map
  osm-xml.mjs        our own OSM XML reader, one forward pass, no library
  earcut.mjs         our own ear clipping triangulator with hole support
  geometry.mjs       extrusion, roofs, ribbons, lamps
  landmarks.mjs      who builds which of the buildings people came to see
  masonry.mjs        walls, openings, mouldings, columns, doors, letters
  palace.mjs         porches, cornices, balustrades, domes, stairs, roofs
  gate.mjs, reichstag.mjs, cathedral.mjs, towers.mjs, temples.mjs, domes.mjs,
  brick.mjs          the landmarks themselves
  statues.mjs        whoever stands on them, thinned out by thin.mjs
  lines.mjs          lanes, lines and stop bars
  junctions.mjs      what is left of a street or a pavement where another crosses
  terrain.mjs        the ground height field
  build-world.mjs    the whole pipeline, tiling and the binary bundle
  build-dist.mjs     produces dist/
  version1.mjs       version 1 out of the git history, to lie beside this one
  verify.mjs         headless screenshots and console error check
  test-ui.mjs        headless test of the game layer
  test-combat.mjs    headless test of the shooter, in a real browser
src/
  shared/            constants the pipeline and the runtime both import, and how
                     a district is packed
  engine/            maths, GL plumbing, tile streaming, controller, input, loop,
                     the world raycast the shooting is built on, what takes a
                     district apart (unwrap.js, inflate.js) and what makes it
                     simpler from afar (afar.js), both on a worker
  render/            the first renderer, sun position, drones, sparks, smoke, the
                     lamps, the tiers, what the graphics page sets, the
                     weapons with the hands that hold and work them, and
                     everybody else with a body and what moves it
  render/next/       the second renderer: its passes, the sky and its weather,
                     trees, grass and the signs over the shops
  shaders/           all GLSL, as JS template strings
  game/              landmarks, minimap, audio, photo mode, intro, URL state,
                     and the shooter: drones, weapon, combat rules, effects
```

### The data format

The world is cut into 100 m by 100 m tiles. Each tile carries an interleaved
vertex buffer at 20 bytes a vertex, an index buffer, a collision blob and a tree
instance list, all inside one `world-<district>.bin`, with
`world-<district>.json` listing the offsets and `world.json` indexing the
districts. The file itself is packed and zipped (`src/shared/pack.js`); what
follows is what it is once it has been taken apart, and how a bundle from before
that lies on the server.

```
offset  type        meaning
0       int16 x3    position, tile local, quantised at 1/64 m
6       int8  x4    normal, plus a vertex ambient occlusion term
10      int16 x2    uv in units of 1/32 m
14      uint8       material id
15      uint8       facade palette index in the low six bits, variation above
16      uint8       storeys
17      uint8       facade flags
18      uint16      building height in 1/16 m
```

The collision blob per tile is a list of 2D segments with a vertical span, plus
a ground height field whose size is written in the blob: 33 by 33 in the middle
of town, down to 5 by 5 out at the edge, because Berlin is flat and a height
field is 2 kB a tile whether anything in it varies or not. The character
controller only ever tests a capsule against 2D segments, which is why it is
both cheap and impossible to tunnel through at a run.

Full architecture notes, including every deviation from the original brief and
why, are in [docs/PLAN.md](docs/PLAN.md).

## Performance

Measured numbers, not estimates. See `docs/screenshots/index.json` for the raw
capture, which the verification run writes.

### The build

```
parsed 1.85 MB: nodes 14587  ways 1743  relations 9
features: buildings 1635  roads 74  areas 1  water 2  green 7  rails 2  trees 5935
geometry: 1262400 vertices, 694205 triangles, 1624 buildings, 2711 stelae,
          7003 trees, 776 lamps, 937 cars, 65 seats and bins, 41.8 km of road
tiles           646 of 34 by 19 (646 non empty)
world-core.bin  3.20 MB
world-core.json 0.18 MB
over the wire   3.22 MB gzipped
in memory       27.43 MB
max tile        847.8 kB, 26235 triangles
mean tile       39.9 kB
built in        23.8 s
```

That is Mitte, which is the district you land in. It has five times the
triangles of the first version of this table, two thirds of them in nineteen
landmarks, which is also what nearly all of the 24 seconds go into. The download
went from 2.28 MB to 4.89, to 11.06 with the landmarks, and back to 3.22 when a
district began to travel packed. There is no ceiling on that number any more, only
the question of whether the wait and the frame rate are still something you would
sit through.

### Frame rate

The only machine available to build this had no GPU at all, so the numbers below
come from Chromium running the ANGLE SwiftShader software rasteriser, which is
roughly two orders of magnitude slower than any real graphics chip. They are
reported because they are what was actually measured, and because they set a
floor: everything below is what a pure software rasteriser managed.

Triangles in view, and draw calls, on each of the four [tiers](#graphics):

| Viewpoint | low | medium | high | ultra |
|---|---|---|---|---|
| Pariser Platz | 151,486 in 69 | 161,790 in 108 | 167,175 in 227 | 169,019 in 229 |
| Through the Gate | 160,547 in 92 | 186,844 in 115 | 231,597 in 195 | 243,016 in 200 |
| Unter den Linden | 104,160 in 74 | 143,855 in 101 | 244,266 in 166 | 283,672 in 176 |
| Inside the stelae field | 123,207 in 76 | 161,458 in 107 | 189,603 in 235 | 208,945 in 237 |
| The Reichstag across the lawn | 159,597 in 86 | 182,970 in 126 | 359,938 in 241 | 644,457 in 252 |
| Under the Fernsehturm | 58,991 in 56 | 62,365 in 75 | 200,369 in 123 | 455,582 in 131 |
| Gendarmenmarkt | 186,267 in 80 | 222,352 in 131 | 291,446 in 240 | 310,286 in 248 |
| Unter den Linden at night | 118,646 in 71 | 200,412 in 110 | 288,982 in 230 | 320,975 in 239 |

What makes the difference above medium is trees with leaves and lawns with
grass. The shadow maps take another 50 to 130 calls, and the two upper tiers 22
to 24 passes over the screen.

One frame of a street with shops at 1280 by 720, drawn by the processor: 124 ms
at low, 191 ms at medium, 1.2 seconds at high and 2.2 at ultra. The upper tiers do
their work for every point of the picture, which is what a graphics chip is
built for and a processor is not.

`npm run verify` also reads each frame back at 64 by 36 and describes it: how
much of it is lit, how many tones are in it, and what share of neighbouring
pixels differ enough to count as an edge. A city frame runs from 35 to 61 per
cent edges at ultra, so a frame under five per cent fails the run. This is not
decoration. The Reichstag viewpoint spent weeks pointing at the inside of a
generated building, with a wall a hundred millimetres from the camera, and the
screenshot went on being saved and never looked at. Edges rather than colour,
because a colour test does not survive a sunset or a blue grey pavement: the
first version of this check called Pariser Platz empty.

**No measurement on real hardware, and none on a phone.** The build environment
has no GPU and no device to test on, so the 60 fps on integrated graphics and
30 fps on a mid range phone that the brief asks for are unverified, and so is
how fast the upper tiers are on a card of their own. What the project does
instead is keep to a budget and let the machine have the last word: one draw
call per tile, no per object uniform updates beyond a tile origin, 20 bytes a
point for everything the second renderer writes down, a picture that is drawn
smaller while it stutters, and a tier that is picked by the median frame time
of the first three seconds. What there is of smoke is counted in layers over the
screen, not in clouds, and what is over the tier's share is left out from the
back. The graphics page says how many pictures a second there are and at what
size, so anyone with a card can see what this section cannot say.

Three things in here were found by measuring rather than by looking, and they are
worth naming because each of them was invisible until something was checked:

- Every wall was wound against its own normals, so with back face culling on the
  entire city would have been inside out. The unit test that checks a building is
  watertight caught it before a single pixel had been drawn.
- The view distance was a vertex attribute. On a square the size of Pariser Platz
  the corners are a hundred metres away, so the ground under your feet reported
  itself as ninety metres distant, which silently picked the wrong shadow cascade
  and switched off every surface texture. It is now computed per fragment.
- Procedural detail with no mip chain aliases into moire the moment a pixel
  covers more than half a feature. Every ground pattern now widens its own edges
  to the measured pixel footprint instead of being faded out by distance
  thresholds picked by eye, which were wrong at every grazing angle.

## Screenshots

These are at `ultra` and drawn by a processor, so they show what the renderer
does and not how fast. The city in them is the synthetic one this repository
builds without a network connection, not the real one the site serves.

![Pariser Platz](docs/screenshots/01-pariser-platz.png)
*The spawn, on Pariser Platz looking west at the Gate, towards evening.*

![The Brandenburg Gate before and now](docs/screenshots/v2-49-gate-before-and-now.png)
*The Gate as it was up to phase 162, and as it is.*

![The quadriga](docs/screenshots/v2-50-quadriga.png)
*The quadriga. Every figure in the city is modelled when the city is built.*

![The Reichstag before and now](docs/screenshots/v2-51-reichstag-before-and-now.png)
*The Reichstag, before and now.*

![Gendarmenmarkt](docs/screenshots/v2-53-gendarmenmarkt.png)
*Gendarmenmarkt from above: the Konzerthaus between the two domes.*

![A street before and now](docs/screenshots/v2-56-street-before-and-now.png)
*A street before and now: lines, a kerb, and the pavement of Berlin.*

![Traffic in its lanes](docs/screenshots/v2-58-traffic.png)
*Five lanes, and traffic that keeps to them.*

![The Tiergarten](docs/screenshots/v2-12-park.png)
*The Tiergarten, with leaves on its trees and grass that grows.*

![A shop](docs/screenshots/v2-11-shops.png)
*A shop has a room behind its window, and what is in it depends on the shop.*

![A wet street at night](docs/screenshots/v2-06-wet-night.png)
*Rain at night: every lamp is a light, and the street gives it back.*

![The stelae field](docs/screenshots/04-memorial.png)
*Inside the field of 2711 stelae, on the undulating floor, under the force
field that keeps the fighting out.*

![Nine weapons](docs/screenshots/v2-33-weapons.png)
*Nine of the fifty one. Every one is made when it is wanted, hands and all.*

![Six of them being loaded](docs/screenshots/v2-34-loading.png)
*Two shells for two barrels, six chambers tipped empty, one more for the tube, a
magazine, a rocket from the front, a bolt for the crossbow.*

![The suit](docs/screenshots/v2-36-suit.png)
*The Hunt at night: in the suit, with its armour up, and hidden by it.*

![Six of those one meets](docs/screenshots/v2-38-everybody.png)
*Six of the eleven one can meet: a soldier, a machine, two passers by, a ghoul
and a brute.*

![Four passers by](docs/screenshots/v2-39-passers-by.png)
*The four passers by there are. Coat, skin and hair go by who it is.*

![Demons in the evening](docs/screenshots/v2-40-demons.png)
*Demons in the evening. The one behind is six metres tall.*

![A fight at night](docs/screenshots/v2-42-night-fight.png)
*A shot leaves the end of the weapon one sees, and lights up the street.*

![Six sorts of cars](docs/screenshots/v2-44-six-sorts.png)
*The six sorts of cars there are, one of them a taxi, and one driving past.*

![Two streets before and now](docs/screenshots/v2-43-boxes-and-cars.png)
*The same streets with the cars they had, and with those they have.*

![Rain at night](docs/screenshots/v2-45-rain-at-night.png)
*Traffic in the rain at night.*

![A car on fire at dusk](docs/screenshots/v2-48-car-on-fire.png)
*A car on fire at dusk, a moment after it has gone up.*

![A blast in a house](docs/screenshots/v2-23-blast.png)
*Two seconds after thirty metres of blast: smoke is lit from six sides, dust
rolls down the street and what was a house is rubble one can climb.*

![The rooms behind a front](docs/screenshots/v2-18-rooms.png)
*What stands after a hit has rooms in it, and what has nothing left to stand
on comes down.*

![A warhead](docs/screenshots/v2-26-warhead.png)
*A warhead over the centre, eight seconds after.*

![One place in version 1 and in version 2](docs/screenshots/v2-61-one-place-in-both.png)
*Pariser Platz in version 1 and in version 2, with the pause open and the way to the
other one in it.*

![A tornado](docs/screenshots/v2-27-tornado.png)
*Extreme weather, announced, and shelters to get under.*

![The graphics page](docs/screenshots/v2-30-graphics.png)
*The graphics page, with the game going on beside it. The number of pictures a
second is that of a processor drawing them.*

![Putting a warhead somewhere](docs/screenshots/cheat-02-targeting.png)
*Picking a target. The gold circle is the memorial, the dashed ring around it
is where the blast may not reach, and the red circle is the blast itself.*

![Vehicles on Pariser Platz](docs/screenshots/city-05-vehicles.png)
*A jeep, a tank, a helicopter and a fighter, parked on the square, as the first
renderer draws them, which is what `low` and `medium` look like.*

The rest are in [docs/screenshots](docs/screenshots); the ones whose names
begin with `v2-` are the new renderer's and
[docs/PLAN.md](docs/PLAN.md) says what each of them is of.
[docs/media/gate-to-tower.webm](docs/media/gate-to-tower.webm) is the eleven
second walk from the Gate down Unter den Linden to the foot of the Fernsehturm,
in version 1. `npm run clip` records it, straight from the page.

## Deploying

The live site is at <https://bjoern-sellnau.github.io/ld-spreefall/>.

The Pages source is **GitHub Actions**, so `.github/workflows/pages.yml` is what
publishes it. On every push it runs the unit tests, fetches a live OpenStreetMap
extract from the Overpass API, builds the world bundle of version 2 and that of
version 1 (`tools/version1.mjs`, zipped, because both have to fit into a gigabyte)
and `dist/`, and deploys that. The runners can reach Overpass, so **the deployed city is real map data**,
not the offline fallback described above. The Overpass fetch takes three to five
minutes, which is most of the run. The `Record which source was used` step prints
which dataset the build actually got, so a silent fallback cannot go unnoticed.

The other way to publish this repository is **Deploy from a branch**, where
GitHub serves the branch contents as they are and the Actions workflow never
deploys. That path needs the built bundle in the repository rather than
gitignored, which is why Mitte (`public/world-core.*`) and the index
(`public/world.json`) are committed and there is a `.nojekyll` at the root. The
unit tests stand on that Mitte too, and the Actions run them before they build
anything. It is build output, so run `npm run world` in a fresh clone and commit
the result after changing what is built under `tools/`, or a branch served site
would go on serving the old city.

To host it anywhere else: run `npm run build` and copy `dist/`. There is no
backend, no environment variable, and no build step at the far end.

## Attribution and licence

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors,
available under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/).
The attribution is shown in the page footer at all times and is burnt into every
PNG that photo mode saves, because screenshots travel further than the page does.

Any derived database produced from this data must be released under the ODbL. The
geometry in `public/world.bin` is a produced work in ODbL terms: it is generated
from OSM data and is distributed with the attribution above. The outlines of the
landmarks in `tools/footprints.mjs` are map data themselves, read off OpenStreetMap
on 25 December 2026, and are under the ODbL and not under the licence of the code.

The code in this repository is offered under the MIT licence.
