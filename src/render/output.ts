/**
 * The last step of every shader: film curve, then screen encoding. Three can do this itself, but it
 * compiles a second copy of each shader for pictures that are not for the screen, such as reflections.
 * A uniform does the same with one copy, which halves the loading time.
 */
export const output = {
  /** 1 while drawing to the screen, 0 while drawing a picture that is still to be worked on. */
  uScreen: { value: 1 },
  uExposure: { value: 1 },
  /** 0 to 1: how far OVERDRIVE has taken over the picture. Colours deepen. */
  uOver: { value: 0 },
};

export const OUT_PARS = /* glsl */ `
uniform float uScreen;
uniform float uExposure;
uniform float uOver;
vec3 nlEncode(vec3 c) {
  return mix(pow(max(c, vec3(0.0)), vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}
// The ACES fit by Stephen Hill, as in three.js.
vec3 nlFilm(vec3 c) {
  c *= uExposure / 0.6;
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  c = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c;
  c = clamp(c, 0.0, 1.0);
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(grey), c, 1.0 + 0.5 * uOver), 0.0, 1.0);
  return mix(c, c * c * (3.0 - 2.0 * c), 0.22 * uOver);
}
// For light in the scene.
vec3 nlOut(vec3 c) {
  return uScreen > 0.5 ? nlEncode(nlFilm(c)) : c;
}
// For sprites that are added on top, whose colours are already meant for the screen.
vec3 nlAdd(vec3 c) {
  return uScreen > 0.5 ? nlEncode(c) : c;
}
`;
