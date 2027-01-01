// iPhone / iPad screens in CSS pixels (portrait) and their pixel ratio, for the Home Screen app's launch pictures
// (apple-touch-startup-image only shows when the media query matches the screen exactly). From Apple's published device
// sizes up to iPhone 17 / iPhone Air (Apple's Layout page dropped its table in Sept 2026: newer models, e.g. iPhone Duo,
// are not listed here and get the plain dark start colour instead). Pictures: app/launch_<pixels w>x<pixels h>.png.
export const LAUNCH = [
  { w: 440, h: 956, r: 3 },   // 16 Pro Max, 17 Pro Max
  { w: 420, h: 912, r: 3 },   // iPhone Air
  { w: 402, h: 874, r: 3 },   // 16 Pro, 17, 17 Pro
  { w: 430, h: 932, r: 3 },   // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  { w: 393, h: 852, r: 3 },   // 14 Pro, 15, 15 Pro, 16
  { w: 428, h: 926, r: 3 },   // 12 / 13 Pro Max, 14 Plus
  { w: 390, h: 844, r: 3 },   // 12, 13, 14, 12 / 13 Pro, 16e
  { w: 375, h: 812, r: 3 },   // X, XS, 11 Pro, 12 / 13 mini
  { w: 414, h: 896, r: 3 },   // XS Max, 11 Pro Max
  { w: 414, h: 896, r: 2 },   // XR, 11
  { w: 414, h: 736, r: 3 },   // 6s / 7 / 8 Plus
  { w: 375, h: 667, r: 2 },   // SE 2nd / 3rd gen, 6s / 7 / 8
  { w: 320, h: 568, r: 2 },   // SE 1st gen
];
// one <link> per screen and orientation
export const launchLinks = () => LAUNCH.flatMap((d) => [['portrait', d.w * d.r, d.h * d.r], ['landscape', d.h * d.r, d.w * d.r]].map(([o, pw, ph]) => ({
  href: `app/launch_${pw}x${ph}.png`, media: `(device-width: ${d.w}px) and (device-height: ${d.h}px) and (-webkit-device-pixel-ratio: ${d.r}) and (orientation: ${o})` })));
