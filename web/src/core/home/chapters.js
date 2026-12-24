// The story that links the three missions, in the order of ENVS. Films are rendered from the game itself
// (scripts/dev/film.mjs); captions are [start second, text] and match the cuts printed by encode_films.py.
export const CHAPTERS = {
  rover: { n: 1, won: "The sample is on its way to Earth.", next: { label: "Continue: Contain the virus", film: "to_franka" } },
  franka: { n: 2, won: "The virus is sealed. Then the lights go out.", next: { label: "Continue: Find the reactor leak", film: "to_g1" } },
  g1: { n: 3, won: "The leaks are found and the crew can go back in.", next: { label: "Watch the ending", film: "ending" } },
};
export const FILMS = {
  to_franka: [[0.4, "The sample left Mars in a sealed tube."], [4.6, "On Earth, it woke up."], [9, "Nobody can go into that room. Two robot arms can."]],
  to_g1: [[0.4, "The virus is sealed. The emergency purge worked."], [4.6, "But it overloaded the power plant next door."], [9.3, "The reactor is leaking. This time, you send in a humanoid."]],
  ending: [[0.4, "The leaks are found. The plant is safe."], [4.6, "The virus is contained."], [8.3, "And on Mars, there is more where that came from."]],
};
