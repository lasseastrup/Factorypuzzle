# RATIO — design bible (v1.0)

> *There is ore. There is a quota. Between them, there is nothing. Please fix that.*

The prototype's design document (v0.9) is kept in [`archive/design-v0.9.md`](archive/design-v0.9.md).
Its reasoning about belts, junctions, picking and backpressure was hard-won and still governs the
code. This document says what the game became.

---

## 1. The idea

**A ratio is a rhythm. A ratio is a harmony. A ratio is a shape. A factory is made of ratios.**

RATIO is a factory puzzle in which those are literally the same thing. Machines strike in time with
what they make. Thirty a minute against twenty a minute *is* three against two, and you hear it. When
a line is starved it drags off the beat; when it balances, it locks, and the music resolves because the
arithmetic did. There is no soundtrack playing over the factory. The factory is the soundtrack.

There are factories inside factories, worlds inside boxes, and one law: **no box may contain itself.**
The last puzzle in the game is to break it.

### Pillars

1. **Ratios are the puzzle.** Every level is arithmetic wearing an industrial costume. (v0.9 §2)
2. **One truth, many senses.** A rate is shown as motion, sound, geometry and number, always from the
   same solved value. If two of them could disagree, one of them is a bug.
3. **Everything is inside something.** Navigation, story, progression and the final twist are all the
   same gesture: zoom.
4. **Never cut.** No loading screens and no menu that is somewhere else. The camera goes there. (One
   exception: jumping to a distant page from the contents dips to black for a moment.)
5. **The numbers are honest.** The ending is not scripted maths. It falls out of the solver.

## 2. The dial

Every bell stands on a dial that turns once every **twelve seconds**. Each delivery leaves a mark where
it landed. All quotas are multiples of 5 a minute, so a rate of *R* leaves exactly **R / 5** marks per
turn, evenly spaced: a regular polygon.

| Rate | Shape | | Rate | Shape |
|---|---|---|---|---|
| 10 | a line | | 40 | octagon |
| 15 | triangle | | 60 | dodecagon |
| 20 | square | | 90 | 18-gon |
| 30 | hexagon | | 120 | 24-gon |

Correct rate: **the shape closes.** Wrong rate: it precesses and never does. A level is complete when
every bell has received a full turn's worth and its design is capable of sustaining it — v0.9 §5.1's
two conditions, now visible as geometry. Twelve is the least common cycle of every rate in the game,
which is also why it is the length of the musical phrase.

## 3. The law and the golden ratio

A junction divides evenly. That is all it can do. Consider this wiring:

```
        ┌────────────▶ bell A
In ──▶ J
        └──▶ [ box ] ─A▶ bell B
        ▲       │B
        └───────┘        the box's lesser output returns to J
```

If the box divides its input `r : 1−r`, this plot divides its own `1/(1+r)` to A. Start with a plain
fork (`r = 1/2`) and put each result inside the next:

`1:1 → 2:1 → 3:2 → 5:3 → 8:5 → 13:8 → …`

The Fourth Movement has the player build the first three, each inside the last, with the same wiring
every time. The Fifth asks for 100 divided `61.8034… : 38.1966…` — which **no finite nesting can hit**.
The only answer is for the box to be *this* plot. The fixed point of `r = 1/(1+r)` is `1/φ`.

Euclid's definition: *the whole is to the greater as the greater is to the lesser.* It is the only ratio
a thing can have to itself. It is also the most irrational number there is, so the rhythm it makes
**never repeats** — and on the dial, successive strikes land a golden angle apart, which is how a
sunflower packs its seeds. The last dial does not close. It blooms.

None of this is faked: `solve()` runs on the plot flattened 14 copies deep. `test/solver.test.ts`
asserts every convergent.

![The last page, holding itself](img/box.jpg)

## 4. Story: the Manual

The narrator is the instruction manual, reading itself aloud.

**The rule of the script: the Manual never says "I".** Not *I, me, my, we, us, our* — it says "the
manual". Nobody points this out. `test/script.test.ts` enforces it. When the box is placed inside
itself, the first word is "I".

Each movement gives it something:

| | Movement | World | Teaches | The Manual acquires |
|---|---|---|---|---|
| I | **Pulse** | the Meadow, dawn | rates, belts, forks, two inputs | time |
| II | **Breath** | the Highlands, mist | crossings, volume, **boxes** | a pause |
| III | **Tide** | the Sea | byproducts, **return loops**, unequal splits | missing things |
| IV | **Memory** | the Snow, night | **boxes in boxes**, everything so far | remembering |
| V | **Self** | the Void | the law | *I* |

