// Score the frames taken from one game and pick the one that shows the game
// running, not a logo, a menu or a loading screen.
//
// The metrics are cheap on purpose: every frame is shrunk to 192 by 108 and
// read as raw RGB. Six frames cost a few milliseconds each.
//
//   motion      how much changed since the frame before (the game is running)
//   colours     how many distinct colours the frame holds
//   centre      detail in the middle of the frame
//   flatShare   how much of the frame is one flat colour (logos, splash screens)
//   outerFlat   how flat the border is (a large centred shape sits in flat space)
//   topBand     a band of text or bars along the top edge (a HUD)
//   bottomBand  the same along the bottom edge
//
// A good frame runs, is busy in the middle, has many colours, and often has
// text or bars at two edges. A logo is flat, has few colours and puts one big
// shape in the middle. A menu is flat with small text and almost no motion.

const W = 192;
const H = 108;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

const stdev = (values) => {
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
};

/** A band of rows along one edge, and how much of it looks like text. */
function band(grey, from, to) {
  const rows = [];
  for (let y = from; y < to; y += 1) {
    const row = grey.slice(y * W, (y + 1) * W);
    rows.push(stdev(row));
  }
  const textRows = rows.filter((value) => value > 7 && value < 70).length / rows.length;
  return { text: textRows, detail: mean(rows) };
}

export function metrics(raw, prevRaw, firstRaw) {
  const grey = new Float64Array(W * H);
  const colours = new Set();
  const counts = new Map();
  let modal = 0;
  let modalKey = -1;

  for (let i = 0, p = 0; i < W * H; i += 1, p += 3) {
    const r = raw[p];
    const g = raw[p + 1];
    const b = raw[p + 2];
    grey[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    colours.add(key);
    const seen = (counts.get(key) ?? 0) + 1;
    counts.set(key, seen);
    if (seen > modal) {
      modal = seen;
      modalKey = key;
    }
  }

  // The middle of the frame, where a game shows its world.
  const centre = [];
  for (let y = Math.floor(H * 0.15); y < Math.floor(H * 0.85); y += 1) {
    for (let x = Math.floor(W * 0.2); x < Math.floor(W * 0.8); x += 1) {
      centre.push(grey[y * W + x]);
    }
  }

  // The border ring, where a logo sits in empty space.
  const ring = [];
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const edge = y < H * 0.1 || y > H * 0.9 || x < W * 0.1 || x > W * 0.9;
      if (edge) ring.push(grey[y * W + x]);
    }
  }

  let changed = 0;
  if (prevRaw) {
    let sum = 0;
    for (let i = 0, p = 0; i < W * H; i += 1, p += 3) {
      const g = 0.299 * prevRaw[p] + 0.587 * prevRaw[p + 1] + 0.114 * prevRaw[p + 2];
      sum += Math.abs(grey[i] - g);
    }
    changed = sum / (W * H) / 255;
  }

  // Motion in the middle of the picture against motion at its edges, frame to
  // frame. A running game moves in the middle; a menu animates its borders.
  let centreStep = 0;
  let edgeStep = 0;
  if (prevRaw) {
    let centreSum = 0;
    let centreCount = 0;
    let edgeSum = 0;
    let edgeCount = 0;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const i = y * W + x;
        const p = i * 3;
        const g = 0.299 * prevRaw[p] + 0.587 * prevRaw[p + 1] + 0.114 * prevRaw[p + 2];
        const d = Math.abs(grey[i] - g);
        const middle = x > W * 0.2 && x < W * 0.8 && y > H * 0.2 && y < H * 0.8;
        if (middle) {
          centreSum += d;
          centreCount += 1;
        } else {
          edgeSum += d;
          edgeCount += 1;
        }
      }
    }
    centreStep = centreSum / centreCount / 255;
    edgeStep = edgeSum / edgeCount / 255;
  }

  // How much the middle of the picture changed since the first frame. A title
  // card or a menu keeps its middle still while its edges may animate.
  let centreChanged = 0;
  if (firstRaw) {
    let sum = 0;
    let count = 0;
    for (let y = Math.floor(H * 0.2); y < Math.floor(H * 0.8); y += 1) {
      for (let x = Math.floor(W * 0.25); x < Math.floor(W * 0.75); x += 1) {
        const i = y * W + x;
        const p = i * 3;
        const g = 0.299 * firstRaw[p] + 0.587 * firstRaw[p + 1] + 0.114 * firstRaw[p + 2];
        sum += Math.abs(grey[i] - g);
        count += 1;
      }
    }
    centreChanged = sum / count / 255;
  }

  const top = band(grey, 0, Math.round(H * 0.1));
  const bottom = band(grey, Math.round(H * 0.9), H);
  const key = modalKey;

  return {
    motion: changed,
    centreChanged,
    centreStep,
    edgeStep,
    colours: colours.size,
    centre: stdev(centre),
    centreMean: mean(centre),
    flatShare: modal / (W * H),
    // Colours near the modal one do not count: a logo on a gradient is flat too.
    outerFlat: ring.filter((value) => Math.abs(value - grey[0]) < 6).length / ring.length,
    modalKey: key,
    topBand: top.text,
    bottomBand: bottom.text,
    topDetail: top.detail,
    bottomDetail: bottom.detail,
  };
}

