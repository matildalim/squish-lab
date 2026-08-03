import "./style.css";
import * as THREE from "three";

/*
 * 1. Find the HTML element that will contain the canvas.
 */

const appElement =
  document.querySelector<HTMLDivElement>("#app");

if (!appElement) {
  throw new Error("Could not find the #app element.");
}

/*
 * 2. Create the Three.js scene.
 */

const scene = new THREE.Scene();

scene.background = new THREE.Color("#fff7fb");

/*
 * 3. Create the camera.
 */

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);

camera.position.set(0, 0, 5);

/*
 * 4. Create the renderer.
 */

const renderer = new THREE.WebGLRenderer({
  antialias: true,
});

renderer.setPixelRatio(
  Math.min(window.devicePixelRatio, 2),
);

renderer.setSize(
  window.innerWidth,
  window.innerHeight,
);

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

appElement.appendChild(renderer.domElement);

/*
 * 5. Create the squishy geometry.
 */

const geometry = new THREE.SphereGeometry(
  1.25,
  64,
  64,
);

/*
 * Three.js stores all vertex positions inside
 * the geometry's position buffer.
 */
const positionAttribute = geometry.getAttribute(
  "position",
) as THREE.BufferAttribute;

/*
 * Save a permanent copy of the original sphere.
 * These positions are the targets that vertices
 * return to after the squishy is released.
 */
const originalPositions = new Float32Array(
  positionAttribute.array,
);

/*
 * Each vertex has an x, y and z velocity.
 *
 * The velocity array therefore has the same
 * length as the position array.
 */
const vertexVelocities = new Float32Array(
  originalPositions.length,
);

/*
 * Tell Three.js that the position data will
 * change frequently.
 */
positionAttribute.setUsage(
  THREE.DynamicDrawUsage,
);

/*
 * 6. Create the squishy material and mesh.
 */

const material = new THREE.MeshStandardMaterial({
  color: "#f3a7c3",
  roughness: 0.55,
  metalness: 0,
});

const squishy = new THREE.Mesh(
  geometry,
  material,
);

squishy.castShadow = true;

scene.add(squishy);

/*
 * 7. Create the raycaster and pointer.
 */

const raycaster = new THREE.Raycaster();

const pointer = new THREE.Vector2();

/*
 * 8. Create the visible contact marker.
 */

const markerGeometry = new THREE.SphereGeometry(
  0.06,
  16,
  16,
);

const markerMaterial =
  new THREE.MeshBasicMaterial({
    color: "#7b3f61",
  });

const contactMarker = new THREE.Mesh(
  markerGeometry,
  markerMaterial,
);

contactMarker.visible = false;

scene.add(contactMarker);

/*
 * 9. Configure deformation and spring behaviour.
 */

const dentRadius = 0.48;
const dentDepth = 0.28;
const buldgeRadius = 0.82;
const buldgeDepth = 0.08;

const springStrength = 0.1;
const damping = 0.82;
const settleThreshold = 0.0001;

let isPressed = false;
let isRecovering = false;
let activePointerId:number | null = null;
let pressStrength = 0;
const minimumPressStrength = 0.12;
const pressBuildSpeed = 1.8;
const activeHitPoint = new THREE.Vector3();

/*
 * Reusable vectors.
 *
 * Reusing them avoids creating thousands of
 * temporary Vector3 objects during vertex loops.
 */
const localHitPoint = new THREE.Vector3();
const vertex = new THREE.Vector3();
const surfaceDirection = new THREE.Vector3();

/*
 * 10. Convert the browser pointer position into
 * Three.js normalised device coordinates.
 */

function updatePointerPosition(
  event: PointerEvent,
): void {
  const canvasBounds =
    renderer.domElement.getBoundingClientRect();

  pointer.x =
    ((event.clientX - canvasBounds.left) /
      canvasBounds.width) *
      2 -
    1;

  pointer.y =
    -(
      (event.clientY - canvasBounds.top) /
      canvasBounds.height
    ) *
      2 +
    1;
}

/*
 * 11. Create a dent around the selected point.
 */

