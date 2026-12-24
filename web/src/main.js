// Entry point. Phones get a light preview page; everything else gets the game. Neither downloads the other.
import './core/home/analytics.js';
import { isPhone } from './core/home/device.js';

const open = () => (isPhone ? import('./core/home/phone.js').then((m) => m.showPhonePreview()) : import('./play.js'));

// A dropped connection must not leave a blank page: try once more, then offer a reload.
open().catch(() => new Promise((r) => setTimeout(r, 1200)).then(open)).catch((e) => {
  console.error(e);
  const b = document.createElement('button');
  b.id = 'reload'; b.textContent = 'The page did not load fully. Tap to try again.';
  b.style.cssText = 'position:fixed;inset:0;margin:auto;width:min(340px,86vw);height:fit-content;padding:18px;border:0;border-radius:10px;background:#f5f3ef;color:#15181b;font:600 17px/1.4 system-ui,sans-serif;cursor:pointer';
  b.onclick = () => location.reload();
  document.body.appendChild(b);
});
