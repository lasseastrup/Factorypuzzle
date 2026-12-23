# RATIO

**A manual, in five movements.** A factory puzzle about throughput that turns out to be about something else.

[![The meadow, with the title over it](docs/img/title.jpg)](docs/trailer.mp4)

**[The trailer](docs/trailer.mp4)**: a minute and a half, with sound, taken frame by frame from the game itself.

You are given a page, some ore, and a bell that wants to be struck a certain number of times a minute.
You put machines on the page and draw belts between them. If the numbers divide, the strokes on the
bell's dial land in the same places on every turn, a shape closes, and the page starts to play music.

**Play it:** https://lasseastrup.github.io/Factorypuzzle/ once this is on `main`, or open `index.html`.

## What is in it

- **23 pages in five movements**: Pulse, Breath, Tide, Memory and Self. Each has its own landscape, its own
  ratio and its own idea: forks, crossings, boxes inside boxes, by-products that have to go somewhere,
  loops that feed themselves, and a last page that has to contain itself.
- **One continuous place.** There are no loading screens or level maps. Every page lies in a landscape, every
  landscape stands under a glass dome inside the next one, and you can zoom all the way out.
- **A factory that is an orchestra.** All music and sound is synthesised in the browser. Every machine plays
  a part, in time and in key, so what you build is what you hear.
- **A narrator**, the Manual, with 171 recorded lines and some opinions about boxes.
- **A new puzzle every day**, built backwards from a working factory, so it always has an answer, and only from
  machines you have met.
- **The Atelier**: an empty page with everything on it, for when the book is finished.
- **Pages fold into links.** Send one to somebody and it opens in their meadow, running.
- Three jewels a page, hints that are drawn on the paper, a photo mode, captions, a still camera for people who
  get motion sick, keyboard, mouse and touch.

| | |
|---|---|
| ![The meadow, running](docs/img/meadow.jpg) | ![The highlands](docs/img/highlands.jpg) |
| ![The sea](docs/img/sea.jpg) | ![The snow](docs/img/snow.jpg) |

## How to play

| | Mouse | Touch | Keys |
|---|---|---|---|
| Put a machine down | drag its card, or click the card and then the page | drag its card | `1` to `9` |
| Lay a belt | drag from a machine to where it should go | the same | |
| Split or join a belt | drag from, or onto, the middle of a belt | the same | |
| Move a machine | hold it, or click it and drag | hold it | |
| Turn it, copy it, remove it | click it for a tag | tap it for a tag | `R`, `C`, `X` |
| Change the grade of belt | the swatches by the tray | the same | `Q` |
| Look closer, or further out | wheel | pinch | `+` `-` |
| Go into a box | double-click it, or zoom in on it | double-tap it | `E` |
| Undo, redo | the arrows, top right | the same | `Ctrl Z`, `Ctrl Shift Z` |
| Wind the clock on | the double arrow | the same | `Space` |
| Show rates | the gauge | the same, or in the menu on a phone | `V` |
| A hint | the lamp | the same | `H` |

Drag the ground to move about, hold the right button to lean the camera, `P` to take a picture, `M` for silence,
`Esc` to step back.

## Running it

```sh
npm install
npm run build     # writes index.html: one file, with the fonts and three.js inside it
npm run serve     # http://localhost:8080
npm test          # the simulation, the puzzles, the script, the score, and the monkey
npm run verify    # types, tests and a build
npm run format    # the source, laid out the way it is here
```

`index.html` also works opened straight from disk. **Edit `src/`, not `index.html`**: it is generated.
The trailer is filmed by `tools/trailer.mjs`, which says at the top how it goes about it.

## Where things are

| Path | What it is |
|---|---|
| `src/sim/` | What a factory does. A solver for steady rates, and a separate simulation that moves every item. No DOM, no drawing. |
| `src/model/` | Pages as immutable data: placing, routing belts around things, forks and bridges, saving, folding into links. |
| `src/data/` | The 23 pages with their reference solutions, the hints, and the maker of daily pages. |
| `src/render/` | The five worlds, the machines and the picture, on three.js. Every model and texture is made in code, down to the fur on the fox. |
| `src/audio/` | The instruments, the score, and the orchestra that conducts one with the other. |
| `src/story/`, `assets/voice/` | The Manual's script, and the Manual. |
| `src/game/`, `src/ui/` | Hands, camera, scenes, sheets, and everything on the glass. |
| `test/` | Tests for all of the above that can be tested without a screen, and a monkey that plays every page. |
| `docs/design.md` | How and why it is the way it is. **It gives away the ending.** |
| `archive/prototype/` | The prototype this grew out of. Still playable. |

## Some of how it works

**Two answers that have to agree.** A solver works out what every machine will settle at, including loops,
by-products and boxes that contain themselves. Independently, a second simulation moves each ore along each belt
and strikes each bell. The tests build every page and check that the two agree.

**The last page.** A box holding the page it is on can only settle at one rate: if the page passes on a share *r* of
what it is given, then *r* = 1 / (1 + *r*), and the only answer is 0.6180339… Nobody typed that number in. The
solver finds it, and the tests check that it is the golden ratio.

**The music.** Belts deliver on a beat, so a working ratio is already a rhythm. The score is four strands that can all be
sounded together; which ones you hear depends on where you are and how well the page is running.

**The narrator** is a synthetic voice (ElevenLabs), generated by `tools/voice.mjs` from the script and kept in the
repository, so the game itself never calls anybody. Everything else is made on the spot, and nothing you do
leaves your browser.

Set in EB Garamond and Jost. Drawn with [three.js](https://threejs.org).

![There is a fox. The fox isn't in the manual.](docs/img/fox.jpg)