function deformSquishy(
  worldHitPoint: THREE.Vector3,
  strength: number,
): void {
  const clampedStrength = THREE.MathUtils.clamp(
    strength,
    0,
    1,
  );
  /*
   * Raycasting returns a world-space point.
   * Geometry vertices use local coordinates.
   */
  localHitPoint.copy(worldHitPoint);

  squishy.worldToLocal(localHitPoint);

  for (
    let index = 0;
    index < positionAttribute.count;
    index += 1
  ) {
    const arrayIndex = index * 3;

    /*
     * Begin from the original position so repeated
     * presses do not permanently accumulate dents.
     */
    vertex.set(
      originalPositions[arrayIndex],
      originalPositions[arrayIndex + 1],
      originalPositions[arrayIndex + 2],
    );

    const distanceFromPress =
      vertex.distanceTo(localHitPoint);

if (distanceFromPress < buldgeRadius) {
  surfaceDirection
    .copy(vertex)
    .normalize();

  /*
   * Region 1: push vertices inward.
   */
  if (distanceFromPress < dentRadius) {
    const dentInfluence =
      1 - distanceFromPress / dentRadius;

    const softenedDentInfluence =
      dentInfluence * dentInfluence;

    vertex.addScaledVector(
      surfaceDirection,
      -dentDepth * clampedStrength * softenedDentInfluence,
    );
  } else {
    /*
     * Region 2: push the surrounding ring outward.
     */
    const ringProgress =
      (distanceFromPress - dentRadius) /
      (buldgeRadius - dentRadius);

    const bulgeInfluence =
      Math.sin(Math.PI * ringProgress);

    vertex.addScaledVector(
      surfaceDirection,
      buldgeDepth * clampedStrength * bulgeInfluence,
    );
  }
}

    positionAttribute.setXYZ(
      index,
      vertex.x,
      vertex.y,
      vertex.z,
    );
  }

  positionAttribute.needsUpdate = true;

  /*
   * Recalculate surface directions so lighting
   * follows the new shape.
   */
  geometry.computeVertexNormals();
}

/*
 * 12. Detect where the pointer presses the sphere.
 */

function handlePointerDown(
  event: PointerEvent,
): void {
  updatePointerPosition(event);

  raycaster.setFromCamera(
    pointer,
    camera,
  );

  const intersections =
    raycaster.intersectObject(
      squishy,
      false,
    );

  if (intersections.length === 0) {
    contactMarker.visible = false;
    return;
  }

  const closestIntersection =
    intersections[0];

    pressStrength = minimumPressStrength;
    activeHitPoint.copy(closestIntersection.point,);

    activePointerId = event.pointerId;

    renderer.domElement.setPointerCapture(
      event.pointerId,
    );
    
  isPressed = true;
  isRecovering = false;

  /*
   * Cancel any momentum remaining from a previous
   * spring recovery.
   */
  vertexVelocities.fill(0);

  contactMarker.visible = true;

  contactMarker.position.copy(
    activeHitPoint,
  );

  deformSquishy(
    activeHitPoint,
    pressStrength,
  );

  console.log(
    "Squishy pressed at:",
    closestIntersection.point,
  );
}

function handlePointerMove(
  event: PointerEvent,
): void {
  if (!isPressed || event.pointerId !== activePointerId){
    return;
  }

  updatePointerPosition(event);

  raycaster.setFromCamera(
    pointer,
    camera,
  );

  const intersections = 
    raycaster.intersectObject(
      squishy,
      false,
    );

    if (intersections.length === 0) {
      return;
    }

    const closestIntersection = 
      intersections[0];

    activeHitPoint.copy(
    closestIntersection.point,
    );

    contactMarker.position.copy(
    activeHitPoint,
    );
}

/*
 * 13. Begin spring recovery after release.
 */

function handlePointerUp(event: PointerEvent,):
void {
  if (!isPressed || event.pointerId !== activePointerId) {
    return;
  }
  if (renderer.domElement.hasPointerCapture(event.pointerId,)){
    renderer.domElement.releasePointerCapture(event.pointerId,);
  }

  activePointerId = null;
  isPressed = false;
  isRecovering = true;
  pressStrength = 0;

  contactMarker.visible = false;
}

renderer.domElement.addEventListener(
  "pointerdown",
  handlePointerDown,
);

renderer.domElement.addEventListener(
  "pointermove",
  handlePointerMove,
);

renderer.domElement.addEventListener(
  "pointerup",
  handlePointerUp,
);

renderer.domElement.addEventListener(
  "pointercancel",
  handlePointerUp,
);

/*
 * 14. Add lighting.
 */

const ambientLight = new THREE.AmbientLight(
  0xffffff,
  1.5,
);

scene.add(ambientLight);

const directionalLight =
  new THREE.DirectionalLight(
    0xffffff,
    2.5,
  );

directionalLight.position.set(3, 4, 5);

directionalLight.castShadow = true;

directionalLight.shadow.mapSize.width = 1024;
directionalLight.shadow.mapSize.height = 1024;

scene.add(directionalLight);

