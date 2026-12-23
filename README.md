# Timberline

A 100% offline 3D first-person low-poly wilderness & bolt-action target-shooting game built with **Three.js** (bundled locally) and packaged as a fullscreen landscape **Android app**.

## Features
- **Dynamic Customizable Skies:** Dawn, Golden Hour, Noon, Dusk, and Midnight presets with smooth transitions, **Auto Cycle**, twinkling stars, drifting clouds, golden dust motes, fireflies, and a real-time **Sky Tint** slider.
- **Tactile Bolt-Action Rifle:** Multi-part low-poly rifle with aligned iron sights (ADS), recoil kick, muzzle flash & smoke, automatic bolt cycling with spinning brass shell ejections, round-by-round tilted reloads, and weapon inspection.
- **Procedural Web Audio:** Synthesized gunshots with rolling forest echo, metallic bolt micro-sounds, brass cartridge clicks, resonant steel gong *DING*s, wind, crickets, and distance-based campfire crackle.
- **Controls:**
  - **Mobile / Touch:** Left thumbstick to walk, drag right side to look, circular buttons for Fire, ADS, Reload, and Inspect.
  - **Desktop:** `WASD` move, mouse drag/click (or Space) to fire, right-click ADS, `R` reload, `F` inspect, `1–5` sky presets, `M` mute.

## Download & Run from GitHub

### Option 1: Download Prebuilt Android APK / Web Zip (GitHub Actions)
1. Push or sync this repository to GitHub.
2. Open the **Actions** tab and select the latest **Build Timberline APK & Web Bundle** run (or trigger it manually with **Run workflow**).
3. Under **Artifacts**, download:
   - **`Timberline-debug-apk`** (`app-debug.apk` to install on Android)
   - **`Timberline-offline-web`** (zipped standalone offline web game)

### Option 2: Play the Offline Web Game Locally
All web game files live in `app/src/main/assets/` with `three.min.js` bundled locally—no internet connection needed. Unzip `Timberline-offline-web.zip` or serve `app/src/main/assets/` with any static server (e.g. `python3 -m http.server`) and open `index.html`.

### Option 3: Build in Android Studio
1. Open the project root in Android Studio.
2. Let Gradle sync, then run or build via **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
