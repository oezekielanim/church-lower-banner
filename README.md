# TAC-GH Live Banner

A broadcast-quality lower-third graphics system for OBS Studio, driven from a
control panel docked **inside OBS**. The operator types a title and an activity,
presses **SHOW BANNER**, and the graphic animates on over the live video. No
files to edit, no scene refresh, no restart.

Built with plain HTML, CSS and JavaScript. No build step, no npm install, no
external CDN, no internet connection required. The TAC-GH mark is embedded
directly in the code, so nothing can fail to load mid-service.

---

## 1. What you get

| File | Role |
| --- | --- |
| `banner.html` | The graphic. Add this to OBS as a **Browser Source**. |
| `control.html` | The operator panel. Add this to OBS as a **Custom Browser Dock**. |
| `css/banner.css` | Layout, brand colours, animations, and the Classic design. |
| `css/designs.css` | The other eight designs. |
| `css/control.css` | The dock's interface. |
| `js/state.js` | The shared data model and the default presets. One definition, used by both pages. |
| `js/bus.js` | The transport layer between dock and banner. |
| `js/obs-ws.js` | A minimal obs-websocket v5 client (~200 lines, no dependencies). |
| `js/sha256.js` | SHA-256, needed for obs-websocket authentication. |
| `js/banner.js` | Renders whatever state it receives. |
| `js/control.js` | Owns the state, the presets, and the buttons. |
| `js/logo.js` | The TAC-GH mark, background removed, embedded as a data URI. |
| `assets/` | The logo as PNG files (transparent) plus the original JPEG, and `designs/` with the picker thumbnails. |

---

## 2. Install

You need OBS Studio 28 or newer.

1. On the GitHub page, choose **Code → Download ZIP**.
2. Extract the ZIP. Do not run it from inside the ZIP.
3. Put the extracted folder somewhere permanent — it must not move once OBS
   points at it. The folder that contains `banner.html` should be, for example:

   ```
   C:\OBS\TAC-GH-Banner\
   ```

4. Note the full path. You will need it twice in OBS.

That is the entire installation. There is nothing to compile, and no internet
connection is needed after the download.

**Updating later:** download the ZIP again and replace the files in the same
folder, then click **Refresh** on the Browser Source and restart OBS. Your
presets, settings and password are kept by OBS, not in these files.

---

## 3. OBS setup (once)

### Step 1 — Turn on the WebSocket server

This is what lets the dock push text into the banner without refreshing it.
obs-websocket ships inside OBS 28 and newer, so there is nothing to install.

1. **Tools → WebSocket Server Settings**
2. Tick **Enable WebSocket server**
3. Click **Show Connect Info** and copy the **Server Password**
4. Leave the port at **4455**
5. **Apply → OK**

### Step 2 — Add the banner as a Browser Source

1. In your live scene: **Sources → + → Browser**, name it `Lower Banner`
2. Tick **Local file**, and **Browse** to `banner.html`
3. Set **Width `1920`** and **Height `1080`**
4. **Untick** *Shutdown source when not visible*
5. **Untick** *Refresh browser when scene becomes active*
6. **OK**

> Steps 4 and 5 matter. If the source shuts down or refreshes itself, it stops
> listening and the dock cannot reach it.

The source is a full 1920×1080 transparent layer with the banner sitting in the
lower left. Leave its transform at default — do not crop or scale it. Everything
about size and position is controlled from the dock.

### Step 3 — Add the control dock

1. **Docks → Custom Browser Docks…**
2. **Dock Name:** `Live Banner`
3. **URL:** the full path to `control.html` as a file URL — forward slashes:

   ```
   file:///C:/OBS/TAC-GH-Banner/control.html
   ```

4. **Apply**, then **Close**
5. Drag the new panel wherever you want it. It works from about 300 px wide;
   docked down the right-hand side is comfortable.

### Step 4 — Connect the dock

