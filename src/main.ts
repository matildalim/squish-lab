import "./style.css";
import * as THREE from "three";

import {
  RoundedBoxGeometry,
} from "three/addons/geometries/RoundedBoxGeometry.js";

import {
  crunchyMaterial,
  mochiMaterial,
  type SquishyMaterial,
  type SquishyShape,
} from "./squishy/materials";

/*
 * HTML container
 */

const appElement =
  document.querySelector<HTMLDivElement>("#app");

if (!appElement) {
  throw new Error("Could not find the #app element.");
}

/*
 * Scene
 */

const scene = new THREE.Scene();

scene.background = new THREE.Color("#fff7fb");

/*
 * Camera
 */

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);

camera.position.set(0, 0, 5);

/*
 * Renderer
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
renderer.shadowMap.type =
  THREE.PCFSoftShadowMap;

appElement.appendChild(renderer.domElement);

/*
 * Active preset
 */

let activeMaterial = mochiMaterial;

/*
 * Scene measurements
 */

const floorY = -1.25;

/*
 * Create geometry for each shape.
 */

function createSquishyGeometry(
  shape: SquishyShape,
): THREE.BufferGeometry {
  if (shape === "sphere") {
    return new THREE.SphereGeometry(
      1.25,
      64,
      64,
    );
  }

  return new RoundedBoxGeometry(
    2.7,  // width
    1.05, // height
    1.15, // depth
    16,   // corner subdivisions
    0.2,  // corner radius
  );
}

/*
 * Initial geometry
 */

let geometry = createSquishyGeometry(
  activeMaterial.shape,
);

/*
 * Deformation data belonging to one geometry.
 */

type SquishyGeometryData = {
  positionAttribute: THREE.BufferAttribute;
  originalPositions: Float32Array;
  originalNormals: Float32Array;
  vertexVelocities: Float32Array;
};

/*
 * Preserve a geometry's original positions and
 * surface normals.
 */

function captureGeometryData(
  targetGeometry: THREE.BufferGeometry,
): SquishyGeometryData {
  targetGeometry.computeVertexNormals();

  const positionAttribute =
    targetGeometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;

  const normalAttribute =
    targetGeometry.getAttribute(
      "normal",
    ) as THREE.BufferAttribute;

  /*
   * The position data will be changed repeatedly.
   */

  positionAttribute.setUsage(
    THREE.DynamicDrawUsage,
  );

  const originalPositions =
    new Float32Array(
      positionAttribute.array,
    );

  const originalNormals =
    new Float32Array(
      normalAttribute.array,
    );

  /*
   * Each vertex stores x, y and z velocity.
   */

  const vertexVelocities =
    new Float32Array(
      originalPositions.length,
    );

  return {
    positionAttribute,
    originalPositions,
    originalNormals,
    vertexVelocities,
  };
}

let {
  positionAttribute,
  originalPositions,
  originalNormals,
  vertexVelocities,
} = captureGeometryData(geometry);

/*
 * Physical surface material
 *
 * This supports the glossy clearcoat and subtle
 * transmission used by the crunchy butter.
 */

const material =
  new THREE.MeshPhysicalMaterial({
    color: activeMaterial.color,
    roughness: activeMaterial.roughness,
    metalness: 0,

    clearcoat:
      activeMaterial.clearcoat,

    clearcoatRoughness:
      activeMaterial.clearcoatRoughness,

    transmission:
      activeMaterial.transmission,

    thickness:
      activeMaterial.thickness,

    ior:
      activeMaterial.ior,

    /*
     * Transmission is used instead of ordinary
     * alpha transparency.
     */
    opacity: 1,
  });

/*
 * Main squishy mesh
 */

const squishy = new THREE.Mesh(
  geometry,
  material,
);

squishy.castShadow = true;

scene.add(squishy);

/*
 * Store the original lowest point of the current
 * geometry so it can remain on the floor while
 * being scaled.
 */

let baseGeometryMinY = 0;

function placeSquishyOnFloor(): void {
  geometry.computeBoundingBox();

  const bounds = geometry.boundingBox;

  if (!bounds) {
    return;
  }

  baseGeometryMinY = bounds.min.y;

  squishy.position.y =
    floorY -
    baseGeometryMinY * squishy.scale.y;
}

placeSquishyOnFloor();

/*
 * Lighting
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

directionalLight.shadow.mapSize.width =
  1024;

directionalLight.shadow.mapSize.height =
  1024;

scene.add(directionalLight);

/*
 * Floor
 */

