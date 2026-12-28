# VOLUTA PHerc. 1451: an automatic unrolling, 82 turns with ink, first pass

**This is a first automatic pass, not a finished scroll.** 13 % of the papyrus is on none of the turns (12 % when the smaller
second layers count too). A turn jumps onto the neighbouring sheet or cuts a fold short about once on every 3 cm of line ([how I counted](#how-i-measured)), 5.9 % of the surface runs over holes where
no sheet was found, 1.8 % is stretched, and on 9.4 % the number of the turn is in doubt. The last three are marked,
node by node. Look at the spot in the scan before you build on it.

[![The unrolled strip of PHerc. 1451, doubtful places in colour](figures/strip.jpg)](https://andreashad04.github.io/voluta-pherc1451/)

*The whole strip in 4 rows, 4.1 m from the outermost turn (top left) to the core (bottom right), with the numbers of the turns.
Below, the framed piece from near, 6.9 cm wide. In colour what this set doubts itself: violet lies over a hole, yellow is stretched, orange is
where the number is in doubt. A place without colour can be wrong too. The dark strokes are the output of an ink model. In the lower half of most turns there is hardly any ink. I do not know whether none is there or the reading misses it. Of the outermost turns (75 and up) only shreds are left.*

The strip in the browser, nothing to install: <https://andreashad04.github.io/voluta-pherc1451/>

[![The closed scroll rolls open, the film](figures/film.jpg)](https://andreashad04.github.io/voluta-pherc1451/film/)

*The closed scroll rolls open, in 44 seconds ([film page](https://andreashad04.github.io/voluta-pherc1451/film/), [in 4K](https://github.com/AndreasHad04/voluta-pherc1451/releases/latest/download/pherc1451_film_4k.mp4)). The shape, the papyrus and the ink come
from the scan and the models, faults included. The colours, the light and the table are added. The film was made before the jumps were cut out, so it says 4,631 cm2 and 11 % missing.*

## Why

PHerc. 1451 is a carbonised papyrus scroll from Herculaneum, and it is still rolled up. A voluta is one turn of a rolled papyrus.
Sheets are usually traced by hand or from a hand set seed, piece by piece. I wanted to know what happens when a computer counts all sheets of a whole scroll at
once, without a traced surface or a seed, and where that breaks. The only thing set by hand is the centre line of the scroll, a file of the Vesuvius Challenge.

## What I tried

1. **Winding phase.** The public winding surface model v3 runs on the whole scan at 9.6 um in tiles of 192 voxels, one every 96. In
   every tile its phase is a whole number on each sheet, but each tile starts counting anywhere.
2. **One number for every sheet.** All steps from sheet to sheet that the tiles see are solved together for the whole scroll. A number
   that no sheet carries costs something, and so does moving a point away from the first count.
3. **Laying flat.** The points of one turn are laid into the plane as rigidly as possible, then every node is set onto its own sheet
   again. Where two layers carry one number (folds, crushed places) the smaller one goes into `second_layers`.
4. **Holes and air.** A turn runs on over a hole when the papyrus on both sides carries its number, and the place is marked. Surface
   that runs through air is cut out, so the turns have ragged edges and gaps where the scroll is torn.
5. **Cutting jumps.** The way from every point of a turn to the next one is measured across the layers of the scan. A sheet with its gap is about 10 voxels thick
   at 9.6 um, so a way of 10 voxels or more across the layers (9 where a point between them is missing) means that the surface has left its sheet. There it is cut, and
   what lies beside the cut is marked as doubtful. This asks only the scan, not the winding model that made the count. What lay on the wall of the scroll case went out
   too (24.0 cm2). The turns went from 4,631 to 4,543 cm2, counted on the flat grid. Measured in space the loss is 301 cm2, 6.3 %, a good part of
   it steep steps between two sheets.
6. **Ink.** The public Studio ink model reads the layers around every turn. Nobody has edited what it found.

What goes in besides the scan are the winding model and the centre line of the scroll, set by hand, that the Vesuvius Challenge publishes. The code follows under MIT in January.

## What came out

82 flat meshes, one a turn, 4,543 cm2 over 13.8 cm of the height (planes 2,370 to 59,979 of the 2.399 um scan). Side by side they are a strip of 4.1 m.
For the most part the lines follow the sheets. These are the places where they do not:

![A plane of the scan with the turns drawn in, jumps circled](figures/plane.jpg)

*Plane 31,030 of the scan, left as it is, right with the turns drawn in (blue and green in turn, marked places in the colours of the first picture).
Below, the framed 5.4 mm, there the turns are thin dots so that the scan under them stays visible. Every line in this piece was gone through one by one, enlarged.
The 23 circles are places where a line steps sideways, mostly onto the neighbouring sheet, or stays off the papyrus for 0.3 mm or more. 14 of them carry a mark of the set, 9 do not. The piece was not picked: it lies halfway out, right of the centre, on the
plane in the middle of the scroll.*

- **Jumps.** Where the sheets are pressed or fan out, a turn can change its sheet, and the marks catch only a part of it. How many are left stands
  [below](#how-i-measured).
- **What is missing.** 13 % of the papyrus has no turn within 77 um, 12 % no second layer either. That was measured on 16 planes over the
  whole height, papyrus is every voxel above the Otsu level of the scan.
- **Marks.** `mark.tif` in every mesh folder: 1 found on papyrus (83 % of the area), 2 over a hole (5.9 %), 3 stretched more than
  1.5 times (1.8 %), 4 the number is in doubt (9.4 %): the winding model contradicts it, or the place lies beside a cut
  or where the surface slants across the layers.
- **The numbers of the turns** grow outwards by one and start at 8. The first one is only the innermost sheet I found, so they are names and not a count from the centre.
- **Where they don't hold.** The scroll has a tear at about plane 34,900. Below it the turns 20 to 48 go on as another sheet, and further down, from plane 31,500, the turns 49 to 61 do too. A turn should be about equally long at every height, but there they're as short as a turn one or two further in. So their numbers are one or two too high down there. If you use these turns, keep to the part above. The next version mends it.
- **Ink.** The ink is what a model sees. It is not a reading, it also marks some fibres and cracks, and no papyrologist has looked at it.

## How I measured

**Fibres traced by the team.** The annotators of the Vesuvius Challenge followed single papyrus fibres through this scroll by hand. A fibre stays in its
sheet, so it should keep one winding number from end to end. None of them went into this unrolling. I ran the public program
[spiral-fit-repair](https://github.com/TAUIL-Abd-Elilah/spiral-fit-repair) of Abd Elilah Tauil unchanged, on the 85 fibres it holds out and on the
other 663 (planes 1,800 to 9,000 and 12,000 to 14,970, counted on level 2). Kept is the share of the fibre length that keeps its number within a quarter winding, covered the share that
has a sheet on both sides.

| | held out, kept | covered | the others, kept | covered |
|---|---|---|---|---|
| turns with the second layers | 41.8 % | 79.5 % | 45.3 % | 80.9 % |
| the turns alone | 41.4 % | 78.9 % | 45.0 % | 80.0 % |

So 58 % of the length of the held out fibres still fails. Part of that is the test: the hand points run anywhere in the thickness of a sheet, and nobody knows yet how close
to 100 % a perfect unrolling would come.

**Places by lot, gone through one by one, twice.** The seed was written down first, then 20 windows of 5 x 5 mm across the scroll were drawn by lot over all turns and heights. In each
window every line was followed enlarged, about 34 of them, and the list was closed before the marks of the set were opened. Then every line was pulled
straight and gone through again without the first list, and where the two lists differ I looked a third time. The last two rows are measured by a program in the
same windows: where does a line stay 19 um or more away from all papyrus for 0.3 mm or more?

| the same 20 windows | before the cut | after the cut |
|---|---|---|
| line followed | 296 cm | 285 cm |
| jumps onto a neighbouring sheet | 50 | 19 |
| folds cut short | 18 | 14 |
| both kinds without a mark | 23 | 12 |
| runs off the papyrus, measured | 152 | 122 |
| line in these runs | 7.2 cm | 5.6 cm |

So the list has a jump or a fold cut short about every 9 cm. At 23 more places the papyrus is pressed so hard that no border between the sheets can be seen, those are not counted.
One look does not find them all: the first had 47 of the 68 before the cut, the second 51, and 30 are in both lists. If each look misses by chance, that makes about
80 before the cut and 40 after it, and this is what stood here at first. The 40 were too low.
On 26 December two programs that do not know the list searched the same lines, one by the scan and the winding model, one by the direction of the fibres. At 17 places both pointed at something that no look had marked. I mixed these 17 with 34 others and went through all of them twice more without names. At 5 of the 17 both looks saw a jump or a cut fold, at 1 more one of them did. Of 20 places drawn by lot none was a jump or a cut fold for either look. The two programs together had found only 3 of the 33 on the list, so most of what they do not find is missing on the list as well. That makes about 90 jumps and cut folds on the 285 cm, one every 3 cm or so. The margin is wide (50 to 230), because only 3 places were found both ways. `by_lot_search.csv` has the 17 places with both answers.
`by_lot.csv` has every place on the list with its coordinates in the scan. Somebody else may count a few more or less.

**My own tests.** They are quick and they are mine, so read them with care.

| | | what it cannot see |
|---|---|---|
| papyrus that has a turn within 77 um | 87 % | whether it is the right turn |
| surface that has papyrus within 29 um | 97.1 % | a jump that lands on the next sheet |
| neighbouring nodes of one turn that lie on two sheets, by the winding model | 0.6 % | what the winding model gets wrong, it made the count too |
| places where the next turn out is not the next sheet, by the winding model | 2.8 % | the same |

**Pictures on their meshes.** I compared every picture with the scan read at the nodes of its mesh. The correlation is 0.75 in the
middle and 0.50 at the lowest, and none fits better anywhere else.

## What did not work

- **From the sheets to a release.** Before the last steps the finished sheets kept 45.9 % of the held out fibre length, the released meshes keep 41.8 %.
  Cleaning and the grid of 154 um cost 2.7 points, cutting the jumps 1.4, because a fibre that crosses a cut has no sheet there.
- **My own bar.** I had set myself 46 % on the held out fibres before the run. It ended below that.
- **Judging it by the winding model.** The model that made the count finds few of its own mistakes. The circles above were found by going through
  the lines one by one, and the cuts ask the scan alone.

## What you can do with it

- **Look around.** The [page](https://andreashad04.github.io/voluta-pherc1451/) goes from the whole strip down to single fibres. Lay the second layers over it, switch the
  doubtful places on, click a spot to get its turn, its place in the scan and a link to that view, or type a scan coordinate
  and land on the sheet there. The [second page](https://andreashad04.github.io/voluta-pherc1451/unroll/) opens the closed scroll with a slider, turn by turn.
  Until 28 December 2026 that second page gave places with z and y counted from the other end. If you noted a place there, take z = 61,000 - z
  and y = 19,000 - y. The first page, the meshes and the tables were right.
- **Open a turn in VC3D**, or in any tool that takes a published segment. Every folder in `turns/` is a plain tifxyz on
  the 2.399 um volume 20260319101107, in full resolution coordinates. `mark.tif` beside it says for every node what stands behind it.
- **Find out where your own segment lies.** `python locate.py turns my_segment` lists the turns it lies on, so you see if it changes
  sheet on the way. `python locate.py turns 30620 6003 9827` does the same for one point, and `--csv numbers.csv` writes a winding number for every
  node. Two pieces of one sheet fit together, two sheets on top of each other differ by one.
- **Tell me where it jumps.** Open an issue with the place, and I will mend it in the next version.

The meshes alone are in the [release](https://github.com/AndreasHad04/voluta-pherc1451/releases/latest) as two zips, the film in 4K beside them.

## Other sets of this scroll

The [strip](https://huggingface.co/datasets/GreenTomato5/herculaneum-strips) of Green Tomato, which shows ink of this scroll too, and [sheetwalk](https://github.com/musicowololo-source/sheetwalk) by musicowololo-source.

## Files

| path | content |
|---|---|
| `turns/PHerc1451_t008` to `t089` | one tifxyz a turn, a node every 64 voxels of the 2.399 um scan, and `mark.tif` |
| `second_layers/` | 114 smaller pieces (93 cm2) where a second layer carries the number of a turn |
| `pictures/` | every turn and second layer as a picture, 38 um a pixel, papyrus with the ink over it. Row r, column c of the mesh is pixel (4c, 4r) |
| `ink/` | the ink map alone, same size |
| `turns.csv` | area, first and last plane, marks and second layers of every turn |
| `by_lot.csv` | the 68 jumps and cut folds in the 20 windows drawn by lot: place in the scan, which look found it, whether it is still in this version and whether the set marks it (the nearest grid point is marked, or one within 0.15 mm) |
| `by_lot_search.csv` | the 17 places of the later search in the same windows: window, turn, place in the scan (level 0), what each of the two looks saw |
| `locate.py`, `centre.csv` | which turns a point or a segment lies on, and the centre line it uses for the winding number |

All sheets lie upright (high z is the top of the scroll) and are seen from the inner side.

## Changes

- **26 December 2026.** The 20 windows drawn by lot were gone through a second time. The first count was too low: the table has what both looks found together, 33 places after the cut, 12 of them
  without a mark, where it said 24 jumps and 2. Before the cut it is 68, where it said 60. Folds cut short are counted now too. `by_lot.csv` is new, the text names the centre line as the one thing set by hand,
  and where torn edges overlap a click on the page gives the turn that is seen there. The meshes are the same.
- **26 December 2026, a correction.** The number of places without a mark is 12, not 10: I had read the marks of a set that was not published. Before the cut it is 23, not 13, because those marks came from the wrong set too.
- **26 December 2026, a third search.** Two programs searched the same 20 windows. I expect about 90 jumps and cut folds there now, not 40. `by_lot_search.csv` is new. The meshes are the same.

## Licence and credits

Scripts: MIT. Meshes and pictures: CC BY-NC 4.0, because they come from the scans of the Vesuvius Challenge.
Scan, centre line and hand traced fibres: Vesuvius Challenge and EduceLab. Winding surface model v3: Sean Johnson and the Vesuvius Challenge team. Ink model: Priyank Aranke (Studio). Fibre test: Abd Elilah Tauil. The page uses OpenSeadragon.
