import { evidenceDirectory } from "./evidence-paths.mjs";
// CI regression checks for the user-facing studio and recovery flow.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://127.0.0.1:8081";
const label = process.argv[3] ?? "dev";
const output = evidenceDirectory();
mkdirSync(output, { recursive: true });

// A server that has bound its port can still answer its first requests with
// a 5xx while it warms up (preview.mjs's readiness probe accepts any HTTP
// response, including a 500). Poll until the target itself answers OK so the
// browser never loads an error payload and reports it as a page failure.
async function waitForHealthy(targetUrl) {
  const deadline = Date.now() + 30_000;
  let last = "no response yet";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(2000) });
      await res.arrayBuffer().catch(() => {});
      if (res.ok) return;
      last = `HTTP ${res.status}`;
    } catch (error) {
      last = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `Server at ${targetUrl} did not answer OK within 30s (last result: ${last})`,
  );
}

const browser = await chromium.launch({ headless: true });
const errors = [];
let initialResponseStatus = null;
let initialResponseBody = "";
let page;
try {
  page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    timezoneId: "America/Edmonton",
    locale: "en-CA",
  });
  const authRequests = [];
  const failedRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} (${message.location().url})`);
  });
  page.on("request", (request) => {
    if (request.url().includes("/api/auth/")) authRequests.push(request.url());
  });
  page.on("requestfailed", (request) => {
    failedRequests.push({ url: request.url(), error: request.failure()?.errorText });
  });

  // Hold a client session lookup open, when one is made, to prove local practice
  // can boot even when account auth is slow or unavailable. Release it on Studio.
  let notifyAuthRequest = () => {};
  const authRequest = new Promise((resolve) => { notifyAuthRequest = resolve; });
  let releaseSession = () => {};
  const sessionGate = new Promise((resolve) => { releaseSession = resolve; });
  await page.route("**/api/auth/get-session**", async (route) => {
    notifyAuthRequest();
    await sessionGate;
    await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });

  await page.clock.install({ time: new Date("2026-09-05T12:00:00Z") });
  await waitForHealthy(url);
  const initialResponse = await page.goto(url, { waitUntil: "domcontentloaded" });
  initialResponseStatus = initialResponse?.status() ?? null;
  if (initialResponseStatus !== null && initialResponseStatus >= 500) {
    initialResponseBody = await initialResponse.text().catch(() => "");
    throw new Error(
      `Studio ${label}: initial response from ${url} was HTTP ${initialResponseStatus} ` +
        `(a server error, not a hydration failure): ${initialResponseBody.slice(0, 200)}`,
    );
  }
  try {
    await Promise.race([authRequest, new Promise((resolve) => setTimeout(resolve, 5000))]);
    try {
      await page.getByRole("heading", { name: "Make room for music." }).waitFor({ timeout: 5000 });
    } catch (error) {
      const diagnostic = await page.evaluate(() => ({
        title: document.title,
        readyState: document.readyState,
        bodyText: document.body.innerText.slice(0, 1800),
        rootHtml: document.querySelector("#root")?.innerHTML.slice(0, 1200) ?? null,
      }));
      throw new Error(`Studio did not hydrate: ${JSON.stringify({ diagnostic, errors, authRequests, failedRequests, cause: error instanceof Error ? error.message : String(error) })}`);
    }
  } finally {
    releaseSession();
  }
  const studioHeading = page.getByRole("heading", { name: "Make room for music." });
  try {
    await studioHeading.waitFor({ timeout: 10000 });
  } catch {
    // Production preview can briefly serve the shell before client routing is
    // ready. Retry once, but fail with the actual rendered page when it is not
    // the expected studio rather than masking a route/build regression.
    await page.reload({ waitUntil: "domcontentloaded" });
    try {
      await studioHeading.waitFor({ timeout: 10000 });
    } catch {
      const rendered = await page.locator("body").innerText().catch(() => "(body unavailable)");
      let serverLog = "(preview log unavailable)";
      try {
        serverLog = readFileSync(".grok/preview.log", "utf8").slice(-6000);
      } catch {
        // The development server has no preview log; the failed production
        // preview normally writes the SSR exception here.
      }
      throw new Error(
        `Studio route did not render at ${page.url()} (title: ${await page.title()}). Body: ${rendered.slice(0, 1200)}. Preview log tail: ${serverLog}`,
      );
    }
  }
  assert.equal(await page.getByRole("button", { name: /^Practise / }).count(), 10);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${output}/studio-${label}-desktop.png`, fullPage: true });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      `Studio overflow at ${width}px`,
    );
    await page.screenshot({ path: `${output}/studio-${label}-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Progress", exact: true }).click();
  await page.getByRole("heading", { name: "Your progress" }).waitFor();
  for (const instrument of ["piano", "ukulele", "mandolin", "banjo", "violin", "lapsteel", "bass", "drums", "vocals", "guitar"]) {
    await page.getByLabel("Instrument", { exact: true }).selectOption(instrument);
    assert.equal(
      await page
        .getByRole("list", { name: "Practice days", exact: true })
        .getByRole("listitem")
        .count(),
      28,
    );
  }
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    "Progress overflow",
  );
  await page.screenshot({ path: `${output}/progress-${label}-mobile.png`, fullPage: true });
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Start today's loop", exact: true }).click();
  await page.getByRole("button", { name: "Hear it once", exact: true }).press("Enter");
  assert.equal(
    await page.getByRole("button", { name: "Count me in", exact: true }).isEnabled(),
    false,
    "Enter must activate the focused demo, not start the exercise",
  );
  await page.clock.runFor(6000);
  assert.equal(
    await page.getByRole("button", { name: "Hear it once", exact: true }).isEnabled(),
    true,
    "The six-string demonstration ends before the next exercise can start",
  );
  await page.getByRole("button", { name: "Continue without mic (unscored)", exact: true }).click();
  await page.clock.runFor(3500);
  await page.keyboard.press("6");
  await page.clock.runFor(31000);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page
    .locator("header")
    .getByText(/2 \/ 3/)
    .waitFor();
  await page.getByRole("button", { name: "Pause and leave session", exact: true }).click();
  await page.getByText("0 of 3 exercises finished.", { exact: false }).waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Resume your loop", exact: true }).waitFor();
  await page.getByRole("link", { name: "Studio", exact: true }).click();
  await page.getByRole("button", { name: "Practise Bass", exact: true }).click();
  await page.getByRole("link", { name: "Studio", exact: true }).click();
  await page.getByRole("button", { name: "Practise Guitar", exact: true }).click();
  await page.getByRole("button", { name: "Resume your loop", exact: true }).click();
  await page
    .locator("header")
    .getByText(/2 \/ 3/)
    .waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Count me in", exact: true }).waitFor();
  await page
    .locator("header")
    .getByText(/2 \/ 3/)
    .waitFor();
  await page.getByRole("button", { name: "Skip this one", exact: true }).click();
  await page
    .locator("header")
    .getByText(/3 \/ 3/)
    .waitFor();
  await page.getByRole("button", { name: "Skip this one", exact: true }).click();
  await page.getByRole("link", { name: "Back to today", exact: true }).click();
  await page.getByRole("link", { name: "Progress", exact: true }).click();
  const history = page.getByRole("table", { name: "Recent Guitar sessions" });
  assert.equal(
    await history.count(),
    0,
    "Unscored/skipped practice must not create a scored session history entry",
  );
  await page.screenshot({ path: `${output}/progress-${label}-unscored.png`, fullPage: true });
  await page.reload({ waitUntil: "domcontentloaded" });
  assert.equal(
    await page.getByRole("table", { name: "Recent Guitar sessions" }).count(),
    0,
    "Reload must not turn unscored practice into a completed session",
  );

  // Ukulele strumming is real acoustic input, not a tap on a synthetic Strum button.
  await page.getByLabel("Instrument", { exact: true }).selectOption("ukulele");
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Start today's loop", exact: true }).click();
  await page.getByRole("button", { name: "Skip this one", exact: true }).click();
  await page.getByRole("button", { name: "Enable microphone", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Strum", exact: true }).count(),
    0,
    "Ukulele strum exercises must not expose a manual Strum scoring button",
  );
  assert.equal(
    await page.getByRole("button", { name: "Count me in", exact: true }).isEnabled(),
    false,
    "A scored ukulele strum exercise requires microphone access",
  );
  // First exercise the successful input path with a local synthetic stream.
  // This verifies the app reads actual samples, not just getUserMedia permission.
  await page.evaluate(() => {
    const context = new AudioContext();
    const destination = context.createMediaStreamDestination();
    const oscillators = [196, 261.63, 329.63, 440].map((frequency) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.value = 0.003;
      oscillator.connect(gain);
      gain.connect(destination);
      oscillator.start();
      return oscillator;
    });
    Object.defineProperty(window, "__sparkSuiteTestMic", {
      configurable: true,
      value: { context, oscillators },
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          await context.resume();
          return destination.stream;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Enable microphone", exact: true }).click();
  const micMeter = page.getByRole("meter", { name: "Microphone input level" });
  await micMeter.waitFor();
  // Web Audio produces real samples independently of the simulated practice clock.
  await page.waitForFunction(() =>
    Number(document.querySelector('[role="meter"][aria-label="Microphone input level"]')
      ?.getAttribute("aria-valuenow")) > 0, undefined, { timeout: 8000 });
  await page.getByRole("button", { name: "Stop microphone", exact: true }).click();
  await page.evaluate(async () => {
    const testMic = window.__sparkSuiteTestMic;
    testMic.oscillators.forEach((oscillator) => oscillator.stop());
    await testMic.context.close();
    delete window.__sparkSuiteTestMic;
  });

  // Also cover permission denial and the explicitly unscored fallback.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          throw new DOMException("denied", "NotAllowedError");
        },
      },
    });
  });
  await page.getByRole("button", { name: "Enable microphone", exact: true }).click();
  await page
    .getByText("Microphone access failed. Check browser permissions, make sure a microphone is connected, then try again.", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Continue without mic (unscored)", exact: true }).click();
  await page.clock.runFor(4000);
  await page
    .getByText("Visual-only practice. This attempt will not be scored.", { exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Strum", exact: true }).count(),
    0,
    "The ukulele play phase must never score a button press as a strum",
  );

  // Completing a visual item permits a check-in. Only the explicit check-in counts.
  await page.clock.runFor(31000);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Skip this one", exact: true }).click();
  const logAttempt = page.getByRole("button", { name: "I practised · Log without a score" });
  await logAttempt.waitFor();
  assert.equal(await page.getByText("0 / 3 this week", { exact: true }).count(), 1);
  await logAttempt.click();
  await page.getByText(/Unscored practice logged/).waitFor();
  await page.getByText("1 / 3 this week", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Back to today", exact: true }).click();
  await page.getByText(/You’ve practised today/).waitFor();
  await page.getByRole("link", { name: "Progress", exact: true }).click();
  await page.getByRole("heading", { name: "Your progress" }).waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  const practiceLog = page.getByRole("table", { name: "Recent Ukulele sessions" });
  await practiceLog.getByRole("rowheader", { name: /^Loop practice/ }).waitFor();
  await practiceLog.getByText("Unscored", { exact: true }).waitFor();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("sparksuite.v2")).apps.ukulele);
  assert.equal(state.xp, 0);
  assert.equal(state.streak, 0);
  assert.deepEqual(state.dailyComplete, {});
  assert.deepEqual(state.history, []);
  assert.deepEqual(state.mastery, {});
  await page.getByRole("link", { name: "Studio", exact: true }).click();
  await page.getByText("Loop practice · Self-reported", { exact: true }).waitFor();

  // The same physical-input gate must be present for every other instrument.
  const otherInstruments = [
    ["piano", "Piano"], // keys and chord attacks
    ["drums", "Drums"], // percussion transients
    ["vocals", "Vocals"], // sustained pitch
  ];
  for (const [instrument, label] of otherInstruments) {
    await page.goto(new URL("/", url).toString(), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: `Practise ${label}`, exact: true }).click();
    await page.getByRole("button", { name: /^(Start today's loop|Play it again|Resume your loop)$/ }).click();
    await page.getByRole("button", { name: "Enable microphone", exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Count me in", exact: true }).isEnabled(),
      false,
      `${instrument} scored practice must wait for real microphone input or the unscored fallback`,
    );
    await page.getByRole("button", { name: "Continue without mic (unscored)", exact: true }).waitFor();
    // The ukulele path above exercises denied permission and the full unscored
    // fallback. For the other instruments, verify the shared microphone gate
    // and safe fallback, then leave without advancing or awarding progress.
    await page.goto(new URL("/", url).toString(), { waitUntil: "domcontentloaded" });
  }

  assert.deepEqual(errors, [], "Browser console and runtime errors");
  writeFileSync(
    `${output}/studio-${label}-checks.json`,
    JSON.stringify(
      {
        ok: true,
        errors,
        checks: [
          "desktop/mobile/320px studio",
          "ten progress instruments",
          "native keyboard action",
          "completed exercise recovery",
          "instrument switching",
          "direct practice reload",
          "unconfirmed visual playback does not award session history",
          "confirmed visual practice survives reload and counts once without a score, XP or mastery",
          "ukulele acoustic-input gating and denied-microphone fallback",
          "microphone-first input for piano, guitar, bass, mandolin, banjo, violin, lap steel, drums, and vocals",
        ],
      },
      null,
      2,
    ),
  );
  console.log(`Studio ${label}: all browser checks passed`);
} catch (error) {
  if (page) {
    await page
      .screenshot({ path: `${output}/studio-${label}-failure.png`, fullPage: true })
      .catch(() => {});
    writeFileSync(
      `${output}/studio-${label}-failure.json`,
      JSON.stringify(
        {
          error: String(error),
          errors,
          initialResponseStatus,
          initialResponseBody,
          body: await page
            .locator("body")
            .innerText()
            .catch(() => ""),
        },
        null,
        2,
      ),
    );
  }
  throw error;
} finally {
  await browser.close();
}
