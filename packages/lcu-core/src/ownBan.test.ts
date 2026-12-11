import { describe, expect, it } from "vitest";
import { initialDraft, newOwnBan, reduce, type ChampSelectSession } from "./index";

const session = (banned: number, completed: boolean, other = 0): ChampSelectSession => ({
  localPlayerCellId: 2,
  myTeam: [{ cellId: 2, championId: 0, championPickIntent: 0, assignedPosition: "middle" }, { cellId: 1, championId: 0, championPickIntent: 0, assignedPosition: "top" }],
  theirTeam: [{ cellId: 6, championId: 0, championPickIntent: 0, assignedPosition: "bottom" }],
  bans: { myTeamBans: [], theirTeamBans: [] },
  actions: [[{ id: 1, actorCellId: 1, championId: other, completed: other > 0, isAllyAction: true, type: "ban" }, { id: 2, actorCellId: 2, championId: banned, completed, isAllyAction: true, type: "ban" }]],
  timer: { phase: "BAN_PICK", adjustedTimeLeftInPhase: 20000 },
});
const step = (s: ChampSelectSession, from = initialDraft) => reduce(from, { type: "session", session: s });

describe("myBan / newOwnBan", () => {
  it("is 0 while your ban is only hovered, then your champion once completed", () => {
    expect(step(session(55, false)).myBan).toBe(0);
    expect(step(session(55, true)).myBan).toBe(55);
  });
  it("never takes somebody else's ban", () => {
    expect(step(session(0, false, 99)).myBan).toBe(0);
  });
  it("reports your ban once, with your role", () => {
    const hovering = step(session(55, false)), done = step(session(55, true), hovering);
    expect(newOwnBan(hovering, done)).toEqual({ champion: 55, role: "MID" });
    expect(newOwnBan(done, step(session(55, true), done))).toBeNull();
  });
});
