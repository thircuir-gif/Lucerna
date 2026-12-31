# Formcast Lucerna

One browser-based studio for porcelain sculptures and lamps. Any sculpture can become a table, floor, hanging or wall lamp, and any lamp can become a sculpture. It checks that the bulb fits, plans the hidden wall plate, and can give table lamps a porcelain body that locks to the shade.

The hanging system and the twist lock are designs that have not been test cast or checked by an electrician yet.

It also plans the plaster molds, estimates print weight and cost, and exports files for 3D printing, scaled for shrinkage.

Made by Jeremie Thircuir for jade porcelain work in Jingdezhen.

Open `index.html` in a recent desktop browser with an internet connection. Everything runs in the page; designs are saved in your browser and exports download to your computer.

Copyright © 2026 Jeremie Thircuir. All rights reserved. See [LICENSE](LICENSE).


## Lucerna Duo

[Open the dedicated table lamp studio](https://thircuir-gif.github.io/Lucerna/duo/). The original studio and saved designs stay independent. Duo also works from a local copy of the entire `duo` folder, including its vendor files.

Choose one or two pieces at the top. **Shade** includes 29 designs. **Base** offers ten starting shapes with fired dimensions, contour, cross-section and relief controls. Editing a base keeps it when changing shades. Untick the box to try the suggested pairings again.

**Assembly** separates the parts to show the 45° twist lock or the resting seat. Use **Files** to export matching masters and optional plaster mold parts. Always use the shade and base from a single export. Automatic parting can vary with print resolution. The model estimates fit. Test the joint with separately supported trial firings before making a series.

In Atelier, a saved study contains a modeled shade wall and a solid base envelope. Use Duo's own export for the casting masters.

Run `node tests/duo.cjs` to check the table presets and joints. Run `python3 tools/sync-duo.py /path/to/Atelier.app` on a working bundle, then repeat with `--check` before signing.

### Duo 24 V prototype

New lamps start with a 1.2 W, 3000 K Häfele Loox5 3090 reference and an external 24 V DC supply. Older designs reopen in bulb mode. Choose **Power** to switch systems, set the dimensions of the actual carrier and lead, and inspect the fixed assembly in **Inside**. The independent plinth adds 44 mm under a single porcelain shade. Hardware stays outside the shrink-scaled masters.

**Assembly** checks the entry slots, retention and the tab sweep against the estimated inner wall. The 45° connection has no detent. Carry the lamp by the base. On Fine defaults use the resting seat for Knot Lamp, Draped Rings and Flame Lamp. For Moon on a Slab with a resting seat, raise the base to 52 mm for the proposed lead.

**Files** checks the print geometry again. A joint failure stops export. If only the light or supply fails, a ceramic study can be exported without hardware or pictures. Print the joint, section and hatch SVG templates at 100% and verify the 50 mm bar. The templates show nominal fired sizes and trial allowances. Verify release, shrinkage, stability, service access, electrical protection and steady-state temperatures on actual prototypes before series production.

Run `node tests/electrical.cjs` for the 87 combinations of shade and construction, the expected interferences, bulb compatibility, settings migration and templates.
