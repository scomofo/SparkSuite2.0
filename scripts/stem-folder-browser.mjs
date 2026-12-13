import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const url = new URL("/stems", checkedUrl(process.argv[2] ?? "http://127.0.0.1:8083"));
const folder = await mkdtemp(join(tmpdir(), "sparksuite-drop-"));
const song = join(folder, "Track A");
const browser = await chromium.launch();
try {
  await mkdir(song);
  // PCM mono, 8 kHz, 16 bits, eight silent samples. Each file must be decodable.
  const wav = Buffer.alloc(60);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  const names = ["vocals.wav", "drums.wav"];
  // Chromium delivers at most 100 entries in a directory read.
  for (let i = 0; i < 101; i++) names.push(`unnamed-${i}.wav`);
  await Promise.all(names.map((name) => writeFile(join(song, name), wav)));

  const page = await browser.newPage();
  const zone = page.getByRole("region", { name: "Add stems" });
  const cdp = await page.context().newCDPSession(page);
  async function drop(paths) {
    await zone.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await zone.boundingBox();
    for (const type of ["dragEnter", "dragOver", "drop"]) {
      await cdp.send("Input.dispatchDragEvent", {
        type, x: x + width / 2, y: y + height / 2,
        data: { items: [], files: paths, dragOperationsMask: 1 },
      });
    }
  }
  for (const method of ["drop", "picker"]) {
    await page.goto(url.href, { waitUntil: "networkidle" });
    if (method === "drop") await drop([folder]);
    else await page.locator("input[webkitdirectory]").setInputFiles(folder);
    await zone.getByText(/Track A · 2 stems/).waitFor();
    await zone.getByText(/101 files could not be placed by name/).waitFor();
    assert.equal(await page.getByRole("region", { name: "Unassigned files" }).getByRole("listitem").count(), 101);
  }
  await page.goto(url.href, { waitUntil: "networkidle" });
  await drop([join(song, "vocals.wav")]);
  await zone.getByText("1 stem loaded.", { exact: true }).waitFor();
  console.log("[stems] Nested folders, batched directory reads, the picker and plain-file drops passed.");
} finally {
  await browser.close();
  await rm(folder, { recursive: true, force: true });
}
