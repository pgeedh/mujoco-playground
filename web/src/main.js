// Entry point: the home screen and everything around a mission. It stays tiny so the page appears at once;
// the engine (three.js, MuJoCo WebAssembly, game.js) loads in the background and each robot when it is picked.
import { envById } from './core/envs.js';
import { initMenu } from './core/menu.js';
import { Loader } from './core/home/loader.js';
import { Coach } from './core/home/coach.js';
import { EndCard } from './core/home/endcard.js';
import './core/home/analytics.js';

// ?embed=1: inside an iframe on another page. Compact layout, and nothing is downloaded until a mission is picked.
const embed = new URLSearchParams(location.search).has('embed');
if (embed) document.body.classList.add('embed');

let enginePromise = null, demo = null;
const engine = () => (enginePromise ??= import('./game.js').then((m) => {
  demo = m.demo;
  demo.bench.onFinish = (env, bench) => endCard.show(env, bench);
  demo.bench.onReset = () => endCard.hide();
  return demo;
}).catch((e) => { enginePromise = null; throw e; }));

const loader = new Loader(), coach = new Coach();
const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));   // let the screen repaint before blocking work

async function startMission(id) {
  endCard.hide(); coach.stop(false);
  if (!demo || !demo.env || demo.env.id !== id) {
    loader.open(envById(id));
    for (;;) {
      try {
        loader.progress(0.04, 'Starting the physics engine');
        await (await engine()).loadEnv(id, (f, label) => { loader.progress(f, label); return f > 0.7 ? twoFrames() : null; });
        await twoFrames();
        break;
      } catch (e) { console.error(e); if (demo) demo.env = null; await loader.failed(); }
    }
    await loader.ready();
  } else demo.bench.reset(demo.bench.seed);
  await demo.playStory();
  demo.mujoco_time = performance.now();
  demo.params.paused = false;
  if (coach.isNew(id)) coach.start(demo.env, demo.bench);
}

const menu = initMenu({
  onStart: startMission, isBusy: () => loader.active,
  onOpen: () => {
    endCard.hide(); coach.stop(false);
    if (!demo) return;
    demo.params.paused = true; demo.bench.hide();
    if (demo.controller && demo.controller.map) demo.controller.map.hide();
  },
});
const endCard = new EndCard({ onRetry: () => demo.bench.reset(demo.bench.seed), onNext: startMission, onMenu: () => menu.open() });

// B replays the story briefing of the current mission; game keys must not scroll the page (matters most inside an iframe).
window.addEventListener('keydown', (e) => {
  if (!document.getElementById('menu').hidden) return;
  if (e.code === 'KeyH' && !e.repeat && demo && demo.env && !demo.storyboard.active && !coach.active) { demo.bench.reset(demo.bench.seed); coach.start(demo.env, demo.bench); }
  if (e.code === 'KeyB' && !e.repeat && demo && demo.env && !demo.storyboard.active) demo.playStory(true);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && document.getElementById('endcard').hidden) e.preventDefault();
});

if (!embed) (window.requestIdleCallback || setTimeout)(() => engine().catch(() => {}));   // warm up while the visitor reads
