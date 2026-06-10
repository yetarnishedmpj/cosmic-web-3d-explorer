import "./styles.css";

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";

const UI = {
  releaseBadge: document.querySelector("#releaseBadge"),
  catalogSummary: document.querySelector("#catalogSummary"),
  launchFlight: document.querySelector("#launchFlight"),
  releaseFlight: document.querySelector("#releaseFlight"),
  resetView: document.querySelector("#resetView"),
  colorMode: document.querySelector("#colorMode"),
  minRedshift: document.querySelector("#minRedshift"),
  maxRedshift: document.querySelector("#maxRedshift"),
  redshiftWindowValue: document.querySelector("#redshiftWindowValue"),
  pointSize: document.querySelector("#pointSize"),
  pointSizeValue: document.querySelector("#pointSizeValue"),
  opacity: document.querySelector("#opacity"),
  opacityValue: document.querySelector("#opacityValue"),
  speed: document.querySelector("#speed"),
  speedValue: document.querySelector("#speedValue"),
  pointLimit: document.querySelector("#pointLimit"),
  pointLimitValue: document.querySelector("#pointLimitValue"),
  datasetCount: document.querySelector("#datasetCount"),
  visibleCount: document.querySelector("#visibleCount"),
  depthRange: document.querySelector("#depthRange"),
  skyFootprint: document.querySelector("#skyFootprint"),
  cameraRadius: document.querySelector("#cameraRadius"),
  colorSummary: document.querySelector("#colorSummary"),
  statusLine: document.querySelector("#statusLine"),
  finderInput: document.querySelector("#finderInput"),
  finderSubmit: document.querySelector("#finderSubmit"),
  finderStatus: document.querySelector("#finderStatus"),
  finderResult: document.querySelector("#finderResult"),
  finderResultName: document.querySelector("#finderResultName"),
  finderResultMeta: document.querySelector("#finderResultMeta"),
  finderFocus: document.querySelector("#finderFocus"),
  finderClear: document.querySelector("#finderClear"),
  hoverLabel: document.querySelector("#hoverLabel"),
  hoverCard: document.querySelector("#hoverCard"),
  hoverName: document.querySelector("#hoverName"),
  hoverCoords: document.querySelector("#hoverCoords"),
  hoverRedshift: document.querySelector("#hoverRedshift"),
  hoverDistance: document.querySelector("#hoverDistance"),
  hoverMagnitude: document.querySelector("#hoverMagnitude"),
  hoverDensity: document.querySelector("#hoverDensity"),
};

const canvas = document.querySelector("#scene");
const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030711);
scene.fog = new THREE.FogExp2(0x030711, 0.00055);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 12000);
scene.add(camera);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.enableDamping = true;
orbitControls.enablePan = false;
orbitControls.rotateSpeed = 0.55;
orbitControls.zoomSpeed = 0.75;

const flightControls = new PointerLockControls(camera, renderer.domElement);

const motion = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  ascend: false,
  descend: false,
};

const state = {
  colorMode: "density",
  pointSize: 2.5,
  opacity: 0.72,
  speed: 90,
  pointLimit: 150000,
  datasetRadius: 500,
  data: null,
  pointCloud: null,
  overviewTarget: new THREE.Vector3(),
  visiblePositions: null,
  visibleColors: null,
  visibleIndices: null,
  visibleCount: 0,
  pointerInside: false,
  pointerClientX: 0,
  pointerClientY: 0,
  hoveredGalaxyIndex: -1,
  lastPickTime: 0,
  wayfinderIndex: -1,
  wayfinderMarker: null,
  hoverMarker: null,
  cameraTween: null,
};

const clock = new THREE.Clock();
const scratchColor = new THREE.Color();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2(2, 2);
const centerPointer = new THREE.Vector2(0, 0);

