export interface FppRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FppLayout {
  left: FppRect;
  center: FppRect;
  right: FppRect;
  back: FppRect;
}

/**
 * Normalized top-left viewport rectangles (0..1) shared by the WebGL
 * multi-camera scissor renderer and the FPP React overlay.
 */
export const FPP_LAYOUT: FppLayout = {
  left:   { x: 0,     y: 0,    w: 0.27, h: 1 },
  center: { x: 0.27,  y: 0,    w: 0.46, h: 1 },
  right:  { x: 0.73,  y: 0,    w: 0.27, h: 1 },
  back:   { x: 0.755, y: 0.11, w: 0.22, h: 0.24 },
} as const;

export const FPP_LAYOUT_PORTRAIT: FppLayout = {
  center: { x: 0,    y: 0,    w: 1,    h: 0.50 },
  left:   { x: 0,    y: 0.50, w: 0.50, h: 0.34 },
  right:  { x: 0.50, y: 0.50, w: 0.50, h: 0.34 },
  back:   { x: 0.62, y: 0.08, w: 0.35, h: 0.16 },
} as const;

export function getFppLayout(width: number, height: number): FppLayout {
  return height > width ? FPP_LAYOUT_PORTRAIT : FPP_LAYOUT;
}
