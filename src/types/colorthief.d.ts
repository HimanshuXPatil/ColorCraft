declare module 'colorthief' {
  export interface Color {
    rgb(): { r: number, g: number, b: number };
    hex(): string;
    hsl(): { h: number, s: number, l: number };
    array(): [number, number, number];
    isDark: boolean;
    isLight: boolean;
  }

  export function getColor(source: HTMLImageElement | HTMLCanvasElement | string, quality?: number): Promise<Color>;
  export function getPalette(source: HTMLImageElement | HTMLCanvasElement | string, colorCount?: number, quality?: number): Promise<Color[]>;
}