const ramps = {
  density: [0x132947, 0x1d7ca7, 0x6be9d5, 0xffc96f, 0xfff5d2].map((value) => new THREE.Color(value)),
  redshift: [0x9ef7ff, 0x66a4ff, 0x5c66ff, 0xff6b87, 0xffd27c].map((value) => new THREE.Color(value)),
  magnitude: [0xfff6d0, 0xffc57a, 0xf17b70, 0x8f79ff, 0x75e4ff].map((value) => new THREE.Color(value)),
};

scene.add(new THREE.HemisphereLight(0xbfdcff, 0x04060b, 0.58));
state.wayfinderMarker = createWayfinderMarker();
state.hoverMarker = createHoverMarker();

createBackdrop();
wireUi();
loadDataset();
animate();

function createBackdrop() {
  const starCount = 3200;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const shellRadius = 3600;
  const color = new THREE.Color();

  for (let index = 0; index < starCount; index += 1) {
    const offset = index * 3;
    const radius = shellRadius + Math.random() * 1400;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);

    positions[offset] = radius * Math.sin(phi) * Math.cos(theta);
    positions[offset + 1] = radius * Math.cos(phi);
    positions[offset + 2] = radius * Math.sin(phi) * Math.sin(theta);

    color.setHex(Math.random() > 0.84 ? 0xffc781 : 0x8ec0ff);
    colors[offset] = color.r * (0.7 + Math.random() * 0.3);
    colors[offset + 1] = color.g * (0.7 + Math.random() * 0.3);
    colors[offset + 2] = color.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 4.4,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  scene.add(new THREE.Points(geometry, material));
}

function createHoverMarker() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 18, 18),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 18, 18),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );

  group.add(core);
  group.add(halo);
  group.visible = false;
  group.userData.core = core;
  group.userData.halo = halo;
  group.userData.baseScale = 8;
  scene.add(group);
  return group;
}

function createWayfinderMarker() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 18, 18),
    new THREE.MeshBasicMaterial({ color: 0xffcf70 }),
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.85, 18, 18),
    new THREE.MeshBasicMaterial({
      color: 0x7ef3e7,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );

  group.add(core);
  group.add(halo);
  group.visible = false;
  group.userData.core = core;
  group.userData.halo = halo;
  group.userData.baseScale = 12;
  scene.add(group);
  return group;
}

function wireUi() {
  UI.launchFlight.addEventListener("click", () => {
    if (!isTouchDevice) {
      document.body.classList.add("is-entering-flight");
      flightControls.lock();
    }
  });

  UI.releaseFlight.addEventListener("click", () => flightControls.unlock());
  UI.resetView.addEventListener("click", resetCamera);
  UI.finderSubmit.addEventListener("click", handleFinderSubmit);
  UI.finderFocus.addEventListener("click", () => {
    if (state.wayfinderIndex >= 0) {
      focusGalaxy(state.wayfinderIndex);
    }
  });
  UI.finderClear.addEventListener("click", clearWayfinder);

  UI.finderInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleFinderSubmit();
    }
  });

  UI.colorMode.addEventListener("change", (event) => {
    state.colorMode = event.target.value;
    UI.colorSummary.textContent = event.target.selectedOptions[0].textContent;
    updatePointCloud();
  });

  UI.minRedshift.addEventListener("input", syncRedshiftWindow);
  UI.maxRedshift.addEventListener("input", syncRedshiftWindow);

  UI.pointSize.addEventListener("input", (event) => {
    state.pointSize = Number(event.target.value);
    UI.pointSizeValue.textContent = `${state.pointSize.toFixed(1)} px`;

    if (state.pointCloud) {
      state.pointCloud.material.size = state.pointSize;
    }
  });

  UI.opacity.addEventListener("input", (event) => {
    state.opacity = Number(event.target.value);
    UI.opacityValue.textContent = state.opacity.toFixed(2);

    if (state.pointCloud) {
      state.pointCloud.material.opacity = state.opacity;
    }
  });

  UI.speed.addEventListener("input", (event) => {
    state.speed = Number(event.target.value);
    UI.speedValue.textContent = `${Math.round(state.speed)} Mpc/s`;
  });

  UI.pointLimit.addEventListener("input", (event) => {
    state.pointLimit = Number(event.target.value);
    UI.pointLimitValue.textContent = formatNumber(state.pointLimit);
    updatePointCloud();
  });

  flightControls.addEventListener("lock", () => {
    document.body.classList.remove("is-entering-flight");
    orbitControls.enabled = false;
    hideHoverCard();
    UI.statusLine.textContent = "Flight mode engaged. Move with WASD, Space, and Shift.";
    document.body.classList.add("is-flying");
  });

  flightControls.addEventListener("unlock", () => {
    document.body.classList.remove("is-entering-flight");
    orbitControls.enabled = true;
    UI.statusLine.textContent = isTouchDevice
      ? "Orbit mode active for touch navigation."
      : "Overview mode active. Launch flight mode when you want to dive in.";
    document.body.classList.remove("is-flying");
  });

  document.addEventListener("pointerlockerror", () => {
    document.body.classList.remove("is-entering-flight");
  });

  renderer.domElement.addEventListener("pointermove", (event) => {
    if (isTouchDevice || flightControls.isLocked) {
      return;
    }

    state.pointerInside = true;
    state.pointerClientX = event.clientX;
    state.pointerClientY = event.clientY;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  });

  renderer.domElement.addEventListener("pointerleave", () => {
    state.pointerInside = false;
    pointer.set(2, 2);
    hideHoverCard();
  });

  window.addEventListener("keydown", (event) => setMotion(event.code, true));
  window.addEventListener("keyup", (event) => setMotion(event.code, false));

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  UI.releaseFlight.disabled = isTouchDevice;
  UI.launchFlight.disabled = isTouchDevice;
}

