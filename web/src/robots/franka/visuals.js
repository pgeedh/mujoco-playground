import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Visuals } from "../../core/render/visuals.js";

export const MATERIALS = {};

export class FrankaVisuals extends Visuals {
  async load() {
    this.pipeline.envFromScene(new RoomEnvironment(), { intensity: 0.5 });
    this.sun(0xffffff, 2.5, [6, 12, 6], { size: 20 });
  }
}
