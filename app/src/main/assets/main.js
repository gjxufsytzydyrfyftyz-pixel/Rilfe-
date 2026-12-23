/* Timberline — Main Game Loop, Ballistics, Controls & HUD Wiring */
(function () {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 360);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const audio = new window.AudioEngine();
  const sky = new window.SkySystem(scene);
  const world = new window.WildernessWorld(scene);
  const rifle = new window.BoltActionRifle(camera, scene, audio);

  // Player state — spawn right behind the timber firing bench overlooking the range & campfire!
  const player = {
    pos: new THREE.Vector3(0, world.getTerrainHeight(0, 1.1) + 1.66, 1.1),
    yaw: 0.0,
    pitch: -0.015,
    velX: 0,
    velZ: 0,
    height: 1.66,
    speed: 5.4,
    gongHits: 0
  };
  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0);

  // Ballistic tracers & impact sparks/dust
  const tracers = [];
  const sparks = [];
  const raycaster = new THREE.Raycaster();
  const centerNDC = new THREE.Vector2(0, 0);

  function spawnTracer(start, end) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({
      color: '#FFE5A8',
      transparent: true,
      opacity: 0.72
    });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, age: 0, life: 0.085 });
  }

  function spawnImpactBurst(point, normal, isSteel) {
    const count = isSteel ? 10 : 7;
    const color = isSteel ? '#FFD982' : '#C9B393';
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(isSteel ? 0.045 : 0.075, 0),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
      );
      mesh.position.copy(point);
      const v = new THREE.Vector3(
        normal.x * (2.2 + Math.random() * 2.8) + (Math.random() - 0.5) * 3.0,
        normal.y * (1.8 + Math.random() * 2.6) + 1.2 + Math.random() * 1.8,
        normal.z * (2.2 + Math.random() * 2.8) + (Math.random() - 0.5) * 3.0
      );
      scene.add(mesh);
      sparks.push({ mesh, vel: v, age: 0, life: isSteel ? 0.36 : 0.48 });
    }
  }

  // DOM References
  const crosshair = document.getElementById('crosshair');
  const hitRing = document.getElementById('hitRing');
  const hitToast = document.getElementById('hitToast');
  const ammoCountEl = document.getElementById('ammoCount');
  const ammoPill = document.getElementById('ammoPill');
  const scorePill = document.getElementById('scorePill');
  const gongCountEl = document.getElementById('gongCount');
  const muteBtn = document.getElementById('muteBtn');
  const muteIconOn = document.getElementById('muteIconOn');
  const muteIconOff = document.getElementById('muteIconOff');
  const adsBtn = document.getElementById('adsBtn');
  const fireBtn = document.getElementById('fireBtn');
  const reloadBtn = document.getElementById('reloadBtn');
  const inspectBtn = document.getElementById('inspectBtn');
  const startOverlay = document.getElementById('startOverlay');
  const enterBtn = document.getElementById('enterBtn');

  let toastTimer = null;
  function showHitFeedback(text) {
    hitRing.classList.remove('pop');
    void hitRing.offsetWidth;
    hitRing.classList.add('pop');
    setTimeout(() => hitRing.classList.remove('pop'), 180);

    if (text) {
      hitToast.textContent = text;
      hitToast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => hitToast.classList.remove('show'), 950);
    }
  }

  function updateAmmoUI() {
    ammoCountEl.textContent = rifle.ammo;
    ammoPill.classList.toggle('low', rifle.ammo <= 1);
  }

  function performFire() {
    audio.init();
    if (!rifle.tryFire()) {
      if (rifle.ammo === 0 && rifle.state === 'idle') {
        showHitFeedback('Reload');
      }
      return;
    }

    // Subtle crisp camera recoil punch
    player.pitch += rifle.isADS ? 0.011 : 0.016;
    player.yaw += (Math.random() - 0.5) * 0.005;
    updateAmmoUI();

    // Raycast from exact screen center (aligned cleanly with iron sights!)
    raycaster.setFromCamera(centerNDC, camera);
    const shootables = [...world.targets, world.terrain];
    const hits = raycaster.intersectObjects(shootables, false);
    const muzzleStart = rifle.getMuzzleWorldPos();

    if (hits.length > 0) {
      const hit = hits[0];
      const dist = hit.distance;
      spawnTracer(muzzleStart, hit.point);

      const nrm = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
        : new THREE.Vector3(0, 1, 0);

      if (hit.object.userData && hit.object.userData.targetType) {
        const res = world.triggerTargetHit(hit.object, raycaster.ray.direction);
        if (res && res.type === 'steel') {
          audio.playSteelGong(dist, res.sizeFactor);
          spawnImpactBurst(hit.point, nrm, true);
          player.gongHits += 1;
          gongCountEl.textContent = player.gongHits;
          scorePill.style.display = 'flex';
          showHitFeedback('DING · ' + res.distLabel);
        } else if (res && res.type === 'wood') {
          audio.playWoodThud(dist);
          spawnImpactBurst(hit.point, nrm, false);
          showHitFeedback('THUD · ' + res.distLabel);
        }
      } else {
        audio.playDirtImpact(dist);
        spawnImpactBurst(hit.point, nrm, false);
      }
    } else {
      const farPt = raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, 120);
      spawnTracer(muzzleStart, farPt);
    }
  }

  function toggleADS(forceVal) {
    const next = forceVal !== undefined ? forceVal : !rifle.isADS;
    rifle.setADS(next);
    adsBtn.classList.toggle('active', rifle.isADS);
    crosshair.classList.toggle('hidden', rifle.isADS);
  }

  function performReload() {
    audio.init();
    if (rifle.tryReload()) {
      adsBtn.classList.remove('active');
      crosshair.classList.remove('hidden');
    }
  }

  function performInspect() {
    audio.init();
    if (rifle.tryInspect()) {
      adsBtn.classList.remove('active');
      crosshair.classList.remove('hidden');
    }
  }

  /* ============ SKY WIDGET UI ============ */
  const skyWidget = document.getElementById('skyWidget');
  const skyToggleBtn = document.getElementById('skyToggleBtn');
  const skyActiveSwatch = document.getElementById('skyActiveSwatch');
  const skyActiveLabel = document.getElementById('skyActiveLabel');
  const skyChips = Array.from(document.querySelectorAll('.sky-chip'));
  const autoCycleBtn = document.getElementById('autoCycleBtn');
  const tintHueSlider = document.getElementById('tintHueSlider');
  const tintStrSlider = document.getElementById('tintStrSlider');

  function syncSkyUI(index) {
    const p = sky.presets[index];
    skyActiveLabel.textContent = p.label;
    skyActiveSwatch.style.background = p.swatch;
    skyActiveSwatch.style.boxShadow = '0 0 8px ' + p.swatch;
    skyChips.forEach((ch, idx) => ch.classList.toggle('active', idx === index));
  }

  skyToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    audio.playUiTick();
    skyWidget.classList.toggle('collapsed');
  });

  skyChips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.init();
      audio.playUiTick();
      const idx = parseInt(chip.dataset.preset, 10);
      sky.setPreset(idx);
      autoCycleBtn.classList.remove('on');
      autoCycleBtn.setAttribute('aria-pressed', 'false');
      syncSkyUI(idx);
    });
  });

  autoCycleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    audio.playUiTick();
    const next = !sky.autoCycle;
    sky.setAutoCycle(next);
    autoCycleBtn.classList.toggle('on', next);
    autoCycleBtn.setAttribute('aria-pressed', String(next));
  });

  function applyTintSliders() {
    const hue = parseFloat(tintHueSlider.value) / 100;
    let str = parseFloat(tintStrSlider.value) / 100;
    sky.setCustomTint(hue, str);
  }
  tintHueSlider.addEventListener('input', () => {
    if (parseFloat(tintStrSlider.value) === 0) {
      tintStrSlider.value = '34';
    }
    applyTintSliders();
  });
  tintStrSlider.addEventListener('input', applyTintSliders);

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    const next = !audio.muted;
    audio.setMuted(next);
    muteIconOn.style.display = next ? 'none' : 'block';
    muteIconOff.style.display = next ? 'block' : 'none';
  });

  /* ============ MULTI-TOUCH MOBILE CONTROLS ============ */
  const joyZone = document.getElementById('joystickZone');
  const joyKnob = document.getElementById('joystickKnob');
  let joyPointerId = null;
  let joyCenter = { x: 0, y: 0 };
  let joyInput = { x: 0, y: 0 };
  const joyMax = 38;

  joyZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.init();
    if (joyPointerId !== null) return;
    joyPointerId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    const rect = joyZone.getBoundingClientRect();
    joyCenter.x = rect.left + rect.width * 0.5;
    joyCenter.y = rect.top + rect.height * 0.5;
    joyZone.classList.add('active');
    updateJoy(e.clientX, e.clientY);
  });

  function updateJoy(cx, cy) {
    let dx = cx - joyCenter.x;
    let dy = cy - joyCenter.y;
    const len = Math.hypot(dx, dy);
    if (len > joyMax) {
      dx = (dx / len) * joyMax;
      dy = (dy / len) * joyMax;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    joyInput.x = dx / joyMax;
    joyInput.y = dy / joyMax;
  }

  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    updateJoy(e.clientX, e.clientY);
  });

  function endJoy(e) {
    if (e.pointerId !== joyPointerId) return;
    joyPointerId = null;
    joyInput.x = 0;
    joyInput.y = 0;
    joyKnob.style.transform = 'translate(0px, 0px)';
    joyZone.classList.remove('active');
  }
  joyZone.addEventListener('pointerup', endJoy);
  joyZone.addEventListener('pointercancel', endJoy);

  // Touch-drag camera look zone
  const lookZone = document.getElementById('lookZone');
  let lookPointerId = null;
  let lastLookX = 0;
  let lastLookY = 0;
  let mouseDownPos = null;

  lookZone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      skyWidget.classList.add('collapsed');
      if (e.button === 0 && started) {
        if (document.pointerLockElement === canvas || document.pointerLockElement === lookZone) {
          performFire();
        } else {
          lookPointerId = e.pointerId;
          lastLookX = e.clientX;
          lastLookY = e.clientY;
          mouseDownPos = { x: e.clientX, y: e.clientY };
          audio.init();
        }
      } else if (e.button === 2 && started) {
        toggleADS(true);
      }
      return;
    }
    skyWidget.classList.add('collapsed');
    audio.init();
    if (lookPointerId !== null) return;
    lookPointerId = e.pointerId;
    lookZone.setPointerCapture(e.pointerId);
    lastLookX = e.clientX;
    lastLookY = e.clientY;
  });

  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && document.pointerLockElement) {
      applyLookDelta(e.movementX, e.movementY, 0.0022);
      return;
    }
    if (e.pointerId !== lookPointerId) return;
    const dx = e.clientX - lastLookX;
    const dy = e.clientY - lastLookY;
    lastLookX = e.clientX;
    lastLookY = e.clientY;
    const sens = e.pointerType === 'mouse' ? 0.0032 : 0.0044;
    applyLookDelta(dx, dy, sens);
  });

  function endLook(e) {
    if (e.pointerType === 'mouse' && e.button === 2) {
      toggleADS(false);
    }
    if (e.pointerType === 'mouse' && e.button === 0 && mouseDownPos && started) {
      const moved = Math.hypot(e.clientX - mouseDownPos.x, e.clientY - mouseDownPos.y);
      mouseDownPos = null;
      if (moved < 6) {
        performFire();
      }
    }
    if (e.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  }
  lookZone.addEventListener('pointerup', endLook);
  lookZone.addEventListener('pointercancel', endLook);
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  function applyLookDelta(dx, dy, baseSens) {
    const adsScale = 1 - rifle.adsBlend * 0.56;
    player.yaw -= dx * baseSens * adsScale;
    player.pitch -= dy * baseSens * adsScale;
    player.pitch = Math.max(-1.22, Math.min(1.22, player.pitch));
    rifle.addLookSway(-dx, -dy);
  }

  // Mobile circular action buttons
  fireBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    performFire();
  });
  adsBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.init();
    toggleADS();
  });
  reloadBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    performReload();
  });
  inspectBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    performInspect();
  });

  /* ============ KEYBOARD + MOUSE FALLBACK ============ */
  const keys = {};
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (!started) return;
    if (k === 'r') performReload();
    else if (k === 'f') performInspect();
    else if (k === 'm') muteBtn.click();
    else if (k >= '1' && k <= '5') {
      const idx = parseInt(k, 10) - 1;
      sky.setPreset(idx);
      autoCycleBtn.classList.remove('on');
      autoCycleBtn.setAttribute('aria-pressed', 'false');
      syncSkyUI(idx);
    } else if (k === ' ') {
      e.preventDefault();
      performFire();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  /* ============ START OVERLAY ============ */
  let started = false;
  enterBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    audio.resume();
    audio.playBoltLock(true);
    started = true;
    startOverlay.classList.add('hidden');
  });

  // Allow resuming audio on any tap if Android suspended AudioContext
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) audio.resume();
  });

  /* ============ RESIZE ============ */
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  /* ============ MAIN LOOP ============ */
  let lastTime = performance.now();
  let elapsed = 0;
  let lastSkyLabelIdx = -1;
  let prevAmmo = rifle.ammo;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;
    elapsed += dt;

    // Gentle living camera sway while on entry screen
    if (!started) {
      player.yaw = Math.sin(elapsed * 0.18) * 0.24;
      player.pitch = 0.02 + Math.sin(elapsed * 0.14) * 0.03;
    }

    // Player movement (WASD + Virtual Thumbstick)
    let moveFwd = -joyInput.y;
    let moveStrafe = joyInput.x;
    if (keys['w'] || keys['arrowup']) moveFwd += 1;
    if (keys['s'] || keys['arrowdown']) moveFwd -= 1;
    if (keys['d'] || keys['arrowright']) moveStrafe += 1;
    if (keys['a'] || keys['arrowleft']) moveStrafe -= 1;

    const mag = Math.hypot(moveFwd, moveStrafe);
    if (mag > 1) {
      moveFwd /= mag;
      moveStrafe /= mag;
    }

    const fwdX = -Math.sin(player.yaw);
    const fwdZ = -Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    const speedMod = 1 - rifle.adsBlend * 0.48;
    const targetVx = (fwdX * moveFwd + rightX * moveStrafe) * player.speed * speedMod;
    const targetVz = (fwdZ * moveFwd + rightZ * moveStrafe) * player.speed * speedMod;
    const damp = 1 - Math.exp(-dt * 11);
    player.velX += (targetVx - player.velX) * damp;
    player.velZ += (targetVz - player.velZ) * damp;

    player.pos.x += player.velX * dt;
    player.pos.z += player.velZ * dt;

    // Keep player inside the serene clearing basin
    const boundR = 40;
    const distFromOrigin = Math.hypot(player.pos.x, player.pos.z + 8);
    if (distFromOrigin > boundR) {
      const pull = boundR / distFromOrigin;
      player.pos.x *= pull;
      player.pos.z = -8 + (player.pos.z + 8) * pull;
    }

    // Gentle pond shoreline keep-out
    const pdx = (player.pos.x - world.pondCenter.x) / (world.pondRadius * 0.9);
    const pdz = (player.pos.z - world.pondCenter.y) / (world.pondRadius * 0.78);
    const pd = Math.hypot(pdx, pdz);
    if (pd < 1.0 && pd > 0.001) {
      player.pos.x = world.pondCenter.x + (pdx / pd) * world.pondRadius * 0.9;
      player.pos.z = world.pondCenter.y + (pdz / pd) * world.pondRadius * 0.78;
    }

    // Smooth sliding collision against trees, boulders, bench, campfire
    const pRad = 0.45;
    for (let i = 0; i < world.colliders.length; i++) {
      const c = world.colliders[i];
      const dx = player.pos.x - c.x;
      const dz = player.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = pRad + c.r;
      if (d < minD && d > 0.001) {
        player.pos.x = c.x + (dx / d) * minD;
        player.pos.z = c.z + (dz / d) * minD;
      }
    }

    // Smooth terrain following + subtle footstep head bob
    const moveRatio = Math.min(1, Math.hypot(player.velX, player.velZ) / player.speed);
    const targetY = world.getTerrainHeight(player.pos.x, player.pos.z) + player.height;
    player.pos.y += (targetY - player.pos.y) * Math.min(1, dt * 12);

    camera.position.set(
      player.pos.x,
      player.pos.y + Math.sin(rifle.walkBobPhase) * 0.022 * moveRatio,
      player.pos.z
    );
    camera.rotation.set(player.pitch, player.yaw, 0);

    // Smooth ADS FOV zoom (62° hip -> 36° crisp iron sights!)
    const targetFov = THREE.MathUtils.lerp(62, 36, rifle.adsBlend);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    // Update systems
    sky.update(dt, elapsed, player.pos);
    renderer.toneMappingExposure = sky.current.exposure;
    world.update(dt, elapsed, sky.current, player.pos);
    rifle.update(dt, elapsed, moveRatio, sky.current.sunColor, sky.current.fireBoost, (x, z) => world.getTerrainHeight(x, z));

    // Keep HUD synced when auto-cycle changes sky or reload adds rounds one-by-one!
    if (sky.autoCycle && sky.activeIndex !== lastSkyLabelIdx) {
      lastSkyLabelIdx = sky.activeIndex;
      syncSkyUI(sky.activeIndex);
    }
    if (rifle.ammo !== prevAmmo) {
      prevAmmo = rifle.ammo;
      updateAmmoUI();
    }

    // Dynamic ambient wind, campfire crackle & night crickets
    const fireDist = Math.hypot(player.pos.x - world.campfirePos.x, player.pos.z - world.campfirePos.z);
    audio.updateAmbience(fireDist, sky.current.nightFactor);

    // Update bullet tracers
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i];
      tr.age += dt;
      if (tr.age >= tr.life) {
        scene.remove(tr.line);
        tr.line.geometry.dispose();
        tr.line.material.dispose();
        tracers.splice(i, 1);
      } else {
        tr.line.material.opacity = (1 - tr.age / tr.life) * 0.72;
      }
    }

    // Update impact sparks / dirt puffs
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        scene.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        sp.mesh.material.dispose();
        sparks.splice(i, 1);
      } else {
        sp.vel.y -= 11.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.material.opacity = 1 - sp.age / sp.life;
        sp.mesh.scale.setScalar(1 - (sp.age / sp.life) * 0.5);
      }
    }

    renderer.render(scene, camera);
  }

  syncSkyUI(sky.activeIndex);
  updateAmmoUI();
  requestAnimationFrame(animate);
})();