function setMotion(code, pressed) {
  if (code === "KeyW") motion.forward = pressed;
  if (code === "KeyS") motion.backward = pressed;
  if (code === "KeyA") motion.left = pressed;
  if (code === "KeyD") motion.right = pressed;
  if (code === "Space") motion.ascend = pressed;
  if (code === "ShiftLeft" || code === "ShiftRight") motion.descend = pressed;
}

async function loadDataset() {
  try {
    const response = await fetch("/data/sdss-galaxies.json");

    if (!response.ok) {
      throw new Error(`Dataset request failed with ${response.status}`);
    }

    const payload = await response.json();
    
    UI.statusLine.textContent = "Processing dataset in background...";

    const worker = new Worker(new URL('./data.worker.js', import.meta.url), { type: 'module' });
    worker.postMessage({ type: "HYDRATE", payload });

    worker.onmessage = (event) => {
      if (event.data.type === "HYDRATE_DONE") {
        const data = event.data.data;
        data.exactNameIndex = new Map(data.exactNameIndex);
        state.data = data;
        configureUiFromDataset(state.data.meta);
        buildPointCloud();
        resetCamera();

        UI.statusLine.textContent = isTouchDevice
          ? `Loaded ${formatNumber(state.data.count)} galaxies. Drag to orbit and pinch to zoom.`
          : `Loaded ${formatNumber(state.data.count)} galaxies. Orbit first, then launch flight mode.`;
      }
    };

    worker.onerror = (error) => {
      UI.statusLine.textContent = "Failed to process galaxy dataset.";
      console.error("Worker error:", error);
    };

  } catch (error) {
    UI.statusLine.textContent = "The galaxy dataset is missing. Run npm run fetch:data first.";
    console.error(error);
  }
}


