/**
 * Procedural HTML5 Canvas textures for Babylon.js StandardMaterials.
 * Zero external image requests — every carnival stripe, aged plank, wet asphalt tile,
 * wrought-iron gate, marquee plaque, and clock face is generated deterministically.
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
}

function makeCanvasTexture(
  name: string,
  size: number,
  scene: Scene,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  uScale = 1,
  vScale = 1,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  draw(ctx, size);
  tex.update(true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = uScale;
  tex.vScale = vScale;
  return tex;
}

export function createProceduralPalette(scene: Scene): MaterialPalette {
  const mkMat = (
    name: string,
    tex: DynamicTexture,
    spec: Color3,
    emissive: Color3 = Color3.Black(),
    alpha = 1,
  ): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.diffuseTexture = tex;
    m.specularColor = spec;
    m.emissiveColor = emissive;
    m.alpha = alpha;
    return m;
  };

  // 1. Weathered wet carnival asphalt
  const asphaltTex = makeCanvasTexture('tex_asphalt', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#1d2026';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      const x = (i * 73) % s;
      const y = (i * 137) % s;
      const v = 22 + ((i * 29) % 24);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.strokeStyle = 'rgba(212, 163, 89, 0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  }, 6, 6);

  // 2. Vintage carnival red/cream faded tent & booth stripes
  const stripesTex = makeCanvasTexture('tex_stripes', 256, scene, (ctx, s) => {
    const stripeW = 32;
    for (let x = 0; x < s; x += stripeW) {
      ctx.fillStyle = (x / stripeW) % 2 === 0 ? '#5c1f21' : '#c9bba0';
      ctx.fillRect(x, 0, stripeW, s);
    }
    // Weathered grime gradient near base & top trim
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, 'rgba(18, 14, 14, 0.45)');
    grad.addColorStop(0.25, 'rgba(0, 0, 0, 0.08)');
    grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.16)');
    grad.addColorStop(1, 'rgba(12, 10, 10, 0.65)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    // Brass cornice band
    ctx.fillStyle = '#9c773c';
    ctx.fillRect(0, 0, s, 14);
    ctx.fillStyle = '#291f1b';
    ctx.fillRect(0, s - 18, s, 18);
  }, 2, 1);

  // 3. Aged timber planks (boardwalks, booths, theater)
  const woodTex = makeCanvasTexture('tex_wood', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#473325';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? '#533b2b' : '#3d2a1e';
      ctx.fillRect(0, y, s, 30);
      ctx.fillStyle = '#1f140d';
      ctx.fillRect(0, y + 30, s, 2);
      ctx.fillStyle = 'rgba(255,220,175,0.06)';
      ctx.fillRect(0, y + 6, s, 4);
    }
  }, 3, 3);

  // 4. Industrial Dispatch / Workshop concrete with caution band
  const concreteTex = makeCanvasTexture('tex_concrete', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#33383e';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 700; i++) {
      const x = (i * 97) % s;
      const y = (i * 53) % s;
      const c = 42 + ((i * 17) % 28);
      ctx.fillStyle = `rgb(${c},${c + 3},${c + 6})`;
      ctx.fillRect(x, y, 4, 2);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);
    // Subtle industrial hazard stripe near bottom
    ctx.fillStyle = '#a37b2c';
    ctx.fillRect(0, s - 20, s, 10);
    ctx.fillStyle = '#1d1f21';
    for (let x = -20; x < s + 20; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, s - 20);
      ctx.lineTo(x + 12, s - 20);
      ctx.lineTo(x + 4, s - 10);
      ctx.lineTo(x - 8, s - 10);
      ctx.closePath();
      ctx.fill();
    }
  }, 2, 2);

  // 5. Riveted steel / catwalk metal
  const metalTex = makeCanvasTexture('tex_metal', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#38414a';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#53606d';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, s - 12, s - 12);
    ctx.fillStyle = '#738291';
    for (let x = 20; x < s; x += 44) {
      for (let y = 20; y < s; y += 44) {
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, 2, 2);

  // 6. Tarnished brass / antique gold trim
  const brassTex = makeCanvasTexture('tex_brass', 128, scene, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#8d6a32');
    g.addColorStop(0.5, '#d4a657');
    g.addColorStop(1, '#6b4d20');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(30,20,8,0.4)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  });

  // 7. Laguna moonlit water ripples
  const waterTex = makeCanvasTexture('tex_water', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#14333a';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(130, 210, 210, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 16; y < s; y += 24) {
      ctx.beginPath();
      for (let x = 0; x <= s; x += 16) {
        ctx.lineTo(x, y + Math.sin((x / s) * Math.PI * 4) * 4);
      }
      ctx.stroke();
    }
  }, 3, 3);

  // 8. Mirror glass
  const glassTex = makeCanvasTexture('tex_glass', 128, scene, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#6a8794');
    g.addColorStop(0.45, '#bdd7e0');
    g.addColorStop(0.55, '#4c6572');
    g.addColorStop(1, '#9ab8c4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#a88446';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, s - 6, s - 6);
  });

  // 9. Crimson velvet theater curtain
  const curtainTex = makeCanvasTexture('tex_curtain', 256, scene, (ctx, s) => {
    for (let x = 0; x < s; x += 24) {
      const g = ctx.createLinearGradient(x, 0, x + 24, 0);
      g.addColorStop(0, '#3a0e12');
      g.addColorStop(0.5, '#7c1c23');
      g.addColorStop(1, '#2d090d');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 24, s);
    }
    ctx.fillStyle = '#c89b44';
    ctx.fillRect(0, s - 14, s, 14);
  });

  // 10. Wrought-iron barred gate
  const gateTex = makeCanvasTexture('tex_gate', 256, scene, (ctx, s) => {
    ctx.fillStyle = '#1c1f24';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#4c535e';
    for (let x = 16; x < s; x += 32) {
      ctx.fillRect(x, 0, 8, s);
    }
    ctx.fillStyle = '#99743b';
    ctx.fillRect(0, 24, s, 12);
    ctx.fillRect(0, s - 36, s, 12);
  });

  // 11. Crawl shelter weathered tarp & wood
  const shelterTex = makeCanvasTexture('tex_shelter', 128, scene, (ctx, s) => {
    ctx.fillStyle = '#3b332b';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#8b6f47';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, s - 8, s - 8);
    ctx.fillStyle = 'rgba(212, 163, 89, 0.2)';
    ctx.fillRect(10, 10, s - 20, 16);
  });

  const materials: Record<MaterialStyle, StandardMaterial> = {
    asphalt: mkMat('mat_asphalt', asphaltTex, new Color3(0.18, 0.2, 0.24)),
    stripes: mkMat('mat_stripes', stripesTex, new Color3(0.14, 0.12, 0.1)),
    wood: mkMat('mat_wood', woodTex, new Color3(0.12, 0.1, 0.08)),
    concrete: mkMat('mat_concrete', concreteTex, new Color3(0.1, 0.1, 0.12)),
    metal: mkMat('mat_metal', metalTex, new Color3(0.35, 0.38, 0.42)),
    brass: mkMat('mat_brass', brassTex, new Color3(0.55, 0.45, 0.22), new Color3(0.08, 0.06, 0.02)),
    water: mkMat('mat_water', waterTex, new Color3(0.4, 0.55, 0.6), new Color3(0.04, 0.12, 0.14), 0.88),
    glass: mkMat('mat_glass', glassTex, new Color3(0.7, 0.8, 0.85), new Color3(0.1, 0.16, 0.2)),
    curtain: mkMat('mat_curtain', curtainTex, new Color3(0.12, 0.05, 0.05)),
    gate: mkMat('mat_gate', gateTex, new Color3(0.3, 0.3, 0.34), new Color3(0.06, 0.04, 0.02)),
    shelter: mkMat('mat_shelter', shelterTex, new Color3(0.1, 0.1, 0.1), new Color3(0.06, 0.05, 0.03)),
  };

  return {
    materials,
    makeSignMaterial(id: string, title: string, subtitle: string, accentHex: string): StandardMaterial {
      const tex = new DynamicTexture(`sign_${id}`, { width: 512, height: 160 }, scene, true);
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.fillStyle = '#181414';
      ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 496, 144);
      ctx.fillStyle = '#f4ead7';
      ctx.font = 'bold 42px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 256, 76);
      ctx.fillStyle = accentHex;
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText(subtitle, 256, 122);
      tex.update(true);

      const mat = new StandardMaterial(`mat_sign_${id}`, scene);
      mat.diffuseTexture = tex;
      mat.emissiveTexture = tex;
      mat.emissiveColor = new Color3(0.85, 0.8, 0.72);
      mat.specularColor = Color3.Black();
      return mat;
    },
    makeClockMaterial(): StandardMaterial {
      const tex = new DynamicTexture('tex_clock', { width: 256, height: 256 }, scene, true);
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.fillStyle = '#191410';
      ctx.fillRect(0, 0, 256, 256);
      ctx.beginPath();
      ctx.arc(128, 128, 114, 0, Math.PI * 2);
      ctx.fillStyle = '#efe3c6';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#b4873e';
      ctx.stroke();

      // Hour ticks
      ctx.strokeStyle = '#251a12';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.lineWidth = i % 3 === 0 ? 6 : 3;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
        ctx.lineTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104);
        ctx.stroke();
      }
      // Hands frozen at 23:59 (midnight minus one minute!)
      ctx.strokeStyle = '#1c120d';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 - 10, 128 - 64);
      ctx.stroke();
      ctx.strokeStyle = '#a32820';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 - 14, 128 - 88);
      ctx.stroke();
      tex.update(true);

      const mat = new StandardMaterial('mat_clock', scene);
      mat.diffuseTexture = tex;
      mat.emissiveTexture = tex;
      mat.emissiveColor = new Color3(0.75, 0.68, 0.52);
      return mat;
    },
  };
}
