/* Timberline — Flat-Shaded Low-Poly Wilderness World, Range & Companion Camp */
(function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class WildernessWorld {
    constructor(scene) {
      this.scene = scene;
      this.rng = mulberry32(20261222);
      this.targets = []; // Shootable meshes with hit metadata
      this.gongs = [];   // Swinging pendulum groups
      this.woodTargets = []; // Jolting wooden bullseye boards
      this.colliders = []; // Simple circle colliders {x, z, r}
      this.campfirePos = new THREE.Vector3(6.8, 0, -1.2);
      this.pondCenter = new THREE.Vector2(-15.5, -13.5);
      this.pondRadius = 8.4;

      this._buildTerrain();
      this._buildPond();
      this._buildMountains();
      this._buildTrees();
      this._buildBoulders();
      this._buildGrass();
      this._buildShootingRange();
      this._buildCampfireAndCompanion();
    }

    /* Deterministic smooth heightfield: flat clearing + gentle rolling hills + pond basin */
    getTerrainHeight(x, z) {
      // Smooth pond basin
      const pdx = (x - this.pondCenter.x) / this.pondRadius;
      const pdz = (z - this.pondCenter.y) / (this.pondRadius * 0.86);
      const pd = Math.sqrt(pdx * pdx + pdz * pdz);
      const pondDip = pd < 1.35 ? -1.45 * Math.pow(Math.max(0, 1 - pd / 1.35), 1.6) : 0;

      // Keep central shooting lane & campfire clearing gently flat
      const clearingDist = Math.sqrt(Math.pow(x * 0.9, 2) + Math.pow((z + 18) * 0.48, 2));
      const campDist = Math.sqrt(Math.pow(x - 6.8, 2) + Math.pow(z + 1.0, 2));
      const clearMask = Math.min(
        this._smooth(12, 34, clearingDist),
        this._smooth(4.5, 13, campDist)
      );

      // Gentle rolling hills beyond clearing
      const h1 = Math.sin(x * 0.042 + 0.6) * Math.cos(z * 0.038 - 0.3) * 4.4;
      const h2 = Math.sin(x * 0.088 - z * 0.072) * 1.65;
      const h3 = Math.cos(x * 0.022 + z * 0.027) * 2.8;

      // Rising gentle backstop ridge behind far targets (north / -Z)
      const backRidge = z < -54 ? Math.min(18, (-54 - z) * 0.34) : 0;

      // Outer bowl rise so world feels naturally nestled in valley
      const rad = Math.sqrt(x * x + z * z);
      const bowl = Math.max(0, rad - 48) * 0.14;

      return (h1 + h2 + h3) * clearMask + backRidge + bowl + pondDip;
    }

    _smooth(edge0, edge1, x) {
      const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    }

    _buildTerrain() {
      const size = 210;
      const segs = 58;
      const geo = new THREE.PlaneGeometry(size, size, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const nonIndexed = geo.toNonIndexed();
      const pos = nonIndexed.attributes.position;
      const count = pos.count;
      const colors = new Float32Array(count * 3);
      const c = new THREE.Color();

      const grassA = new THREE.Color('#6F8F54');
      const grassB = new THREE.Color('#809B5E');
      const dryMeadow = new THREE.Color('#A29A5C');
      const shoreSand = new THREE.Color('#B59A72');
      const dirtPath = new THREE.Color('#9E8160');
      const hillRock = new THREE.Color('#7C766E');

      // Displace vertices first
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, this.getTerrainHeight(x, z));
      }

      // Per-triangle flat color for crisp Firewatch stylized facets
      for (let i = 0; i < count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
        const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
        const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;

        const noise = Math.sin(cx * 0.14) * Math.cos(cz * 0.17) * 0.5 + 0.5;
        c.copy(grassA).lerp(grassB, noise * 0.85);
        if (noise > 0.68 && cy < 4.5) c.lerp(dryMeadow, 0.35);

        // Pond shoreline sand rim
        const pdx = (cx - this.pondCenter.x) / this.pondRadius;
        const pdz = (cz - this.pondCenter.y) / (this.pondRadius * 0.86);
        const pd = Math.sqrt(pdx * pdx + pdz * pdz);
        if (pd < 1.24) {
          c.lerp(shoreSand, this._smooth(1.24, 0.88, pd));
        }

        // Subtle dirt range lane from firing bench toward camp & downrange
        const pathDist = Math.abs(cx);
        if (cz < 4 && cz > -20 && pathDist < 3.6) {
          c.lerp(dirtPath, (1 - pathDist / 3.6) * 0.48);
        }
        // Subtle trail toward campfire
        const campDist = Math.sqrt(Math.pow(cx - 6.8, 2) + Math.pow(cz + 1.2, 2));
        if (campDist < 4.5) {
          c.lerp(dirtPath, (1 - campDist / 4.5) * 0.72);
        }

        // High slopes shift toward muted warm stone
        if (cy > 5.5) {
          c.lerp(hillRock, this._smooth(5.5, 13.5, cy) * 0.65);
        }

        // Tiny facet brightness variation for painterly low-poly texture
        const vShift = 0.96 + (Math.sin(cx * 1.7 + cz * 2.3) * 0.04);
        c.multiplyScalar(vShift);

        for (let k = 0; k < 3; k++) {
          colors[(i + k) * 3] = c.r;
          colors[(i + k) * 3 + 1] = c.g;
          colors[(i + k) * 3 + 2] = c.b;
        }
      }

      nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      nonIndexed.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
        flatShading: true
      });
      this.terrain = new THREE.Mesh(nonIndexed, mat);
      this.terrain.receiveShadow = true;
      this.scene.add(this.terrain);
    }

    _buildPond() {
      const geo = new THREE.CircleGeometry(this.pondRadius * 1.02, 22, 0, Math.PI * 2);
      geo.rotateX(-Math.PI / 2);
      // Scale into organic oval
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setZ(i, pos.getZ(i) * 0.86);
      }
      geo.computeVertexNormals();

      this.waterGeo = geo;
      this.waterBaseY = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        this.waterBaseY[i] = pos.getY(i);
      }

      this.waterMat = new THREE.MeshStandardMaterial({
        color: '#6E8EA8',
        roughness: 0.16,
        metalness: 0.35,
        transparent: true,
        opacity: 0.86,
        flatShading: true
      });

      this.pond = new THREE.Mesh(geo, this.waterMat);
      this.pond.position.set(this.pondCenter.x, -0.34, this.pondCenter.y);
      this.pond.receiveShadow = true;
      this.scene.add(this.pond);

      // Cute low-poly lily pads
      const padGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.04, 7);
      const padMat = new THREE.MeshStandardMaterial({ color: '#4E7A48', roughness: 0.85, flatShading: true });
      for (let i = 0; i < 6; i++) {
        const a = this.rng() * Math.PI * 2;
        const r = 2.0 + this.rng() * 3.8;
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.set(
          this.pondCenter.x + Math.cos(a) * r,
          -0.31,
          this.pondCenter.y + Math.sin(a) * r * 0.8
        );
        pad.scale.setScalar(0.7 + this.rng() * 0.65);
        pad.rotation.y = this.rng() * Math.PI;
        this.scene.add(pad);
      }
    }

    _buildMountains() {
      // Three layered atmospheric low-poly mountain rings (Firewatch silhouettes!)
      const layers = [
        { radius: 118, count: 22, minH: 18, maxH: 36, color: '#5F6C7A', base: -2 },
        { radius: 148, count: 26, minH: 28, maxH: 52, color: '#4B576C', base: -4 },
        { radius: 182, count: 28, minH: 38, maxH: 72, color: '#39435A', base: -6 }
      ];
      this.mountainMats = [];

      layers.forEach((layer, li) => {
        const mat = new THREE.MeshStandardMaterial({
          color: layer.color,
          roughness: 0.96,
          metalness: 0.0,
          flatShading: true
        });
        this.mountainMats.push(mat);

        const group = new THREE.Group();
        for (let i = 0; i < layer.count; i++) {
          const ang = (i / layer.count) * Math.PI * 2 + (this.rng() - 0.5) * 0.14;
          const h = layer.minH + this.rng() * (layer.maxH - layer.minH);
          const r = 20 + this.rng() * 18;
          const sides = 5 + Math.floor(this.rng() * 3);
          const peakGeo = new THREE.ConeGeometry(r, h, sides);
          const mesh = new THREE.Mesh(peakGeo, mat);
          const dist = layer.radius + (this.rng() - 0.5) * 14;
          mesh.position.set(Math.cos(ang) * dist, layer.base + h * 0.44, Math.sin(ang) * dist);
          mesh.rotation.y = this.rng() * Math.PI;
          mesh.scale.set(1.25 + this.rng() * 0.65, 1.0, 0.9 + this.rng() * 0.45);
          group.add(mesh);
        }
        this.scene.add(group);
      });
    }

    _buildTrees() {
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 3.0, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5F4330', roughness: 0.95, flatShading: true });

      const pineMats = [
        new THREE.MeshStandardMaterial({ color: '#2F5744', roughness: 0.88, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: '#3B6649', roughness: 0.88, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: '#2A4B3E', roughness: 0.9, flatShading: true })
      ];
      const oakMats = [
        new THREE.MeshStandardMaterial({ color: '#6E8242', roughness: 0.86, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: '#8A8442', roughness: 0.86, flatShading: true }),
        new THREE.MeshStandardMaterial({ color: '#B5703E', roughness: 0.86, flatShading: true }) // Warm autumn accent!
      ];

      const cone1 = new THREE.ConeGeometry(2.15, 3.8, 7);
      const cone2 = new THREE.ConeGeometry(1.65, 3.4, 7);
      const cone3 = new THREE.ConeGeometry(1.12, 2.9, 6);
      const oakCanopy = new THREE.DodecahedronGeometry(1.9, 0);

      const addPine = (x, z, scale) => {
        const y = this.getTerrainHeight(x, z);
        const g = new THREE.Group();
        g.position.set(x, y - 0.12, z);
        g.rotation.y = this.rng() * Math.PI * 2;
        g.rotation.z = (this.rng() - 0.5) * 0.06;

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.4;
        trunk.castShadow = true;
        g.add(trunk);

        const pMat = pineMats[Math.floor(this.rng() * pineMats.length)];
        const c1 = new THREE.Mesh(cone1, pMat);
        c1.position.y = 3.2;
        c1.castShadow = true;
        g.add(c1);

        const c2 = new THREE.Mesh(cone2, pMat);
        c2.position.y = 5.1;
        c2.rotation.y = 0.5;
        c2.castShadow = true;
        g.add(c2);

        const c3 = new THREE.Mesh(cone3, pMat);
        c3.position.y = 6.9;
        c3.rotation.y = 1.1;
        c3.castShadow = true;
        g.add(c3);

        g.scale.setScalar(scale);
        this.scene.add(g);
        if (Math.hypot(x, z) < 38) {
          this.colliders.push({ x, z, r: 0.55 * scale });
        }
      };

      const addOak = (x, z, scale) => {
        const y = this.getTerrainHeight(x, z);
        const g = new THREE.Group();
        g.position.set(x, y - 0.1, z);
        g.rotation.y = this.rng() * Math.PI * 2;

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.scale.set(1.15, 0.95, 1.15);
        trunk.position.y = 1.4;
        trunk.castShadow = true;
        g.add(trunk);

        const oMat = oakMats[Math.floor(this.rng() * oakMats.length)];
        const mainC = new THREE.Mesh(oakCanopy, oMat);
        mainC.position.set(0, 3.6, 0);
        mainC.scale.set(1.18, 0.92, 1.1);
        mainC.castShadow = true;
        g.add(mainC);

        const sideC = new THREE.Mesh(oakCanopy, oMat);
        sideC.position.set(1.25, 3.2, 0.4);
        sideC.scale.set(0.68, 0.62, 0.68);
        sideC.castShadow = true;
        g.add(sideC);

        const sideC2 = new THREE.Mesh(oakCanopy, oMat);
        sideC2.position.set(-1.1, 3.5, -0.55);
        sideC2.scale.set(0.62, 0.56, 0.62);
        sideC2.castShadow = true;
        g.add(sideC2);

        g.scale.setScalar(scale);
        this.scene.add(g);
        if (Math.hypot(x, z) < 38) {
          this.colliders.push({ x, z, r: 0.6 * scale });
        }
      };

      // Place lush forest framing the clearing while keeping sightlines cleanly open!
      const placed = [];
      for (let i = 0; i < 155; i++) {
        const ang = this.rng() * Math.PI * 2;
        const dist = 16 + Math.pow(this.rng(), 0.72) * 68;
        const x = Math.cos(ang) * dist;
        const z = Math.sin(ang) * dist - 14;

        // Keep shooting range lane open (-12..+12 x, +8..-88 z)
        if (Math.abs(x) < 11.5 && z < 8 && z > -88) continue;
        // Keep camp area open
        if (Math.hypot(x - 6.8, z + 1.2) < 7.5) continue;
        // Keep pond water open
        if (Math.hypot((x - this.pondCenter.x) / (this.pondRadius + 1.6), (z - this.pondCenter.y) / (this.pondRadius * 0.86 + 1.6)) < 1.0) continue;

        let tooClose = false;
        for (let j = 0; j < placed.length; j++) {
          if (Math.hypot(x - placed[j].x, z - placed[j].z) < 4.2) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        placed.push({ x, z });

        const s = 0.82 + this.rng() * 0.72;
        if (this.rng() < 0.72) addPine(x, z, s);
        else addOak(x, z, s * 0.92);
      }
    }

    _buildBoulders() {
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: '#7D7D7A', roughness: 0.94, flatShading: true });
      const mossMat = new THREE.MeshStandardMaterial({ color: '#61794E', roughness: 0.92, flatShading: true });

      const spots = [
        [-9.2, -5.5, 1.15],
        [-10.4, -4.4, 0.65],
        [-19.5, -6.8, 1.4],
        [-13.5, -22.2, 1.0],
        [12.4, -9.8, 1.25],
        [13.6, -8.5, 0.7],
        [11.2, 4.2, 1.05],
        [-6.5, 6.2, 0.85],
        [15.8, -28.0, 1.9],
        [-14.2, -38.0, 1.7],
        [9.8, -48.0, 1.5],
        [-11.2, -56.0, 1.8]
      ];

      spots.forEach(([x, z, s], idx) => {
        const y = this.getTerrainHeight(x, z);
        const r = new THREE.Mesh(rockGeo, idx % 3 === 0 ? mossMat : rockMat);
        r.position.set(x, y + s * 0.34, z);
        r.scale.set(s * 1.18, s * 0.74, s * 0.96);
        r.rotation.set(this.rng() * 0.5, this.rng() * Math.PI, this.rng() * 0.4);
        r.castShadow = true;
        r.receiveShadow = true;
        this.scene.add(r);
        this.colliders.push({ x, z, r: s * 0.95 });
      });
    }

    _buildGrass() {
      // Lightweight instanced swaying low-poly grass tufts
      const bladeGeo = new THREE.ConeGeometry(0.11, 0.68, 3);
      bladeGeo.translate(0, 0.34, 0);
      this.grassMat = new THREE.MeshStandardMaterial({
        color: '#8EA657',
        roughness: 0.9,
        flatShading: true
      });

      const count = 420;
      this.grassMesh = new THREE.InstancedMesh(bladeGeo, this.grassMat, count);
      this.grassData = [];
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();

      let placed = 0;
      for (let i = 0; i < count * 3 && placed < count; i++) {
        const x = (this.rng() - 0.5) * 68;
        const z = -52 + this.rng() * 68;
        // Skip pond & fire circle
        const pd = Math.hypot((x - this.pondCenter.x) / (this.pondRadius + 0.3), (z - this.pondCenter.y) / (this.pondRadius * 0.86 + 0.3));
        if (pd < 1.0) continue;
        if (Math.hypot(x - this.campfirePos.x, z - this.campfirePos.z) < 2.2) continue;
        if (Math.abs(x) < 2.8 && z < 4 && z > -14) continue;

        const y = this.getTerrainHeight(x, z);
        const s = 0.65 + this.rng() * 0.95;
        const rotY = this.rng() * Math.PI * 2;
        const phase = this.rng() * Math.PI * 2;

        dummy.position.set(x, y - 0.04, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(s, s * (0.8 + this.rng() * 0.55), s);
        dummy.updateMatrix();
        this.grassMesh.setMatrixAt(placed, dummy.matrix);

        tint.setHSL(0.21 + (this.rng() - 0.5) * 0.06, 0.36 + this.rng() * 0.14, 0.44 + this.rng() * 0.14);
        this.grassMesh.setColorAt(placed, tint);

        this.grassData.push({ x, y: y - 0.04, z, rotY, s, phase });
        placed++;
      }
      this.grassMesh.count = placed;
      this.grassMesh.instanceMatrix.needsUpdate = true;
      if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.grassMesh);
    }

    _buildShootingRange() {
      const woodMat = new THREE.MeshStandardMaterial({ color: '#8A6240', roughness: 0.92, flatShading: true });
      const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#5E3F28', roughness: 0.95, flatShading: true });
      const chainMat = new THREE.MeshStandardMaterial({ color: '#3E4247', roughness: 0.6, metalness: 0.75 });
      const steelGongMat = new THREE.MeshStandardMaterial({
        color: '#DCE1E6',
        roughness: 0.32,
        metalness: 0.85,
        flatShading: true
      });
      const orangeRimMat = new THREE.MeshStandardMaterial({
        color: '#E06E43',
        roughness: 0.48,
        metalness: 0.3,
        flatShading: true
      });

      // Rustic timber firing bench rail right in front of player spawn
      const benchY = this.getTerrainHeight(0, -1.8);
      const bench = new THREE.Group();
      bench.position.set(0, benchY, -1.8);

      const top = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.14, 0.68), woodMat);
      top.position.y = 0.86;
      top.castShadow = true;
      top.receiveShadow = true;
      bench.add(top);

      [-2.5, 0, 2.5].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 0.18), darkWoodMat);
        leg.position.set(lx, 0.42, 0);
        leg.castShadow = true;
        bench.add(leg);
      });

      // Small ammo box resting neatly on the right side of the shooting rail
      const ammoBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.19, 0.24),
        new THREE.MeshStandardMaterial({ color: '#4B5E42', roughness: 0.75, flatShading: true })
      );
      ammoBox.position.set(1.9, 1.02, -0.02);
      ammoBox.rotation.y = -0.25;
      ammoBox.castShadow = true;
      bench.add(ammoBox);

      this.scene.add(bench);
      this.colliders.push({ x: -1.8, z: -1.8, r: 0.65 });
      this.colliders.push({ x: 0, z: -1.8, r: 0.65 });
      this.colliders.push({ x: 1.8, z: -1.8, r: 0.65 });

      // Subtle low wooden range lane marker posts
      [[-4.2, -16], [4.2, -16], [-5.4, -32], [5.4, -32]].forEach(([px, pz]) => {
        const py = this.getTerrainHeight(px, pz);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.22), darkWoodMat);
        post.position.set(px, py + 0.55, pz);
        post.castShadow = true;
        this.scene.add(post);
      });

      // Helper: Hanging steel gong on rustic timber gantry
      const createGongStand = (x, z, radius, height, distLabel, hasOrangeDot) => {
        const y = this.getTerrainHeight(x, z);
        const stand = new THREE.Group();
        stand.position.set(x, y, z);

        const halfW = radius + 0.72;
        const postH = height;

        const leftP = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, postH + 0.5, 6), darkWoodMat);
        leftP.position.set(-halfW, postH * 0.5, 0);
        leftP.rotation.z = -0.1;
        leftP.castShadow = true;
        stand.add(leftP);

        const rightP = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, postH + 0.5, 6), darkWoodMat);
        rightP.position.set(halfW, postH * 0.5, 0);
        rightP.rotation.z = 0.1;
        rightP.castShadow = true;
        stand.add(rightP);

        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, halfW * 2.35, 6), woodMat);
        beam.rotation.z = Math.PI / 2;
        beam.position.set(0, postH + 0.12, 0);
        beam.castShadow = true;
        stand.add(beam);

        // Pendulum pivot right at the beam
        const pivot = new THREE.Group();
        pivot.position.set(0, postH + 0.05, 0);

        const chainLen = 0.85;
        [-radius * 0.52, radius * 0.52].forEach((cx) => {
          const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, chainLen, 5), chainMat);
          ch.position.set(cx, -chainLen * 0.5, 0);
          pivot.add(ch);
        });

        const gongMat = steelGongMat.clone();
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.08, 12), gongMat);
        disc.rotation.x = Math.PI / 2;
        disc.position.set(0, -chainLen - radius * 0.72, 0);
        disc.castShadow = true;
        disc.userData = {
          targetType: 'steel',
          pivot,
          distLabel,
          sizeFactor: radius / 0.55,
          gongMat,
          hitFlash: 0
        };
        pivot.add(disc);

        if (hasOrangeDot) {
          const centerDot = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, 0.095, 10), orangeRimMat);
          centerDot.rotation.x = Math.PI / 2;
          centerDot.position.copy(disc.position);
          centerDot.userData = disc.userData;
          pivot.add(centerDot);
          this.targets.push(centerDot);
        }

        this.targets.push(disc);
        stand.add(pivot);
        this.scene.add(stand);

        pivot.userData = { angle: 0, vel: 0, baseRot: 0, mat: gongMat, flash: 0 };
        this.gongs.push(pivot);
      };

      // Staggered Steel Gongs (clear sightlines from firing bench!)
      createGongStand(-3.4, -22, 0.48, 2.55, '22m', true);
      createGongStand(3.6, -24, 0.36, 2.4, '24m', true);
      createGongStand(0.0, -35, 0.62, 2.95, '35m', true);
      createGongStand(-6.2, -48, 0.55, 2.85, '48m', true);
      createGongStand(5.8, -50, 0.44, 2.75, '50m', true);
      createGongStand(0.5, -72, 0.92, 3.65, '72m', true);

      // Wooden bullseye board targets
      const createWoodTarget = (x, z, rotY, distLabel) => {
        const y = this.getTerrainHeight(x, z);
        const stand = new THREE.Group();
        stand.position.set(x, y, z);
        stand.rotation.y = rotY;

        [-0.48, 0.48].forEach((px) => {
          const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.14), darkWoodMat);
          p.position.set(px, 0.95, 0);
          p.castShadow = true;
          stand.add(p);
        });

        const pivot = new THREE.Group();
        pivot.position.set(0, 1.0, 0);

        const board = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 0.11), woodMat);
        board.position.set(0, 0.65, 0);
        board.castShadow = true;
        board.userData = { targetType: 'wood', pivot, distLabel };
        pivot.add(board);

        const creamMat = new THREE.MeshStandardMaterial({ color: '#F3ECE0', roughness: 0.85, flatShading: true });
        const rustMat = new THREE.MeshStandardMaterial({ color: '#CC4E38', roughness: 0.82, flatShading: true });
        [
          { r: 0.48, mat: creamMat, zOff: 0.065 },
          { r: 0.34, mat: rustMat, zOff: 0.072 },
          { r: 0.20, mat: creamMat, zOff: 0.079 },
          { r: 0.09, mat: rustMat, zOff: 0.086 }
        ].forEach((ring) => {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(ring.r, ring.r, 0.015, 14), ring.mat);
          m.rotation.x = Math.PI / 2;
          m.position.set(0, 0.65, ring.zOff);
          m.userData = { targetType: 'wood', pivot, distLabel };
          pivot.add(m);
          this.targets.push(m);
        });

        this.targets.push(board);
        stand.add(pivot);
        this.scene.add(stand);

        pivot.userData = { angle: 0, vel: 0 };
        this.woodTargets.push(pivot);
      };

      createWoodTarget(-6.0, -18, 0.26, '18m');
      createWoodTarget(6.4, -19, -0.28, '19m');
      createWoodTarget(-2.4, -30, 0.08, '30m');
    }

    _buildCampfireAndCompanion() {
      const fx = this.campfirePos.x;
      const fz = this.campfirePos.z;
      const fy = this.getTerrainHeight(fx, fz);
      this.campfirePos.y = fy;

      const camp = new THREE.Group();
      camp.position.set(fx, fy, fz);

      // Stone fire ring
      const stoneGeo = new THREE.DodecahedronGeometry(0.24, 0);
      const stoneMat = new THREE.MeshStandardMaterial({ color: '#6E6D6B', roughness: 0.95, flatShading: true });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const s = new THREE.Mesh(stoneGeo, stoneMat);
        s.position.set(Math.cos(a) * 0.72, 0.09, Math.sin(a) * 0.72);
        s.scale.set(1.15, 0.65, 0.9);
        s.rotation.y = a;
        s.castShadow = true;
        camp.add(s);
      }

      // Crossed charred firewood logs
      const logGeo = new THREE.CylinderGeometry(0.085, 0.1, 1.05, 6);
      const logMat = new THREE.MeshStandardMaterial({ color: '#3E2B1E', roughness: 0.95, flatShading: true });
      for (let i = 0; i < 4; i++) {
        const l = new THREE.Mesh(logGeo, logMat);
        l.rotation.z = Math.PI / 2 - 0.28;
        l.rotation.y = (i / 4) * Math.PI + 0.3;
        l.position.set(0, 0.14, 0);
        camp.add(l);
      }

      // Glowing ember bed
      const emberMat = new THREE.MeshBasicMaterial({ color: '#FF5E1A' });
      const embers = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.08, 8), emberMat);
      embers.position.y = 0.06;
      camp.add(embers);

      // Animated low-poly flames
      this.flames = [];
      const flameColors = ['#FF4D1A', '#FF8C1A', '#FFD24D'];
      for (let i = 0; i < 5; i++) {
        const fGeo = new THREE.ConeGeometry(0.24 - i * 0.025, 0.78 - i * 0.06, 5);
        fGeo.translate(0, 0.35, 0);
        const fMat = new THREE.MeshBasicMaterial({
          color: flameColors[i % flameColors.length],
          transparent: true,
          opacity: 0.92
        });
        const fm = new THREE.Mesh(fGeo, fMat);
        const a = (i / 5) * Math.PI * 2;
        fm.position.set(Math.cos(a) * 0.1, 0.12, Math.sin(a) * 0.1);
        camp.add(fm);
        this.flames.push({ mesh: fm, baseScale: 0.85 + this.rng() * 0.35, phase: i * 1.4 });
      }

      // Flickering warm campfire light
      this.fireLight = new THREE.PointLight('#FF8833', 2.4, 17, 1.6);
      this.fireLight.position.set(0, 1.2, 0);
      camp.add(this.fireLight);

      // Rising low-poly smoke puffs
      this.smokePuffs = [];
      const smokeGeo = new THREE.DodecahedronGeometry(0.24, 0);
      const smokeMat = new THREE.MeshStandardMaterial({
        color: '#DCD4CC',
        transparent: true,
        opacity: 0.38,
        roughness: 1.0,
        flatShading: true
      });
      for (let i = 0; i < 7; i++) {
        const sp = new THREE.Mesh(smokeGeo, smokeMat.clone());
        sp.userData = { t: i / 7, drift: (this.rng() - 0.5) * 0.45 };
        camp.add(sp);
        this.smokePuffs.push(sp);
      }

      // Glowing campfire rising sparks
      this.emberPtsGeo = new THREE.BufferGeometry();
      const eCount = 16;
      const ePos = new Float32Array(eCount * 3);
      this.emberSeeds = [];
      for (let i = 0; i < eCount; i++) {
        ePos[i * 3] = (this.rng() - 0.5) * 0.4;
        ePos[i * 3 + 1] = 0.4 + this.rng() * 2.2;
        ePos[i * 3 + 2] = (this.rng() - 0.5) * 0.4;
        this.emberSeeds.push({ ph: this.rng() * 6.28, sp: 0.45 + this.rng() * 0.5 });
      }
      this.emberPtsGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
      this.emberPtsMat = new THREE.PointsMaterial({ color: '#FFC055', size: 0.11, transparent: true, opacity: 0.9 });
      this.emberPts = new THREE.Points(this.emberPtsGeo, this.emberPtsMat);
      camp.add(this.emberPts);

      this.scene.add(camp);
      this.colliders.push({ x: fx, z: fz, r: 1.05 });

      // Rustic split-log bench beside campfire
      const bx = fx + 1.85;
      const bz = fz + 0.55;
      const by = this.getTerrainHeight(bx, bz);
      const benchG = new THREE.Group();
      benchG.position.set(bx, by, bz);
      benchG.rotation.y = -1.25;

      const seatMat = new THREE.MeshStandardMaterial({ color: '#94673D', roughness: 0.92, flatShading: true });
      const legMat = new THREE.MeshStandardMaterial({ color: '#5A3A22', roughness: 0.95, flatShading: true });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, 0.58), seatMat);
      seat.position.y = 0.52;
      seat.castShadow = true;
      seat.receiveShadow = true;
      benchG.add(seat);

      [-0.85, 0.85].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.5, 6), legMat);
        leg.position.set(lx, 0.25, 0);
        leg.castShadow = true;
        benchG.add(leg);
      });

      // Cozy lantern resting on end of bench
      const lanternBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.1, 0.2, 6),
        new THREE.MeshBasicMaterial({ color: '#FFD882' })
      );
      lanternBody.position.set(-0.92, 0.72, 0.04);
      benchG.add(lanternBody);
      const lanternCap = new THREE.Mesh(
        new THREE.ConeGeometry(0.13, 0.08, 6),
        new THREE.MeshStandardMaterial({ color: '#2B3038', roughness: 0.5, metalness: 0.7 })
      );
      lanternCap.position.set(-0.92, 0.84, 0.04);
      benchG.add(lanternCap);
      this.lanternLight = new THREE.PointLight('#FFBC5C', 0.8, 7.5, 1.8);
      this.lanternLight.position.set(-0.92, 0.8, 0.04);
      benchG.add(this.lanternLight);

      // Enamel tin coffee mug beside lantern
      const mug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.052, 0.095, 8),
        new THREE.MeshStandardMaterial({ color: '#396F7D', roughness: 0.35, metalness: 0.3 })
      );
      mug.position.set(-0.62, 0.648, 0.12);
      benchG.add(mug);

      // CHILL LOW-POLY COMPANION NPC seated on the bench!
      this._buildCompanion(benchG);

      this.scene.add(benchG);
      this.colliders.push({ x: bx, z: bz, r: 1.05 });
    }

    _buildCompanion(benchGroup) {
      const npc = new THREE.Group();
      npc.position.set(0.18, 0.58, 0.02);

      const skinMat = new THREE.MeshStandardMaterial({ color: '#E3B492', roughness: 0.82, flatShading: true });
      const jacketMat = new THREE.MeshStandardMaterial({ color: '#C44D36', roughness: 0.88, flatShading: true }); // Warm Firewatch rust-red flannel
      const pantsMat = new THREE.MeshStandardMaterial({ color: '#314459', roughness: 0.9, flatShading: true });
      const bootMat = new THREE.MeshStandardMaterial({ color: '#453123', roughness: 0.92, flatShading: true });
      const beanieMat = new THREE.MeshStandardMaterial({ color: '#E0A83C', roughness: 0.9, flatShading: true });
      const backpackMat = new THREE.MeshStandardMaterial({ color: '#586A4E', roughness: 0.92, flatShading: true });

      // Seated thighs & lower legs
      [-0.14, 0.14].forEach((lx) => {
        const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.18, 0.44), pantsMat);
        thigh.position.set(lx, 0.09, 0.18);
        thigh.castShadow = true;
        npc.add(thigh);

        const shin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.16), pantsMat);
        shin.position.set(lx, -0.18, 0.36);
        shin.castShadow = true;
        npc.add(shin);

        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.28), bootMat);
        boot.position.set(lx, -0.43, 0.42);
        boot.castShadow = true;
        npc.add(boot);
      });

      // Breathing torso pivot
      this.npcTorso = new THREE.Group();
      this.npcTorso.position.set(0, 0.16, 0.0);

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.28), jacketMat);
      torso.position.set(0, 0.28, 0);
      torso.castShadow = true;
      this.npcTorso.add(torso);

      // Subtle resting shoulders / arms toward campfire
      [-0.3, 0.3].forEach((ax) => {
        const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.14), jacketMat);
        upperArm.position.set(ax, 0.33, 0.08);
        upperArm.rotation.x = -0.58;
        upperArm.rotation.z = ax < 0 ? 0.12 : -0.12;
        upperArm.castShadow = true;
        this.npcTorso.add(upperArm);

        const hand = new THREE.Mesh(new THREE.DodecahedronGeometry(0.068, 0), skinMat);
        hand.position.set(ax * 0.65, 0.18, 0.32);
        this.npcTorso.add(hand);
      });

      // Cozy rolled explorer backpack leaning behind bench
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.18), backpackMat);
      pack.position.set(0, 0.27, -0.2);
      pack.castShadow = true;
      this.npcTorso.add(pack);

      // Head pivot (calmly looks between campfire & player)
      this.npcHead = new THREE.Group();
      this.npcHead.position.set(0, 0.62, 0.02);

      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), skinMat);
      head.position.y = 0.14;
      head.castShadow = true;
      this.npcHead.add(head);

      // Simple minimalist dark eyes
      const eyeMat = new THREE.MeshBasicMaterial({ color: '#1E1A18' });
      [-0.062, 0.062].forEach((ex) => {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.02), eyeMat);
        eye.position.set(ex, 0.15, 0.16);
        this.npcHead.add(eye);
      });

      // Mustard explorer beanie hat
      const beanie = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.24, 7), beanieMat);
      beanie.position.set(0, 0.28, -0.02);
      beanie.rotation.x = -0.18;
      this.npcHead.add(beanie);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.20, 0.075, 7), beanieMat);
      brim.position.set(0, 0.21, -0.01);
      this.npcHead.add(brim);

      this.npcTorso.add(this.npcHead);
      npc.add(this.npcTorso);
      benchGroup.add(npc);
      this.npc = npc;
    }

    triggerTargetHit(mesh, impactDir) {
      const data = mesh.userData;
      if (!data) return null;
      if (data.targetType === 'steel') {
        data.pivot.userData.vel += 6.2 / Math.max(0.7, data.sizeFactor * 0.85);
        data.pivot.userData.flash = 1.0;
        return { type: 'steel', distLabel: data.distLabel, sizeFactor: data.sizeFactor };
      } else if (data.targetType === 'wood') {
        data.pivot.userData.vel += 4.2;
        return { type: 'wood', distLabel: data.distLabel };
      }
      return null;
    }

    update(dt, elapsed, skyState, playerPos) {
      // Shimmer pond surface color from sky & gentle low-poly wave ripples
      this.waterMat.color.copy(skyState.waterColor);
      const wp = this.waterGeo.attributes.position;
      for (let i = 0; i < wp.count; i++) {
        const vx = wp.getX(i);
        const vz = wp.getZ(i);
        wp.setY(i, this.waterBaseY[i] + Math.sin(vx * 0.85 + elapsed * 1.6) * 0.032 + Math.cos(vz * 1.0 + elapsed * 1.2) * 0.028);
      }
      wp.needsUpdate = true;

      // Subtle atmospheric tint on distant mountain silhouettes
      const mFog = skyState.fog;
      this.mountainMats.forEach((m, idx) => {
        const baseHex = idx === 0 ? 0x5c6976 : idx === 1 ? 0x49566a : 0x374259;
        m.color.setHex(baseHex).lerp(mFog, 0.34 + idx * 0.14);
      });

      // Gentle swaying grass (throttled cleanly for budget mobile FPS!)
      if (!this._dummy) this._dummy = new THREE.Object3D();
      const d = this._dummy;
      const windStr = 0.09 + Math.sin(elapsed * 0.45) * 0.04;
      for (let i = 0; i < this.grassData.length; i++) {
        const gd = this.grassData[i];
        const sway = Math.sin(elapsed * 2.1 + gd.phase + gd.x * 0.12) * windStr;
        d.position.set(gd.x, gd.y, gd.z);
        d.rotation.set(sway * 0.65, gd.rotY, sway);
        d.scale.set(gd.s, gd.s, gd.s);
        d.updateMatrix();
        this.grassMesh.setMatrixAt(i, d.matrix);
      }
      this.grassMesh.instanceMatrix.needsUpdate = true;

      // Pendulum physics for swinging steel gongs
      for (let i = 0; i < this.gongs.length; i++) {
        const p = this.gongs[i];
        const u = p.userData;
        const accel = -22.0 * u.angle - 1.55 * u.vel;
        u.vel += accel * dt;
        u.angle += u.vel * dt;
        p.rotation.x = u.angle;

        if (u.flash > 0.01) {
          u.flash = Math.max(0, u.flash - dt * 5.2);
          u.mat.emissive.set('#FFE6A3');
          u.mat.emissiveIntensity = u.flash * 1.4;
        } else {
          u.mat.emissiveIntensity = 0;
        }
      }

      // Jolting wooden bullseyes
      for (let i = 0; i < this.woodTargets.length; i++) {
        const p = this.woodTargets[i];
        const u = p.userData;
        const accel = -38.0 * u.angle - 4.8 * u.vel;
        u.vel += accel * dt;
        u.angle += u.vel * dt;
        p.rotation.x = u.angle;
      }

      // Campfire flames, embers, light flicker & rising smoke
      const fBoost = skyState.fireBoost;
      const flicker = 0.85 + Math.sin(elapsed * 14.0) * 0.1 + Math.cos(elapsed * 23.0) * 0.07;
      this.fireLight.intensity = 2.6 * fBoost * flicker;
      this.lanternLight.intensity = (0.35 + skyState.nightFactor * 1.85) * (0.94 + Math.sin(elapsed * 5.0) * 0.06);

      for (let i = 0; i < this.flames.length; i++) {
        const fl = this.flames[i];
        const s = fl.baseScale * (0.82 + 0.34 * Math.sin(elapsed * 10.5 + fl.phase));
        fl.mesh.scale.set(0.9 + Math.sin(elapsed * 7 + fl.phase) * 0.12, s, 0.9);
      }

      for (let i = 0; i < this.smokePuffs.length; i++) {
        const sp = this.smokePuffs[i];
        const t = (sp.userData.t + dt * 0.24) % 1;
        sp.userData.t = t;
        sp.position.set(
          Math.sin(elapsed * 0.9 + i) * 0.22 + t * 0.65 + sp.userData.drift * t,
          0.7 + t * 3.4,
          Math.cos(elapsed * 0.7 + i) * 0.16
        );
        sp.scale.setScalar(0.55 + t * 1.55);
        sp.material.opacity = Math.sin(t * Math.PI) * 0.32;
      }

      const ep = this.emberPtsGeo.attributes.position.array;
      for (let i = 0; i < this.emberSeeds.length; i++) {
        const sd = this.emberSeeds[i];
        let y = ep[i * 3 + 1] + dt * (0.75 + sd.sp * 0.65);
        if (y > 3.2) {
          y = 0.35;
          ep[i * 3] = (Math.random() - 0.5) * 0.45;
          ep[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
        } else {
          ep[i * 3] += Math.sin(elapsed * 2.5 + sd.ph) * 0.006;
        }
        ep[i * 3 + 1] = y;
      }
      this.emberPtsGeo.attributes.position.needsUpdate = true;
      this.emberPtsMat.opacity = 0.5 + skyState.nightFactor * 0.5;

      // Companion gentle breathing & calm glance toward player when nearby
      if (this.npcTorso) {
        this.npcTorso.scale.y = 1 + Math.sin(elapsed * 1.8) * 0.025;
      }
      if (this.npcHead && playerPos) {
        const dist = Math.hypot(playerPos.x - this.campfirePos.x, playerPos.z - this.campfirePos.z);
        let targetYaw = Math.sin(elapsed * 0.4) * 0.18;
        if (dist < 10.5) {
          const dx = playerPos.x - (this.campfirePos.x + 1.8);
          const dz = playerPos.z - (this.campfirePos.z + 0.5);
          targetYaw = Math.max(-0.85, Math.min(0.85, Math.atan2(dx, dz) + 1.25));
        }
        this.npcHead.rotation.y += (targetYaw - this.npcHead.rotation.y) * Math.min(1, dt * 2.2);
      }
    }
  }

  window.WildernessWorld = WildernessWorld;
})();