function configureUiFromDataset(meta) {
  const [minZ, maxZ] = meta.redshiftRange;
  const depthSpan = meta.distanceRangeMpc[1] - meta.distanceRangeMpc[0];
  const sampledFrom =
    meta.queriedCount && meta.queriedCount > meta.count
      ? ` Sampled from ${formatNumber(meta.queriedCount)} matched SDSS rows.`
      : "";

  UI.minRedshift.min = minZ.toString();
  UI.minRedshift.max = maxZ.toString();
  UI.minRedshift.value = minZ.toString();

  UI.maxRedshift.min = minZ.toString();
  UI.maxRedshift.max = maxZ.toString();
  UI.maxRedshift.value = maxZ.toString();

  UI.pointLimit.max = meta.count.toString();
  UI.pointLimit.value = meta.count.toString();
  state.pointLimit = meta.count;
  UI.pointLimitValue.textContent = "Max";

  UI.releaseBadge.textContent = meta.release;
  UI.datasetCount.textContent = formatNumber(meta.count);
  UI.depthRange.textContent = `${formatNumber(depthSpan, 0)} Mpc`;
  UI.skyFootprint.textContent = `${formatNumber(meta.raRange[1] - meta.raRange[0], 0)} deg x ${formatNumber(meta.decRange[1] - meta.decRange[0], 0)} deg`;
  UI.colorSummary.textContent = UI.colorMode.selectedOptions[0].textContent;
  UI.catalogSummary.textContent =
    `${formatNumber(meta.count)} galaxies centered into a ${formatNumber(depthSpan, 0)} Mpc slice. ` +
    `Density colors use ${formatNumber(meta.voxelSizeMpc, 0)} Mpc voxels.` +
    sampledFrom;

  state.datasetRadius = meta.maxRadiusMpc;
  orbitControls.minDistance = 35;
  orbitControls.maxDistance = state.datasetRadius * 5;
  orbitControls.target.set(0, 0, 0);
  camera.far = Math.max(12000, state.datasetRadius * 10);
  camera.updateProjectionMatrix();
  scene.fog.density = THREE.MathUtils.clamp(0.82 / state.datasetRadius, 0.00025, 0.0011);
  state.wayfinderMarker.userData.baseScale = THREE.MathUtils.clamp(state.datasetRadius * 0.012, 9, 24);
  if (state.hoverMarker) {
    state.hoverMarker.userData.baseScale = THREE.MathUtils.clamp(state.datasetRadius * 0.012, 9, 24) * 0.6;
  }
  UI.finderStatus.textContent =
    `Search by SDSS designation. Example: ${state.data.names[Math.floor(state.data.count * 0.37)]}`;

  syncRedshiftWindow();
}

