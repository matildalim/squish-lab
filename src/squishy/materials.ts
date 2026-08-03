export type SquishyShape =
  | "sphere"
  | "butter-block";

export type SquishyMaterial = {
  name: string;
  shape: SquishyShape;

  /*
   * Base surface
   */
  color: string;
  roughness: number;

  /*
   * Gloss and transparency
   */
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  thickness: number;
  ior: number;

  /*
   * Local deformation
   */
  dentRadius: number;
  dentDepth: number;

  bulgeRadius: number;
  bulgeDepth: number;

  /*
   * Whole-object deformation
   */
  compressionX: number;
  compressionY: number;
  compressionZ: number;

  /*
   * Press behaviour
   */
  minimumPressStrength: number;
  pressBuildSpeed: number;

  /*
   * Recovery behaviour
   */
  springStrength: number;
  damping: number;

  /*
   * Pressure levels that trigger crunch events
   */
  crunchThresholds: number[];
};

export const mochiMaterial: SquishyMaterial = {
  name: "Mochi",
  shape: "sphere",

  color: "#f3a7c3",
  roughness: 0.55,

  clearcoat: 0.2,
  clearcoatRoughness: 0.3,
  transmission: 0.02,
  thickness: 0.25,
  ior: 1.35,

  dentRadius: 0.48,
  dentDepth: 0.28,

  bulgeRadius: 0.82,
  bulgeDepth: 0.08,

  compressionX: 0.03,
  compressionY: 0.08,
  compressionZ: 0.03,

  minimumPressStrength: 0.12,
  pressBuildSpeed: 1.8,

  springStrength: 0.1,
  damping: 0.82,

  crunchThresholds: [],
};

export const crunchyMaterial: SquishyMaterial = {
  name: "Crunchy Butter",
  shape: "butter-block",

  color: "#f2b544",
  roughness: 0.32,

  clearcoat: 0.8,
  clearcoatRoughness: 0.12,
  transmission: 0.18,
  thickness: 0.55,
  ior: 1.38,

  dentRadius: 0.42,
  dentDepth: 0.2,

  bulgeRadius: 0.72,
  bulgeDepth: 0.05,

  compressionX: 0.08,
  compressionY: 0.18,
  compressionZ: 0.06,

  minimumPressStrength: 0.16,
  pressBuildSpeed: 2.5,

  springStrength: 0.18,
  damping: 0.68,

  crunchThresholds: [
    0.25,
    0.5,
    0.75,
    0.95,
  ],
};