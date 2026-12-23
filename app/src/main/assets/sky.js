/* Timberline — Dynamic Customizable Sky, Atmosphere & Time-of-Day System */
(function () {
  'use strict';

  const PRESETS = [
    {
      id: 'dawn',
      label: 'Dawn',
      swatch: '#F4A7A3',
      zenith: '#4D6196',
      mid: '#B68FB0',
      horizon: '#FFD0B0',
      fog: '#DFB6BF',
      fogDensity: 0.0068,
      sunColor: '#FFD6B0',
      sunIntensity: 1.35,
      sunDir: [-0.72, 0.24, -0.65],
      moonAlpha: 0.0,
      hemiSky: '#C9B5D8',
      hemiGround: '#594842',
      hemiIntensity: 0.92,
      cloudTop: '#FFE7DC',
      cloudBottom: '#A68FA8',
      stars: 0.14,
      dust: 0.22,
      fireflies: 0.1,
      nightFactor: 0.2,
      waterColor: '#6E7FA0',
      exposure: 1.05,
      fireBoost: 0.75
    },
    {
      id: 'golden',
      label: 'Golden',
      swatch: '#FF9F43',
      zenith: '#2E547A',
      mid: '#BA7A66',
      horizon: '#FFC26E',
      fog: '#E5A46A',
      fogDensity: 0.0062,
      sunColor: '#FFBD66',
      sunIntensity: 2.05,
      sunDir: [-0.78, 0.21, -0.58],
      moonAlpha: 0.0,
      hemiSky: '#F0BC88',
      hemiGround: '#5C3E2A',
      hemiIntensity: 0.85,
      cloudTop: '#FFE3AC',
      cloudBottom: '#C06E4B',
      stars: 0.0,
      dust: 1.0,
      fireflies: 0.0,
      nightFactor: 0.05,
      waterColor: '#8B7968',
      exposure: 1.08,
      fireBoost: 0.8
    },
    {
      id: 'noon',
      label: 'Noon',
      swatch: '#4DA1E8',
      zenith: '#2E7AC9',
      mid: '#76B7EC',
      horizon: '#D6ECFA',
      fog: '#C6E2F2',
      fogDensity: 0.0044,
      sunColor: '#FFF7E6',
      sunIntensity: 1.95,
      sunDir: [0.36, 0.84, -0.38],
      moonAlpha: 0.0,
      hemiSky: '#BFE2FA',
      hemiGround: '#5B6644',
      hemiIntensity: 0.98,
      cloudTop: '#FFFFFF',
      cloudBottom: '#C4D9EA',
      stars: 0.0,
      dust: 0.15,
      fireflies: 0.0,
      nightFactor: 0.0,
      waterColor: '#3A82B5',
      exposure: 1.02,
      fireBoost: 0.45
    },
    {
      id: 'dusk',
      label: 'Dusk',
      swatch: '#C94A4A',
      zenith: '#192147',
      mid: '#7C365E',
      horizon: '#DF5D4A',
      fog: '#8A3F54',
      fogDensity: 0.0072,
      sunColor: '#FF6B4A',
      sunIntensity: 1.45,
      sunDir: [0.74, 0.14, -0.66],
      moonAlpha: 0.28,
      hemiSky: '#B66378',
      hemiGround: '#2C212A',
      hemiIntensity: 0.72,
      cloudTop: '#FF926E',
      cloudBottom: '#4E264A',
      stars: 0.55,
      dust: 0.12,
      fireflies: 0.65,
      nightFactor: 0.65,
      waterColor: '#4E3958',
      exposure: 1.04,
      fireBoost: 1.35
    },
    {
      id: 'midnight',
      label: 'Midnight',
      swatch: '#1B2D52',
      zenith: '#050914',
      mid: '#0D1933',
      horizon: '#1B2E4E',
      fog: '#14223C',
      fogDensity: 0.0078,
      sunColor: '#A9C8F5',
      sunIntensity: 0.62,
      sunDir: [0.58, 0.54, -0.60],
      moonAlpha: 1.0,
      hemiSky: '#35507D',
      hemiGround: '#10151C',
      hemiIntensity: 0.56,
      cloudTop: '#334C73',
      cloudBottom: '#0E192E',
      stars: 1.0,
      dust: 0.0,
      fireflies: 1.0,
      nightFactor: 1.0,
      waterColor: '#132440',
      exposure: 1.12,
      fireBoost: 2.15
    }
  ];

  function hexToColor(hex) {
    return new THREE.Color(hex);
  }

  function lerpColor(target, a, b, t) {
    target.copy(a).lerp(b, t);
    return target;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(x) {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  }

  class SkySystem {
    constructor(scene) {
      this.scene = scene;
      this.presets = PRESETS;
      this.activeIndex = 1; // Start on dramatic Golden Hour!
      this.autoCycle = false;
      this.cyclePos = 1.0; // 0..5 continuous index
      this.cycleSpeed = 0.055; // ~90 sec full 5-preset cycle

      // Transition state
      this.current = this._cloneState(PRESETS[1]);
      this.target = this._cloneState(PRESETS[1]);
      this.tintColor = new THREE.Color('#FF9F43');
      this.tintStrength = 0.0; // 0..0.55 user slider

      // Reusable temp colors
      this._c1 = new THREE.Color();
      this._c2 = new THREE.Color();
      this._c3 = new THREE.Color();
      this._vDir = new THREE.Vector3();

      // Build sky dome shader
      this._buildSkyDome();
      this._buildSunAndMoon();
      this._buildStars();
      this._buildClouds();
      this._buildAmbientParticles();
      this._buildLights();

      this.applyState(0, 0);
    }

    _cloneState(p) {
      return {
        zenith: hexToColor(p.zenith),
        mid: hexToColor(p.mid),
        horizon: hexToColor(p.horizon),
        fog: hexToColor(p.fog),
        fogDensity: p.fogDensity,
        sunColor: hexToColor(p.sunColor),
        sunIntensity: p.sunIntensity,
        sunDir: new THREE.Vector3(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize(),
        moonAlpha: p.moonAlpha,
        hemiSky: hexToColor(p.hemiSky),
        hemiGround: hexToColor(p.hemiGround),
        hemiIntensity: p.hemiIntensity,
        cloudTop: hexToColor(p.cloudTop),
        cloudBottom: hexToColor(p.cloudBottom),
        stars: p.stars,
        dust: p.dust,
        fireflies: p.fireflies,
        nightFactor: p.nightFactor,
        waterColor: hexToColor(p.waterColor),
        exposure: p.exposure,
        fireBoost: p.fireBoost
      };
    }

    _buildSkyDome() {
      const geo = new THREE.SphereGeometry(260, 32, 20);
      this.skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: { value: this.current.zenith.clone() },
          uMid: { value: this.current.mid.clone() },
          uHorizon: { value: this.current.horizon.clone() },
          uSunDir: { value: this.current.sunDir.clone() },
          uSunColor: { value: this.current.sunColor.clone() },
          uMoonAlpha: { value: 0.0 },
          uTintColor: { value: this.tintColor.clone() },
          uTintStrength: { value: 0.0 }
        },
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uZenith;
          uniform vec3 uMid;
          uniform vec3 uHorizon;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uMoonAlpha;
          uniform vec3 uTintColor;
          uniform float uTintStrength;
          varying vec3 vWorldDir;

          void main() {
            vec3 dir = normalize(vWorldDir);
            float h = clamp(dir.y, 0.0, 1.0);

            // Rich 3-stop atmospheric gradient
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
            col = mix(col, uZenith, smoothstep(0.22, 0.88, h));

            // Below horizon mirrors warm mist smoothly
            if (dir.y < 0.0) {
              col = mix(uHorizon, uMid * 0.65, smoothstep(0.0, 0.45, -dir.y));
            }

            // Custom real-time tint blend
            vec3 tinted = mix(col, col * (uTintColor * 1.65 + 0.18), uTintStrength * 0.72);
            tinted = mix(tinted, uTintColor, uTintStrength * 0.28 * (1.0 - smoothstep(0.0, 0.85, h)));
            col = tinted;

            // Sun atmospheric Mie scatter halo
            float sunDot = max(dot(dir, normalize(uSunDir)), 0.0001);
            float dayGlow = (1.0 - uMoonAlpha * 0.75);
            float haloWide = pow(sunDot, 5.0) * 0.34 * dayGlow;
            float haloMid = pow(sunDot, 36.0) * 0.42 * dayGlow;
            float sunDisc = smoothstep(0.9965, 0.9986, sunDot) * 1.25 * (1.0 - uMoonAlpha * 0.95);
            col += uSunColor * (haloWide + haloMid + sunDisc);

            // Cool silver moon halo at night
            if (uMoonAlpha > 0.01) {
              float moonHalo = pow(sunDot, 12.0) * 0.22 * uMoonAlpha;
              float moonInner = pow(sunDot, 160.0) * 0.45 * uMoonAlpha;
              col += vec3(0.68, 0.80, 1.0) * (moonHalo + moonInner);
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      this.skyDome = new THREE.Mesh(geo, this.skyMat);
      this.skyDome.renderOrder = -10;
      this.scene.add(this.skyDome);
    }

    _buildSunAndMoon() {
      // Crisp stylized low-poly moon disc (visible at dusk/midnight)
      const moonGeo = new THREE.CircleGeometry(10.5, 16);
      this.moonMat = new THREE.MeshBasicMaterial({
        color: '#EBF2FF',
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false
      });
      this.moonMesh = new THREE.Mesh(moonGeo, this.moonMat);
      this.scene.add(this.moonMesh);

      // Subtle crescent shadow cutout for crisp iconic moon look
      const cutGeo = new THREE.CircleGeometry(8.8, 16);
      this.moonCutMat = new THREE.MeshBasicMaterial({
        color: '#0D1933',
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false
      });
      this.moonCut = new THREE.Mesh(cutGeo, this.moonCutMat);
      this.moonCut.position.set(3.2, 2.2, 0.3);
      this.moonMesh.add(this.moonCut);
    }

    _buildStars() {
      const count = 420;
      const positions = new Float32Array(count * 3);
      const phases = new Float32Array(count);
      const sizes = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(0.08 + Math.random() * 0.92);
        const r = 232 + Math.random() * 12;
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi);
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        phases[i] = Math.random() * Math.PI * 2;
        sizes[i] = 1.6 + Math.random() * 2.8;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

      this.starMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uAlpha: { value: 0 }
        },
        vertexShader: `
          attribute float aPhase;
          attribute float aSize;
          uniform float uTime;
          varying float vTwinkle;
          void main() {
            vTwinkle = 0.55 + 0.45 * sin(uTime * 1.9 + aPhase * 3.0);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * (1.0 + 0.25 * vTwinkle);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform float uAlpha;
          varying float vTwinkle;
          void main() {
            vec2 p = gl_PointCoord - 0.5;
            float d = length(p);
            if (d > 0.5) discard;
            float core = 1.0 - smoothstep(0.1, 0.5, d);
            gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), core * vTwinkle * uAlpha);
          }
        `
      });

      this.stars = new THREE.Points(geo, this.starMat);
      this.stars.frustumCulled = false;
      this.scene.add(this.stars);
    }

    _buildClouds() {
      this.cloudGroup = new THREE.Group();
      this.cloudTopMat = new THREE.MeshStandardMaterial({
        color: '#FFE3AC',
        roughness: 1.0,
        metalness: 0.0,
        flatShading: true,
        emissive: '#4A2B1D',
        emissiveIntensity: 0.24,
        fog: false
      });

      const puffGeo = new THREE.DodecahedronGeometry(1, 0);
      this.clouds = [];

      const count = 16;
      for (let i = 0; i < count; i++) {
        const c = new THREE.Group();
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
        const radius = 85 + Math.random() * 68;
        const y = 34 + Math.random() * 24;
        c.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

        const puffs = 3 + Math.floor(Math.random() * 3);
        for (let p = 0; p < puffs; p++) {
          const m = new THREE.Mesh(puffGeo, this.cloudTopMat);
          const sx = 4.5 + Math.random() * 4.5;
          const sy = 1.6 + Math.random() * 1.4;
          const sz = 3.2 + Math.random() * 3.0;
          m.scale.set(sx, sy, sz);
          m.position.set((p - (puffs - 1) * 0.5) * 4.4, (Math.random() - 0.3) * 1.1, (Math.random() - 0.5) * 2.2);
          m.rotation.y = Math.random() * Math.PI;
          c.add(m);
        }

        c.userData = {
          angle,
          radius,
          y,
          speed: 0.004 + Math.random() * 0.006
        };
        this.cloudGroup.add(c);
        this.clouds.push(c);
      }

      this.scene.add(this.cloudGroup);
    }

    _buildAmbientParticles() {
      // Golden dust motes drifting across the clearing
      const dustCount = 90;
      const dPos = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        dPos[i * 3] = (Math.random() - 0.5) * 44;
        dPos[i * 3 + 1] = 1.0 + Math.random() * 8.5;
        dPos[i * 3 + 2] = -28 + Math.random() * 48;
      }
      const dGeo = new THREE.BufferGeometry();
      dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
      this.dustMat = new THREE.PointsMaterial({
        color: '#FFE099',
        size: 0.16,
        transparent: true,
        opacity: 0.65,
        depthWrite: false
      });
      this.dustPoints = new THREE.Points(dGeo, this.dustMat);
      this.scene.add(this.dustPoints);

      // Midnight fireflies near pond & campfire
      const ffCount = 65;
      const fPos = new Float32Array(ffCount * 3);
      this.ffSeeds = new Float32Array(ffCount * 3);
      for (let i = 0; i < ffCount; i++) {
        const bx = (Math.random() - 0.5) * 34;
        const by = 0.7 + Math.random() * 3.4;
        const bz = -18 + Math.random() * 34;
        fPos[i * 3] = bx;
        fPos[i * 3 + 1] = by;
        fPos[i * 3 + 2] = bz;
        this.ffSeeds[i * 3] = bx;
        this.ffSeeds[i * 3 + 1] = by;
        this.ffSeeds[i * 3 + 2] = bz;
      }
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
      this.ffMat = new THREE.PointsMaterial({
        color: '#D8FF7A',
        size: 0.24,
        transparent: true,
        opacity: 0.0,
        depthWrite: false
      });
      this.fireflies = new THREE.Points(fGeo, this.ffMat);
      this.scene.add(this.fireflies);
    }

    _buildLights() {
      this.hemi = new THREE.HemisphereLight('#F0BC88', '#5C3E2A', 0.85);
      this.scene.add(this.hemi);

      this.sunLight = new THREE.DirectionalLight('#FFBD66', 2.05);
      this.sunLight.position.set(-48, 22, -38);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 1024;
      this.sunLight.shadow.mapSize.height = 1024;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 160;
      const sc = 48;
      this.sunLight.shadow.camera.left = -sc;
      this.sunLight.shadow.camera.right = sc;
      this.sunLight.shadow.camera.top = sc;
      this.sunLight.shadow.camera.bottom = -sc;
      this.sunLight.shadow.bias = -0.0008;
      this.scene.add(this.sunLight);

      // Subtle cool rim fill so low-poly shadowed faces still read crisply
      this.fillLight = new THREE.DirectionalLight('#9AC2F0', 0.28);
      this.fillLight.position.set(30, 18, 28);
      this.scene.add(this.fillLight);

      this.fog = new THREE.FogExp2('#E5A46A', 0.0062);
      this.scene.fog = this.fog;
    }

    setPreset(index) {
      const clamped = ((index % this.presets.length) + this.presets.length) % this.presets.length;
      this.activeIndex = clamped;
      this.cyclePos = clamped;
      this.autoCycle = false;
      this.target = this._cloneState(this.presets[clamped]);
    }

    setAutoCycle(enabled) {
      this.autoCycle = !!enabled;
    }

    setCustomTint(hue01, strength01) {
      // hue01 in [0..1] → vibrant harmonious sky tint
      this.tintColor.setHSL(hue01, 0.72, 0.62);
      this.tintStrength = Math.max(0, Math.min(0.65, strength01));
    }

    _updateTargetFromCycle() {
      const n = this.presets.length;
      const p = ((this.cyclePos % n) + n) % n;
      const i0 = Math.floor(p);
      const i1 = (i0 + 1) % n;
      const f = smoothstep(p - i0);
      const a = this.presets[i0];
      const b = this.presets[i1];

      this.activeIndex = Math.round(p) % n;
      lerpColor(this.target.zenith, hexToColor(a.zenith), hexToColor(b.zenith), f);
      lerpColor(this.target.mid, hexToColor(a.mid), hexToColor(b.mid), f);
      lerpColor(this.target.horizon, hexToColor(a.horizon), hexToColor(b.horizon), f);
      lerpColor(this.target.fog, hexToColor(a.fog), hexToColor(b.fog), f);
      this.target.fogDensity = lerp(a.fogDensity, b.fogDensity, f);
      lerpColor(this.target.sunColor, hexToColor(a.sunColor), hexToColor(b.sunColor), f);
      this.target.sunIntensity = lerp(a.sunIntensity, b.sunIntensity, f);

      this._vDir.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize();
      this._vDir2 = this._vDir2 || new THREE.Vector3();
      this._vDir2.set(b.sunDir[0], b.sunDir[1], b.sunDir[2]).normalize();
      this.target.sunDir.copy(this._vDir).lerp(this._vDir2, f).normalize();

      this.target.moonAlpha = lerp(a.moonAlpha, b.moonAlpha, f);
      lerpColor(this.target.hemiSky, hexToColor(a.hemiSky), hexToColor(b.hemiSky), f);
      lerpColor(this.target.hemiGround, hexToColor(a.hemiGround), hexToColor(b.hemiGround), f);
      this.target.hemiIntensity = lerp(a.hemiIntensity, b.hemiIntensity, f);
      lerpColor(this.target.cloudTop, hexToColor(a.cloudTop), hexToColor(b.cloudTop), f);
      lerpColor(this.target.cloudBottom, hexToColor(a.cloudBottom), hexToColor(b.cloudBottom), f);
      this.target.stars = lerp(a.stars, b.stars, f);
      this.target.dust = lerp(a.dust, b.dust, f);
      this.target.fireflies = lerp(a.fireflies, b.fireflies, f);
      this.target.nightFactor = lerp(a.nightFactor, b.nightFactor, f);
      lerpColor(this.target.waterColor, hexToColor(a.waterColor), hexToColor(b.waterColor), f);
      this.target.exposure = lerp(a.exposure, b.exposure, f);
      this.target.fireBoost = lerp(a.fireBoost, b.fireBoost, f);
    }

    update(dt, elapsed, playerPos) {
      if (this.autoCycle) {
        this.cyclePos = (this.cyclePos + dt * this.cycleSpeed) % this.presets.length;
        this._updateTargetFromCycle();
      }

      const k = 1 - Math.exp(-dt * 2.6);
      const c = this.current;
      const t = this.target;

      c.zenith.lerp(t.zenith, k);
      c.mid.lerp(t.mid, k);
      c.horizon.lerp(t.horizon, k);
      c.fog.lerp(t.fog, k);
      c.fogDensity = lerp(c.fogDensity, t.fogDensity, k);
      c.sunColor.lerp(t.sunColor, k);
      c.sunIntensity = lerp(c.sunIntensity, t.sunIntensity, k);
      c.sunDir.lerp(t.sunDir, k).normalize();
      c.moonAlpha = lerp(c.moonAlpha, t.moonAlpha, k);
      c.hemiSky.lerp(t.hemiSky, k);
      c.hemiGround.lerp(t.hemiGround, k);
      c.hemiIntensity = lerp(c.hemiIntensity, t.hemiIntensity, k);
      c.cloudTop.lerp(t.cloudTop, k);
      c.cloudBottom.lerp(t.cloudBottom, k);
      c.stars = lerp(c.stars, t.stars, k);
      c.dust = lerp(c.dust, t.dust, k);
      c.fireflies = lerp(c.fireflies, t.fireflies, k);
      c.nightFactor = lerp(c.nightFactor, t.nightFactor, k);
      c.waterColor.lerp(t.waterColor, k);
      c.exposure = lerp(c.exposure, t.exposure, k);
      c.fireBoost = lerp(c.fireBoost, t.fireBoost, k);

      this.applyState(elapsed, playerPos);
    }

    applyState(elapsed, playerPos) {
      const c = this.current;
      const u = this.skyMat.uniforms;
      u.uZenith.value.copy(c.zenith);
      u.uMid.value.copy(c.mid);
      u.uHorizon.value.copy(c.horizon);
      u.uSunDir.value.copy(c.sunDir);
      u.uSunColor.value.copy(c.sunColor);
      u.uMoonAlpha.value = c.moonAlpha;
      u.uTintColor.value.copy(this.tintColor);
      u.uTintStrength.value = this.tintStrength;

      // Blend custom tint subtly into fog, clouds, and ambient light so the whole world responds!
      this._c1.copy(c.fog);
      this._c2.copy(c.cloudTop);
      this._c3.copy(c.hemiSky);
      if (this.tintStrength > 0.001) {
        this._c1.lerp(this.tintColor, this.tintStrength * 0.42);
        this._c2.lerp(this.tintColor, this.tintStrength * 0.48);
        this._c3.lerp(this.tintColor, this.tintStrength * 0.35);
      }

      this.fog.color.copy(this._c1);
      this.fog.density = c.fogDensity;

      this.hemi.color.copy(this._c3);
      this.hemi.groundColor.copy(c.hemiGround);
      this.hemi.intensity = c.hemiIntensity;

      this.sunLight.color.copy(c.sunColor);
      if (this.tintStrength > 0.001) {
        this.sunLight.color.lerp(this.tintColor, this.tintStrength * 0.25);
      }
      this.sunLight.intensity = c.sunIntensity;
      this.sunLight.position.copy(c.sunDir).multiplyScalar(72);

      this.fillLight.intensity = 0.22 + c.nightFactor * 0.14;
      this.fillLight.color.copy(c.hemiSky);

      // Keep sky dome & stars centered on camera so horizon never clips
      if (playerPos) {
        this.skyDome.position.copy(playerPos);
        this.stars.position.copy(playerPos);
        this.cloudGroup.position.set(playerPos.x * 0.35, 0, playerPos.z * 0.35);
      }

      // Moon follows arc
      this.moonMesh.position.copy(c.sunDir).multiplyScalar(215);
      if (playerPos) this.moonMesh.position.add(playerPos);
      this.moonMesh.lookAt(playerPos || new THREE.Vector3());
      this.moonMat.opacity = c.moonAlpha;
      this.moonCutMat.color.copy(c.mid);
      this.moonCutMat.opacity = c.moonAlpha * 0.96;

      // Stars twinkle
      this.starMat.uniforms.uTime.value = elapsed;
      this.starMat.uniforms.uAlpha.value = c.stars;

      // Clouds gently drift and pick up sunset/moon glow
      this.cloudTopMat.color.copy(this._c2);
      this.cloudTopMat.emissive.copy(c.cloudBottom);
      this.cloudTopMat.emissiveIntensity = 0.28 + c.nightFactor * 0.15;
      for (let i = 0; i < this.clouds.length; i++) {
        const cl = this.clouds[i];
        const a = cl.userData.angle + elapsed * cl.userData.speed;
        cl.position.x = Math.cos(a) * cl.userData.radius;
        cl.position.z = Math.sin(a) * cl.userData.radius;
        cl.position.y = cl.userData.y + Math.sin(elapsed * 0.35 + i) * 0.45;
      }

      // Golden dust motes gently drift
      this.dustMat.opacity = c.dust * 0.72;
      this.dustPoints.visible = c.dust > 0.02;
      if (this.dustPoints.visible) {
        const dp = this.dustPoints.geometry.attributes.position.array;
        for (let i = 0; i < dp.length; i += 3) {
          dp[i] += Math.sin(elapsed * 0.35 + i) * 0.0025;
          dp[i + 1] += Math.cos(elapsed * 0.5 + i) * 0.0018;
        }
        this.dustPoints.geometry.attributes.position.needsUpdate = true;
      }

      // Midnight fireflies bob softly around camp & pond
      this.ffMat.opacity = c.fireflies * (0.6 + 0.4 * Math.sin(elapsed * 2.8));
      this.fireflies.visible = c.fireflies > 0.02;
      if (this.fireflies.visible) {
        const fp = this.fireflies.geometry.attributes.position.array;
        for (let i = 0; i < fp.length; i += 3) {
          fp[i] = this.ffSeeds[i] + Math.sin(elapsed * 0.7 + i * 0.6) * 0.9;
          fp[i + 1] = this.ffSeeds[i + 1] + Math.sin(elapsed * 1.2 + i * 1.1) * 0.45;
          fp[i + 2] = this.ffSeeds[i + 2] + Math.cos(elapsed * 0.65 + i * 0.8) * 0.9;
        }
        this.fireflies.geometry.attributes.position.needsUpdate = true;
      }
    }
  }

  window.SkySystem = SkySystem;
})();
