# HUSH (G0234) — Level 1: Silent Room

A single-screen 2D stealth horror game built with HTML5 Canvas (`960×540` logical resolution) and vanilla JavaScript.

## Controls
- **Move**: `WASD` / `Arrow` keys, or **Hold Left-Click** toward cursor
- **Tiptoe (silent, slower)**: Hold `Shift` or **Right-Click**
- **Retry / Reset**: Click `RETRY` or press `R`

## Level 1 Verification Log

| Case | Inputs | Expected / Verified Behavior |
| --- | --- | --- |
| **Fresh Load & First Hint** | Open `index.html`, click `START GAME` | Overlay hides, HUD initializes (`NOISE: 0%`, `KEYS: 0 / 3`, `TIME: 0.0s`, `STATE: DORMANT`), first-interaction hint `"Hold SHIFT to tiptoe & grab key"` appears above the first key, and `hazards[1..3]` remain inactive. |
| **Incorrect Action (Loud Step / Caught)** | Walk without `Shift` across active creaky floorboard (`hazards[0]`) | `noiseLevel` spikes, `emitSound` spawns a wide ripple that reaches the listener, `monster.state` switches to `HUNTING` (`"HEARD!"` label + dashed ring), and contact triggers `"CAUGHT"` overlay with reason and frozen HUD. |
| **Restart (`RETRY` / `R`)** | Press `R` or click `RETRY` | `startGame()` calls `resetGame()`, restoring player to `(65, 270)`, `keys = 0`, `elapsedTime = 0`, `noiseLevel = 0`, `firstInteractionDone = false`, and all interactive objects to `resetValue`. |
| **Complete Winning Sequence** | Hold `Shift` + `WASD`/Arrows to collect all 3 keys (`collectibles[0..2]`) and reach `exitDoor` | First key removes the hint and activates `hazards[1..3]`; collecting all 3 keys turns `exitDoor` green; touching `exitDoor` transitions to `"ESCAPED"` overlay with final time and frozen HUD. |

> **Environment Note**: Live browser playthrough could not be automated in this workspace because `chrome_devtools` MCP, `node`, and `python` were unavailable. Open `G0234/index.html` directly in a browser to run the interactive playthrough.
