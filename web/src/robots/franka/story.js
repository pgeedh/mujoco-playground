// Storyboard for the biohazard lab mission.
import { m2t } from "../../core/briefing.js";

export function frankaStory() {
  return [
    { kicker: "BSL-4 biosafety lab · 02:14", title: "Containment breach", stamp: "LEVEL 4", alarm: true,
      text: "The rock from Mars was not a fossil. Something in it, now called NX-7, woke up and got loose in the cold room. The staff are out. The building purge starts in four minutes and burns everything left on the bench, including the only samples that could lead to a vaccine.",
      cam: { pos: m2t(-1.9, -1.9, 1.5), target: m2t(0, 0.1, 0.55) } },
    { kicker: "Two arms, two zones", title: "Neither can do it alone",
      text: "Two Franka arms are all that is left. The LEFT arm can only reach the sample rack on the left. The RIGHT arm can only reach the biohazard case on the right. A tube that leaves the bench, or bursts on a hard hit, is a spill.",
      cam: { pos: m2t(0.1, -1.3, 1.0), target: m2t(0, 0.1, 0.5) } },
    { kicker: "The pass-through", title: "Meet at the airlock",
      text: "They meet in the middle: the left arm sets a tube down in the AIRLOCK tray, then the right arm picks it up. Grip a tube across its width near the middle and carry it slowly; the gripper holds, but not forever.",
      cam: { pos: m2t(0.02, -0.52, 0.82), target: m2t(0, 0.16, 0.42) } },
    { kicker: "Seal it", title: "Four tubes, one button",
      text: "Drop all four tubes into the biohazard case, then press the red SEAL button with a closed gripper and keep clear while the lid motors shut and latches. Spills cost you points, a sealed case before the purge scores the most.",
      cam: { pos: m2t(1.3, -0.55, 0.85), target: m2t(0.6, 0.1, 0.43) } },
  ];
}
