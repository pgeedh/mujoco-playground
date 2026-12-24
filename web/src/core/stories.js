// Storyboard registry: maps an environment's `story` key to its steps.
import { g1Story } from "../robots/g1/story.js";
import { frankaStory } from "../robots/franka/story.js";
import { huskyStory } from "../robots/husky/story.js";

// The controls are taught by the loading screen and the in-game tutorial (home/howto.js), so the story is only the story.
export const storyFor = (env, controller) => ({ g1: g1Story, franka: frankaStory, rover: huskyStory })[env.story](controller);
