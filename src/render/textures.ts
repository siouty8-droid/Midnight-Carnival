/**
 * Procedural HTML5 Canvas textures + tangent-space normal maps (`bumpTexture`)
 * for Babylon.js StandardMaterials.
 * Zero external image requests — all 15 fairground material styles, normal maps,
 * marquee plaques, and the frozen 23:59 Parvis clock are generated deterministically.
 */

import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { type Scene } from '@babylonjs/core/scene';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { type MaterialStyle } from '../world/dimensions';

export interface MaterialPalette {
  readonly materials: Record<MaterialStyle, StandardMaterial>;
  makeSignMaterial(id: string, title: string, subtitle: string, accentHex: string): StandardMaterial;
  makeClockMaterial(): StandardMaterial;
  scrollWater(dt: number): void;
}

function makeCanvasTexture(
  name: string,
  size: number,
  scene: Scene,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  draw(ctx, size);
  tex.update(true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

/**
 * Generates a tileable tangent-space normal map from a procedural height function h(x, y) in [0, 1].
 */
function makeNormalTexture(
  name: string,
  size: number,
  scene: Scene,
  heightAt: (x: number, y: number, s: number) => number,
  strength = 2.2,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const hGrid = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      hGrid[y * size + x] = heightAt(x, y, size);
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size;
    const yp = ((y + 1) % size) * size;
    const yc = y * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (hGrid[yc + xp] - hGrid[yc + xm]) * strength;
      const dy = (hGrid[yp + x] - hGrid[ym + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (yc + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  tex.update(true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

export function createProceduralPalette(scene: Scene): MaterialPalette {
  const mkMat = (
    name: string,
    tex: DynamicTexture,
    spec: Color3,
    opts: {
      bump?: DynamicTexture;
      bumpLevel?: number;
      specPower?: number;
      emissive?: Color3;
      alpha?: number;
    } = {},
  ): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.diffuseTexture = tex;
    m.specularColor = spec;
    m.specularPower = opts.specPower ?? 32;
    m.emissiveColor = opts.emissive ?? Color3.Black();
    m.alpha = opts.alpha ?? 1;
    m.maxSimultaneousLights = 6;
    if (opts.bump) {
      m.bumpTexture = opts.bump;
      m.bumpTexture.level = opts.bumpLevel ?? 0.55;
    }
    return m;
  };

  // 1. Wet Carnival Asphalt
  const asphaltTex = makeCanvasTexture('tex_asphalt', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#1b1e25';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1100; i++) {
      const x = (i * 73) % s;
      const y = (i * 137) % s;
      const v = 22 + ((i * 29) % 26);
      ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.strokeStyle = 'rgba(212, 163, 89, 0.13)';
    ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, s - 6, s - 6);
  });

  // 2. Nocturnal Wet Cobblestone Plaza (`cobble`) + mortar normal map!
  const cobbleTex = makeCanvasTexture('tex_cobble', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#14171d';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const cols = 8;
    const cw = s / cols;
    const ch = s / rows;
    for (let r = 0; r < rows; r++) {
      const offX = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offX + 2;
        const y = r * ch + 2;
        const shade = 34 + (((r * 13 + c * 7) & 7) * 3);
        const warm = ((r * 5 + c * 11) & 3) * 2;
        ctx.fillStyle = `rgb(${shade + warm},${shade + 2},${shade + 7})`;
        ctx.beginPath();
        ctx.roundRect(x, y, cw - 4, ch - 4, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 235, 200, 0.06)';
        ctx.fillRect(x + 3, y + 2, cw - 10, 3);
      }
    }
  });
  const cobbleBump = makeNormalTexture('bump_cobble', 128, scene, (x, y, s) => {
    const rows = 8;
    const cols = 8;
    const cw = s / cols;
    const ch = s / rows;
    const r = Math.floor(y / ch);
    const lx = ((x - (r % 2) * cw * 0.5 + s) % cw) / cw;
    const ly = (y % ch) / ch;
    const edge = Math.min(lx, 1 - lx, ly, 1 - ly);
    return Math.min(1, edge * 5.5);
  }, 2.4);

  // 3. Vintage Carnival Booth Stripes (`stripes`) with wainscoting & brass cornice
  const stripesTex = makeCanvasTexture('tex_stripes', 256, scene, (ctx, s) => {
    const stripeW = 32;
    for (let x = 0; x < s; x += stripeW) {
      ctx.fillStyle = (x / stripeW) % 2 === 0 ? '#682124' : '#cfc0a3';
      ctx.fillRect(x, 0, stripeW, s);
      // Subtle woven seam shadow
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(x, 0, 2, s);
    }
    // Weathered nocturnal vignette top & bottom
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, 'rgba(14, 10, 10, 0.42)');
    grad.addColorStop(0.22, 'rgba(0, 0, 0, 0.05)');
    grad.addColorStop(0.72, 'rgba(0, 0, 0, 0.15)');
    grad.addColorStop(1, 'rgba(10, 8, 8, 0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    // Top ornate brass cornice & trim
    ctx.fillStyle = '#b48944';
    ctx.fillRect(0, 0, s, 12);
    ctx.fillStyle = '#573d1c';
    ctx.fillRect(0, 12, s, 4);
    // Bottom dark timber wainscot踢脚板
    ctx.fillStyle = '#2d2018';
    ctx.fillRect(0, s - 34, s, 34);
    ctx.fillStyle = '#9c7538';
    ctx.fillRect(0, s - 36, s, 3);
  });
  const stripesBump = makeNormalTexture('bump_stripes', 128, scene, (x, y, s) => {
    if (y < 8 || y > s - 19) return 0.95;
    const seam = (x % 16) / 16;
    return 0.5 + Math.sin(seam * Math.PI) * 0.35;
  }, 1.5);

  // 4. Aged Timber Planks (`wood`) + grain normal map
  const woodTex = makeCanvasTexture('tex_wood', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#4a3525';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? '#583f2d' : '#402c1e';
      ctx.fillRect(0, y, s, 30);
      // Woodgrain streaks
      ctx.fillStyle = 'rgba(24, 14, 8, 0.22)';
      for (let g = 4; g < 28; g += 7) {
        ctx.fillRect(0, y + g, s, 1.5);
      }
      ctx.fillStyle = '#1b110b';
      ctx.fillRect(0, y + 30, s, 2);
      ctx.fillStyle = 'rgba(255,222,175,0.07)';
      ctx.fillRect(0, y + 3, s, 3);
    }
  });
  const woodBump = makeNormalTexture('bump_wood', 128, scene, (x, y) => {
    const py = y % 16;
    if (py >= 15) return 0.1;
    return 0.7 + Math.sin(y * 1.4 + Math.sin(x * 0.2)) * 0.15;
  }, 1.8);

  // 5. Weathered Fairground Brick Masonry (`brick`) + mortar normal map
  const brickTex = makeCanvasTexture('tex_brick', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#252120';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const cols = 4;
    const bh = s / rows;
    const bw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const tone = ((r * 7 + c * 13) & 7) * 4;
        ctx.fillStyle = `rgb(${84 + tone},${43 + (tone >> 1)},${37 + (tone >> 1)})`;
        ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
        ctx.fillStyle = 'rgba(255,215,180,0.06)';
        ctx.fillRect(c * bw + off + 3, r * bh + 2, bw - 6, 3);
      }
    }
  });
  const brickBump = makeNormalTexture('bump_brick', 128, scene, (x, y, s) => {
    const bh = s / 8;
    const bw = s / 4;
    const r = Math.floor(y / bh);
    const lx = (x - (r % 2) * bw * 0.5 + s) % bw;
    const ly = y % bh;
    if (lx < 2 || lx > bw - 2 || ly < 2 || ly > bh - 2) return 0.15;
    return 0.85;
  }, 2.2);

  // 6. Harlequin Ivory & Slate Checkerboard Floor (`checker`)
  const checkerTex = makeCanvasTexture('tex_checker', 256, scene, (ctx, s) => {
    const cells = 4;
    const cs = s / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const light = (r + c) % 2 === 0;
        ctx.fillStyle = light ? '#bfb299' : '#232832';
        ctx.fillRect(c * cs, r * cs, cs, cs);
        ctx.strokeStyle = 'rgba(180, 140, 74, 0.25)';
        ctx.lineWidth = 2;
        ctx.strokeRect(c * cs + 1, r * cs + 1, cs - 2, cs - 2);
      }
    }
  });

  // 7. Industrial Bunker Concrete (`concrete`)
  const concreteTex = makeCanvasTexture('tex_concrete', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#343a42';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 800; i++) {
      const x = (i * 97) % s;
      const y = (i * 53) % s;
      const c = 44 + ((i * 17) % 26);
      ctx.fillStyle = `rgb(${c},${c + 3},${c + 6})`;
      ctx.fillRect(x, y, 4, 2);
    }
    ctx.strokeStyle = 'rgba(15,18,22,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, s - 4, s - 4);
    // Caution band at base
    ctx.fillStyle = '#b48731';
    ctx.fillRect(0, s - 22, s, 12);
    ctx.fillStyle = '#1b1d20';
    for (let x = -20; x < s + 20; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, s - 22);
      ctx.lineTo(x + 12, s - 22);
      ctx.lineTo(x + 4, s - 10);
      ctx.lineTo(x - 8, s - 10);
      ctx.closePath();
      ctx.fill();
    }
  });

  // 8. Diamond-Plate Catwalk Steel (`metal`) + tread normal map
  const metalTex = makeCanvasTexture('tex_metal', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#3b4550';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#596775';
    ctx.lineWidth = 3;
    ctx.strokeRect(5, 5, s - 10, s - 10);
    ctx.fillStyle = '#7f8fa0';
    for (let x = 16; x < s; x += 32) {
      for (let y = 16; y < s; y += 32) {
        ctx.fillRect(x - 4, y - 1.5, 8, 3);
        ctx.fillRect(x - 1.5, y + 12, 3, 8);
      }
    }
  });
  const metalBump = makeNormalTexture('bump_metal', 128, scene, (x, y) => {
    const gx = x % 16;
    const gy = y % 16;
    if ((gx >= 6 && gx <= 10 && gy >= 7 && gy <= 9) || (gx >= 7 && gx <= 9 && gy >= 12)) {
      return 0.95;
    }
    return 0.35;
  }, 2.0);

  // 9. Brushed Antique Brass (`brass`) & Hammered Copper (`copper`)
  const brassTex = makeCanvasTexture('tex_brass', 128, scene, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#926e34');
    g.addColorStop(0.5, '#dfb260');
    g.addColorStop(1, '#705021');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(30,20,8,0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  });

  const copperTex = makeCanvasTexture('tex_copper', 128, scene, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#7c432b');
    g.addColorStop(0.5, '#c97850');
    g.addColorStop(1, '#583122');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Subtle verdigris patina accents
    ctx.fillStyle = 'rgba(84, 158, 142, 0.16)';
    ctx.fillRect(8, s - 18, s - 16, 8);
    ctx.strokeStyle = 'rgba(28,14,8,0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  });

  // 10. Animated Moonlit Lagoon Water (`water`) + ripple normal map
  const waterTex = makeCanvasTexture('tex_water', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#10323a';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(130, 224, 220, 0.26)';
    ctx.lineWidth = 2.2;
    for (let y = 16; y < s; y += 24) {
      ctx.beginPath();
      for (let x = 0; x <= s; x += 12) {
        ctx.lineTo(x, y + Math.sin((x / s) * Math.PI * 4 + y) * 4.5);
      }
      ctx.stroke();
    }
  });
  const waterBump = makeNormalTexture('bump_water', 128, scene, (x, y, s) => {
    const u = (x / s) * Math.PI * 6;
    const v = (y / s) * Math.PI * 6;
    return 0.5 + 0.25 * Math.sin(u + Math.cos(v)) + 0.25 * Math.cos(v * 1.5 - u * 0.5);
  }, 1.8);

  // 11. Bevelled Mirror Glass (`glass`)
  const glassTex = makeCanvasTexture('tex_glass', 128, scene, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#6c8d9c');
    g.addColorStop(0.45, '#d2eaf2');
    g.addColorStop(0.55, '#526e7c');
    g.addColorStop(1, '#a6c8d4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#c29952';
    ctx.lineWidth = 7;
    ctx.strokeRect(3, 3, s - 6, s - 6);
  });

  // 12. Pleated Crimson Velvet Theater Curtain (`curtain`)
  const curtainTex = makeCanvasTexture('tex_curtain', 256, scene, (ctx, s) => {
    for (let x = 0; x < s; x += 24) {
      const g = ctx.createLinearGradient(x, 0, x + 24, 0);
      g.addColorStop(0, '#360c11');
      g.addColorStop(0.5, '#8c1e27');
      g.addColorStop(1, '#2b080c');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 24, s);
    }
    ctx.fillStyle = '#d4a64a';
    ctx.fillRect(0, s - 16, s, 16);
  });

  // 13. Wrought-Iron Barred Gate (`gate`)
  const gateTex = makeCanvasTexture('tex_gate', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#181b20';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#525a66';
    for (let x = 16; x < s; x += 32) {
      ctx.fillRect(x, 0, 8, s);
    }
    ctx.fillStyle = '#ad8442';
    ctx.fillRect(0, 24, s, 12);
    ctx.fillRect(0, s - 36, s, 12);
  });

  // 14. Crawl Shelter Tarp & Timber (`shelter`)
  const shelterTex = makeCanvasTexture('tex_shelter', 128, scene, (ctx, s) => {
    ctx.fillStyle = '#3e352b';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#a48352';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, s - 8, s - 8);
    ctx.fillStyle = 'rgba(212, 163, 89, 0.24)';
    ctx.fillRect(10, 10, s - 20, 14);
  });

  const materials: Record<MaterialStyle, StandardMaterial> = {
    asphalt: mkMat('mat_asphalt', asphaltTex, new Color3(0.22, 0.24, 0.28), { specPower: 28 }),
    cobble: mkMat('mat_cobble', cobbleTex, new Color3(0.32, 0.34, 0.38), {
      bump: cobbleBump,
      bumpLevel: 0.65,
      specPower: 42,
    }),
    stripes: mkMat('mat_stripes', stripesTex, new Color3(0.16, 0.14, 0.12), {
      bump: stripesBump,
      bumpLevel: 0.45,
      specPower: 24,
    }),
    wood: mkMat('mat_wood', woodTex, new Color3(0.16, 0.13, 0.1), {
      bump: woodBump,
      bumpLevel: 0.55,
      specPower: 26,
    }),
    brick: mkMat('mat_brick', brickTex, new Color3(0.14, 0.12, 0.12), {
      bump: brickBump,
      bumpLevel: 0.65,
      specPower: 22,
    }),
    checker: mkMat('mat_checker', checkerTex, new Color3(0.38, 0.38, 0.4), {
      specPower: 56,
    }),
    concrete: mkMat('mat_concrete', concreteTex, new Color3(0.14, 0.15, 0.17), { specPower: 20 }),
    metal: mkMat('mat_metal', metalTex, new Color3(0.45, 0.48, 0.54), {
      bump: metalBump,
      bumpLevel: 0.6,
      specPower: 48,
    }),
    brass: mkMat('mat_brass', brassTex, new Color3(0.68, 0.55, 0.28), {
      specPower: 64,
      emissive: new Color3(0.08, 0.06, 0.02),
    }),
    copper: mkMat('mat_copper', copperTex, new Color3(0.62, 0.4, 0.28), {
      specPower: 52,
      emissive: new Color3(0.06, 0.03, 0.02),
    }),
    water: mkMat('mat_water', waterTex, new Color3(0.55, 0.72, 0.78), {
      bump: waterBump,
      bumpLevel: 0.7,
      specPower: 72,
      emissive: new Color3(0.05, 0.15, 0.17),
      alpha: 0.9,
    }),
    glass: mkMat('mat_glass', glassTex, new Color3(0.82, 0.9, 0.95), {
      specPower: 96,
      emissive: new Color3(0.12, 0.18, 0.22),
    }),
    curtain: mkMat('mat_curtain', curtainTex, new Color3(0.14, 0.05, 0.06), { specPower: 16 }),
    gate: mkMat('mat_gate', gateTex, new Color3(0.36, 0.38, 0.42), {
      specPower: 40,
      emissive: new Color3(0.05, 0.04, 0.02),
    }),
    shelter: mkMat('mat_shelter', shelterTex, new Color3(0.12, 0.12, 0.12), {
      emissive: new Color3(0.06, 0.05, 0.03),
    }),
  };

  return {
    materials,
    scrollWater(dt: number): void {
      waterTex.uOffset = (waterTex.uOffset + dt * 0.035) % 1;
      waterTex.vOffset = (waterTex.vOffset + dt * 0.02) % 1;
      waterBump.uOffset = (waterBump.uOffset - dt * 0.025) % 1;
      waterBump.vOffset = (waterBump.vOffset + dt * 0.03) % 1;
    },
    makeSignMaterial(id: string, title: string, subtitle: string, accentHex: string): StandardMaterial {
      const tex = new DynamicTexture(`sign_${id}`, { width: 512, height: 160 }, scene, true);
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.fillStyle = '#151110';
      ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, 496, 144);
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 16, 480, 128);

      // Fairground marquee bulb dots around perimeter
      ctx.fillStyle = '#fbe9c2';
      for (let x = 24; x <= 488; x += 29) {
        ctx.beginPath();
        ctx.arc(x, 12, 2.5, 0, Math.PI * 2);
        ctx.arc(x, 148, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#f6ecd9';
      ctx.font = 'bold 40px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 256, 74);
      ctx.fillStyle = accentHex;
      ctx.font = '600 23px system-ui, sans-serif';
      ctx.fillText(subtitle, 256, 118);
      tex.update(true);

      const mat = new StandardMaterial(`mat_sign_${id}`, scene);
      mat.diffuseTexture = tex;
      mat.emissiveTexture = tex;
      mat.emissiveColor = new Color3(0.9, 0.85, 0.76);
      mat.specularColor = Color3.Black();
      return mat;
    },
    makeClockMaterial(): StandardMaterial {
      const tex = new DynamicTexture('tex_clock', { width: 256, height: 256 }, scene, true);
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.fillStyle = '#17120e';
      ctx.fillRect(0, 0, 256, 256);
      ctx.beginPath();
      ctx.arc(128, 128, 116, 0, Math.PI * 2);
      ctx.fillStyle = '#f2e6ca';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#c29346';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(128, 128, 98, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(42, 28, 18, 0.35)';
      ctx.stroke();

      ctx.strokeStyle = '#251a12';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.lineWidth = i % 3 === 0 ? 6 : 3;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84);
        ctx.lineTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104);
        ctx.stroke();
      }
      // Hands frozen at 23:59
      ctx.strokeStyle = '#1c120d';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 - 9, 128 - 62);
      ctx.stroke();
      ctx.strokeStyle = '#ad2920';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 - 13, 128 - 88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(128, 128, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#b4853c';
      ctx.fill();
      tex.update(true);

      const mat = new StandardMaterial('mat_clock', scene);
      mat.diffuseTexture = tex;
      mat.emissiveTexture = tex;
      mat.emissiveColor = new Color3(0.82, 0.74, 0.58);
      return mat;
    },
  };
}