A *movement* is what the works of a watch are called, and a section of a symphony.

At the end of each movement the camera steps back and keeps going, and the world turns out to be under a
glass dome standing on the next one — still running, still carrying the player's own factories, at the
rates they built. In the fifth, the outermost world is inside a sealed dome that has been standing in the
Meadow, unremarked, since the first level.

It opens with *"Between them, there is nothing."* It closes with *"Between them, there was you."*

Voice: dry, precise, kind. Short sentences, concrete nouns, understatement. It is surprised by music,
colour and foxes, because they are not in the manual. It never mocks the player.

## 5. Structure

One continuous zoom replaces the menu: **box → page → world → the world outside it**. The pages of a
movement lie in one landscape. Finished ones keep running.

A level is called a *page* everywhere the player can see, because it is one: a printed sheet, with a
title, a margin, a number, and the law along its foot.

Worlds begin dormant: grey, still, quiet. When a level's shape closes, colour rolls out from its bell
across the land — grass stands up, flowers open, lamps light. Finishing a movement means the whole place
is alive.

### Levels

| # | Level | Quota (per min) | Idea |
|---|---|---|---|
| 1 | Between | 30 ingot | place, connect |
| 2 | Three to Two | 20 plate | the first non-unit ratio, heard as 3:2 |
| 3 | Ninety | 90 screw | belt capacity |
| 4 | Fork | 20 plate · 30 rod | branching; two bells, 2 against 3 |
| 5 | One Line In | 120 ingot | split, then merge |
| 6 | Escapement | 10 escapement | two inputs |
| 7 | Two Breaths | 20 plate · 60 pipe | separate ores, belts that must cross |
| 8 | The Manifold | 180 ingot | one trunk, tapped |
| 9 | Even Breath | 180 ingot, Mk1 only | build one box, place three |
| 10 | Smaller Outside | 60 plate | a plot that only boxes fit |
| 11 | Bellows | 10 bellows | two metals, one machine |
| 12 | The Organ | 20 bellows · 20 plate | volume and tapping an intermediate |
| 13 | What Comes With It | 40 glass · 20 slag | byproducts |
| 14 | Return | 40 glass from 50 sand | the first loop |
| 15 | Thirds | 40 · 20 ingot | unequal split from equal forks |
| 16 | Fifths | 40 · 10 | divide by five: send six, one returns |
| 17 | Lens | 10 lens | a loop feeding an assembly |
| 18 | The Lighthouse | 20 lens · 20 slag | a loop that is only partly closed |
| 19 | Two to One | 40 · 20 light | the plot folds into a box |
| 20 | Three to Two, Again | 30 · 20 light | one fork, and the last box |
| 21 | Five to Three | 50 · 30 light | the box with the box in it |
| 22 | Everything So Far | 20 memory | the three worlds, as ingredients |
| 23 | Self | φ : 1 | |

Every level ships with a reference solution that is replayed through the real router and the real solver
by the test suite, at par, with every machine at exactly 100%. Hints are drawn from the same data.

### What a page says without being asked

- What a bell wants and what a seam gives are printed round them, in words, on the paper.
- A machine that has not been used yet has a ribbon over its card with what it takes and what it gives on
  this page. The ribbon comes off for good when the machine has been put down once.
- A folded page has the shares it divides into written at its ports: `in`, `2/3`, `1/3`.
- The narrator says what a new machine is for, once, on the page that brings it. The law is underlined with
  light when it is spoken of.
- What explains a machine is never in the way of the page it is for. A phone held sideways has very little height, so
  there it stands beside the page, under the buttons; anywhere else it stands over its card, and on glass it goes
  when the page is touched, or by itself when it has been read.
- How much a belt carries can be seen from across the page: a better belt is a wider belt, its rails are blue
  or brass, and it has two or three chevrons where the plain one has one.
- When the only thing wrong with a page is a belt that is too narrow, that belt begins to glow after a while,
  and the page says so, once. The puzzle is finding the shape, not finding the culprit.
- Waiting is never the puzzle. From the third page on, a page that is right by the solver and only needs time
  to fill winds its own clock on, and slows down again for the last few strokes.

### Scoring

