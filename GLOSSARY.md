# Spectrum

Pillar 01 of the portfolio: a measured comparison of three-number (RGB) rendering against spectral rendering under tabulated light sources, with independent verification.

## Language

### Pipelines

**Spectral path**:
The rendering pipeline that shades with one reflectance and one light value per wavelength band and converts the result to XYZ.
_Avoid_: Spectral mode, physical path

**RGB baseline**:
The matched three-number pipeline that multiplies a material's D65 colour by the light's colour. It is the negative control the spectral path is compared against.
_Avoid_: RGB mode, standard path, legacy path

### Light and material

**Light source**:
A lighting condition described by its spectral power distribution: daylight, illuminant A, F2, F11, LED-B3 or LED-RGB1.
_Avoid_: Illuminant, lamp, preset

**Daylight path**:
The CIE D-series spectrum for a chosen correlated colour temperature, used as a light source.
_Avoid_: Sun model, sky model

**Material spectrum**:
A surface's reflectance as a function of wavelength, either measured or upsampled.
_Avoid_: Material colour, albedo spectrum

**Measured material**:
A material whose spectrum comes from instrument data (the ColorChecker patches).
_Avoid_: Real material, reference material

**Upsampled material**:
A material whose spectrum is reconstructed from an artist's RGB value or texture.
_Avoid_: Converted material, estimated material

**Metamer pair**:
Two materials that match under D65 but have different spectra and diverge under other light sources.
_Avoid_: Matching pair, twin materials

### Sampling and colour

**Band**:
One wavelength interval over which a light source and the observer curves are integrated into a single number.
_Avoid_: Channel, sample, bin

**Render grid**:
The set of N equal bands over 380 to 780 nm that the spectral path uses.
_Avoid_: Spectral resolution, band count

**Reference grid**:
The 5 nm sampling over 380 to 780 nm that serves as the ground truth for the render grid.
_Avoid_: Ground truth grid, full spectrum

**Adapted mode**:
Comparison after mapping the light source's white to D65, as the eye or a camera's white balance would.
_Avoid_: White-balanced mode, corrected mode

**Unadapted mode**:
Comparison without any white mapping, showing the raw colour cast of the light source.
_Avoid_: Raw mode

**Equal luminance**:
Scaling every light source so a perfect white diffuser has the same Y, isolating colour from brightness.
_Avoid_: Normalised exposure, matched brightness

**Colour error**:
The CIEDE2000 difference between the spectral path and another pipeline for the same material and light source.
_Avoid_: Delta, ΔE (use "colour error" in prose; ΔE00 only as the unit)

### Verification

**Verification layer**:
One of V0 to V4, each with an independent reference and a numeric pass criterion.
_Avoid_: Test level, check

**Still life**:
The window-lit living room (two metamer armchairs, a ColorChecker poster, sideboard, lamp, rug) in which both pipelines are shown side by side.
_Avoid_: Demo scene, test scene
