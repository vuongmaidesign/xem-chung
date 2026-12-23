import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getCharacter } from '../../../shared/characters.js';
import { loadGifCharacter } from './gifCharacters.js';

// The screen is at -Z. Seats and seated viewers face -Z; performers face +Z.
// Model origins sit on the floor, directly under the seat's hip position.
export function createCinemaModels({ getMat, createNameTagTexture, onCharacterError }) {
  const rounded = (width, height, depth, radius = 0.07) =>
    new RoundedBoxGeometry(width, height, depth, 2, radius);
  const shapes = {
    base: rounded(1.04, 0.26, 0.88, 0.06),
    shell: rounded(1.08, 0.95, 0.18),
    cushion: rounded(0.97, 0.22, 0.78, 0.09),
    back: rounded(0.98, 0.78, 0.23, 0.09),
    headrest: rounded(0.87, 0.24, 0.26, 0.08),
    armrest: rounded(0.18, 0.20, 1.04, 0.065),
    trim: rounded(0.78, 0.035, 0.025, 0.01),
    cup: new THREE.TorusGeometry(0.052, 0.015, 6, 12),
    torso: rounded(0.66, 0.70, 0.40, 0.11),
    pelvis: rounded(0.56, 0.22, 0.36, 0.08),
    head: new THREE.SphereGeometry(0.26, 18, 14),
    hair: new THREE.SphereGeometry(0.272, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.41),
    hairBack: rounded(0.43, 0.25, 0.12, 0.05),
    neck: new THREE.CylinderGeometry(0.10, 0.105, 0.17, 10),
    upperArm: new THREE.CylinderGeometry(0.10, 0.085, 0.32, 10),
    forearm: new THREE.CylinderGeometry(0.075, 0.065, 0.29, 10),
    hand: new THREE.SphereGeometry(0.078, 10, 8),
    thigh: new THREE.CylinderGeometry(0.115, 0.10, 0.42, 10),
    shin: new THREE.CylinderGeometry(0.095, 0.075, 0.50, 10),
    shoe: rounded(0.23, 0.16, 0.35, 0.05),
    eye: new THREE.SphereGeometry(0.033, 8, 6),
    nose: new THREE.SphereGeometry(0.055, 10, 8),
    badge: new THREE.PlaneGeometry(0.66, 0.19),
    ring: new THREE.RingGeometry(0.54, 0.60, 32),
  };
  const characters = new Set();
  const seatMeshes = new Set();
  const part = (parent, shape, material, position, name) => {
    const mesh = new THREE.Mesh(shapes[shape], material);
    mesh.position.set(...position);
    mesh.name = name || shape;
    parent.add(mesh);
    return mesh;
  };

  function createSeat({ id, isVip = false }) {
    const group = new THREE.Group();
    group.name = `seat-${id}`;
    group.userData = { kind: 'cinema-seat', id, isVip };
    const shell = getMat(isVip ? '#64243b' : '#2b3a45');
    const fabric = getMat(isVip ? '#a53458' : '#3a4f5c');
    const cushion = getMat(isVip ? '#b64165' : '#354a58');
    part(group, 'base', getMat('#18232c'), [0, 0.15, 0.10]);
    const backShell = part(group, 'shell', shell, [0, 0.86, 0.53]);
    backShell.rotation.x = 0.07;
    const back = part(group, 'back', fabric, [0, 0.91, 0.37]);
    back.rotation.x = 0.07;
    part(group, 'cushion', cushion, [0, 0.44, 0.04]);
    part(group, 'headrest', fabric, [0, 1.25, 0.42]);
    const trim = part(group, 'trim', getMat(isVip ? '#d8b767' : '#71838d'), [0, 1.30, 0.66]);
    trim.name = isVip ? 'vip-trim' : 'back-seam';
    for (const side of [-1, 1]) {
      part(group, 'armrest', shell, [side * 0.57, 0.72, 0.07]);
      const cup = part(group, 'cup', getMat('#101a21'), [side * 0.57, 0.824, -0.27]);
      cup.rotation.x = Math.PI / 2;
    }
    return group;
  }

  function createCharacter({ color = '#93c5fd', name, isMe, isStage, isSeated, characterId = 'classic' }) {
    const group = new THREE.Group();
    group.name = `viewer-${name}`;
    group.userData.kind = 'cinema-viewer';
    const skin = getMat('#d6b08e', 0.75);
    const hairMat = getMat('#30271f');
    const pants = getMat('#243342');
    const shirt = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    const body = new THREE.Group();
    body.name = 'body';
    group.add(body);
    part(body, 'pelvis', pants, [0, 0.035, 0]);
    const torso = part(body, 'torso', shirt, [0, 0.42, 0]);
    part(body, 'neck', skin, [0, 0.80, 0]);
    part(body, 'head', skin, [0, 1.00, 0]);
    // The hair cap belongs on the top of the head, with the face towards -Z.
    part(body, 'hair', hairMat, [0, 1.015, 0.005]);
    part(body, 'hairBack', hairMat, [0, 0.97, 0.205]);
    for (const side of [-1, 1]) {
      part(body, 'eye', getMat('#20262b'), [side * 0.095, 1.025, -0.238]);
    }
    part(body, 'nose', skin, [0, 0.95, -0.25]);

    const arms = [-1, 1].map(side => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.40, 0.70, -0.015);
      body.add(shoulder);
      part(shoulder, 'upperArm', shirt, [0, -0.16, 0]);
      const elbow = new THREE.Group();
      elbow.position.y = -0.32;
      shoulder.add(elbow);
      part(elbow, 'forearm', skin, [0, -0.145, 0]);
      part(elbow, 'hand', skin, [0, -0.30, 0]);
      return { shoulder, elbow };
    });

    const legs = [-1, 1].map(side => {
      const hip = new THREE.Group();
      hip.name = side < 0 ? 'left-hip' : 'right-hip';
      hip.position.set(side * 0.18, 0, -0.03);
      group.add(hip);
      part(hip, 'thigh', pants, [0, -0.21, 0]);
      const knee = new THREE.Group();
      knee.name = side < 0 ? 'left-knee' : 'right-knee';
      knee.position.y = -0.42;
      hip.add(knee);
      part(knee, 'shin', pants, [0, -0.25, 0]);
      part(knee, 'shoe', getMat('#17212b'), [0, -0.54, -0.09]);
      return { hip, knee };
    });

    let labelName;
    let labelIsMe;
    const labelMaterial = new THREE.MeshBasicMaterial({ transparent: true });
    const backBadge = part(group, 'badge', labelMaterial, [0, 1.08, 0.665]);
    const frontBadge = part(body, 'badge', labelMaterial, [0, 0.50, -0.205]);
    frontBadge.rotation.y = Math.PI;
    const ringMaterial = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const ring = part(group, 'ring', ringMaterial, [0, 0.025, 0]);
    ring.rotation.x = -Math.PI / 2;

    const memeMaterial = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.05, depthWrite: false, toneMapped: false });
    const meme = new THREE.Sprite(memeMaterial);
    meme.name = 'meme-character';
    meme.center.set(0.5, 0);
    meme.visible = false;
    group.add(meme);
    const memeNameMaterial = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const memeName = new THREE.Sprite(memeNameMaterial);
    memeName.name = 'meme-name';
    memeName.scale.set(1.05, 0.28, 1);
    memeName.visible = false;
    group.add(memeName);
    let gifAsset = null, selectedId = null, requestId = 0, disposed = false;

    const character = {
      group, body, torso, ring,
      armL: arms[0].shoulder, armR: arms[1].shoulder,
      legL: legs[0].hip, legR: legs[1].hip,
      pose: null, hipHeight: 1.04,
      isMeme: false,
      refreshVisuals() {
        this.isMeme = Boolean(gifAsset);
        body.visible = backBadge.visible = legs[0].hip.visible = legs[1].hip.visible = !this.isMeme;
        meme.visible = memeName.visible = this.isMeme;
        group.userData.characterId = selectedId;
        group.userData.assetReady = this.isMeme;
        if (!gifAsset) return;
        const seated = this.pose === 'seated';
        const ratio = gifAsset.width / gifAsset.height;
        const height = Math.min(seated ? 1.65 : 2.4, (seated ? 1.20 : 2.6) / ratio);
        const foot = seated ? Math.max(0.55, 1.95 - height) : 0;
        meme.scale.set(height * ratio, height, 1);
        meme.position.set(0, foot, 0.05);
        memeName.position.set(0, foot + height + 0.16, 0.05);
      },
      setPose(pose) {
        this.pose = pose;
        group.userData.pose = pose;
        const seated = pose === 'seated';
        this.hipHeight = seated ? 0.62 : 1.04;
        body.position.set(0, this.hipHeight, 0);
        body.rotation.set(seated ? 0.08 : 0, 0, 0);
        ring.visible = pose === 'stage';
        backBadge.position.set(0, seated ? 1.08 : 1.54, seated ? 0.665 : 0.215);
        for (let index = 0; index < 2; index++) {
          const side = index === 0 ? -1 : 1;
          const { hip, knee } = legs[index];
          hip.position.y = this.hipHeight;
          hip.rotation.set(seated ? Math.PI / 2 : 0, 0, 0);
          knee.rotation.set(seated ? -Math.PI / 2 : 0, 0, 0);
          const { shoulder, elbow } = arms[index];
          shoulder.rotation.set(seated ? 0.16 : 0, 0, pose === 'stage' ? side * Math.PI * 0.76 : side * (seated ? 0.18 : 0.04));
          elbow.rotation.set(seated ? 1.01 : 0.12, 0, 0);
        }
        if (pose !== 'walking') group.rotation.y = pose === 'stage' ? Math.PI : 0;
        this.refreshVisuals();
      },
      updateAppearance({ color: nextColor, name: nextName, isMe: nextIsMe, characterId: nextId = 'classic' }) {
        shirt.color.set(nextColor);
        ringMaterial.color.set(nextColor);
        if (labelName !== nextName || labelIsMe !== nextIsMe) {
          labelMaterial.map?.dispose();
          labelMaterial.map = createNameTagTexture(nextName, nextIsMe);
          labelMaterial.needsUpdate = true;
          memeNameMaterial.map = labelMaterial.map;
          memeNameMaterial.needsUpdate = true;
          labelName = nextName;
          labelIsMe = nextIsMe;
        }
        const choice = getCharacter(nextId);
        if (selectedId !== choice.id) {
          selectedId = choice.id;
          const token = ++requestId;
          if (gifAsset) gifAsset.worldUsers--;
          gifAsset = null;
          this.refreshVisuals();
          if (choice.kind === 'gif') loadGifCharacter(choice.id).then(asset => {
            if (disposed || token !== requestId) return;
            gifAsset = asset;
            gifAsset.worldUsers++;
            memeMaterial.map = asset.texture;
            memeMaterial.needsUpdate = true;
            this.refreshVisuals();
          }).catch(error => {
            if (!disposed && token === requestId) onCharacterError?.(`${error.message}. Đang hiện nhân vật 3D mặc định.`);
          });
        }
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        requestId++;
        if (gifAsset) gifAsset.worldUsers--;
        shirt.dispose();
        ringMaterial.dispose();
        labelMaterial.map?.dispose();
        labelMaterial.dispose();
        memeMaterial.dispose();
        memeNameMaterial.dispose();
        characters.delete(this);
      },
    };
    character.updateAppearance({ color, name, isMe, characterId });
    character.setPose(isStage ? 'stage' : isSeated ? 'seated' : 'walking');
    characters.add(character);
    return character;
  }

  // The 100 chairs share geometry and upholstery. Batch identical parts so the
  // additional padding, armrests and cup holders do not add hundreds of draws.
  function createSeatBatch(placements) {
    const batches = new Map();
    for (const placement of placements) {
      const seat = createSeat(placement);
      seat.position.set(placement.x, placement.y, placement.z);
      seat.updateMatrixWorld(true);
      seat.traverse(part => {
        if (!part.isMesh) return;
        const key = `${part.geometry.uuid}_${part.material.uuid}`;
        if (!batches.has(key)) batches.set(key, { geometry: part.geometry, material: part.material, matrices: [], seatIds: [] });
        batches.get(key).matrices.push(part.matrixWorld.clone());
        batches.get(key).seatIds.push(placement.id);
      });
    }
    const group = new THREE.Group();
    group.name = 'cinema-seats';
    for (const { geometry, material, matrices, seatIds } of batches.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      mesh.userData.seatIds = seatIds;
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      seatMeshes.add(mesh);
    }
    return group;
  }

  return {
    createSeat, createSeatBatch, createCharacter,
    dispose() {
      for (const character of characters) character.dispose();
      seatMeshes.forEach(mesh => mesh.dispose());
      seatMeshes.clear();
      Object.values(shapes).forEach(geometry => geometry.dispose());
    },
  };
}
