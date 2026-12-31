export interface FppRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Normalized top-left viewport rectangles (0..1) shared by the WebGL
 * multi-camera scissor renderer and the FPP React overlay.
 */
export const FPP_LAYOUT = {
  left:   { x: 0,     y: 0,    w: 0.27, h: 1 },
  center: { x: 0.27,  y: 0,    w: 0.46, h: 1 },
  right:  { x: 0.73,  y: 0,    w: 0.27, h: 1 },
  back:   { x: 0.755, y: 0.11, w: 0.22, h: 0.24 },
} as const;
