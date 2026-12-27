// Building programs, src/engine/gl.js: all of them are ordered before anybody
// asks how one turned out, because the first question is what makes a browser
// wait. Looked at with a card that only writes down what it is told.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgram, settleAll } from '../../src/engine/gl.js';

function card({ bad = [], unlinked = [] } = {}) {
  const log = [];
  let ids = 0;
  const gl = {
    log,
    VERTEX_SHADER: 'vs', FRAGMENT_SHADER: 'fs', COMPILE_STATUS: 'compiled', LINK_STATUS: 'linked',
    ACTIVE_UNIFORMS: 'uniforms', ACTIVE_UNIFORM_BLOCKS: 'blocks',
    createShader: (type) => ({ id: ++ids, type }),
    shaderSource: (sh, src) => { sh.src = src; },
    compileShader: (sh) => log.push(`compile ${sh.src}`),
    createProgram: () => ({ id: ++ids, shaders: [] }),
    attachShader: (p, sh) => p.shaders.push(sh),
    bindAttribLocation: () => {},
    linkProgram: (p) => log.push(`link ${p.shaders.map((s) => s.src).join('+')}`),
    getShaderParameter: (sh) => { log.push(`ask ${sh.src}`); return !bad.includes(sh.src); },
    getProgramParameter: (p, what) => {
      if (what === 'uniforms') return 2;
      if (what === 'blocks') return 0;
      log.push(`ask program ${p.shaders.map((s) => s.src).join('+')}`);
      return !p.shaders.some((s) => bad.includes(s.src) || unlinked.includes(s.src));
    },
    getShaderInfoLog: () => 'ERROR: 0:2: no such thing',
    getProgramInfoLog: () => 'they do not fit together',
    getActiveUniform: (p, i) => ({ name: ['uOne', 'uMany[0]'][i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    deleteShader: () => log.push('delete shader'),
    deleteProgram: () => log.push('delete program'),
    useProgram: (p) => log.push(`use ${p.id}`),
    uniform1i: (loc, v) => log.push(`set ${loc.name} ${v}`),
  };
  return gl;
}

test('everything is ordered before anything is asked', () => {
  const gl = card();
  const a = createProgram(gl, 'v1', 'f1', 'one'), b = createProgram(gl, 'v2', 'f2', 'two');
  a.first((p) => p.int('uOne', 4));
  assert.ok(!gl.log.some((l) => l.startsWith('ask') || l.startsWith('set')), 'nobody has asked yet');
  settleAll(gl);
  const asked = gl.log.findIndex((l) => l.startsWith('ask'));
  assert.ok(asked > gl.log.lastIndexOf('link v2+f2'));
  assert.ok(gl.log.includes('set uOne 4'), 'and what had to be said first was said');
  assert.ok(b.loc('uOne') && b.loc('uMany') && !b.loc('uNone'));
  // A second time there is nothing left to ask.
  const before = gl.log.length;
  settleAll(gl);
  assert.equal(gl.log.length, before);
});

test('a program somebody uses before that settles by itself, and is told what it needs first', () => {
  const gl = card();
  const p = createProgram(gl, 'v', 'f', 'one');
  p.first((x) => x.int('uOne', 5));
  p.use();
  const told = gl.log.indexOf('set uOne 5');
  assert.ok(told > 0 && gl.log.lastIndexOf(`use ${p.handle.id}`) > told, 'told, and then in use');
  // After that it is told at once.
  p.first((x) => x.int('uMany', 6));
  assert.equal(gl.log[gl.log.length - 1], 'set uMany[0] 6');
});

test('one that does not compile says which line of which shader', () => {
  const gl = card({ bad: ['first\nsecond\nthird'] });
  createProgram(gl, 'v', 'f', 'good');
  createProgram(gl, 'v', 'first\nsecond\nthird', 'broken');
  assert.throws(() => settleAll(gl), (e) => {
    assert.match(e.message, /fragment shader "broken\.frag" failed to compile/);
    assert.match(e.message, />> +2 \| second/);
    return true;
  });
  assert.ok(gl.log.includes('delete program'));
  const odd = card({ unlinked: ['w'] });
  createProgram(odd, 'v', 'w', 'odd');
  assert.throws(() => settleAll(odd), /program "odd" failed to link\nthey do not fit together/);
});
