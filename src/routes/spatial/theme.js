import * as THREE from 'three';

/** Returns a function that recolours the whole scene for the light or dark theme. */
export function createSceneTheme({ scene, floorGrid, hemi, key, calPlane, calBorder, rig, scanner, dioramas }) {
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
    rig.materials.body.color.setHex(dark ? 0x7b8aa1 : 0x323b4a);
    rig.materials.frame.color.setHex(dark ? 0x1a1f28 : 0x1e2430);
    rig.materials.rotor.color.setHex(dark ? 0x262e3d : 0x1e293b);
    rig.materials.gimbal.color.setHex(dark ? 0x2c3340 : 0x363f4f);
    rig.materials.led.emissiveIntensity = dark ? 2.0 : 1.5;
    scene.environmentIntensity = dark ? 0.85 : 0.42;
    rig.frustum.lineMat.color.setHex(dark ? 0x38d6ff : 0x6346e8);
    rig.frustum.pyrMat.uniforms.uColor.value.setHex(dark ? 0x38d6ff : 0x6346e8);
    rig.frustum.pyrMat.uniforms.uOpacity.value = dark ? 0.26 : 0.22;
    rig.frustum.pyrMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    calPlane.material.color.setHex(dark ? 0x111a2e : 0xe8ecf4);
    calBorder.material.color.setHex(dark ? 0x826df6 : 0x6346e8);
    hemi.color.setHex(dark ? 0xbfd6ff : 0xeff4fa);
    hemi.groundColor.setHex(dark ? 0x20180f : 0x64748b);
    hemi.intensity = dark ? 1.1 : 0.52;
    key.intensity = dark ? 2.2 : 2.05;
  };
}
