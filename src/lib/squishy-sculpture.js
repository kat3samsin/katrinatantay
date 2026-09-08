import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSquishyAudio } from './squishy-audio.js';

export function mountSquishySculpture(figure) {
  const stage = figure.querySelector('.squishy-stage');
  const canvas = figure.querySelector('canvas');
  const soundButton = figure.querySelector('.squishy-sound');
  const audio = createSquishyAudio();
  let muted = false;
  soundButton.addEventListener('click', () => {
    muted = !muted;
    audio.setMuted(muted);
    soundButton.setAttribute('aria-pressed', String(muted));
  });
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  let colors = getComputedStyle(figure);
  const gelTint = colors.getPropertyValue('--color-sculpture-tint').trim();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.75;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(colors.getPropertyValue('--color-bg').trim());
  const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 30);
  camera.position.set(0, 2.6, 6.5);
  camera.lookAt(0, 0, 0);
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();

  const light = new THREE.DirectionalLight(colors.getPropertyValue('--color-sculpture-light').trim(), 2);
  light.position.set(-2, 8, 4);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.radius = 5;
  light.shadow.camera.left = light.shadow.camera.bottom = -4;
  light.shadow.camera.right = light.shadow.camera.top = 4;
  light.shadow.normalBias = 0.03;
  light.shadow.bias = -0.0001;
  scene.add(light);
  const rim = new THREE.DirectionalLight(colors.getPropertyValue('--color-sculpture-rim').trim(), 1.2);
  rim.position.set(4, 1, -3);
  scene.add(rim);
  // A faint floor pattern makes the gel's refraction visible against the plain page.
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = gridCanvas.height = 1024;
  const gridContext = gridCanvas.getContext('2d');
  const gridTexture = new THREE.CanvasTexture(gridCanvas);
  gridTexture.colorSpace = THREE.SRGBColorSpace;
  function paintFloor() {
    const paper = colors.getPropertyValue('--color-bg').trim();
    gridContext.fillStyle = paper;
    gridContext.fillRect(0, 0, 1024, 1024);
    gridContext.strokeStyle = colors.getPropertyValue('--color-border').trim();
    gridContext.lineWidth = 0.7;
    gridContext.beginPath();
    for (let coordinate = 0; coordinate <= 1024; coordinate += 24) {
      gridContext.moveTo(coordinate, 0);
      gridContext.lineTo(coordinate, 1024);
      gridContext.moveTo(0, coordinate);
      gridContext.lineTo(1024, coordinate);
    }
    gridContext.stroke();
    gridContext.save();
    gridContext.setTransform(0.3, 0, 0, 1, 512, 440);
    const fade = gridContext.createRadialGradient(0, 0, 10, 0, 0, 280);
    fade.addColorStop(0, `${paper}00`);
    fade.addColorStop(1, paper);
    gridContext.fillStyle = fade;
    gridContext.fillRect(-1800, -1024, 3600, 2048);
    gridContext.restore();
    gridTexture.needsUpdate = true;
  }
  paintFloor();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ map: gridTexture, toneMapped: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.65;
  scene.add(ground);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ color: colors.getPropertyValue('--color-sculpture-shadow').trim(), opacity: 0.08 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.64;
  floor.receiveShadow = true;
  scene.add(floor);

  // Shape the ears into the head surface so their roots have no intersecting seams.
  const sphere = new THREE.SphereGeometry(1, 112, 80);
  const sourcePositions = sphere.attributes.position;
  for (let i = 0; i < sourcePositions.count; i++) {
    const x = sourcePositions.getX(i), y = sourcePositions.getY(i), z = sourcePositions.getZ(i);
    const ear = Math.exp(-((Math.abs(x) - 0.58) ** 2 / 0.021 + (y - 0.815) ** 2 / 0.055 + z * z / 0.12));
    sourcePositions.setXYZ(i, x * 1.48, y * 1.13 - 0.02 + ear * 0.43, z);
  }
  sphere.deleteAttribute('normal');
  sphere.deleteAttribute('uv');
  const geometry = mergeVertices(sphere);
  sphere.dispose();
  const positions = geometry.attributes.position;
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  // Keep raycasting valid while the head and ears are stretched.
  geometry.boundingSphere.radius = 4;
  const rest = Float32Array.from(positions.array);
  const velocity = new Float32Array(rest.length);
  const material = new THREE.MeshPhysicalMaterial({
    color: colors.getPropertyValue('--color-sculpture-light').trim(),
    metalness: 0, roughness: 0.02,
    transmission: 1, thickness: 2.2, ior: 1.42,
    attenuationColor: gelTint, attenuationDistance: 1.15,
    clearcoat: 0.35, clearcoatRoughness: 0.03, envMapIntensity: 1.1,
    dispersion: 0.08,
  });
  const blob = new THREE.Mesh(geometry, material);
  blob.rotation.set(0.05, -0.16, -0.06);
  blob.castShadow = true;
  scene.add(blob);
  const targetRotation = blob.quaternion.clone();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const pressPoint = new THREE.Vector3(0, 0.25, 1.2);
  const pressNormal = new THREE.Vector3(0, 0, 1);
  const dragOffset = new THREE.Vector3();
  const planePoint = new THREE.Vector3();
  const direction = new THREE.Vector3();
  let pointerId = null;
  let keyboardHeld = false;
  let inView = false;
  let frame = 0;
  let previousTime = 0;
  let disposed = false;
  let energy = 0;

  function pressed() { return pointerId !== null || keyboardHeld; }
  function requestFrame() {
    if (!frame && inView && !document.hidden && !disposed) frame = requestAnimationFrame(animate);
  }
  function resetPressPoint() {
    scene.updateMatrixWorld(true);
    pressPoint.set(0, 0.2, 1.2);
    pressNormal.copy(pressPoint).normalize();
    dragOffset.set(0, 0, 0);
  }
  function updateRay(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    scene.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
  }
  function releasePointer() {
    if (pointerId === null) return;
    const releasedId = pointerId;
    pointerId = null;
    if (canvas.hasPointerCapture(releasedId)) canvas.releasePointerCapture(releasedId);
    canvas.style.cursor = 'grab';
    requestFrame();
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || pointerId !== null) return;
    canvas.dataset.focusOrigin = 'pointer';
    updateRay(event);
    const hit = raycaster.intersectObject(blob, false)[0];
    if (!hit) return;
    pointerId = event.pointerId;
    pressPoint.copy(blob.worldToLocal(hit.point.clone()));
    pressNormal.copy(hit.face.normal).normalize();
    dragOffset.set(0, 0, 0);
    camera.getWorldDirection(direction);
    dragPlane.setFromNormalAndCoplanarPoint(direction, hit.point);
    canvas.setPointerCapture(pointerId);
    canvas.style.cursor = 'grabbing';
    canvas.focus({ preventScroll: true });
    audio.press();
    requestFrame();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    updateRay(event);
    if (raycaster.ray.intersectPlane(dragPlane, planePoint)) {
      dragOffset.copy(blob.worldToLocal(planePoint)).sub(pressPoint).clampLength(0, 1.25);
    }
    requestFrame();
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== pointerId) return;
    releasePointer();
    if (!pressed()) audio.release();
  });
  function cancelPointer(event) {
    if (event.pointerId !== pointerId) return;
    releasePointer();
    audio.stop();
  }
  canvas.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);
  canvas.addEventListener('keydown', (event) => {
    delete canvas.dataset.focusOrigin;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat && !keyboardHeld) {
        resetPressPoint();
        keyboardHeld = true;
        audio.press();
        requestFrame();
      }
    } else if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      const x = event.key === 'ArrowUp' ? -0.2 : event.key === 'ArrowDown' ? 0.2 : 0;
      const y = event.key === 'ArrowLeft' ? -0.2 : event.key === 'ArrowRight' ? 0.2 : 0;
      targetRotation.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0)));
      requestFrame();
    }
  });
  canvas.addEventListener('keyup', (event) => {
    if (event.code !== 'Space' || !keyboardHeld) return;
    keyboardHeld = false;
    if (!pressed()) audio.release();
    requestFrame();
  });
  canvas.addEventListener('blur', () => {
    delete canvas.dataset.focusOrigin;
    keyboardHeld = false;
    audio.stop();
    requestFrame();
  });
  function simulate(dt) {
    const pressure = pressed() ? 1 : 0;
    const array = positions.array;
    let maximum = 0;
    for (let i = 0; i < array.length; i += 3) {
      const dx = rest[i] - pressPoint.x, dy = rest[i + 1] - pressPoint.y, dz = rest[i + 2] - pressPoint.z;
      const influence = Math.exp(-(dx * dx + dy * dy + dz * dz) / 0.75) * pressure;
      const tx = rest[i] * (1 + pressure * 0.11) + (dragOffset.x * 1.1 - pressNormal.x * 0.62) * influence;
      const ty = rest[i + 1] * (1 - pressure * 0.17) + (dragOffset.y * 1.1 - pressNormal.y * 0.62) * influence;
      const tz = rest[i + 2] + (dragOffset.z * 1.1 - pressNormal.z * 0.62) * influence;
      for (let axis = 0; axis < 3; axis++) {
        const j = i + axis;
        const target = axis === 0 ? tx : axis === 1 ? ty : tz;
        if (motionPreference.matches) { array[j] = target; velocity[j] = 0; }
        else {
          const error = target - array[j];
          velocity[j] += (error * 90 - velocity[j] * 5.8) * dt;
          array[j] += velocity[j] * dt;
          maximum = Math.max(maximum, Math.abs(error), Math.abs(velocity[j]));
        }
      }
    }
    energy = maximum;
  }
  function animate(time) {
    frame = 0;
    const dt = previousTime ? Math.min((time - previousTime) / 1000, 1 / 30) : 1 / 60;
    previousTime = time;
    // Bounded substeps keep spring integration stable after a slow frame.
    const steps = Math.ceil(dt / (1 / 120));
    for (let step = 0; step < steps; step++) simulate(dt / steps);
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    blob.quaternion.slerp(targetRotation, motionPreference.matches ? 1 : 1 - Math.exp(-dt * 12));
    renderer.render(scene, camera);
    if (energy > 0.002 || blob.quaternion.angleTo(targetRotation) > 0.001) requestFrame();
    else previousTime = 0;
  }
  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Preserve the whole form in tall phone containers.
    camera.position.z = Math.max(6.5, 6.5 / camera.aspect);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    requestFrame();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView) requestFrame();
    else { cancelAnimationFrame(frame); frame = 0; previousTime = 0; releasePointer(); keyboardHeld = false; audio.stop(); }
  });
  visibility.observe(stage);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; previousTime = 0; releasePointer(); keyboardHeld = false; audio.stop(); }
    else requestFrame();
  });
  motionPreference.addEventListener('change', requestFrame);
  const themeObserver = new MutationObserver(() => {
    if (disposed) return;
    colors = getComputedStyle(figure);
    scene.background.set(colors.getPropertyValue('--color-bg').trim());
    paintFloor();
    requestFrame();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    disposed = true;
    cancelAnimationFrame(frame);
    audio.dispose();
    figure.dataset.state = 'unavailable';
    canvas.tabIndex = -1;
  });
  window.addEventListener('blur', () => { releasePointer(); keyboardHeld = false; audio.stop(); requestFrame(); });
  window.addEventListener('pagehide', (event) => {
    releasePointer();
    keyboardHeld = false;
    audio.stop();
    cancelAnimationFrame(frame);
    frame = 0;
    previousTime = 0;
    if (event.persisted) return;
    disposed = true;
    audio.dispose();
    observer.disconnect();
    visibility.disconnect();
    themeObserver.disconnect();
    geometry.dispose();
    material.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    gridTexture.dispose();
    environment.dispose();
    renderer.dispose();
  });
  window.addEventListener('pageshow', (event) => { if (event.persisted) resize(); });
  canvas.tabIndex = 0;
  figure.dataset.state = 'ready';
  resize();
}
