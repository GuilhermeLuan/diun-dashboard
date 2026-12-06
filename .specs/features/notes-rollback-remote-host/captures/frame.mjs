// Places each saved picture, unscaled, on a canvas of its capture's size (the capture draws the page around the card).
// Run from the project root: node .specs/features/notes-rollback-remote-host/captures/frame.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const DIR = ".specs/features/notes-rollback-remote-host/captures";
const SIZES = { "notes-panel": [1200, 854], "security-mark": [1200, 945], "history-rollback": [1200, 609], "rollback-states": [1200, 888], "remote-host": [1200, 560], "rollback-dialog": [1200, 663] };

const png = (b) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
const browser = await chromium.launch();
for (const [name, [W, H]] of Object.entries(SIZES)) {
  const file = `${DIR}/${name}.running.png`;
  const bytes = readFileSync(file);
  const { w, h } = png(bytes);
  if (w === W && h === H) continue;
  // a picture as wide as the capture keeps its own margins; a card is set in the page's 40 px margin
  const x = w === W ? 0 : 40;
  const y = w === W ? 0 : 40;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:#f7f7f8;width:${W}px;height:${H}px;overflow:hidden"><img src="data:image/png;base64,${bytes.toString("base64")}" style="position:absolute;left:${x}px;top:${y}px;display:block"/></body>`);
  writeFileSync(file, await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H } }));
  await page.close();
}
await browser.close();
