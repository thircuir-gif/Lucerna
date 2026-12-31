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
