declare module "n8ao" {
  import type { Scene, Camera, Color } from "three";
  import type { Pass } from "postprocessing";
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: {
      aoRadius: number;
      distanceFalloff: number;
      intensity: number;
      color: Color;
      halfRes: boolean;
      gammaCorrection: boolean;
      screenSpaceRadius: boolean;
      accumulate: boolean;
      [k: string]: unknown;
    };
    setQualityMode(mode: string): void;
  }
}
