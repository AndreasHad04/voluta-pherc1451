# VOLUTA PHerc. 1451: 82 turns with ink, 13% of the papyrus still missing

[![Strip](figures/strip.jpg)](https://andreashad04.github.io/voluta-pherc1451/)
*Violet lies over a hole, yellow is stretched, orange may have the wrong number.*

**[Open the strip in your browser](https://andreashad04.github.io/voluta-pherc1451/)**, [roll it open](https://andreashad04.github.io/voluta-pherc1451/unroll/) or watch [the film](https://andreashad04.github.io/voluta-pherc1451/film/).

I unrolled PHerc. 1451 from the public 2.4 µm scan (volume 20260319101107, places are z, y, x in its voxels). I used two public models, winding model v3 by Sean Johnson and the team for the sheets and Studio by Priyank Aranke for the ink. It's 82 turns with 4,543 cm². Side by side they're 4.1 m long, over 13.8 cm of the height.

13% of the papyrus is on none of my turns (none within 77 µm). In places a turn jumps to the sheet next to it or cuts a fold short, so look at the scan first.

![A plane of the scan with the turns](figures/plane.jpg)
*Plane 31,030, left the scan, right the same with my turns, blue and green in turn. Below 5.4 mm of it from near. I didn't choose that piece, it lies halfway out on the plane in the middle of the scroll. The 23 circles are places where a line steps sideways or stays off the papyrus for 0.3 mm or more, 14 of them carry a mark.*

## Use a turn

Each turn is a folder in `turns/`, as tifxyz for VC3D. Every point has a turn number, and `mark.tif` says when not to trust it: 1 papyrus is near (83% of the area), 2 over a hole, 3 stretched, 4 the number may be wrong. `locate.py` tells on which turns your segment lies.

**Below a crack at about plane 34,900 not every number holds.** There the turns 20 to 51 are one too high, so take one off. The turns up to 19 and 55 to 62 are right. For 52 to 54 and from 63 on I found no number that holds below the crack, so use those only above it.

## How good is it?

- **On fibres the team traced by hand.** A fibre stays in its sheet, so it should keep one turn number from end to end. On 85 fibres 42% of the length does, within a quarter of a turn, by the public test [spiral-fit-repair](https://github.com/TAUIL-Abd-Elilah/spiral-fit-repair) of Abd Elilah Tauil. None of these fibres went into the unrolling.
- **In 20 random windows.** Checked line by line, twice. On 285 cm of line there are 33 places where a turn jumps to another sheet or cuts a fold short, 12 of them without a mark. That's one every 9 cm. With the missed ones I expect about 90, one every 3 cm.
- **The ink** comes from a model, and no papyrologist has looked at it. In the lower half of most turns there's hardly any.

## More

- [NOTES.md](NOTES.md) has every measurement and file, and how it was made.
- Others on this scroll: the [strip](https://huggingface.co/datasets/GreenTomato5/herculaneum-strips) of Green Tomato, which has ink too, and [sheetwalk](https://github.com/musicowololo-source/sheetwalk) by musicowololo-source. Thanks to them and the team.

Scripts are MIT, everything else is CC BY-NC 4.0 like the scans it comes from. The program follows in January 2027.