function buildPointCloud() {
  if (state.pointCloud) {
    scene.remove(state.pointCloud);
    state.pointCloud.geometry.dispose();
    state.pointCloud.material.dispose();
  }

  state.visiblePositions = new Float32Array(state.data.count * 3);
  state.visibleColors = new Float32Array(state.data.count * 3);
  state.visibleIndices = new Int32Array(state.data.count);

  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(state.visiblePositions, 3);
  const colorAttribute = new THREE.BufferAttribute(state.visibleColors, 3);

  positionAttribute.setUsage(THREE.DynamicDrawUsage);
  colorAttribute.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute("position", positionAttribute);
  geometry.setAttribute("color", colorAttribute);
  geometry.setDrawRange(0, 0);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), state.datasetRadius);

  const material = new THREE.PointsMaterial({
    size: state.pointSize,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: state.opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  state.pointCloud = new THREE.Points(geometry, material);
  scene.add(state.pointCloud);
  updatePointCloud();
}

function updatePointCloud() {
  if (!state.data || !state.pointCloud) {
    return;
  }

  const geometry = state.pointCloud.geometry;
  const positionArray = geometry.attributes.position.array;
  const colorArray = geometry.attributes.color.array;
  const sourceColors = state.data.colorBuffers[state.colorMode];
  const { positions, redshift, meta, count } = state.data;
  const minZ = Number(UI.minRedshift.value);
  const maxZ = Number(UI.maxRedshift.value);

  let writeOffset = 0;
  let visibleCount = 0;

  for (let index = 0; index < count; index += 1) {
    if (visibleCount >= state.pointLimit) {
      break;
    }

    const z = redshift[index];

    if (z < minZ || z > maxZ) {
      continue;
    }

    const readOffset = index * 3;
    positionArray[writeOffset] = positions[readOffset];
    positionArray[writeOffset + 1] = positions[readOffset + 1];
    positionArray[writeOffset + 2] = positions[readOffset + 2];

    colorArray[writeOffset] = sourceColors[readOffset];
    colorArray[writeOffset + 1] = sourceColors[readOffset + 1];
    colorArray[writeOffset + 2] = sourceColors[readOffset + 2];
    state.visibleIndices[visibleCount] = index;

    writeOffset += 3;
    visibleCount += 1;
  }

  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.color.needsUpdate = true;
  geometry.setDrawRange(0, visibleCount);
  state.visibleCount = visibleCount;

  UI.visibleCount.textContent = formatNumber(visibleCount);
  UI.depthRange.textContent = `${formatNumber(
    interpolateWindow(meta.distanceRangeMpc[0], meta.distanceRangeMpc[1], minZ, maxZ, meta.redshiftRange),
    0,
  )} Mpc`;
}

function interpolateWindow(distanceMin, distanceMax, minZ, maxZ, redshiftRange) {
  const minDistance = THREE.MathUtils.lerp(
    distanceMin,
    distanceMax,
    normalize(minZ, redshiftRange[0], redshiftRange[1]),
  );
  const maxDistance = THREE.MathUtils.lerp(
    distanceMin,
    distanceMax,
    normalize(maxZ, redshiftRange[0], redshiftRange[1]),
  );

  return Math.max(0, maxDistance - minDistance);
}

function syncRedshiftWindow() {
  const absoluteMin = Number(UI.minRedshift.min);
  const absoluteMax = Number(UI.maxRedshift.max);
  let minValue = Number(UI.minRedshift.value);
  let maxValue = Number(UI.maxRedshift.value);

  if (minValue > maxValue - 0.002) {
    if (document.activeElement === UI.minRedshift) {
      minValue = Math.max(absoluteMin, maxValue - 0.002);
      UI.minRedshift.value = minValue.toFixed(3);
    } else {
      maxValue = Math.min(absoluteMax, minValue + 0.002);
      UI.maxRedshift.value = maxValue.toFixed(3);
    }
  }

  UI.redshiftWindowValue.textContent = `${minValue.toFixed(3)} to ${maxValue.toFixed(3)}`;
  updatePointCloud();
}

function resetCamera() {
  const radius = state.datasetRadius;
  camera.position.set(radius * 0.35, radius * 0.15, radius * 1.15);
  orbitControls.target.copy(state.overviewTarget);
  camera.lookAt(state.overviewTarget);
  orbitControls.update();
}

function handleFinderSubmit() {
  if (!state.data) {
    return;
  }

  const query = UI.finderInput.value.trim();
  if (!query) {
    UI.finderStatus.textContent = "Enter an SDSS J designation to search the catalog.";
    return;
  }

  const index = findGalaxyIndex(query);
  if (index < 0) {
    UI.finderStatus.textContent = `No galaxy match found for "${query}".`;
    UI.finderResult.classList.add("is-hidden");
    return;
  }

  activateWayfinder(index);
}

function findGalaxyIndex(query) {
  const normalized = normalizeSearchTerm(query);
  if (!normalized) {
    return -1;
  }

  const exactIndex = state.data.exactNameIndex.get(normalized);
  if (exactIndex !== undefined) {
    return exactIndex;
  }

  for (let index = 0; index < state.data.count; index += 1) {
    if (state.data.normalizedNames[index].startsWith(normalized)) {
      return index;
    }
  }

  for (let index = 0; index < state.data.count; index += 1) {
    if (state.data.normalizedNames[index].includes(normalized)) {
      return index;
    }
  }

  return -1;
}

function activateWayfinder(index) {
  if (index < 0 || !state.data) {
    return;
  }

  state.wayfinderIndex = index;
  UI.finderInput.value = state.data.names[index];
  ensureGalaxyVisible(index);
  placeWayfinderMarker(index);
  focusGalaxy(index);

  UI.finderResultName.textContent = state.data.names[index];
  UI.finderResultMeta.textContent =
    `${formatRightAscension(state.data.ra[index])} | ` +
    `z ${state.data.redshift[index].toFixed(5)} | ` +
    `${formatNumber(state.data.distance[index], 1)} Mpc`;
  UI.finderStatus.textContent = "Wayfinder locked. The camera is centering on the selected galaxy.";
  UI.finderResult.classList.remove("is-hidden");
}

function ensureGalaxyVisible(index) {
  const redshiftValue = state.data.redshift[index];
  const currentMin = Number(UI.minRedshift.value);
  const currentMax = Number(UI.maxRedshift.value);

  if (redshiftValue >= currentMin && redshiftValue <= currentMax) {
    return;
  }

  const absoluteMin = Number(UI.minRedshift.min);
  const absoluteMax = Number(UI.maxRedshift.max);
  const padding = 0.01;
  UI.minRedshift.value = Math.max(absoluteMin, redshiftValue - padding).toFixed(3);
  UI.maxRedshift.value = Math.min(absoluteMax, redshiftValue + padding).toFixed(3);
  syncRedshiftWindow();
}

function focusGalaxy(index) {
  const targetPosition = getGalaxyPosition(index);
  const currentTarget = orbitControls.target.clone();
  const fromPosition = camera.position.clone();
  const fromTarget = currentTarget.clone();
  const direction = fromPosition.clone().sub(currentTarget).normalize();
  const focusDistance = THREE.MathUtils.clamp(state.datasetRadius * 0.11, 45, 180);
  const toTarget = targetPosition.clone();
  const toPosition = targetPosition.clone().add(direction.multiplyScalar(focusDistance));

  state.cameraTween = {
    start: performance.now(),
    duration: 1100,
    fromPosition,
    toPosition,
    fromTarget,
    toTarget,
  };
}

function placeWayfinderMarker(index) {
  const marker = state.wayfinderMarker;
  marker.position.copy(getGalaxyPosition(index));
  marker.visible = true;
}

function clearWayfinder() {
  const exampleName =
    state.data && state.data.count > 0 ? state.data.names[Math.floor(state.data.count * 0.37)] : "SDSS J...";
  state.wayfinderIndex = -1;
  state.cameraTween = null;
  state.wayfinderMarker.visible = false;
  UI.finderResult.classList.add("is-hidden");
  UI.finderStatus.textContent = `Search by SDSS designation. Example: ${exampleName}`;
}

function updateCameraTween(now) {
  const tween = state.cameraTween;
  if (!tween) {
    return;
  }

  const t = THREE.MathUtils.clamp((now - tween.start) / tween.duration, 0, 1);
  const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  camera.position.lerpVectors(tween.fromPosition, tween.toPosition, eased);
  orbitControls.target.lerpVectors(tween.fromTarget, tween.toTarget, eased);
  camera.lookAt(orbitControls.target);

  if (t >= 1) {
    state.cameraTween = null;
  }
}

function animateWayfinder(now) {
  const marker = state.wayfinderMarker;
  if (!marker.visible) {
    return;
  }

  const pulse = 1 + 0.18 * Math.sin(now * 0.008);
  const baseScale = marker.userData.baseScale;
  marker.scale.setScalar(baseScale * pulse);
  marker.userData.halo.material.opacity = 0.12 + 0.08 * (0.5 + 0.5 * Math.sin(now * 0.006));
}

function animateHoverMarker(now) {
  const marker = state.hoverMarker;
  if (!marker || !marker.visible) {
    return;
  }

  const pulse = 1 + 0.1 * Math.sin(now * 0.01);
  const baseScale = marker.userData.baseScale;
  marker.scale.setScalar(baseScale * pulse);
  marker.userData.halo.material.opacity = 0.15 + 0.1 * Math.sin(now * 0.015);
}

function getGalaxyPosition(index) {
  const offset = index * 3;
  return new THREE.Vector3(
    state.data.positions[offset],
    state.data.positions[offset + 1],
    state.data.positions[offset + 2],
  );
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const now = performance.now();

  if (state.cameraTween) {
    updateCameraTween(now);
  } else if (flightControls.isLocked) {
    const distance = state.speed * delta;

    if (motion.forward) flightControls.moveForward(distance);
    if (motion.backward) flightControls.moveForward(-distance);
    if (motion.left) flightControls.moveRight(-distance);
    if (motion.right) flightControls.moveRight(distance);
    if (motion.ascend) camera.position.y += distance;
    if (motion.descend) camera.position.y -= distance;
  } else {
    orbitControls.update();
  }

  if (!isTouchDevice && !flightControls.isLocked && state.pointerInside && state.pointCloud) {
    if (now - state.lastPickTime > 55) {
      performHoverPick();
      state.lastPickTime = now;
    }
  } else if (!isTouchDevice && flightControls.isLocked && state.pointCloud) {
    if (now - state.lastPickTime > 55) {
      performFlightPick();
      state.lastPickTime = now;
    }
  }

  animateWayfinder(now);
  animateHoverMarker(now);

  UI.cameraRadius.textContent = `${formatNumber(camera.position.length(), 0)} Mpc`;
  renderer.render(scene, camera);
}

function performHoverPick() {
  raycaster.params.Points.threshold = THREE.MathUtils.clamp(camera.position.length() * 0.008, 3, 22);
  raycaster.setFromCamera(pointer, camera);

  const intersections = raycaster.intersectObject(state.pointCloud, false);
  const hit = intersections.find((entry) => entry.index !== undefined && entry.index < state.visibleCount);

  if (!hit) {
    hideHoverCard();
    return;
  }

  const originalIndex = state.visibleIndices[hit.index];
  if (originalIndex === undefined || originalIndex < 0) {
    hideHoverCard();
    return;
  }

  showHoverCard(originalIndex, "hover");
}

function performFlightPick() {
  raycaster.params.Points.threshold = THREE.MathUtils.clamp(camera.position.length() * 0.007, 3, 18);
  raycaster.setFromCamera(centerPointer, camera);

  const intersections = raycaster.intersectObject(state.pointCloud, false);
  const hit = intersections.find((entry) => entry.index !== undefined && entry.index < state.visibleCount);

  if (!hit) {
    hideHoverCard();
    return;
  }

  const originalIndex = state.visibleIndices[hit.index];
  if (originalIndex === undefined || originalIndex < 0) {
    hideHoverCard();
    return;
  }

  showHoverCard(originalIndex, "target");
}

function showHoverCard(index, mode = "hover") {
  if (!state.data) {
    return;
  }

  state.hoveredGalaxyIndex = index;

  const { ra, dec, redshift, magnitude, density, distance } = state.data;
  const raValue = ra[index];
  const decValue = dec[index];

  UI.hoverLabel.textContent = mode === "target" ? "Targeted galaxy" : "Hovered galaxy";
  UI.hoverName.textContent = state.data.names[index];
  UI.hoverCoords.textContent = `${formatRightAscension(raValue)} | ${formatDeclination(decValue)}`;
  UI.hoverRedshift.textContent = redshift[index].toFixed(5);
  UI.hoverDistance.textContent = `${formatNumber(distance[index], 1)} Mpc`;
  UI.hoverMagnitude.textContent = magnitude[index].toFixed(2);
  UI.hoverDensity.textContent = density[index].toFixed(2);

  positionHoverCard(mode, state.pointerClientX, state.pointerClientY);
  UI.hoverCard.classList.remove("is-hidden");

  if (state.hoverMarker) {
    state.hoverMarker.position.copy(getGalaxyPosition(index));
    state.hoverMarker.visible = true;
  }
}

function hideHoverCard() {
  state.hoveredGalaxyIndex = -1;
  UI.hoverCard.classList.remove("hover-card--docked");
  UI.hoverCard.classList.add("is-hidden");

  if (state.hoverMarker) {
    state.hoverMarker.visible = false;
  }
}

function positionHoverCard(mode, clientX, clientY) {
  if (mode === "target") {
    UI.hoverCard.classList.add("hover-card--docked");
    UI.hoverCard.style.transform = "";
    return;
  }

  UI.hoverCard.classList.remove("hover-card--docked");
  const margin = 18;
  const width = UI.hoverCard.offsetWidth || 320;
  const height = UI.hoverCard.offsetHeight || 200;
  const x = Math.min(clientX + margin, window.innerWidth - width - margin);
  const y = Math.min(clientY + margin, window.innerHeight - height - margin);

  UI.hoverCard.style.transform = `translate(${Math.max(margin, x)}px, ${Math.max(margin, y)}px)`;
}

function sampleColorRamp(stops, t, target = scratchColor) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const scaled = clamped * (stops.length - 1);
  const lowerIndex = Math.floor(scaled);
  const upperIndex = Math.min(stops.length - 1, lowerIndex + 1);
  const mix = scaled - lowerIndex;

  return target.copy(stops[lowerIndex]).lerp(stops[upperIndex], mix);
}