/*
 * 15. Create the floor.
 */

const floorGeometry = new THREE.PlaneGeometry(
  10,
  10,
);

const floorMaterial =
  new THREE.MeshStandardMaterial({
    color: "#f8dfe9",
    roughness: 0.9,
    metalness: 0,
  });

const floor = new THREE.Mesh(
  floorGeometry,
  floorMaterial,
);

floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.25;

floor.receiveShadow = true;

scene.add(floor);

/*
 * 16. Move displaced vertices back toward their
 * original positions using spring motion.
 */

function updatePressedSquishy(
  deltaTime: number,
): void {
  if (!isPressed) {
    return;
  }

  pressStrength = THREE.MathUtils.clamp(
    pressStrength +
      pressBuildSpeed * deltaTime,
    0,
    1,
  );

  deformSquishy(
    activeHitPoint,
    pressStrength,
  );
}

function updateSpringRecovery(): void {
  if (!isRecovering) {
    return;
  }

  let allVerticesSettled = true;

  for (
    let index = 0;
    index < positionAttribute.count;
    index += 1
  ) {
    const arrayIndex = index * 3;

    /*
     * Read the currently visible vertex position.
     */
    const currentX =
      positionAttribute.getX(index);

    const currentY =
      positionAttribute.getY(index);

    const currentZ =
      positionAttribute.getZ(index);

    /*
     * Read the vertex's original target position.
     */
    const targetX =
      originalPositions[arrayIndex];

    const targetY =
      originalPositions[arrayIndex + 1];

    const targetZ =
      originalPositions[arrayIndex + 2];

    /*
     * Calculate the remaining distance home.
     */
    const distanceX = targetX - currentX;
    const distanceY = targetY - currentY;
    const distanceZ = targetZ - currentZ;

    /*
     * Distance creates spring acceleration.
     */
    let velocityX =
      vertexVelocities[arrayIndex] +
      distanceX * springStrength;

    let velocityY =
      vertexVelocities[arrayIndex + 1] +
      distanceY * springStrength;

    let velocityZ =
      vertexVelocities[arrayIndex + 2] +
      distanceZ * springStrength;

    /*
     * Damping gradually removes movement energy.
     */
    velocityX *= damping;
    velocityY *= damping;
    velocityZ *= damping;

    /*
     * Velocity changes the visible position.
     */
    let nextX = currentX + velocityX;
    let nextY = currentY + velocityY;
    let nextZ = currentZ + velocityZ;

    /*
     * Check both position and velocity so vertices
     * do not stop while still visibly moving.
     */
    const hasSettled =
      Math.abs(targetX - nextX) <
        settleThreshold &&
      Math.abs(targetY - nextY) <
        settleThreshold &&
      Math.abs(targetZ - nextZ) <
        settleThreshold &&
      Math.abs(velocityX) <
        settleThreshold &&
      Math.abs(velocityY) <
        settleThreshold &&
      Math.abs(velocityZ) <
        settleThreshold;

    if (hasSettled) {
      /*
       * Snap very small remaining differences
       * exactly back to their original values.
       */
      nextX = targetX;
      nextY = targetY;
      nextZ = targetZ;

      velocityX = 0;
      velocityY = 0;
      velocityZ = 0;
    } else {
      allVerticesSettled = false;
    }

    vertexVelocities[arrayIndex] =
      velocityX;

    vertexVelocities[arrayIndex + 1] =
      velocityY;

    vertexVelocities[arrayIndex + 2] =
      velocityZ;

    positionAttribute.setXYZ(
      index,
      nextX,
      nextY,
      nextZ,
    );
  }

  positionAttribute.needsUpdate = true;

  geometry.computeVertexNormals();

  if (allVerticesSettled) {
    isRecovering = false;
  }
}

/*
 * 17. Render every frame.
 */

let previousFrameTime: number | null = null;

function animate(
  currentTime: number,
): void {
  if (previousFrameTime === null) {
    previousFrameTime = currentTime;
  }

  const deltaTime = Math.min(
    (currentTime - previousFrameTime) / 1000,
    0.05,
  );

  previousFrameTime = currentTime;

  updatePressedSquishy(deltaTime);
  updateSpringRecovery();

  renderer.render(scene, camera);
}

renderer.setAnimationLoop(animate);

/*
 * 18. Keep the camera and renderer correct when
 * the browser window changes size.
 */

function handleResize(): void {
  camera.aspect =
    window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2),
  );

  renderer.setSize(
    window.innerWidth,
    window.innerHeight,
  );
}

window.addEventListener(
  "resize",
  handleResize,
);