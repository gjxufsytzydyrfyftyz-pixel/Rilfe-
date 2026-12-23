/* Timberline — Ultra-Tactile Multi-Part Low-Poly Bolt-Action Rifle & Animations */
(function () {
  'use strict';

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
  }
  function easeInOutCubic(t) {
    t = Math.max(0, Math.min(1, t));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function clamp01(t) {
    return Math.max(0, Math.min(1, t));
  }

  class BoltActionRifle {
    constructor(camera, worldScene, audio) {
      this.camera = camera;
      this.worldScene = worldScene;
      this.audio = audio;

      this.maxAmmo = 5;
      this.ammo = 5;
      this.isADS = false;
      this.adsBlend = 0; // 0 hip -> 1 ADS

      // Animation state machine: 'idle' | 'recoil' | 'bolt' | 'reload' | 'inspect'
      this.state = 'idle';
      this.stateTime = 0;
      this.firedEvents = {};
      this.roundsToLoad = 0;
      this.roundsLoaded = 0;

      // Secondary spring recoil & sway
      this.kickZ = 0;
      this.kickZVel = 0;
      this.kickPitch = 0;
      this.kickPitchVel = 0;
      this.kickRoll = 0;
      this.kickRollVel = 0;
      this.joltY = 0;
      this.joltYVel = 0;

      this.lookSwayX = 0;
      this.lookSwayY = 0;
      this.walkBobPhase = 0;
      this.flashTimer = 0;

      // Ejected physical spinning brass shells in world space
      this.shells = [];
      this.smokePuffs = [];

      this.root = new THREE.Group();
      this.model = new THREE.Group();
      this.root.add(this.model);

      // Subtle rim light inside camera space so brass & blued steel always catch sky shimmer
      this.vmLight = new THREE.PointLight('#FFE2B8', 0.85, 3.5);
      this.vmLight.position.set(0.35, 0.45, 0.15);
      this.camera.add(this.vmLight);

      this._buildRifleModel();
      this.camera.add(this.root);

      // Hip and ADS rest poses (carefully aligned so front bead centers inside rear U-notch!)
      this.hipPos = new THREE.Vector3(0.24, -0.22, -0.44);
      this.hipRot = new THREE.Euler(0.015, -0.025, 0.0);

      // Rear sight notch sits at model Y = +0.0785, X = 0.0
      this.adsPos = new THREE.Vector3(0.0, -0.082, -0.25);
      this.adsRot = new THREE.Euler(0.0, 0.0, 0.0);
    }

    _buildRifleModel() {
      const walnutMat = new THREE.MeshStandardMaterial({
        color: '#6E3F24',
        roughness: 0.62,
        metalness: 0.05,
        flatShading: true
      });
      const darkWoodMat = new THREE.MeshStandardMaterial({
        color: '#3D2214',
        roughness: 0.56,
        metalness: 0.06,
        flatShading: true
      });
      const bluedSteelMat = new THREE.MeshStandardMaterial({
        color: '#2B323D',
        roughness: 0.34,
        metalness: 0.82,
        flatShading: true
      });
      const chromeSteelMat = new THREE.MeshStandardMaterial({
        color: '#B8C1CC',
        roughness: 0.22,
        metalness: 0.92,
        flatShading: true
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: '#D8A84E',
        roughness: 0.26,
        metalness: 0.92,
        flatShading: true
      });
      const copperMat = new THREE.MeshStandardMaterial({
        color: '#C96F3A',
        roughness: 0.32,
        metalness: 0.86,
        flatShading: true
      });
      const chamberDarkMat = new THREE.MeshBasicMaterial({ color: '#141518' });

      // Model points straight along -Z (towards target!)
      // ----- CARVED WALNUT STOCK -----
      // Buttstock
      const butt = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.115, 0.29), walnutMat);
      butt.position.set(0, -0.042, 0.29);
      butt.rotation.x = 0.08;
      this.model.add(butt);

      // Raised cheek comb
      const comb = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.17), walnutMat);
      comb.position.set(0, 0.012, 0.23);
      comb.rotation.x = 0.04;
      this.model.add(comb);

      // Gleaming brass buttplate
      const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.118, 0.014), brassMat);
      buttPlate.position.set(0, -0.052, 0.435);
      buttPlate.rotation.x = 0.08;
      this.model.add(buttPlate);

      // Curved wrist grip
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.072, 0.11), walnutMat);
      grip.position.set(0, -0.022, 0.13);
      grip.rotation.x = 0.34;
      this.model.add(grip);

      // Receiver stock cradle
      const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.22), walnutMat);
      cradle.position.set(0, 0.002, -0.01);
      this.model.add(cradle);

      // Sculpted forend
      const forend = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.042, 0.38), walnutMat);
      forend.position.set(0, 0.012, -0.29);
      this.model.add(forend);

      // Dark rosewood Schnabel forend tip
      const noseCap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.038, 0.055), darkWoodMat);
      noseCap.position.set(0, 0.014, -0.495);
      this.model.add(noseCap);

      // Brass barrel band around forend
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.018), brassMat);
      band.position.set(0, 0.025, -0.37);
      this.model.add(band);

      // Trigger guard & trigger blade
      const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.008, 0.085), brassMat);
      guardBottom.position.set(0, -0.048, 0.04);
      this.model.add(guardBottom);
      const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.028, 0.012), chromeSteelMat);
      trigger.position.set(0, -0.03, 0.055);
      trigger.rotation.x = 0.22;
      this.model.add(trigger);

      // Internal magazine floorplate (brass-rimmed bottom metal)
      const magPlate = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.11), bluedSteelMat);
      magPlate.position.set(0, -0.028, -0.045);
      this.model.add(magPlate);

      // ----- RECEIVER & BRASS ACCENT -----
      const recRear = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.08, 8), bluedSteelMat);
      recRear.rotation.x = Math.PI / 2;
      recRear.position.set(0, 0.04, 0.055);
      this.model.add(recRear);

      const recFront = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.09, 8), bluedSteelMat);
      recFront.rotation.x = Math.PI / 2;
      recFront.position.set(0, 0.04, -0.105);
      this.model.add(recFront);

      // Warm brass receiver collar band (glints dramatically in Golden Hour & Dusk!)
      const recBrassRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.0235, 0.022, 10), brassMat);
      recBrassRing.rotation.x = Math.PI / 2;
      recBrassRing.position.set(0, 0.04, -0.068);
      this.model.add(recBrassRing);

      // Left wall of receiver bridge
      const recLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.032, 0.095), bluedSteelMat);
      recLeftWall.position.set(-0.016, 0.04, -0.022);
      this.model.add(recLeftWall);

      // Dark open chamber floor / follower area visible when bolt pulls back
      const chamberVoid = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.09), chamberDarkMat);
      chamberVoid.position.set(0.004, 0.036, -0.022);
      this.model.add(chamberVoid);

      // Brass chamber follower / visible stacked brass round!
      this.chamberRound = this._createCartridgeMesh(brassMat, copperMat);
      this.chamberRound.position.set(0.004, 0.035, -0.022);
      this.model.add(this.chamberRound);

      // Animated reload cartridge that smoothly pushes in during reload
      this.reloadCartridge = this._createCartridgeMesh(brassMat, copperMat);
      this.reloadCartridge.visible = false;
      this.model.add(this.reloadCartridge);

      // ----- BLUED STEEL BARREL & IRON SIGHTS -----
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0165, 0.56, 10), bluedSteelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.042, -0.43);
      this.model.add(barrel);

      // Crown bore dark dot
      const bore = new THREE.Mesh(new THREE.CircleGeometry(0.007, 8), chamberDarkMat);
      bore.position.set(0, 0.042, -0.712);
      bore.rotation.y = Math.PI;
      this.model.add(bore);

      // REAR ADJUSTABLE U-NOTCH IRON SIGHT (aligned cleanly at Y = 0.082)
      const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.016, 0.048), bluedSteelMat);
      rearBase.position.set(0, 0.062, -0.155);
      this.model.add(rearBase);

      const notchL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.018, 0.014), bluedSteelMat);
      notchL.position.set(-0.011, 0.079, -0.14);
      this.model.add(notchL);
      const notchR = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.018, 0.014), bluedSteelMat);
      notchR.position.set(0.011, 0.079, -0.14);
      this.model.add(notchR);

      // Crisp subtle brass dots flanking the rear notch for rapid sight acquisition
      const dotMat = new THREE.MeshBasicMaterial({ color: '#F5E6B8' });
      const dotL = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.0032, 0.002), dotMat);
      dotL.position.set(-0.011, 0.081, -0.132);
      this.model.add(dotL);
      const dotR = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.0032, 0.002), dotMat);
      dotR.position.set(0.011, 0.081, -0.132);
      this.model.add(dotR);

      // FRONT SIGHT POST WITH IVORY/BRASS BEAD
      const frontBase = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.03), bluedSteelMat);
      frontBase.position.set(0, 0.056, -0.685);
      this.model.add(frontBase);

      const frontBlade = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.022, 0.014), bluedSteelMat);
      frontBlade.position.set(0, 0.072, -0.685);
      this.model.add(frontBlade);

      const frontBead = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.0036, 0),
        new THREE.MeshBasicMaterial({ color: '#FFD97D' })
      );
      frontBead.position.set(0, 0.0825, -0.684);
      this.model.add(frontBead);

      // Open protective hood ears around front sight
      const hoodL = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.024, 0.022), bluedSteelMat);
      hoodL.position.set(-0.011, 0.074, -0.685);
      this.model.add(hoodL);
      const hoodR = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.024, 0.022), bluedSteelMat);
      hoodR.position.set(0.011, 0.074, -0.685);
      this.model.add(hoodR);

      // ----- ARTICULATED BOLT ASSEMBLY -----
      this.boltSlide = new THREE.Group();
      this.boltSlide.position.set(0, 0.04, 0.0);

      this.boltRotate = new THREE.Group();
      const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.145, 8), chromeSteelMat);
      boltBody.rotation.x = Math.PI / 2;
      boltBody.position.set(0, 0, -0.012);
      this.boltRotate.add(boltBody);

      // Brass bolt shroud cap at the rear
      const boltShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0155, 0.03, 8), brassMat);
      boltShroud.rotation.x = Math.PI / 2;
      boltShroud.position.set(0, 0, 0.068);
      this.boltRotate.add(boltShroud);

      // Swept bolt handle arm + polished round knob on right side!
      const handleStem = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.009, 0.01), chromeSteelMat);
      handleStem.position.set(0.034, -0.006, 0.046);
      handleStem.rotation.z = -0.35;
      this.boltRotate.add(handleStem);

      const handleKnob = new THREE.Mesh(new THREE.DodecahedronGeometry(0.0145, 0), brassMat);
      handleKnob.position.set(0.064, -0.02, 0.046);
      this.boltRotate.add(handleKnob);

      this.boltSlide.add(this.boltRotate);
      this.model.add(this.boltSlide);

      // ----- STYLIZED MUZZLE FLASH -----
      this.muzzleFlash = new THREE.Group();
      this.muzzleFlash.position.set(0, 0.042, -0.74);
      const flashMat = new THREE.MeshBasicMaterial({
        color: '#FFD77A',
        transparent: true,
        opacity: 0.95
      });
      const flashCoreMat = new THREE.MeshBasicMaterial({
        color: '#FFF9DE',
        transparent: true,
        opacity: 0.98
      });
      const spike1 = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.24, 5), flashMat);
      spike1.rotation.x = -Math.PI / 2;
      spike1.position.z = -0.09;
      this.muzzleFlash.add(spike1);
      const spike2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), flashCoreMat);
      spike2.scale.set(1.5, 0.45, 0.9);
      this.muzzleFlash.add(spike2);
      const spike3 = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), flashMat);
      spike3.scale.set(0.45, 1.5, 0.9);
      this.muzzleFlash.add(spike3);
      this.muzzleFlash.visible = false;
      this.model.add(this.muzzleFlash);

      // Save reusable shell materials for world ejections
      this._brassMat = brassMat;
      this._copperMat = copperMat;
      this._smokeMatBase = new THREE.MeshBasicMaterial({
        color: '#EFEBE2',
        transparent: true,
        opacity: 0.48
      });
    }

    _createCartridgeMesh(brassMat, copperMat) {
      const g = new THREE.Group();
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0058, 0.048, 7), brassMat);
      casing.rotation.x = Math.PI / 2;
      g.add(casing);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.022, 7), copperMat);
      tip.rotation.x = -Math.PI / 2;
      tip.position.z = -0.034;
      g.add(tip);
      return g;
    }

    setADS(active) {
      if (this.state === 'reload') {
        this.isADS = false;
        return;
      }
      if (active && this.state === 'inspect') {
        this.state = 'idle';
        this.stateTime = 0;
      }
      this.isADS = !!active;
    }

    addLookSway(dx, dy) {
      this.lookSwayX = Math.max(-0.04, Math.min(0.04, this.lookSwayX + dx * 0.0007));
      this.lookSwayY = Math.max(-0.03, Math.min(0.03, this.lookSwayY + dy * 0.0007));
    }

    canFire() {
      return (this.state === 'idle' || this.state === 'inspect');
    }

    tryFire() {
      if (!this.canFire()) return false;
      if (this.state === 'inspect') {
        this.state = 'idle';
        this.stateTime = 0;
      }
      if (this.ammo <= 0) {
        this.audio.playDryFire();
        this.joltYVel -= 0.45;
        return false;
      }

      this.ammo -= 1;
      this.state = 'recoil';
      this.stateTime = 0;
      this.firedEvents = {};

      // Tactile sharp spring kick!
      this.kickZVel += 2.9;
      this.kickPitchVel += this.isADS ? 2.4 : 3.2;
      this.kickRollVel += (Math.random() - 0.5) * 2.2;
      this.flashTimer = 0.055;

      this.audio.playShot();
      this._spawnMuzzleSmoke();
      return true;
    }

    tryReload() {
      if (this.state === 'reload' || this.state === 'bolt' || this.state === 'recoil') return false;
      if (this.ammo >= this.maxAmmo) return false;
      this.isADS = false;
      this.roundsToLoad = this.maxAmmo - this.ammo;
      this.roundsLoaded = 0;
      this.state = 'reload';
      this.stateTime = 0;
      this.firedEvents = {};
      return true;
    }

    tryInspect() {
      if (this.state !== 'idle') return false;
      this.isADS = false;
      this.state = 'inspect';
      this.stateTime = 0;
      this.firedEvents = {};
      return true;
    }

    getMuzzleWorldPos() {
      const p = new THREE.Vector3(0, 0.042, -0.74);
      this.model.localToWorld(p);
      return p;
    }

    _spawnMuzzleSmoke() {
      const origin = this.getMuzzleWorldPos();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      for (let i = 0; i < 4; i++) {
        const geo = new THREE.DodecahedronGeometry(0.055 + i * 0.015, 0);
        const mat = this._smokeMatBase.clone();
        const puff = new THREE.Mesh(geo, mat);
        puff.position.copy(origin).addScaledVector(fwd, i * 0.14);
        this.worldScene.add(puff);
        this.smokePuffs.push({
          mesh: puff,
          vel: new THREE.Vector3(
            fwd.x * (1.2 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.4,
            0.55 + Math.random() * 0.45,
            fwd.z * (1.2 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.4
          ),
          age: 0,
          life: 0.65 + Math.random() * 0.45
        });
      }
    }

    _ejectBrassShell() {
      const portPos = new THREE.Vector3(0.05, 0.048, -0.01);
      this.model.localToWorld(portPos);

      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.009, 0.0095, 0.072, 7),
        this._brassMat
      );
      casing.position.copy(portPos);
      casing.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      this.worldScene.add(casing);

      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);

      const vel = new THREE.Vector3()
        .addScaledVector(right, 2.3 + Math.random() * 0.55)
        .addScaledVector(up, 1.5 + Math.random() * 0.4)
        .addScaledVector(back, 0.35 + Math.random() * 0.25);

      this.shells.push({
        mesh: casing,
        vel,
        spin: new THREE.Vector3(14 + Math.random() * 10, 9 + Math.random() * 8, 18 + Math.random() * 8),
        age: 0,
        bounced: false
      });
    }

    update(dt, elapsed, moveSpeedRatio, skyLightColor, fireLightBoost, groundHeightFn) {
      // Tint viewmodel accent light to catch current sky + campfire
      if (skyLightColor) {
        this.vmLight.color.copy(skyLightColor);
        this.vmLight.intensity = 0.72 + fireLightBoost * 0.14;
      }

      // Smooth ADS blend
      const targetAds = this.isADS ? 1 : 0;
      this.adsBlend += (targetAds - this.adsBlend) * (1 - Math.exp(-dt * 12));

      // Decay look sway
      this.lookSwayX *= Math.exp(-dt * 8);
      this.lookSwayY *= Math.exp(-dt * 8);

      // Spring-damper secondary recoil physics
      const spring = (val, vel, k, d) => {
        const acc = -k * val - d * vel;
        vel += acc * dt;
        val += vel * dt;
        return [val, vel];
      };
      [this.kickZ, this.kickZVel] = spring(this.kickZ, this.kickZVel, 140, 14);
      [this.kickPitch, this.kickPitchVel] = spring(this.kickPitch, this.kickPitchVel, 125, 13);
      [this.kickRoll, this.kickRollVel] = spring(this.kickRoll, this.kickRollVel, 110, 12);
      [this.joltY, this.joltYVel] = spring(this.joltY, this.joltYVel, 160, 16);

      // Muzzle flash timer
      if (this.flashTimer > 0) {
        this.flashTimer -= dt;
        this.muzzleFlash.visible = true;
        this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      } else {
        this.muzzleFlash.visible = false;
      }

      // Idle figure-8 breathing sway & walk bobbing
      const swayScale = 1 - this.adsBlend * 0.78;
      const breathX = Math.sin(elapsed * 1.15) * 0.0045 * swayScale;
      const breathY = Math.cos(elapsed * 2.3) * 0.0032 * swayScale;

      if (moveSpeedRatio > 0.05) {
        this.walkBobPhase += dt * (6.2 + moveSpeedRatio * 4.5);
      }
      const bobX = Math.cos(this.walkBobPhase * 0.5) * 0.011 * moveSpeedRatio * swayScale;
      const bobY = Math.abs(Math.sin(this.walkBobPhase)) * -0.012 * moveSpeedRatio * swayScale;

      // Pose offsets driven by current animation state machine
      let animPosX = 0, animPosY = 0, animPosZ = 0;
      let animRotX = 0, animRotY = 0, animRotZ = 0;
      let boltRotZ = 0;   // 0 = locked down, +1.18 rad (~68°) = lifted up!
      let boltPullZ = 0;  // 0 = closed, +0.105 = fully pulled back!
      let showChamberRound = this.ammo > 0;
      this.reloadCartridge.visible = false;

      this.stateTime += dt;
      const t = this.stateTime;

      if (this.state === 'recoil') {
        // Brief punchy beat before automatic bolt cycling begins!
        if (t >= 0.21) {
          this.state = 'bolt';
          this.stateTime = 0;
          this.firedEvents = {};
        }
      } else if (this.state === 'bolt') {
        // Full tactile bolt cycle: UP → BACK (eject brass!) → FORWARD → DOWN
        // Slight roll so player admires the gleaming bolt cycling!
        const rollEnv = Math.sin(clamp01(t / 0.84) * Math.PI);
        animRotZ = 0.22 * rollEnv * (1 - this.adsBlend * 0.55);
        animPosX = -0.018 * rollEnv * (1 - this.adsBlend * 0.5);
        animRotX = -0.05 * rollEnv;

        if (t < 0.16) {
          // 1. Lift bolt handle UP
          if (!this.firedEvents.lift) { this.audio.playBoltLift(); this.firedEvents.lift = true; }
          boltRotZ = easeOutCubic(t / 0.16) * 1.18;
        } else if (t < 0.36) {
          // 2. Pull bolt BACK + eject spinning brass shell!
          if (!this.firedEvents.back) { this.audio.playBoltBack(); this.firedEvents.back = true; }
          boltRotZ = 1.18;
          const p = easeOutCubic((t - 0.16) / 0.20);
          boltPullZ = p * 0.105;
          animPosZ = p * 0.024;
          if (t > 0.27 && !this.firedEvents.eject) {
            this._ejectBrassShell();
            this.audio.playShellEject();
            this.firedEvents.eject = true;
          }
        } else if (t < 0.45) {
          // Brief crisp dwell at full open
          boltRotZ = 1.18;
          boltPullZ = 0.105;
          animPosZ = 0.024;
        } else if (t < 0.67) {
          // 3. Push bolt FORWARD chambering fresh brass round!
          if (!this.firedEvents.fwd) { this.audio.playBoltForward(); this.firedEvents.fwd = true; }
          boltRotZ = 1.18;
          const p = easeInOutCubic((t - 0.45) / 0.22);
          boltPullZ = (1 - p) * 0.105;
          animPosZ = (1 - p) * 0.024 - 0.008 * p;
        } else if (t < 0.84) {
          // 4. Snap bolt DOWN & lock!
          if (!this.firedEvents.lock) {
            this.audio.playBoltLock(false);
            this.kickRollVel -= 0.7;
            this.firedEvents.lock = true;
          }
          const p = easeOutCubic((t - 0.67) / 0.17);
          boltRotZ = (1 - p) * 1.18;
        } else {
          this.state = 'idle';
          this.stateTime = 0;
        }
      } else if (this.state === 'reload') {
        // Sideways tilt reload showing open brass receiver & feeding cartridges one by one!
        const liftDur = 0.22;
        const backDur = 0.22;
        const openAt = liftDur + backDur; // 0.44s
        const perRound = 0.34;
        const feedEnd = openAt + this.roundsToLoad * perRound;
        const closeStart = feedEnd + 0.12;
        const totalDur = closeStart + 0.48;

        const tiltIn = clamp01(t / 0.28);
        const tiltOut = clamp01((totalDur - t) / 0.3);
        const tilt = easeInOutCubic(Math.min(tiltIn, tiltOut));

        animPosX = -0.055 * tilt;
        animPosY = -0.015 * tilt;
        animPosZ = 0.03 * tilt;
        animRotZ = 0.52 * tilt; // Tilt sideways clearly showing the action!
        animRotY = -0.18 * tilt;
        animRotX = -0.08 * tilt;

        if (t < liftDur) {
          if (!this.firedEvents.rlift) { this.audio.playBoltLift(); this.firedEvents.rlift = true; }
          boltRotZ = easeOutCubic(t / liftDur) * 1.18;
        } else if (t < openAt) {
          if (!this.firedEvents.rback) { this.audio.playBoltBack(); this.firedEvents.rback = true; }
          boltRotZ = 1.18;
          boltPullZ = easeOutCubic((t - liftDur) / backDur) * 0.108;
        } else if (t < closeStart) {
          boltRotZ = 1.18;
          boltPullZ = 0.108;

          // Feed each missing brass cartridge visibly one-by-one!
          const feedT = t - openAt;
          const idx = Math.floor(feedT / perRound);
          const local = clamp01((feedT - idx * perRound) / perRound);

          if (idx < this.roundsToLoad) {
            this.reloadCartridge.visible = true;
            // Smooth arc dropping into chamber + pushing slightly forward
            const drop = easeInOutCubic(local);
            this.reloadCartridge.position.set(
              0.035 * (1 - drop) + 0.004 * drop,
              0.125 * (1 - drop) + 0.036 * drop,
              -0.012 - 0.01 * drop
            );
            this.reloadCartridge.rotation.set(-0.22 * (1 - drop), 0, -0.35 * (1 - drop));

            if (local > 0.58 && !this.firedEvents['round_' + idx]) {
              this.firedEvents['round_' + idx] = true;
              this.audio.playCartridgeLoad(idx);
              this.ammo = Math.min(this.maxAmmo, this.ammo + 1);
              this.roundsLoaded += 1;
              this.joltYVel -= 0.72; // Tactile downward gun jolt on every seated cartridge!
            }
          }
          showChamberRound = this.ammo > 0;
        } else if (t < closeStart + 0.24) {
          if (!this.firedEvents.rfwd) { this.audio.playBoltForward(); this.firedEvents.rfwd = true; }
          boltRotZ = 1.18;
          boltPullZ = (1 - easeInOutCubic((t - closeStart) / 0.24)) * 0.108;
          showChamberRound = true;
        } else if (t < totalDur) {
          if (!this.firedEvents.rlock) {
            this.audio.playBoltLock(true);
            this.kickZVel += 0.9;
            this.kickRollVel -= 1.2;
            this.firedEvents.rlock = true;
          }
          boltRotZ = (1 - easeOutCubic((t - (closeStart + 0.24)) / 0.24)) * 1.18;
          showChamberRound = true;
        } else {
          this.state = 'idle';
          this.stateTime = 0;
        }
      } else if (this.state === 'inspect') {
        // Dramatic weapon inspection catching the current sky's light!
        const dur = 3.8;
        if (t < dur) {
          const p = t / dur;
          const env = Math.sin(clamp01(p * 1.0) * Math.PI);
          if (p < 0.45) {
            const k = easeInOutCubic(p / 0.45);
            animPosX = -0.10 * k;
            animPosY = 0.04 * k;
            animPosZ = 0.08 * k;
            animRotY = 0.85 * k;
            animRotZ = 0.58 * k;
            animRotX = 0.14 * k;
          } else if (p < 0.78) {
            const k = easeInOutCubic((p - 0.45) / 0.33);
            animPosX = -0.10 + 0.08 * k;
            animPosY = 0.04 - 0.01 * k;
            animPosZ = 0.08 - 0.02 * k;
            animRotY = 0.85 - 1.55 * k;
            animRotZ = 0.58 - 1.06 * k;
            animRotX = 0.14 - 0.22 * k;
          } else {
            const k = easeInOutCubic((p - 0.78) / 0.22);
            animPosX = (-0.02) * (1 - k);
            animPosY = 0.03 * (1 - k);
            animPosZ = 0.06 * (1 - k);
            animRotY = (-0.70) * (1 - k);
            animRotZ = (-0.48) * (1 - k);
            animRotX = (-0.08) * (1 - k);
          }
          // Subtle living drift while admiring
          animRotZ += Math.sin(t * 2.1) * 0.02 * env;
        } else {
          this.state = 'idle';
          this.stateTime = 0;
        }
      }

      // Apply bolt movement
      this.boltRotate.rotation.z = boltRotZ;
      this.boltSlide.position.z = boltPullZ;
      this.chamberRound.visible = showChamberRound && boltPullZ > 0.015;

      // Blend base hip vs ADS pose + add sway, bob, recoil spring, and state animation
      const bx = THREE.MathUtils.lerp(this.hipPos.x, this.adsPos.x, this.adsBlend);
      const by = THREE.MathUtils.lerp(this.hipPos.y, this.adsPos.y, this.adsBlend);
      const bz = THREE.MathUtils.lerp(this.hipPos.z, this.adsPos.z, this.adsBlend);

      this.root.position.set(
        bx + breathX + bobX + this.lookSwayX * swayScale + animPosX,
        by + breathY + bobY + this.lookSwayY * swayScale + this.joltY * 0.02 + animPosY,
        bz + this.kickZ * 0.05 + animPosZ
      );

      const rx = THREE.MathUtils.lerp(this.hipRot.x, this.adsRot.x, this.adsBlend);
      const ry = THREE.MathUtils.lerp(this.hipRot.y, this.adsRot.y, this.adsBlend);
      this.root.rotation.set(
        rx + this.kickPitch * 0.045 + animRotX,
        ry + animRotY,
        this.kickRoll * 0.04 + animRotZ
      );

      // Update ejected spinning brass shells in world space
      for (let i = this.shells.length - 1; i >= 0; i--) {
        const s = this.shells[i];
        s.age += dt;
        s.vel.y -= 9.8 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.spin.x * dt;
        s.mesh.rotation.y += s.spin.y * dt;
        s.mesh.rotation.z += s.spin.z * dt;

        const gy = groundHeightFn ? groundHeightFn(s.mesh.position.x, s.mesh.position.z) + 0.02 : 0.02;
        if (s.mesh.position.y < gy) {
          s.mesh.position.y = gy;
          s.vel.y *= -0.38;
          s.vel.x *= 0.55;
          s.vel.z *= 0.55;
          s.spin.multiplyScalar(0.5);
          s.bounced = true;
        }
        if (s.age > 3.2) {
          this.worldScene.remove(s.mesh);
          this.shells.splice(i, 1);
        }
      }

      // Update muzzle smoke puffs
      for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
        const p = this.smokePuffs[i];
        p.age += dt;
        const k = p.age / p.life;
        if (k >= 1) {
          this.worldScene.remove(p.mesh);
          p.mesh.geometry.dispose();
          p.mesh.material.dispose();
          this.smokePuffs.splice(i, 1);
        } else {
          p.mesh.position.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(0.95);
          p.mesh.scale.setScalar(1 + k * 2.8);
          p.mesh.material.opacity = (1 - k) * 0.44;
        }
      }
    }
  }

  window.BoltActionRifle = BoltActionRifle;
})();
