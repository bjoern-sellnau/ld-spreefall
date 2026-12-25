// The quality tiers: which one a card starts in, when it is given up, and
// that the two renderers agree on what the tiers are.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIERS, startTier, afterFrames, medianMs } from '../../src/render/tiers.js';
import { QUALITY } from '../../src/render/renderer.js';
import { halton } from '../../src/render/next/pipeline.js';
import { toGBuffer, toNext } from '../../src/shaders/gbuffer.js';
import { WORLD_FS } from '../../src/shaders/world.js';
import { TREE_FS } from '../../src/shaders/trees.js';
import { BEDROCK_FS } from '../../src/shaders/bedrock.js';

test('every tier has its settings, and only the upper two are the second renderer', () => {
  assert.deepEqual(Object.keys(QUALITY).sort(), [...TIERS].sort());
  assert.deepEqual(TIERS.filter((t) => QUALITY[t].next), ['high', 'ultra']);
  for (const t of TIERS) {
    assert.ok(QUALITY[t].shadow0 >= 1024 && QUALITY[t].scale > 0.5 && QUALITY[t].scale <= 1, t);
  }
});

test('a card starts in the tier it has room for', () => {
  const at = (card, more = {}) => startTier({ card, ...more });
  assert.equal(at('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x2504) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'ultra');
  assert.equal(at('ANGLE (NVIDIA, NVIDIA GeForce GTX 1080 Direct3D11)'), 'ultra');
  assert.equal(at('ANGLE (AMD, AMD Radeon RX 6800 XT Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'ultra');
  assert.equal(at('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)'), 'ultra');
  // Room for the second renderer, but not for all of it.
  assert.equal(at('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
  assert.equal(at('ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Direct3D11)'), 'high');
  assert.equal(at('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)'), 'high');
  assert.equal(at('Apple GPU'), 'high');
  assert.equal(at(''), 'high');
  // No card at all: the processor draws.
  assert.equal(at('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)'), 'low');
  assert.equal(at('Mesa/X.org, llvmpipe (LLVM 15.0.7, 256 bits)'), 'low');
  assert.equal(at('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'), 'low');
});

test('a phone starts where phones start, and what the player picked goes before all of it', () => {
  assert.equal(startTier({ card: 'Adreno (TM) 740', touch: true, phone: 'medium' }), 'medium');
  assert.equal(startTier({ card: 'SwiftShader', touch: true, phone: 'medium' }), 'low');
  assert.equal(startTier({ card: 'SwiftShader', chosen: 'ultra' }), 'ultra');
  assert.equal(startTier({ card: 'NVIDIA GeForce RTX 4090', chosen: 'low' }), 'low');
  assert.equal(startTier({ card: '', chosen: 'enormous' }), 'high');
});

test('slow frames give up a tier, very slow ones two, and good ones none', () => {
  assert.equal(afterFrames('ultra', 16.7), 'ultra');
  assert.equal(afterFrames('ultra', 22), 'high');
  assert.equal(afterFrames('ultra', 33.3), 'medium');
  assert.equal(afterFrames('high', 33.3), 'low');
  assert.equal(afterFrames('ultra', 80), 'low');
  assert.equal(afterFrames('low', 400), 'low');
  // From any tier and any cost it comes to rest.
  for (const from of TIERS) {
    for (const ms of [5, 19, 30, 60]) {
      let t = from, n = 0;
      for (;;) { const to = afterFrames(t, ms); if (to === t) break; t = to; assert.ok(++n < 5); }
    }
  }
});

test('the median looks at the last frames only, and not at the hitch at the start', () => {
  const s = Array.from({ length: 200 }, (_, i) => (i < 100 ? 0.2 : 0.016));
  assert.ok(Math.abs(medianMs(s) - 16) < 1e-9);
  assert.equal(medianMs([]), 0);
});

test('where the picture is held is even over the pixel, and never the same twice in a round', () => {
  for (const steps of [8, 16]) {
    const seen = new Set();
    let sx = 0, sy = 0;
    for (let i = 1; i <= steps; i++) {
      const x = halton(i, 2) - 0.5, y = halton(i, 3) - 0.5;
      assert.ok(x >= -0.5 && x < 0.5 && y >= -0.5 && y < 0.5);
      seen.add(`${x},${y}`);
      sx += x; sy += y;
    }
    assert.equal(seen.size, steps);
    assert.ok(Math.abs(sx / steps) < 0.08 && Math.abs(sy / steps) < 0.08, `${sx / steps} ${sy / steps}`);
  }
});

test('the second build of a shader is the same shader with one more word at the top', () => {
  for (const src of [WORLD_FS, TREE_FS, BEDROCK_FS]) {
    const built = toGBuffer(src);
    // The version has to stay the first line, or no driver takes it.
    assert.ok(built.startsWith('#version 300 es\n'));
    assert.ok(built.split('\n')[1].startsWith('#define GBUFFER'));
    assert.equal(built.replace(/#define GBUFFER 1\n/, ''), src);
    assert.ok(src.includes('writeSurface('), 'nothing is written down');
  }
  assert.ok(toNext(WORLD_FS).startsWith('#version 300 es\n#define NEXT'));
});
