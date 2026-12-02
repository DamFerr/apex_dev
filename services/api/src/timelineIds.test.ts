import { describe, expect, it } from "vitest";
import { extractTimeline } from "./timeline";
import type { RiotTimeline } from "./riot";

const buy = (participantId: number, itemId: number) => ({ type: "ITEM_PURCHASED", timestamp: 1000, participantId, itemId });
describe("extractTimeline player mapping", () => {
  // metadata.participants is in a different order than participantId (as in real games): the explicit info.participants pairing must win.
  const tl: RiotTimeline = {
    metadata: { participants: ["top", "jungle", "mid"] },
    info: { participants: [{ participantId: 1, puuid: "jungle" }, { participantId: 2, puuid: "mid" }, { participantId: 3, puuid: "top" }], frames: [{ events: [buy(1, 1101), buy(2, 1056), buy(3, 1055)] }] },
  };
  it("uses info.participants, not the position in metadata.participants", () => {
    const out = extractTimeline(tl);
    expect(out.get("jungle")?.start).toEqual([1101]);
    expect(out.get("mid")?.start).toEqual([1056]);
    expect(out.get("top")?.start).toEqual([1055]);
  });
  it("falls back to the metadata order when the timeline has no info.participants", () => {
    const out = extractTimeline({ metadata: { participants: ["a", "b"] }, info: { frames: [{ events: [buy(2, 1055)] }] } });
    expect(out.get("b")?.start).toEqual([1055]); expect(out.get("a")?.start).toEqual([]);
  });
});
