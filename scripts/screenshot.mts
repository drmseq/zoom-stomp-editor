// Retakes docs/screenshot.jpg (the README image) from the demo. Run after every UI change:
//   npm run screenshot
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 5176;
const server = spawn('node_modules/.bin/vite', ['--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  const url = `http://localhost:${PORT}/?demo`;
  for (let i = 0; ; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 60) throw new Error('dev server did not start');
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(url);
  // Wait until the demo pedal's 100 memories are read, so the patch list is complete.
  const reading = page.getByText('Reading from pedal');
  await reading.waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
  await reading.waitFor({ state: 'detached', timeout: 60_000 });
  await page.getByTestId('pedal-1').click();
  await page.mouse.move(0, 0); // no hover tooltip
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'docs/screenshot.jpg', type: 'jpeg', quality: 82 });
  await browser.close();
  console.log('docs/screenshot.jpg updated');
} finally {
  server.kill();
}