function normalize(value, min, max) {
  if (max <= min) {
    return 0.5;
  }

  return (value - min) / (max - min);
}

function formatNumber(value, fractionDigits = 0) {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits,
  }).format(value);
}

function normalizeSearchTerm(value) {
  if (!value) {
    return "";
  }

  let normalized = value.toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9+\-.]/g, "");

  if (normalized.startsWith("SDSS") && !normalized.startsWith("SDSSJ")) {
    normalized = normalized.replace(/^SDSS/, "SDSSJ");
  } else if (normalized.startsWith("J")) {
    normalized = `SDSS${normalized}`;
  } else if (/^\d/.test(normalized)) {
    normalized = `SDSSJ${normalized}`;
  }

  return normalized;
}

function formatSdssName(raDeg, decDeg) {
  const raHours = raDeg / 15;
  const raHoursPart = Math.floor(raHours);
  const raMinutesFloat = (raHours - raHoursPart) * 60;
  const raMinutesPart = Math.floor(raMinutesFloat);
  const raSeconds = (raMinutesFloat - raMinutesPart) * 60;

  const sign = decDeg >= 0 ? "+" : "-";
  const absDec = Math.abs(decDeg);
  const decDegreesPart = Math.floor(absDec);
  const decMinutesFloat = (absDec - decDegreesPart) * 60;
  const decMinutesPart = Math.floor(decMinutesFloat);
  const decSeconds = (decMinutesFloat - decMinutesPart) * 60;

  return (
    `SDSS J${pad2(raHoursPart)}${pad2(raMinutesPart)}${padFixed(raSeconds, 5, 2)}` +
    `${sign}${pad2(decDegreesPart)}${pad2(decMinutesPart)}${padFixed(decSeconds, 4, 1)}`
  );
}

function formatRightAscension(raDeg) {
  const raHours = raDeg / 15;
  const hours = Math.floor(raHours);
  const minutesFloat = (raHours - hours) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = (minutesFloat - minutes) * 60;

  return `RA ${pad2(hours)}h ${pad2(minutes)}m ${padFixed(seconds, 5, 2)}s`;
}

function formatDeclination(decDeg) {
  const sign = decDeg >= 0 ? "+" : "-";
  const absDec = Math.abs(decDeg);
  const degrees = Math.floor(absDec);
  const minutesFloat = (absDec - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = (minutesFloat - minutes) * 60;

  return `Dec ${sign}${pad2(degrees)}d ${pad2(minutes)}m ${padFixed(seconds, 4, 1)}s`;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function padFixed(value, width, fractionDigits) {
  return value.toFixed(fractionDigits).padStart(width, "0");
}
