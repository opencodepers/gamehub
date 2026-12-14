// A fixed-length description of one picture, cheap enough to run on every
// frame of every game and identical for old and new pictures.
//
// The vector is 324 numbers:
//   256  a 16 by 16 grey thumbnail, each cell 0..1
//    64  a colour histogram, 4 levels per channel
//     2  edge density in the middle and at the edges
//     2  large glyph-like blobs: how many, and how much of the picture they cover
//
// Nothing here needs a GPU, a model file or a network call.
import sharp from 'sharp';

export const FEATURE_SIZE = 324;

const W = 16;
const H = 16;

/** Sobel-ish gradient magnitude on a grey buffer. */
function gradient(grey, width, height) {
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const gx = grey[i + 1] - grey[i - 1];
      const gy = grey[i + width] - grey[i - width];
      out[i] = Math.abs(gx) + Math.abs(gy);
    }
  }
  return out;
}

/**
 * Big glyph-like blobs: pixels far from the local background, joined into
 * regions. A title screen is a few large regions; a game is many small ones.
 */
function blobs(grey, width, height) {
  const mean = grey.reduce((sum, value) => sum + value, 0) / grey.length;
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i += 1) ink[i] = Math.abs(grey[i] - mean) > 60 ? 1 : 0;

  const seen = new Uint8Array(width * height);
  const sizes = [];
  const stack = [];
  for (let start = 0; start < ink.length; start += 1) {
    if (!ink[start] || seen[start]) continue;
    let size = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      size += 1;
      const x = i % width;
      const y = (i - x) / width;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (ink[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    sizes.push(size);
  }
  const big = sizes.filter((size) => size >= 12);
  const covered = big.reduce((sum, size) => sum + size, 0) / (width * height);
  return { count: Math.min(big.length, 20) / 20, covered };
}

/** The descriptor of one picture file. */
export async function featuresOf(file) {
  const { data } = await sharp(file)
    .resize(W, H, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grey = new Float32Array(W * H);
  const histogram = new Float32Array(64);
  for (let i = 0, p = 0; i < W * H; i += 1, p += 3) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    grey[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const bucket = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    histogram[bucket] += 1;
  }
  for (let i = 0; i < 64; i += 1) histogram[i] /= W * H;

  const grad = gradient(grey, W, H);
  let centreSum = 0;
  let centreCount = 0;
  let edgeSum = 0;
  let edgeCount = 0;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const middle = x >= W * 0.25 && x < W * 0.75 && y >= H * 0.25 && y < H * 0.75;
      if (middle) {
        centreSum += grad[i];
        centreCount += 1;
      } else {
        edgeSum += grad[i];
        edgeCount += 1;
      }
    }
  }
  const shape = blobs(grey, W, H);

  const vector = new Float32Array(FEATURE_SIZE);
  vector.set(grey, 0);
  vector.set(histogram, W * H);
  vector[W * H + 64] = Math.min(centreSum / centreCount / 2, 1);
  vector[W * H + 65] = Math.min(edgeSum / edgeCount / 2, 1);
  vector[W * H + 66] = shape.count;
  vector[W * H + 67] = Math.min(shape.covered, 1);
  return Array.from(vector);
}

export const FEATURE_NAMES = [
  'thumbnail 16x16',
  'colour histogram 4x4x4',
  'edge density centre',
  'edge density edges',
  'big blob count',
  'big blob coverage',
];