1. In the dock, open **OBS CONNECTION**
2. Paste the **Server Password** from Step 1
3. Click **CONNECT**

The pill in the dock's top-right turns green and reads **CONNECTED**. It
reconnects by itself if OBS restarts. This is a one-time setup — the password is
remembered.

---

## 4. Running a service

```
1. Pick a preset, or type a Title and an Activity
2. Check the preview
3. SHOW BANNER
4. ... let it sit, or change the text live ...
5. HIDE
```

- **Typing while the banner is up** updates it immediately and replays the
  entrance, so corrections are safe on air.
- **Changing the design** while the banner is up swaps it and replays the entrance.
- **Changing size, position or colours** while the banner is up applies in place
  with no re-animation — no flicker in front of the congregation.
- The status strip reads **BANNER LIVE ON AIR** in red whenever the graphic is
  up, with a countdown if auto-hide is set. The preview carries the same
  **ON AIR** / **OFF AIR** tag.

### Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl + Enter` | Show banner |
| `Ctrl + H` | Hide |
| `Ctrl + L` | Clear the fields and hide |
| `Ctrl + 1` … `Ctrl + 9` | Load preset 1–9 |
| `Enter` in either text field | Show banner |

Click inside the dock once so it has keyboard focus.

### Presets

Ten presets are built in — Worship Session, Bible Reading, Sermon, Offering,
Announcements, Prayer, Special Presentation, Welcome, Testimony, Benediction.

Choosing one loads it into the fields; edit freely before showing. **SAVE**
stores the current text as a new preset, or overwrites one of the same name.
Presets and every setting persist between sessions.

---

## 5. Options

**Design**

Click a tile in the dock's *Design* panel. The choice is remembered.

| Design | Look | Suits |
| --- | --- | --- |
| Classic | Angled navy panel (the original) | Everyday use |
| Strap | Full-width band, title and activity side by side | Long titles, conventions |
| Blocks | White title box over a coloured label | Speaker names |
| Ribbon | Slanted two-colour ribbons | Praise, youth programmes |
| Capsule | Round badge, rounded bar, globe from the logo | Welcome, missions |
| Line | Text on the picture with one brand line | Worship, prayer |
| Frame | Dark panel held by corner brackets | Special presentations |
| Glass | Translucent rounded panel | Busy or colourful stages |
| Heritage | White card with a serif title | Scripture, sermon |

Every design uses only the logo's red, blue and white, keeps the logo unaltered
on white, and obeys all the options below. *Strap* always spans the full width,
so for it *Position* chooses top or bottom and which end carries the logo.

To add a design, write a block in `css/designs.css`, add its id to `DESIGNS` in
`js/state.js`, and save a 320×160 thumbnail as `assets/designs/<id>.png`.

**Timing & animation**

- *Animation* — Slide in from side, Slide up, Fade & lift, Wipe, Scale, or Cut.
  Entrance 420 ms, exit 300 ms.
- *Auto-hide* — Manual, or 5 s to 2 min. The banner enforces its own deadline,
  so it cannot get stuck on air if the dock is closed.

**Position & size**

- *Position* — five title-safe placements. Side-entering animations
  automatically reverse for right-hand positions.
- *Text align*, *Accent colours* (red→blue, blue→red, red, blue)
- *Overall size* 70–150 %, *Title size* and *Description size* 70–140 %
- Toggle the logo badge and the accent rule
- *Reset to defaults* (keeps the chosen design)

Title is capped at 48 characters, description at 90, both shown as a live
counter. Longer text wraps to two lines and clamps rather than overflowing.

---

## 6. Optional: let the dock manage the source

Under **OBS CONNECTION**, tick **Also toggle the source in a scene** and pick a
scene plus the source name (`Lower Banner`). SHOW then also enables that scene
item, and HIDE disables it once the exit animation has finished.

Most setups do not need this — the banner is invisible when hidden, so leaving
the source enabled is simpler and more reliable. Use it when you want the source
genuinely off in a particular scene. Keep *Shutdown source when not visible*
unticked either way.

