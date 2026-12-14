// Verifies that a live MediaStream reaches SparkSuite's microphone analyser.
// The synthetic source avoids relying on the CI runner's physical microphone.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://127.0.0.1:8083";
async function waitForHealthy(targetUrl) {
  const deadline = Date.now() + 30_000;
  let last = "no response yet";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(targetUrl, { signal: AbortSignal.timeout(2000) });
      await response.arrayBuffer().catch(() => {});
      if (response.ok) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`App at ${targetUrl} did not become healthy: ${last}`);
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const mediaDevices = navigator.mediaDevices;
    Object.defineProperty(mediaDevices, "getUserMedia", {
      configurable: true,
      value: async (constraints) => {
        if (!constraints?.audio) {
          throw new Error("Mic acceptance only supports audio capture");
        }
        const context = new AudioContext({ sampleRate: 48000 });
        await context.resume();
        const destination = context.createMediaStreamDestination();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sawtooth";
        oscillator.frequency.value = 329.63;
        gain.gain.value = 0.12;
        oscillator.connect(gain);
        gain.connect(destination);
        oscillator.start();
        window.__sparkMicTest = {
          context,
          oscillator,
          gain,
          track: destination.stream.getAudioTracks()[0],
          setLevel(value) { gain.gain.setTargetAtTime(value, context.currentTime, 0.01); },
        };
        if (window.__holdMicPermission) {
          await new Promise((resolve) => { window.__grantMicPermission = resolve; });
        }
        return destination.stream;
      },
    });
  });
  await page.route("**/api/auth/get-session**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
  console.log("[mic-input] waiting for healthy app");
  await waitForHealthy(url);
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  assert.ok(response && response.ok(), `app entry returned ${response?.status() ?? "no response"}`);
  console.log("[mic-input] opening today's loop");
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Start today's loop", exact: true }).click();
  console.log("[mic-input] enabling synthetic microphone");
  await page.getByRole("button", { name: "Enable microphone", exact: true }).click();

  const meter = page.getByRole("meter", { name: "Microphone input level" });
  await meter.waitFor();
  const deadline = Date.now() + 8000;
  let level = 0;
  while (Date.now() < deadline) {
    level = Number(await meter.getAttribute("aria-valuenow"));
    if (level > 5) break;
    await page.waitForTimeout(100);
  }
  assert.ok(level > 5, `Synthetic microphone signal did not reach the analyser; meter was ${level}`);
  console.log(`[mic-input] signal reached analyser (meter ${level}%)`);
  await page.getByText(
    "Audio is reaching the app. Play in time with the cue; this meter confirms signal, not note accuracy.",
    { exact: true },
  ).waitFor();

  await page.evaluate(() => window.__sparkMicTest?.setLevel(0));
  await page.waitForTimeout(600);
  const quietLevel = Number(await meter.getAttribute("aria-valuenow"));
  assert.ok(quietLevel < level, `Meter did not respond when the input was muted (${level} -> ${quietLevel})`);
  console.log(`[mic-input] meter responded to mute (${level}% -> ${quietLevel}%)`);

  await page.getByRole("button", { name: "Stop microphone", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[role="meter"][aria-label="Microphone input level"]') === null);
  await page.evaluate(async () => {
    const test = window.__sparkMicTest;
    test?.oscillator.stop();
    await test?.context.close();
  });

  const enableMic = page.getByRole("button", { name: "Enable microphone", exact: true });
  const countIn = page.getByRole("button", { name: "Count me in", exact: true });
  const unscored = page.getByRole("button", { name: "Continue without mic (unscored)", exact: true });
  const lostMic = page.getByText(/Microphone disconnected\./);
  const exercise = await page.getByRole("heading", { level: 1 }).textContent();
  async function unplug() {
    await page.evaluate(async () => {
      const { track, oscillator, context } = window.__sparkMicTest;
      track.stop();
      // Programmatic stop does not emit the hardware-disconnect event.
      track.dispatchEvent(new Event("ended"));
      oscillator.stop();
      await context.close();
    });
    await lostMic.waitFor();
    assert.ok(await countIn.isDisabled());
    assert.ok(await unscored.isEnabled());
    assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), exercise);
  }
  await enableMic.click();
  await meter.waitFor();
  await unplug();
  await enableMic.click();
  await countIn.click();
  await page.getByText(/Microphone on · acoustic input starts with the first cue/).waitFor();
  await unplug();
  await enableMic.click();
  await countIn.click();
  await page.getByText(/Listening for notes from your guitar/).waitFor();
  await page.getByText(/\d+ hit · [1-9]\d* miss/).waitFor();
  await unplug();
  await page.getByText("0 hit · 0 miss", { exact: true }).waitFor();

  await page.evaluate(() => { window.__holdMicPermission = true; });
  await enableMic.click();
  await page.waitForFunction(() => typeof window.__grantMicPermission === "function");
  await unscored.click();
  await page.evaluate(() => window.__grantMicPermission());
  await page.waitForFunction(() => window.__sparkMicTest.track.readyState === "ended");
  await page.getByText("Visual-only practice. This attempt will not be scored.", { exact: true }).waitFor();
  await page.getByText("0 hit · 0 miss", { exact: true }).waitFor();
  await page.evaluate(async () => {
    window.__sparkMicTest.oscillator.stop();
    await window.__sparkMicTest.context.close();
  });

  const leave = page.getByRole("button", { name: "Pause and leave session" });
  const resume = page.getByRole("button", { name: "Resume your loop" });
  await leave.click();
  await resume.click();
  await page.evaluate(() => { window.__grantMicPermission = null; });
  await enableMic.click();
  await page.waitForFunction(() => typeof window.__grantMicPermission === "function");
  await leave.click();
  await resume.waitFor();
  await page.evaluate(() => window.__grantMicPermission());
  await page.waitForFunction(() => window.__sparkMicTest.track.readyState === "ended");
  await page.evaluate(async () => {
    window.__sparkMicTest.oscillator.stop();
    await window.__sparkMicTest.context.close();
  });
  console.log("[mic-input] disconnected input, retry, unscored fallback and late permission cleanup passed");

  await page.goto(new URL("/tuner?instrument=guitar", url).href, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Listen with mic" }).click();
  await page.getByText("In tune", { exact: true }).waitFor();
  await page.getByText(/cents · 329\.\d Hz/).waitFor();
  await page.evaluate(() => window.__sparkMicTest.setLevel(0));
  const waiting = page.getByText("Play one open string", { exact: true });
  await waiting.waitFor();
  await page.getByRole("button", { name: "Play reference and tune to A2" }).click();
  assert.ok(await waiting.isVisible(), "A reference tap must not create a measured pitch");
  await page.evaluate(() => window.__sparkMicTest.setLevel(0.12));
  await page.getByText("Check the string and octave", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Auto-detect" }).click();
  await page.getByText("In tune", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Stop mic", exact: true }).click();
  await page.getByText("Mic off", { exact: true }).waitFor();
  await page.evaluate(async () => {
    window.__sparkMicTest.oscillator.stop();
    await window.__sparkMicTest.context.close();
  });
  assert.deepEqual(pageErrors, [], `unexpected browser errors: ${pageErrors.join("; ")}`);
  console.log(JSON.stringify({ ok: true, level, quietLevel, message: "live mic signal reached and left the analyser" }));
} finally {
  await browser.close();
}
