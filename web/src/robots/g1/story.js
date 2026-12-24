// Storyboard for the nuclear plant mission.
import { m2t } from "../../core/briefing.js";

export function g1Story(ctl) {
  const c = ctl.mission.cfg, t = c.terminal;
  return [
    { kicker: "Halcyon Nuclear Plant · Unit 3", title: "Coolant leak", stamp: "ALARM LEVEL 7", alarm: true,
      text: "The lab’s emergency purge pulled more power than the plant next door could give. Now primary coolant is venting somewhere in the reactor hall, the crew is out and the doors are sealed. The only thing that can go in is a robot: a Unitree G1 with a dosimeter on its chest.",
      cam: { pos: m2t(-1.9, -4.2, 6.6), target: m2t(c.reactor[0], c.reactor[1], 2.6) } },
    { kicker: "The hall", title: "Steam is not radiation",
      text: "Six pipe couplings are steaming. Only some of them are radioactive and every one looks the same. The dose rate on your gauge climbs as you get closer. Concrete shields and the reactor itself block part of the radiation. A jet can also push the robot over.",
      cam: { pos: m2t(3.2, 1.6, 3.4), target: m2t(8.0, 3.7, 1.4) } },
    { kicker: "Mind the dose", title: "Forty grays is all you get",
      text: "Radiation slowly kills the robot's electronics. Every Gy you absorb counts against a 40 Gy budget: a careful search uses a quarter to a half of it, but lingering next to a leak burns through it in under a minute. Triangulate from a few metres away. Flags only need to land within 3.5 metres.",
      cam: { pos: m2t(16.9, -4.6, 2.3), target: m2t(13.6, -5.6, 1.3) } },
    { kicker: "Flag and report", title: "Find three leaks, then report",
      text: "Press F next to a leak to plant a flag (three flags in total, G undoes one). When you are done, walk back to the green pad at the control terminal and press Enter to file your report.",
      cam: { pos: m2t(t[0] + 3.0, t[1] + 3.6, 2.1), target: m2t(t[0], t[1], 0.95) } },
  ];
}
