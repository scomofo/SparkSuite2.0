import { createFileRoute } from "@tanstack/react-router";
import { StemLab } from "@/components/labs/stem-lab";
import { bandTempo } from "@/lib/spark/stem-band";

type StemSearch = { band?: "guitar"; bpm?: number };

export const Route = createFileRoute("/stems")({
  validateSearch: (raw: Record<string, unknown>): StemSearch =>
    raw.band === "guitar" ? { band: "guitar", bpm: bandTempo(raw.bpm) } : {},
  component: StemLabPage,
});

function StemLabPage() {
  const { band, bpm } = Route.useSearch();
  return <StemLab key={band ? bpm : "import"} initialBandBpm={band ? bpm : undefined} />;
}