const floorGeometry =
  new THREE.PlaneGeometry(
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
floor.position.y = floorY;
floor.receiveShadow = true;

scene.add(floor);

/*
 * Raycasting
 */

const raycaster = new THREE.Raycaster();

const pointer = new THREE.Vector2();

/*
 * Visible contact marker
 */

const markerGeometry =
  new THREE.SphereGeometry(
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
 * Interaction state
 */

let isPressed = false;
let isRecovering = false;

let activePointerId: number | null = null;

let pressStrength = 0;

const settleThreshold = 0.0001;

/*
 * Whole-object compression
 */

const wholeScaleTarget =
  new THREE.Vector3(1, 1, 1);

/*
 * Crunch thresholds that have fired during the
 * current press.
 */

const triggeredCrunchThresholds =
  new Set<number>();

/*
 * Current geometry shape
 */

let activeShape = activeMaterial.shape;

/*
 * Reusable vectors
 */

const activeWorldHitPoint =
  new THREE.Vector3();

const activeLocalHitPoint =
  new THREE.Vector3();

const vertex =
  new THREE.Vector3();

const surfaceDirection =
  new THREE.Vector3();

/*
 * Store a new hit point in both world and local
 * coordinates.
 */

function setActiveHitPoint(
  worldHitPoint: THREE.Vector3,
): void {
  activeWorldHitPoint.copy(
    worldHitPoint,
  );

  activeLocalHitPoint.copy(
    worldHitPoint,
  );

  squishy.worldToLocal(
    activeLocalHitPoint,
  );

  contactMarker.position.copy(
    activeWorldHitPoint,
  );
}

/*
 * Replace the current geometry.
 */

function replaceSquishyGeometry(
  nextShape: SquishyShape,
): void {
  if (nextShape === activeShape) {
    return;
  }

  const previousGeometry = geometry;

  geometry = createSquishyGeometry(
    nextShape,
  );

  squishy.geometry = geometry;

  const geometryData =
    captureGeometryData(geometry);

  positionAttribute =
    geometryData.positionAttribute;

  originalPositions =
    geometryData.originalPositions;

  originalNormals =
    geometryData.originalNormals;

  vertexVelocities =
    geometryData.vertexVelocities;

  activeShape = nextShape;

  /*
   * Remove interaction state belonging to the
   * previous shape.
   */

  isRecovering = false;
  pressStrength = 0;

  squishy.scale.set(1, 1, 1);
  wholeScaleTarget.set(1, 1, 1);

  triggeredCrunchThresholds.clear();

  contactMarker.visible = false;

  placeSquishyOnFloor();

  /*
   * Release GPU resources belonging to the old
   * geometry.
   */

  previousGeometry.dispose();
}

/*
 * Change the active material preset.
 */

function selectMaterial(
  nextMaterial: SquishyMaterial,
): void {
  /*
   * Avoid changing geometry during an active
   * interaction.
   */

  if (isPressed) {
    return;
  }

  activeMaterial = nextMaterial;

  replaceSquishyGeometry(
    activeMaterial.shape,
  );

  material.color.set(
    activeMaterial.color,
  );

  material.roughness =
    activeMaterial.roughness;

  material.clearcoat =
    activeMaterial.clearcoat;

  material.clearcoatRoughness =
    activeMaterial.clearcoatRoughness;

  material.transmission =
    activeMaterial.transmission;

  material.thickness =
    activeMaterial.thickness;

  material.ior =
    activeMaterial.ior;

  /*
   * Some physical-material changes may require
   * Three.js to rebuild its shader.
   */

  material.needsUpdate = true;

  triggeredCrunchThresholds.clear();

  console.log(
    `Active material: ${activeMaterial.name}`,
  );
}

/*
 * Temporary keyboard controls
 *
 * M = Mochi
 * C = Crunchy Butter
 */

window.addEventListener(
  "keydown",
  (event: KeyboardEvent): void => {
    if (event.repeat) {
      return;
    }

    const selectedKey =
      event.key.toLowerCase();

    if (selectedKey === "m") {
      selectMaterial(mochiMaterial);
    }

    if (selectedKey === "c") {
      selectMaterial(crunchyMaterial);
    }
  },
);

/*
 * Convert browser pixels into Three.js normalised
 * device coordinates.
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
 * Find the position where the pointer intersects
 * the squishy.
 */

function findSquishyIntersection():
  THREE.Intersection | null {
  raycaster.setFromCamera(
    pointer,
    camera,
  );

  const intersections =
    raycaster.intersectObject(
      squishy,
      false,
    );

  const closestIntersection =
    intersections[0];

  return closestIntersection ?? null;
}

/*
 * Deform the geometry around the current local
 * contact point.
 */

function deformSquishy(
  localHitPoint: THREE.Vector3,
  strength: number,
): void {
  const clampedStrength =
    THREE.MathUtils.clamp(
      strength,
      0,
      1,
    );

  for (
    let index = 0;
    index < positionAttribute.count;
    index += 1
  ) {
    const arrayIndex = index * 3;

    /*
     * Always begin from the original geometry.
     *
     * This relocates the dent while dragging rather
     * than accumulating permanent dents.
     */

    vertex.set(
      originalPositions[arrayIndex],
      originalPositions[arrayIndex + 1],
      originalPositions[arrayIndex + 2],
    );

    const distanceFromPress =
      vertex.distanceTo(localHitPoint);

    if (
      distanceFromPress <
      activeMaterial.bulgeRadius
    ) {
      /*
       * Use the geometry's original surface normal
       * as its outward direction.
       */

      surfaceDirection
        .set(
          originalNormals[arrayIndex],
          originalNormals[arrayIndex + 1],
          originalNormals[arrayIndex + 2],
        )
        .normalize();

      /*
       * Region 1: inward dent
       */

      if (
        distanceFromPress <
        activeMaterial.dentRadius
      ) {
        const dentInfluence =
          1 -
          distanceFromPress /
            activeMaterial.dentRadius;

        const softenedDentInfluence =
          dentInfluence * dentInfluence;

        vertex.addScaledVector(
          surfaceDirection,
          -activeMaterial.dentDepth *
            clampedStrength *
            softenedDentInfluence,
        );
      } else {
        /*
         * Region 2: outward bulge
         */

        const ringProgress =
          (distanceFromPress -
            activeMaterial.dentRadius) /
          (activeMaterial.bulgeRadius -
            activeMaterial.dentRadius);

        const bulgeInfluence = Math.sin(
          Math.PI * ringProgress,
        );

        vertex.addScaledVector(
          surfaceDirection,
          activeMaterial.bulgeDepth *
            clampedStrength *
            bulgeInfluence,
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
   * Update the lighting directions after changing
   * the shape.
   */

  geometry.computeVertexNormals();
}

/*
 * Begin pressing.
 */

function handlePointerDown(
  event: PointerEvent,
): void {
  updatePointerPosition(event);

  const intersection =
    findSquishyIntersection();

  if (!intersection) {
    contactMarker.visible = false;
    return;
  }

  pressStrength =
    activeMaterial.minimumPressStrength;

  activePointerId = event.pointerId;

  renderer.domElement.setPointerCapture(
    event.pointerId,
  );

  isPressed = true;
  isRecovering = false;

  /*
   * Cancel recovery momentum from the previous
   * interaction.
   */

  vertexVelocities.fill(0);

  triggeredCrunchThresholds.clear();

  setActiveHitPoint(
    intersection.point,
  );

  contactMarker.visible = true;

  deformSquishy(
    activeLocalHitPoint,
    pressStrength,
  );
}

/*
 * Move the contact point while dragging.
 */

function handlePointerMove(
  event: PointerEvent,
): void {
  if (
    !isPressed ||
    event.pointerId !== activePointerId
  ) {
    return;
  }

  updatePointerPosition(event);

  const intersection =
    findSquishyIntersection();

  if (!intersection) {
    return;
  }

  setActiveHitPoint(
    intersection.point,
  );
}

/*
 * Release the squishy.
 */

function handlePointerUp(
  event: PointerEvent,
): void {
  if (
    !isPressed ||
    event.pointerId !== activePointerId
  ) {
    return;
  }

  if (
    renderer.domElement.hasPointerCapture(
      event.pointerId,
    )
  ) {
    renderer.domElement.releasePointerCapture(
      event.pointerId,
    );
  }

  activePointerId = null;

  isPressed = false;
  isRecovering = true;

  pressStrength = 0;

  contactMarker.visible = false;
}

/*
 * Pointer listeners
 */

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
 * Fire crunchy feedback when a new pressure level
 * is reached.
 *
 * Console messages will be replaced with actual
 * audio in the next checkpoint.
 */

function updateCrunchThresholds(): void {
  for (
    const threshold of
      activeMaterial.crunchThresholds
  ) {
    const hasCrossedThreshold =
      pressStrength >= threshold;

    const hasAlreadyTriggered =
      triggeredCrunchThresholds.has(
        threshold,
      );

    if (
      hasCrossedThreshold &&
      !hasAlreadyTriggered
    ) {
      triggeredCrunchThresholds.add(
        threshold,
      );

      console.log(
        `Crunch at ${Math.round(
          threshold * 100,
        )}% pressure`,
      );
    }
  }
}

/*
 * Deepen the deformation while held.
 */

function updatePressedSquishy(
  deltaTime: number,
): void {
  if (!isPressed) {
    return;
  }

  pressStrength = THREE.MathUtils.clamp(
    pressStrength +
      activeMaterial.pressBuildSpeed *
        deltaTime,
    0,
    1,
  );

  updateCrunchThresholds();

  deformSquishy(
    activeLocalHitPoint,
    pressStrength,
  );
}

/*
 * Compress the entire shape in addition to the
 * local dent.
 */

function updateWholeCompression(
  deltaTime: number,
): void {
  const compressionStrength =
    isPressed ? pressStrength : 0;

  wholeScaleTarget.set(
    1 +
      activeMaterial.compressionX *
        compressionStrength,

    1 -
      activeMaterial.compressionY *
        compressionStrength,

    1 +
      activeMaterial.compressionZ *
        compressionStrength,
  );

  /*
   * Frame-rate-independent smoothing.
   */

  const response =
    1 - Math.exp(-12 * deltaTime);

  squishy.scale.lerp(
    wholeScaleTarget,
    response,
  );

  /*
   * Keep the scaled shape touching the floor.
   */

  squishy.position.y =
    floorY -
    baseGeometryMinY *
      squishy.scale.y;

  /*
   * Keep the debugging marker attached to the same
   * local contact position while the object scales.
   */

  if (isPressed) {
    squishy.updateMatrixWorld(true);

    contactMarker.position.copy(
      activeLocalHitPoint,
    );

    squishy.localToWorld(
      contactMarker.position,
    );
  }
}

/*
 * Spring displaced vertices back to their original
 * positions.
 */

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

    const currentX =
      positionAttribute.getX(index);

    const currentY =
      positionAttribute.getY(index);

    const currentZ =
      positionAttribute.getZ(index);

    const targetX =
      originalPositions[arrayIndex];

    const targetY =
      originalPositions[arrayIndex + 1];

    const targetZ =
      originalPositions[arrayIndex + 2];

    const distanceX =
      targetX - currentX;

    const distanceY =
      targetY - currentY;

    const distanceZ =
      targetZ - currentZ;

    /*
     * Distance creates acceleration.
     */

    let velocityX =
      vertexVelocities[arrayIndex] +
      distanceX *
        activeMaterial.springStrength;

    let velocityY =
      vertexVelocities[arrayIndex + 1] +
      distanceY *
        activeMaterial.springStrength;

    let velocityZ =
      vertexVelocities[arrayIndex + 2] +
      distanceZ *
        activeMaterial.springStrength;

    /*
     * Damping removes movement energy.
     */

    velocityX *=
      activeMaterial.damping;

    velocityY *=
      activeMaterial.damping;

    velocityZ *=
      activeMaterial.damping;

    let nextX =
      currentX + velocityX;

    let nextY =
      currentY + velocityY;

    let nextZ =
      currentZ + velocityZ;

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
 * Animation loop
 */

let previousFrameTime: number | null = null;

function animate(
  currentTime: number,
): void {
  if (previousFrameTime === null) {
    previousFrameTime = currentTime;
  }

  /*
   * Convert milliseconds into seconds.
   *
   * Limit unusually large frame gaps.
   */

  const deltaTime = Math.min(
    (currentTime - previousFrameTime) /
      1000,
    0.05,
  );

  previousFrameTime = currentTime;

  updatePressedSquishy(deltaTime);
  updateWholeCompression(deltaTime);
  updateSpringRecovery();

  renderer.render(scene, camera);
}

renderer.setAnimationLoop(animate);

/*
 * Browser resizing
 */

function handleResize(): void {
  camera.aspect =
    window.innerWidth /
    window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setPixelRatio(
    Math.min(
      window.devicePixelRatio,
      2,
    ),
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