---

## 7. How the dock reaches the banner

A browser source and a browser dock are separate pages that cannot call each
other directly. The dock therefore publishes on several channels at once and the
banner takes whichever arrives:

1. **obs-websocket → `obs-browser` vendor → `emit_event`** — the primary path.
   OBS dispatches a DOM event inside every browser source. Nothing is served
   over the network, the source URL is never touched, and no refresh happens.
2. **BroadcastChannel** — for same-origin pages, including the dock's preview.
3. **localStorage plus a 250 ms poll** — also persists the last state, so a
   source that gets refreshed or re-enabled comes back exactly as it was.
4. **postMessage** — drives the preview iframe inside the dock.

Every message carries a monotonically increasing `rev`. The banner ignores
anything not strictly newer than what it already applied, which is what makes
duplicate delivery across four channels harmless — and why a double-clicked
SHOW button, or the dock's 2-second re-sync heartbeat, cannot make a live
banner re-animate.

The banner holds no state of its own. It renders what it is told, which is why a
refresh mid-service is recoverable rather than fatal.

---

## 8. Troubleshooting

**The pill says NO LINK.** The WebSocket server is off or the password is wrong.
Re-check Step 1, re-paste the password, press CONNECT. Hovering the pill shows
the reason.

**The dock works but the banner never appears in OBS.**
- Is the Browser Source pointing at `banner.html` with **Local file** ticked?
- Is the source enabled (eye icon) and above the video in the source list?
- Is *Shutdown source when not visible* unticked?
- Confirm the file itself is fine: open `banner.html?show=1` in a normal browser.
  You should see the banner over white.

**A new design shows in the dock but not in OBS.** The Browser Source is still
running the older files. Select it and click **Refresh** once.

**The banner is the wrong size.** Set the Browser Source to 1920×1080 and reset
its transform in OBS (right-click → Transform → Reset Transform). Use the dock's
*Overall size* slider for sizing, not the OBS transform.

**Text is cut off.** You are at the character limit — the counter turns red.
Shorten it, or raise *Overall size* / lower *Title size*.

**Nothing responds after an OBS restart.** The dock reconnects automatically
within a couple of seconds. If not, click the pill.

---

## 9. Standalone mode

`banner.html` accepts URL parameters, which is useful for lining up a source or
for testing outside OBS:

```
banner.html?show=1
banner.html?show=1&title=Sunday%20Service&desc=Praise%20%26%20Worship
banner.html?show=1&pos=bottom-center&align=center&accent=blue&showLogo=0&scale=120
```

Any style key from `js/state.js` works, including `design=heritage`. A banner opened with parameters pins
itself and ignores the dock, so an alignment view stays put.

---

## 10. Notes

- Designed at 1920×1080 and scaled from a single derived unit, so 1280×720 and
  other canvases are proportionally identical. Most designs occupy roughly
  26–40 % of the frame width; *Strap* spans all of it.
- Only `transform`, `opacity` and `clip-path` are animated, so the graphic never
  reflows — no flicker or layout shift during a long service.
- Brand colours are sampled from the TAC-GH mark: red `#EC3138`, blue `#274794`.
  They live as CSS variables at the top of `css/banner.css`.
- Fonts come from the system (Bahnschrift, then Segoe UI, then generics). Nothing
  is fetched, so there is no flash of unstyled text.
- Operator text is inserted with `textContent`, never as HTML.

### If you would rather not use obs-websocket

Serve the folder over HTTP and the BroadcastChannel and localStorage paths carry
everything on their own:

```
cd C:\OBS\TAC-GH-Banner
python -m http.server 8080
```

Then point the Browser Source at `http://localhost:8080/banner.html` and the
dock at `http://localhost:8080/control.html`. The obs-websocket connection
becomes optional. It does mean keeping that terminal window open for the whole
broadcast, which is why the obs-websocket route above is the recommended one.