No stars, no combined score. Each level has three **jewels** (a watch is graded by its jewels): fewest
machines, shortest belt, least ore. They need not be won in one solution. On the pages that have no machines,
forks are counted instead.

## 6. Art direction

**A watchmaker's diorama.** Enamel, brass, blued steel, cast iron, glass. Everything is bevelled, worn at
the edges, and lit like a miniature on a bench. Warm light, long lens, shallow focus.

- Every machine is a *mechanism*: the press stamps on the frame the plate appears, because the animation
  phase is the production accumulator.
- Ingots leave the furnace glowing and cool on their way. They cool by the second and not by the metre: every thing
  on a belt knows when it was made, so a fork, a merge or a box does not make it hot again, and in a queue it goes cold.
- The same machine weathers by world: pollen, dew, salt, snow.
- State is behaviour, not badges (the rings and lamps of the prototype were removed on purpose): a starved
  machine labours, a blocked one stands still. A small pressure gauge on the casing says the rest.
- No texture files, no model files. All geometry, textures, skies and icons are generated.

## 7. Sound

There is one piece of music. It is forty-eight seconds long, at two beats a second: sixteen chords of
three seconds each, `D G Em A · Bm G D A · D G Em A · G A Bm A7`, all in the same seven notes.

- **Each world is the same piece from a different home.** The notes do not change; which of them is
  "home" does (D, E, G, B, and in the last world nowhere), so the Meadow is major, the Highlands Dorian,
  the Sea Lydian and the Snow minor.
- **Each world also has its own strand of the tune.** There are four, written against each other so that
  they can be played at once. The player hears them one at a time, hours apart. They meet on the last page.
- **A strand has a note for every half second, and a bell plays whichever one it lands on.** A slow bell
  picks out the bones of the tune; a quick one fills it in. Any two bells, whatever their quotas, are
  playing the same tune at different magnifications, so nothing the player builds can be out of key.
- Strikes are announced by the simulation a moment before they happen and scheduled in audio time, so they
  are exact to the sample and not to the frame.
- Machine → player: drill (low drum), furnace (breath and a low bar), press (anvil), mill (plucked string,
  or whatever the world plucks), lathe (small bright metal), crucible (bowed glass), tumbler (rain),
  assembler (a chord), loom (a choir).
- When the clock is wound on, the music is not. It keeps its own pace and skims the score, a step in every
  so many, so nobody waits in silence.
- Players join as things go well: a pad always, bass once something runs clean, strings when everything
  does, percussion and the tune when the shape is closing.
- Every instrument is synthesised when the game starts, in a worker, and there are no samples: struck bars
  and bells by their modes, strings by delay lines, voices by formants. So are the rooms they are heard in,
  one for each world.
- The Manual's voice begins as a worn recording, band-limited and crackling, and gains bandwidth and
  closeness with each movement. By the end it is in the room.

## 8. Rules of the simulation (inherited, extended)

- The solver knows topology, not geometry. Belts are priced in metres; nothing is on a visible grid.
- A machine has one output **connection** per product; to feed two things, branch the belt.
- One belt carries one kind of thing.
- A junction has no body. It splits evenly among branches that can accept, and holds nothing.
- Backpressure is measured against a belt's item capacity with hysteresis, once per frame.
- Loops are legal. A loop with no exit fills and stops, as it should.
- A machine with a byproduct stops if either output is blocked.
- Boxes are deep copies. A box has no behaviour: it is flattened before solving.
- Exception, once: a box that *is* the plot is flattened recursively to a fixed depth, the innermost copy
  standing in as a plain fork.
- The solver says what a design is worth. The transport, item by item, says what is happening now. They are
  written separately, and the test suite checks that they agree.

## 9. Architecture

```
src/
  sim/      items & machines, the solver, flattening, transport. No DOM, no three
  model/    editing a page: placing, routing (A*), splicing, folding, undo, packing. No DOM, no three
  data/     the pages and their solutions, hints, the page of the day
  story/    the script
  render/   engine & post stack, materials, geometry kit, machines, belts, items, land, worlds, stage
  audio/    the score, the instruments, the orchestra
  ui/       everything that is not in the world
  game/     the glue: hands, desk, director, story, sheets, saves, the page of the day, visitors
  main.ts
build.mjs   esbuild → one self-contained index.html (voice files sit beside it in assets/voice)
test/       node --test
tools/      a server, the recording studio (voice.mjs), the film crew (trailer.mjs)
```

