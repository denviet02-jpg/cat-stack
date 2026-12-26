# Cat Stack 3D

**[Play Cat Stack in your browser](https://denviet02-jpg.github.io/cat-stack/)**

Fit kittens onto an 8×8 mat, catch fish and clear full rows or columns. Chain clears to build a combo and hear the tune climb. A ten-clear streak gets its own finale.

<img src="preview.png" alt="Cat Stack with three kittens waiting below a teal puzzle board" width="280">

## Play

Open `index.html` in a browser. The game runs on phones and desktops without a build step.

- Drag a kitten from the tray. The green tiles show where it will land. Release over a blocked spot or outside the board to cancel.
- You can also select a kitten and tap the middle of its destination.
- On a keyboard, select with **1**, **2** or **3**, move with the arrow keys and place with **Enter** or **Space**. **Escape** cancels, **P** pauses and **M** toggles sound.
- Place all three kittens to refill the tray. The round ends when none of the remaining kittens fit.

Each square earns 10 points and a fish adds 50. A clear adds 100 times the square of the number of lines cleared on that move, multiplied by the current combo. A move without a clear resets the combo.

## Publish on GitHub Pages

1. Put the files in the top level of your repository, with `index.html` next to `game.js` and `assets.js`.
2. In the repository, open **Settings → Pages**. Under **Source**, choose **Deploy from a branch**.
3. Select the branch containing the files, usually `main`, choose **/(root)** and save.
4. Once deployment finishes, open the site link shown in Pages.

See [GitHub's publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Layout, styles and startup |
| `game.js` | Puzzle rules, controls, rendering, animation and sound playback |
| `assets.js` | Embedded kitten textures and sound clips |
| `app.webmanifest` and `cat-*.png` | Installation settings and icons |
| `sw.js` | Offline cache for the hosted game |
| `preview.png` | Screenshot for this README |

The game saves progress in the current browser. Open the hosted page online once to cache the game for offline play. When publishing an update, change the cache version in `sw.js` so returning players receive the new files.
