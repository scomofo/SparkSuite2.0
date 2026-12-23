import assert from "node:assert/strict";
import { test } from "node:test";
import { INSTRUMENTS, theoryNeckDef } from "./instruments.ts";
import {
  PICKER_ROOTS,
  QUALITIES,
  chordNames,
  chordPcs,
  diagramBarre,
  diatonicChords,
  flatsForKey,
  listVoicings,
  neckVoicing,
  parseNumeral,
  pcOf,
  scaleMidis,
  scaleNames,
} from "./theory.ts";

test("all 24 scale references start on the named tonic and rise through the displayed notes", () => {
  for (const key of PICKER_ROOTS) {
    for (const mode of ["major", "minor"] as const) {
      const notes = scaleMidis(pcOf(key), mode);
      const steps = mode === "major" ? [2, 2, 1, 2, 2, 2] : [2, 1, 2, 2, 1, 2];
      assert.equal(notes[0] % 12, pcOf(key));
      assert.deepEqual(
        notes.slice(1).map((m, i) => m - notes[i]),
        steps,
      );
      const names = scaleNames(key, mode);
      assert.equal(new Set(names.map((n) => n[0])).size, 7);
      assert.deepEqual(
        names.map(pcOf),
        notes.map((m) => m % 12),
      );
      const chords = diatonicChords(pcOf(key), mode, false, flatsForKey(key, mode));
      assert.deepEqual(
        chords.map((c) => c.root),
        names,
      );
    }
  }
  assert.deepEqual(scaleMidis(7, "major"), [67, 69, 71, 72, 74, 76, 78]);
  assert.deepEqual(scaleNames("C#", "major"), ["C#", "D#", "E#", "F#", "G#", "A#", "B#"]);
  assert.deepEqual(scaleNames("Eb", "minor"), ["Eb", "F", "Gb", "Ab", "Bb", "Cb", "Db"]);
});

test("letters follow the degree even across key signatures and altered tones", () => {
  assert.deepEqual(chordNames("C", "min"), ["C", "Eb", "G"]);
  assert.deepEqual(chordNames("C", "dim7"), ["C", "Eb", "Gb", "Bbb"]);
  assert.deepEqual(chordNames("F#", "maj7"), ["F#", "A#", "C#", "E#"]);
  assert.equal(parseNumeral("bVII", 0, "major").label, "Bb");
  assert.equal(parseNumeral("iii", 1, "major", false).label, "E#m");
  for (const shape of listVoicings(5, "min", false, "E#")) {
    assert.match(shape.name, /^E#m ·/);
    assert.deepEqual(new Set(shape.notes), new Set(["E#", "G#", "B#"]));
  }
});

test("diagrams never barre through an open string or assign a finger to incompatible frets", () => {
  assert.equal(diagramBarre([1, 0, 1, 1], 1), null);
  assert.equal(diagramBarre([1, 1, null, 1], 1), null);
  assert.deepEqual(diagramBarre([1, 3, 3, 2, 1, 1], 1), { fret: 1, from: 0, to: 5 });
  for (const key of PICKER_ROOTS) {
    for (const q of QUALITIES) {
      for (const { frets, fingers, name } of listVoicings(pcOf(key), q.id)) {
        fingers.forEach((digit, i) => {
          if (!digit) return;
          const j = fingers.lastIndexOf(digit);
          assert.equal(frets[i], frets[j], name);
          assert.ok(frets.slice(i, j).every((f) => f === null || f >= frets[i]!), name);
        });
      }
    }
  }
});

test("all four-string references preserve chord quality in every key", () => {
  const instruments = INSTRUMENTS.filter((i) => i.theoryNeck === "four").map(theoryNeckDef);
  assert.equal(instruments.length, 4);
  for (const inst of instruments) {
    for (const key of PICKER_ROOTS) {
      for (const q of QUALITIES) {
        const pcs = chordPcs(pcOf(key), q.id);
        const frets = neckVoicing(inst.openPc, pcs);
        const played = frets.flatMap((f, i) => (f === null ? [] : [(inst.openPc[i] + f) % 12]));
        const required = q.id === "9" ? pcs.filter((_, i) => i !== 2) : pcs;
        assert.deepEqual(new Set(played), new Set(required), `${inst.name} ${key}${q.suffix}`);
        const held = frets.filter((n): n is number => n !== null && n > 0);
        assert.ok(Math.max(...held) - Math.min(...held) < 4);
      }
    }
  }
});