`sim/` and `model/` never import three.js or touch the DOM, so every rule in the game can be tested in
milliseconds. `index.html` is generated; edit `src/`.

**Rendering a world inside a world.** Each world is its own scene with its own sun. A dome is a portal:
the inner scene is rendered with the outer camera carried through the dome's transform, and the glass
samples it in screen space. Because it is the same camera, swapping which world is "outside" while the
dome fills the frame is invisible. That is the whole trick, in both directions. It is also how the last
world can be under a dome in the first: the chain is a ring.

**Rendering a box.** Interiors are the same factory content under a scaled matrix, drawn from the same
instance pools. The self-containing box is that, recursively.

**Nobody may find the seam.** There are three places where one thing quietly becomes another: crossing a dome
inward, stepping back out through it, and, in the last page, each time the page you are falling into takes the place
of the one you fell out of. The test for all of them is the same: draw one instant twice, just before and just after,
and compare. What it teaches is that nothing in the picture may be measured in metres unless the picture is. How far
a shadow stands off, how close by the contact shading looks, how deep a box is below its page: each is a share of what
is being looked at, or it shows. And a world that has just gone under glass keeps the last look through its own,
because the glass in it is now a dot, and a dot that changes colour is still seen.

**Nothing pops into the picture.** A flat page rising out of flat ground is not there, and one frame later it is all
there. So it comes up askew: the corner with its name on it first, the earth tearing open just ahead of it and running
off it, and then it hangs a hand's breadth too high for a moment and drops, on the very beat the latch is heard. In the
highlands it is stone, at sea it is water and foam, in the snow it is snow, and on the last page, light.

**No grids but the player's.** All the noise here comes out of one small picture, and that is drawn on a square lattice.
Wherever its lines run along the screen, the eye finds them: clouds get square shoulders, snow lies in rows. So
the clouds, the ground, the water and the ice read that picture askew, in two different directions.

**Nothing flickers but fire.** Most blades of grass are thinner than a pixel, and what is thinner than a pixel is there
in one picture and gone in the next. So none is drawn thinner than one: where they would be, there are fewer of them, and
those are whole. Which ones stay depends on where one is looking from, and never on the wind. The shade that thousands of
moving blades throw on each other is remembered for a tenth of a second, and finds its place again when the camera moves
or when one world takes the place of another. And no shader takes a power of anything that could be below zero, not even
just outside the edge of a triangle: many graphics cards answer that with something that is not a number, and that is a
black dot. Others hide it, so looking is no proof, and `test/shaders.test.ts` reads all the shaders instead.

**Quality** adapts. How much AO, depth of field, shadow, grass and portal there is gets settled before the
first page, by timing a few real pictures. After that only the resolution moves, and only if it helps: a
phone that is saving its battery shows thirty pictures a second whatever they cost, so `game/pace.ts` looks
at the cost and not at the pace, and puts the sharpness back wherever giving it up bought nothing.

**Nothing expensive happens while a hand is moving.** Everything a world can ever be drawn with gets its
shader when the world is built, and shaders are never thrown away (three.js would, together with the last
thing that used one, and a belt that is being drawn is a new thing at every step). The next world out is
built while the reader is sitting still and being talked to. A world that has been left takes its shadow
map, its baked sky and its printed pages with it: going round all five of them for an hour has to cost no
more memory than going round once.

## 10. After the book

- **Today's page.** A new one every day, made by a generator that will only publish what its own solver has
  solved, with a name, a hint and three jewels. It lies in the Meadow, and is offered from the end of the first
  movement. There are three editions of it (all iron, with copper, with everything), so that nobody is handed a
  machine they have not met; within an edition it is the same for everybody, and it does not change under
  anybody's hands during the day.
- **The Atelier.** An empty page on a floating slab, every machine, no quota, and any box the player has
  folded.
- **Links.** Any page can be sent to somebody as a link. The whole factory is in it. Nothing is uploaded,
  and what arrives is checked before any of it is believed.
- **The ending keeps.** Leaving in the middle of the last words does not lose them; they are told again. After
  them there is a light on under the glass on the hill, and that is the way to the Atelier.
- **The fox** is not in the manual. It is the one thing in the game that nobody assembled, so it is the one thing
  in it that is soft: a skin drawn anew over a few curves whenever it moves, and fur. It has its own business. If
  you come close, it looks at you.
