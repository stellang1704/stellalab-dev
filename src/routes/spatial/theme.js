import * as THREE from 'three';

/** Returns a function that recolours the whole scene for the light or dark theme. */
export function createSceneTheme({ scene, floorGrid, hemi, key, calPlane, calBorder, rig, scanner, dioramas, marker }) {
  return (theme) => {
    const dark = theme === 'dark';
    const bg = dark ? 0x060912 : 0xf2f3f6;
    scene.background.setHex(bg);
    scene.fog.color.setHex(bg);
    floorGrid.material.uniforms.uColorMinor.value.setHex(dark ? 0x263147 : 0xcbd2de);
    floorGrid.material.uniforms.uColorMajor.value.setHex(dark ? 0x41537a : 0x9aa5b8);
    floorGrid.material.uniforms.uOpacity.value = dark ? 0.65 : 0.6;
    dioramas.materials.plinth.color.setHex(dark ? 0x131720 : 0x647082);
    dioramas.materials.terrain.color.setHex(dark ? 0x1b212e : 0x9aa5b4);
    dioramas.materials.water.color.setHex(dark ? 0x10293d : 0x5f96bf);
    dioramas.materials.struct.color.setHex(dark ? 0x252d3d : 0xbac3d0);
    dioramas.materials.landmark.color.setHex(dark ? 0x323844 : 0xa5b0bf);
    dioramas.materials.anim.color.setHex(dark ? 0xc48b3b : 0xd97706);
    scanner.syncCloudAppearance(theme);
    marker.setColor(dark ? 0xf4f7ff : 0x4c2fd6); // white stands out from the cyan sensor beam
    // The drone contrasts with the backdrop: soft silver on dark, near-black neutral greys on light.
    const drone = rig.materials;
    const paint = dark
      ? { body: 0xa3acbb, carbon: 0x485060, frame: 0x2e3643, metal: 0x858f9f, gimbal: 0x8d96a5, rubber: 0x12151a, rotor: 0x566073, blur: 0x5f9fbd }
      : { body: 0x434343, carbon: 0x323232, frame: 0x222222, metal: 0x8c8c8c, gimbal: 0x5a5a5a, rubber: 0x121212, rotor: 0x202020, blur: 0x3a3a3a };
    for (const [key, hex] of Object.entries(paint)) {
      const material = drone[key];
      material.color.setHex(hex);
      // The light theme dims the scene environment; dark metals need their own, stronger reflections.
      if (material.isMeshStandardMaterial) {
        material.envMap = dark ? null : scene.environment;
        material.envMapIntensity = 0.9;
        material.needsUpdate = true;
      }
    }
    drone.rotor.opacity = dark ? 0.6 : 0.78;
    // Light theme reads as anodised metal: more metallic, no colour-shifting coat
    drone.body.metalness = dark ? 0.15 : 0.75;
    drone.body.roughness = dark ? 0.32 : 0.38;
    drone.body.clearcoat = 0.45;
    // Never exactly 0: three compiles a different, larger shader once iridescence is off, so toggling it
    // recompiles the drone paint at every theme switch.
    drone.body.iridescence = dark ? 0.18 : 0.001;
    // Black base colour keeps the emissive hue saturated through ACES tone mapping.
    drone.led.color.setHex(0x000000);
    drone.led.emissive.setHex(dark ? 0x0fbfff : 0x6346e8);
    drone.led.emissiveIntensity = dark ? 0.75 : 1.5;
    scene.environmentIntensity = dark ? 0.85 : 0.42;
    rig.frustum.lineMat.color.setHex(dark ? 0x38d6ff : 0x6346e8);
    rig.frustum.pyrMat.uniforms.uColor.value.setHex(dark ? 0x38d6ff : 0x6346e8);
    rig.frustum.pyrMat.uniforms.uOpacity.value = dark ? 0.17 : 0.22;
    rig.frustum.pyrMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    calPlane.material.color.setHex(dark ? 0x18223a : 0xeceefa);
    calBorder.material.color.setHex(dark ? 0x826df6 : 0x6346e8);
    hemi.color.setHex(dark ? 0xbfd6ff : 0xeff4fa);
    hemi.groundColor.setHex(dark ? 0x20180f : 0x64748b);
    hemi.intensity = dark ? 1.1 : 0.52;
    key.intensity = dark ? 2.2 : 2.05;
  };
}
