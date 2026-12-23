import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseGIF } from 'gifuct-js';
import { CHARACTERS, normalizeCharacterId } from '../../shared/characters.js';
import { removeGreenScreen } from '../src/scene/gifCharacters.js';

test('bundled meme assets contain real animation within the decoder budget', async () => {
  const gifs = CHARACTERS.filter(character => character.kind === 'gif');
  assert.equal(gifs.length, 4);
  for (const character of gifs) {
    const bytes = await readFile(new URL(`../public/${character.file}`, import.meta.url));
    assert.ok(bytes.length < 5 * 1024 * 1024);
    assert.match(bytes.subarray(0, 6).toString(), /^GIF8/);
    const gif = parseGIF(bytes);
    const frames = gif.frames.filter(frame => frame.image);
    assert.ok(frames.length > 1 && frames.length <= 240, character.id);
    assert.ok(gif.lsd.width <= 1024 && gif.lsd.height <= 1024);
    const scale = Math.min(1, 240 / Math.max(gif.lsd.width, gif.lsd.height));
    assert.ok(Math.round(gif.lsd.width * scale) * Math.round(gif.lsd.height * scale) * frames.length <= 8_000_000);
  }
});

test('green-screen rendering removes green and preserves skin and dark clothing', () => {
  const pixels = new Uint8ClampedArray([1, 244, 4, 255, 180, 140, 110, 255, 20, 22, 25, 255]);
  removeGreenScreen(pixels);
  assert.equal(pixels[3], 0);
  assert.equal(pixels[7], 255);
  assert.equal(pixels[11], 255);
});

test('unavailable 3D models remain unavailable rather than aliasing a GIF', () => {
  for (const character of CHARACTERS.filter(character => character.kind === 'model')) {
    assert.equal(character.available, false);
    assert.equal(normalizeCharacterId(character.id), 'classic');
  }
});
