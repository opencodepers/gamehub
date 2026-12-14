// The click step shared by the capture and the click-rule measurement: click
// the middle of the game canvas, never a link, a button or the page around it.

/**
 * Click the middle of the game canvas, and nothing else. Returns false when no
 * canvas or game frame is there to click.
 */
export async function clickCanvas(page) {
  try {
    // The game sits in an iframe. Reading inside that frame crashes the
    // renderer on this machine, so only the top page is read: the iframe's own
    // rectangle gives the point to click, and the click lands in the game.
    const point = await page.evaluate(() => {
      const pick = (el) => {
        const r = el.getBoundingClientRect();
        return r.width >= 160 && r.height >= 120 ? r : null;
      };
      const iframe = [...document.querySelectorAll('iframe')]
        .map(pick)
        .filter(Boolean)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (iframe) {
        return { x: iframe.left + iframe.width / 2, y: iframe.top + iframe.height / 2 };
      }
      const canvas = [...document.querySelectorAll('canvas')]
        .map(pick)
        .filter(Boolean)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (canvas) {
        return { x: canvas.left + canvas.width / 2, y: canvas.top + canvas.height / 2 };
      }
      return null;
    });
    if (!point) return false;
    await page.mouse.click(point.x, point.y);
    return true;
  } catch {
    return false;
  }
}

// When the six frames are taken, in milliseconds after the game starts. The
// second and third follow a click in the middle of the canvas, which is how a
// game proves it is listening. A title screen does not answer.
export const SCHEDULE = [
  { at: 0 },
  { at: 1800, click: true },
  { at: 3600, click: true },
  // A click can pause a running game, so one more click puts it back to play
  // before the later frames are taken.
  { at: 5400, click: true, resume: true },
  { at: 9000 },
  { at: 13000, ui: true },
];
