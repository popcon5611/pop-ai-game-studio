import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const outDir = path.join(rootDir, 'public', 'builtin-assets');
fs.mkdirSync(outDir, { recursive: true });

function findBrowser() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const exe = candidates.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Edge/Chrome not found for PNG generation');
  return exe;
}

const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--no-sandbox', '--headless=new'],
});

try {
  const page = await browser.newPage();
  const rendered = await page.evaluate(() => {
    function makeCanvas(w, h, drawFn) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawFn(ctx, w, h);
      return c.toDataURL('image/png');
    }

    const files = {};

    // 1. Fantasy Grass Background Tile (128x128)
    files['fantasy_grass_bg.png'] = makeCanvas(128, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#2c5e3b');
      grad.addColorStop(1, '#244f32');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Grass blades & clover patches
      const tufts = [
        [14, 22], [44, 18], [88, 28], [112, 16],
        [24, 62], [68, 56], [102, 74], [38, 104],
        [82, 112], [114, 102], [12, 96], [58, 84],
      ];
      for (const [x, y] of tufts) {
        ctx.fillStyle = '#3b7a4a';
        ctx.beginPath();
        ctx.ellipse(x, y, 10, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#58a363';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - 4, y + 1);
        ctx.lineTo(x - 6, y - 6);
        ctx.moveTo(x, y + 1);
        ctx.lineTo(x, y - 8);
        ctx.moveTo(x + 4, y + 1);
        ctx.lineTo(x + 6, y - 5);
        ctx.stroke();
      }
      // Small wildflowers
      const flowers = [[28, 36, '#fde047'], [96, 48, '#f9a8d4'], [64, 102, '#fef08a']];
      for (const [fx, fy, col] of flowers) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(fx, fy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 2. Fantasy Cobblestone Path Tile (64x64)
    files['fantasy_path_tile.png'] = makeCanvas(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#78624b';
      ctx.fillRect(0, 0, w, h);
      const stones = [
        [4, 4, 26, 18, '#a68d71'], [34, 4, 26, 20, '#967d62'],
        [4, 26, 18, 16, '#8f755c'], [26, 28, 34, 16, '#ad9377'],
        [4, 46, 28, 14, '#9c8369'], [36, 48, 24, 12, '#8b7158'],
      ];
      for (const [x, y, sw, sh, col] of stones) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(x, y, sw, sh, 5);
        ctx.fill();
        ctx.strokeStyle = '#5c4936';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 3, y + 2, sw - 8, 3);
      }
    });

    // 3. Fantasy Hero 4-frame Sprite Sheet (256x64)
    files['fantasy_hero_sheet.png'] = makeCanvas(256, 64, (ctx) => {
      for (let f = 0; f < 4; f++) {
        const ox = f * 64;
        const bob = f % 2 === 1 ? -2 : 0;
        const step = f === 1 ? 3 : f === 3 ? -3 : 0;
        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(ox + 32, 56, 14, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Boots
        ctx.fillStyle = '#451a03';
        ctx.fillRect(ox + 23 + step, 45, 7, 10);
        ctx.fillRect(ox + 34 - step, 45, 7, 10);
        // Tunic & Cape
        ctx.fillStyle = '#1d4ed8';
        ctx.beginPath();
        ctx.roundRect(ox + 20, 26 + bob, 24, 22, 6);
        ctx.fill();
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(ox + 22, 28 + bob, 20, 8);
        // Belt & Gold Buckle
        ctx.fillStyle = '#78350f';
        ctx.fillRect(ox + 20, 40 + bob, 24, 4);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(ox + 29, 40 + bob, 6, 4);
        // Sword at side
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(ox + 44, 24 + bob, 4, 18);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(ox + 42, 34 + bob, 8, 3);
        // Head & Hair
        ctx.fillStyle = '#fed7aa';
        ctx.beginPath();
        ctx.arc(ox + 32, 18 + bob, 11, 0, Math.PI * 2);
        ctx.fill();
        // Adventurer Hood / Hair
        ctx.fillStyle = '#7c2d12';
        ctx.beginPath();
        ctx.arc(ox + 32, 15 + bob, 11.5, Math.PI, Math.PI * 2);
        ctx.fill();
        // Eyes
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(ox + 27, 17 + bob, 2.5, 3.5);
        ctx.fillRect(ox + 34, 17 + bob, 2.5, 3.5);
      }
    });

    // 4. Fantasy Village Elder NPC (64x64)
    files['fantasy_npc_elder.png'] = makeCanvas(64, 64, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(32, 56, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Robe
      ctx.fillStyle = '#7e22ce';
      ctx.beginPath();
      ctx.roundRect(19, 25, 26, 29, 8);
      ctx.fill();
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(28, 26, 8, 28);
      // Staff
      ctx.fillStyle = '#78350f';
      ctx.fillRect(48, 12, 4, 44);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(50, 12, 5, 0, Math.PI * 2);
      ctx.fill();
      // Head & White Beard
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(32, 18, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(24, 21);
      ctx.lineTo(40, 21);
      ctx.lineTo(32, 34);
      ctx.closePath();
      ctx.fill();
      // Wizard/Elder Hat
      ctx.fillStyle = '#581c87';
      ctx.beginPath();
      ctx.moveTo(18, 14);
      ctx.lineTo(46, 14);
      ctx.lineTo(32, 2);
      ctx.closePath();
      ctx.fill();
    });

    // 5. Fantasy House (128x128)
    files['fantasy_house.png'] = makeCanvas(128, 128, (ctx) => {
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(64, 116, 54, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      // Chimney
      ctx.fillStyle = '#64748b';
      ctx.fillRect(88, 16, 16, 30);
      // Timber Walls
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(20, 56, 88, 56);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 56, 88, 56);
      // Door
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.roundRect(52, 76, 24, 36, [8, 8, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(71, 96, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // Warm Glowing Windows
      ctx.fillStyle = '#fde047';
      ctx.fillRect(28, 72, 16, 16);
      ctx.fillRect(84, 72, 16, 16);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 72, 16, 16);
      ctx.strokeRect(84, 72, 16, 16);
      // Pitched Red Roof
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(8, 60);
      ctx.lineTo(64, 14);
      ctx.lineTo(120, 60);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 3;
      ctx.stroke();
    });

    // 6. Fantasy Oak Tree (96x112)
    files['fantasy_tree.png'] = makeCanvas(96, 112, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(48, 102, 26, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Trunk
      ctx.fillStyle = '#713f12';
      ctx.fillRect(39, 64, 18, 38);
      ctx.fillStyle = '#854d0e';
      ctx.fillRect(42, 64, 6, 38);
      // Layered Canopy
      const puffs = [
        [48, 44, 30, '#15803d'],
        [30, 50, 20, '#166534'],
        [66, 50, 20, '#166534'],
        [48, 30, 24, '#22c55e'],
        [42, 24, 14, '#4ade80'],
      ];
      for (const [cx, cy, r, col] of puffs) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 7. Fantasy Mossy Rock (64x56)
    files['fantasy_rock.png'] = makeCanvas(64, 56, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(32, 48, 25, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(10, 44);
      ctx.lineTo(16, 18);
      ctx.lineTo(36, 10);
      ctx.lineTo(54, 24);
      ctx.lineTo(56, 44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(18, 20);
      ctx.lineTo(36, 12);
      ctx.lineTo(44, 24);
      ctx.lineTo(24, 28);
      ctx.closePath();
      ctx.fill();
      // Moss
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(26, 16, 9, 4, -0.2, 0, Math.PI * 2);
      ctx.fill();
    });

    // 8. Fantasy Gold Coin 4-frame Sprite Sheet (128x32)
    files['fantasy_coin_sheet.png'] = makeCanvas(128, 32, (ctx) => {
      const widths = [11, 8, 4, 8];
      for (let f = 0; f < 4; f++) {
        const cx = f * 32 + 16;
        const rx = widths[f];
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.ellipse(cx, 16, rx, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.ellipse(cx, 16, Math.max(2, rx - 3), 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, 10);
        ctx.lineTo(cx, 22);
        ctx.stroke();
      }
    });

    // 9. Fantasy Victory Portal Shrine (80x80)
    files['fantasy_portal.png'] = makeCanvas(80, 80, (ctx) => {
      const glow = ctx.createRadialGradient(40, 40, 6, 40, 40, 36);
      glow.addColorStop(0, '#67e8f9');
      glow.addColorStop(0.55, '#a855f7');
      glow.addColorStop(1, 'rgba(168,85,247,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 80, 80);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(40, 42, 24, Math.PI * 0.85, Math.PI * 2.15);
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(40, 40, 9, 0, Math.PI * 2);
      ctx.fill();
    });

    // 10. Crystal Sky Backdrop (640x360)
    files['crystal_sky_bg.png'] = makeCanvas(640, 360, (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0f172a');
      sky.addColorStop(0.55, '#1e1b4b');
      sky.addColorStop(1, '#312e81');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      // Stars
      ctx.fillStyle = 'rgba(248, 250, 252, 0.75)';
      for (let i = 0; i < 45; i++) {
        const sx = (i * 97 + 23) % w;
        const sy = (i * 53 + 11) % 200;
        ctx.fillRect(sx, sy, (i % 2) + 1.5, (i % 2) + 1.5);
      }
      // Moon
      ctx.fillStyle = '#e0e7ff';
      ctx.beginPath();
      ctx.arc(540, 72, 26, 0, Math.PI * 2);
      ctx.fill();
      // Distant Mountain Silhouettes
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, 250);
      ctx.lineTo(120, 170);
      ctx.lineTo(240, 245);
      ctx.lineTo(390, 150);
      ctx.lineTo(520, 235);
      ctx.lineTo(640, 180);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    });

    // 11. Crystal Runner Hero 4-frame Sprite Sheet (256x64)
    files['crystal_hero_sheet.png'] = makeCanvas(256, 64, (ctx) => {
      for (let f = 0; f < 4; f++) {
        const ox = f * 64;
        const bob = f % 2 === 1 ? -2 : 0;
        const leg = f === 1 ? 4 : f === 3 ? -4 : 0;
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(ox + 32, 57, 13, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        // Legs
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(ox + 24 + leg, 44, 6, 12);
        ctx.fillRect(ox + 34 - leg, 44, 6, 12);
        // Scarf trailing
        ctx.fillStyle = '#06b6d4';
        ctx.beginPath();
        ctx.moveTo(ox + 22, 28 + bob);
        ctx.lineTo(ox + 10, 34 + bob + (f % 2) * 3);
        ctx.lineTo(ox + 22, 36 + bob);
        ctx.closePath();
        ctx.fill();
        // Armor Jacket
        ctx.fillStyle = '#7c3aed';
        ctx.beginPath();
        ctx.roundRect(ox + 21, 26 + bob, 22, 20, 5);
        ctx.fill();
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(ox + 29, 28 + bob, 6, 14);
        // Head & Visor
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(ox + 32, 17 + bob, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(ox + 32, 14 + bob, 10.5, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(ox + 34, 15 + bob, 5, 3);
      }
    });

    // 12. Crystal Ground Tile (64x64)
    files['crystal_ground_tile.png'] = makeCanvas(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, 16, 26, 20);
      ctx.fillRect(34, 24, 26, 22);
      ctx.fillRect(10, 42, 40, 18);
      // Top Crystal Moss Layer
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(0, 0, w, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, w, 5);
    });

    // 13. Crystal Floating Platform (128x36)
    files['crystal_platform.png'] = makeCanvas(128, 36, (ctx, w) => {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(2, 6, w - 4, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.roundRect(2, 4, w - 4, 10, [8, 8, 2, 2]);
      ctx.fill();
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(20, 18, 18, 6);
      ctx.fillRect(56, 18, 18, 6);
      ctx.fillRect(92, 18, 18, 6);
    });

    // 14. Crystal Gem 4-frame Sprite Sheet (144x36)
    files['crystal_gem_sheet.png'] = makeCanvas(144, 36, (ctx) => {
      for (let f = 0; f < 4; f++) {
        const cx = f * 36 + 18;
        const pulse = f % 2 === 1 ? 1.12 : 1;
        ctx.save();
        ctx.translate(cx, 18);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = '#06b6d4';
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(10, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#a5f3fc';
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(4, -2);
        ctx.lineTo(0, 5);
        ctx.lineTo(-4, -2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    });

    // 15. Crystal Spikes Hazard (48x36)
    files['crystal_spike.png'] = makeCanvas(48, 36, (ctx) => {
      for (let i = 0; i < 3; i++) {
        const bx = i * 16;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(bx + 1, 34);
        ctx.lineTo(bx + 8, 4);
        ctx.lineTo(bx + 15, 34);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fca5a5';
        ctx.beginPath();
        ctx.moveTo(bx + 5, 34);
        ctx.lineTo(bx + 8, 8);
        ctx.lineTo(bx + 9, 34);
        ctx.closePath();
        ctx.fill();
      }
    });

    // 16. Crystal Slime Enemy (56x48)
    files['crystal_slime_enemy.png'] = makeCanvas(56, 48, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(28, 44, 20, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Crystal Horn
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(22, 16);
      ctx.lineTo(28, 2);
      ctx.lineTo(34, 16);
      ctx.closePath();
      ctx.fill();
      // Body
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.arc(28, 32, 18, Math.PI, Math.PI * 2);
      ctx.lineTo(46, 42);
      ctx.lineTo(10, 42);
      ctx.closePath();
      ctx.fill();
      // Angry Glowing Eyes
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(19, 27, 5, 5);
      ctx.fillRect(32, 27, 5, 5);
    });

    // 17. Ruby Health Heart (36x36)
    files['crystal_heart.png'] = makeCanvas(36, 36, (ctx) => {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(12, 13, 7, 0, Math.PI * 2);
      ctx.arc(24, 13, 7, 0, Math.PI * 2);
      ctx.moveTo(5.5, 16);
      ctx.lineTo(18, 31);
      ctx.lineTo(30.5, 16);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.beginPath();
      ctx.arc(10, 11, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // 18. Crystal Beacon Goal Flag (64x96)
    files['crystal_flag_goal.png'] = makeCanvas(64, 96, (ctx) => {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(28, 18, 8, 74);
      ctx.fillStyle = '#334155';
      ctx.fillRect(16, 86, 32, 8);
      const glow = ctx.createRadialGradient(32, 20, 4, 32, 20, 26);
      glow.addColorStop(0, '#67e8f9');
      glow.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(6, 0, 52, 44);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(36, 20);
      ctx.lineTo(60, 30);
      ctx.lineTo(36, 42);
      ctx.closePath();
      ctx.fill();
    });

    // 19. Crystal Spawn Pad (64x24)
    files['crystal_spawn_pad.png'] = makeCanvas(64, 24, (ctx) => {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(4, 10, 56, 12, 4);
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(10, 8, 44, 4);
    });

    return files;
  });

  for (const [name, dataUrl] of Object.entries(rendered)) {
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(path.join(outDir, name), Buffer.from(base64, 'base64'));
  }
  console.log(`Generated ${Object.keys(rendered).length} built-in 2D PNG assets in ${outDir}`);
} finally {
  await browser.close();
}