/** Why a frame is not a good picture, in words, for the capture file. */
export function reasons(m) {
  const why = [];
  if (m.flatShare > 0.55) why.push(`mostly flat (${Math.round(m.flatShare * 100)}%)`);
  if (m.colours < 12) why.push(`few colours (${m.colours})`);
  if (m.centre < 12) why.push('plain centre');
  if (m.outerFlat > 0.92 && m.centre > 40) why.push('one big shape on a flat border (logo or splash)');
  if (m.colours < 20 && m.flatShare > 0.45 && m.topBand > 0.2 && m.centre < 30) why.push('small text on a plain background (menu or level select)');
  if (m.motion < 0.002) why.push('nothing moved');
  if (m.centreChanged != null && m.centreChanged < 0.004) why.push('middle never changed (title card)');
  if (m.centreStep != null && m.edgeStep != null && m.edgeStep > 0.004 && m.centreStep < m.edgeStep / 3) {
    why.push('only the edges moved (menu or title over a background)');
  }
  if (m.startUi) why.push('a start control is still on screen');
  if (m.clickStart != null && m.clickStart < 0.002) why.push('the middle did not change after a click');
  if (m.clickKeep != null && m.clickStart > 0.01 && m.clickKeep < 0.002) {
    why.push('changed once after a click, then froze (a new screen, not play)');
  }
  return why;
}

/**
 * A picture score. Higher is better. The weights are the whole rule, so they
 * sit here where a reader can change them.
 */
export function score(m) {
  let points = 0;
  points += Math.min(m.motion, 0.12) * 40; // the game is running
  points += Math.min(m.colours, 900) / 300; // distinct colours
  points += Math.min(m.centre, 70) / 28; // detail in the middle
  const hudTop = m.topBand > 0.25 ? 1 : 0;
  const hudBottom = m.bottomBand > 0.25 ? 1 : 0;
  if (hudTop && hudBottom) points += 2.2; // text or bars at both edges: a HUD
  else if (hudTop || hudBottom) points += 0.8;
  if (m.flatShare > 0.55) points -= (m.flatShare - 0.55) * 6;
  if (m.colours < 12) points -= (12 - m.colours) * 0.15;
  if (m.outerFlat > 0.92 && m.centre > 40) points -= 2.5;
  if (m.colours < 20 && m.flatShare > 0.45 && m.topBand > 0.2 && m.centre < 30) points -= 2;
  if (m.motion < 0.002) points -= 1.2;
  if (m.centreChanged != null) {
    points += Math.min(m.centreChanged, 0.08) * 26; // the game changed its own picture
    if (m.centreChanged < 0.004) points -= 3;
  }
  // The middle matters more than the border: a menu with a moving background
  // scores like a game on edge motion alone.
  if (m.centreStep != null && m.edgeStep != null) {
    points += Math.min(m.centreStep, 0.1) * 45;
    points -= Math.min(m.edgeStep, 0.1) * 10;
    if (m.edgeStep > 0.004 && m.centreStep < m.edgeStep / 3) points -= 2.5;
  }
  if (m.startUi) points -= 4;
  // The click test: a game answers a click in the middle and keeps moving.
  if (m.clickStart != null && m.clickKeep != null) {
    points += Math.min(m.clickStart, 0.09) * 40;
    points += Math.min(m.clickKeep, 0.09) * 40;
    if (m.clickStart > 0.01 && m.clickKeep < 0.002) points -= 2.5;
  }
  if (m.centreMean < 8 || m.centreMean > 248) points -= 3;
  return Number(points.toFixed(2));
}

/** The best frame, with its score and the notes that led to it. */
export function pick(frames) {
  let best = null;
  for (const frame of frames) {
    const value = score(frame.metrics);
    const why = reasons(frame.metrics);
    frame.score = value;
    frame.why = why;
    if (!best || value > best.score) best = frame;
  }
  return best;
}

/**
 * How much the middle of the picture changed between two raw frames. Used by
 * the click test: a game reacts in the middle, a title screen does not.
 */
export function centreDifference(a, b) {
  let sum = 0;
  let count = 0;
  for (let y = Math.floor(H * 0.2); y < Math.floor(H * 0.8); y += 1) {
    for (let x = Math.floor(W * 0.2); x < Math.floor(W * 0.8); x += 1) {
      const i = y * W + x;
      const p = i * 3;
      const ga = 0.299 * a[p] + 0.587 * a[p + 1] + 0.114 * a[p + 2];
      const gb = 0.299 * b[p] + 0.587 * b[p + 1] + 0.114 * b[p + 2];
      sum += Math.abs(ga - gb);
      count += 1;
    }
  }
  return sum / count / 255;
}

/**
 * The wider click measure: compare a 64 by 64 grey thumbnail of the whole
 * picture and return the fraction of cells that changed by more than 12 grey
 * levels. A game that reacts anywhere on its canvas changes more cells than a
 * title screen that ignores the click.
 */
export function wholeDifference(a, b) {
  const N = 64;
  const cell = (raw, cx, cy) => {
    const x0 = Math.floor((cx * W) / N);
    const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * W) / N));
    const y0 = Math.floor((cy * H) / N);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * H) / N));
    let sum = 0;
    let n = 0;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const i = (y * W + x) * 3;
        sum += 0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2];
        n += 1;
      }
    }
    return sum / n;
  };
  let changed = 0;
  for (let cy = 0; cy < N; cy += 1) {
    for (let cx = 0; cx < N; cx += 1) {
      if (Math.abs(cell(a, cx, cy) - cell(b, cx, cy)) > 12) changed += 1;
    }
  }
  return changed / (N * N);
}

export const FRAME_SHAPE = { W, H };
