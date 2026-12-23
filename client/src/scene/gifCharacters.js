import * as THREE from 'three';
import { parseGIF, decompressFrame } from 'gifuct-js';
import { CHARACTERS, getCharacter } from '../../../shared/characters.js';

export const GIF_CHARACTERS = CHARACTERS.filter(character => character.kind === 'gif');

// Only the four bundled GIFs are decoded. The resulting frames/textures are
// shared by every viewer using that meme instead of decoded once per person.
const assets = new Map();
const MAX_EDGE = 240;
const MAX_FRAMES = 240;
const MAX_CACHED_PIXELS = 8_000_000;

export function removeGreenScreen(pixels) {
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index], green = pixels[index + 1], blue = pixels[index + 2];
    const other = Math.max(red, blue);
    const strength = Math.max(0, Math.min(1, (green - other - 25) / 55, (green - 60) / 100));
    pixels[index + 3] = Math.round(pixels[index + 3] * (1 - strength));
    if (green > other + 15) pixels[index + 1] = Math.min(green, Math.round(other * 1.15));
  }
}

function canvas(width, height) {
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  return result;
}

function yieldTask() {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

async function decode(character) {
  const base = import.meta.env?.BASE_URL || '/';
  const response = await fetch(`${base}${character.file}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error('GIF quá lớn');
  const gif = parseGIF(bytes);
  const raw = gif.frames.filter(frame => frame.image);
  const { width, height } = gif.lsd;
  if (!width || !height || width > 1024 || height > 1024 || !raw.length || raw.length > MAX_FRAMES) {
    throw new Error('GIF vượt giới hạn kích thước hoặc số khung hình');
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const outputWidth = Math.max(1, Math.round(width * scale));
  const outputHeight = Math.max(1, Math.round(height * scale));
  if (outputWidth * outputHeight * raw.length > MAX_CACHED_PIXELS) throw new Error('GIF vượt giới hạn bộ nhớ');

  const composition = canvas(width, height), patch = canvas(1, 1);
  const context = composition.getContext('2d', { willReadFrequently: true });
  const patchContext = patch.getContext('2d', { willReadFrequently: true });
  const output = canvas(outputWidth, outputHeight);
  const out = output.getContext('2d', { willReadFrequently: true });
  const frames = [];
  let previous, restore, duration = 0;
  const bounds = { left: outputWidth, top: outputHeight, right: 0, bottom: 0 };
  try {
    for (const rawFrame of raw) {
      if (previous?.disposalType === 2) {
        const { left, top, width, height } = previous.dims;
        context.clearRect(left, top, width, height);
      } else if (previous?.disposalType === 3 && restore) context.putImageData(restore, 0, 0);
      const frame = decompressFrame(rawFrame, gif.gct, true);
      if (frame.disposalType === 3) restore = context.getImageData(0, 0, width, height);
      patch.width = frame.dims.width;
      patch.height = frame.dims.height;
      patchContext.putImageData(new ImageData(frame.patch, patch.width, patch.height), 0, 0);
      context.drawImage(patch, frame.dims.left, frame.dims.top);
      out.clearRect(0, 0, outputWidth, outputHeight);
      out.drawImage(composition, 0, 0, outputWidth, outputHeight);
      const pixels = out.getImageData(0, 0, outputWidth, outputHeight);
      if (character.greenScreen) removeGreenScreen(pixels.data);
      for (let y = 0; y < outputHeight; y++) {
        for (let x = 0; x < outputWidth; x++) {
          if (pixels.data[(y * outputWidth + x) * 4 + 3] > 24) {
            bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x + 1);
            bounds.top = Math.min(bounds.top, y); bounds.bottom = Math.max(bounds.bottom, y + 1);
          }
        }
      }
      duration += Math.max(30, frame.delay || 100);
      // ImageData avoids allocating a GPU bitmap for every animation frame.
      frames.push({ pixels, until: duration });
      previous = { disposalType: frame.disposalType, dims: frame.dims };
      if (frames.length % 4 === 0) await yieldTask();
    }
    if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) throw new Error('GIF không có nhân vật hiển thị');
    const croppedWidth = bounds.right - bounds.left, croppedHeight = bounds.bottom - bounds.top;
    const display = canvas(croppedWidth, croppedHeight);
    const displayContext = display.getContext('2d', { willReadFrequently: true });
    const texture = new THREE.CanvasTexture(display);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    const asset = { id: character.id, frames, duration, texture, display, width: croppedWidth, height: croppedHeight, bounds, frameIndex: -1, worldUsers: 0,
      update(time = Date.now()) {
        const position = ((time % duration) + duration) % duration;
        const index = frames.findIndex(frame => position < frame.until);
        if (index === this.frameIndex) return;
        this.frameIndex = index;
        displayContext.clearRect(0, 0, croppedWidth, croppedHeight);
        displayContext.putImageData(frames[index].pixels, -bounds.left, -bounds.top);
        texture.needsUpdate = true;
      },
    };
    asset.update();
    return asset;
  } catch (error) {
    frames.length = 0;
    throw error;
  } finally {
    composition.width = patch.width = output.width = 1;
  }
}

export function loadGifCharacter(id) {
  const character = getCharacter(id);
  if (character.kind !== 'gif') return Promise.reject(new Error('Nhân vật này không có GIF'));
  if (!assets.has(character.id)) {
    const entry = { asset: null };
    entry.promise = decode(character).then(asset => { entry.asset = asset; return asset; }).catch(error => {
      assets.delete(character.id);
      throw new Error(`Không tải được ${character.name}: ${error.message}`);
    });
    assets.set(character.id, entry);
  }
  return assets.get(character.id).promise;
}

export function updateGifCharacters(time) {
  for (const entry of assets.values()) if (entry.asset?.worldUsers > 0) entry.asset.update(time);
}
