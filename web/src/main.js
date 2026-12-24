// Entry point. Phones get a light preview page; everything else gets the game. Neither downloads the other.
import './core/home/analytics.js';
import { isPhone } from './core/home/device.js';

if (isPhone) import('./core/home/phone.js').then((m) => m.showPhonePreview());
else import('./play.js');
