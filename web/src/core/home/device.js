// Phones get a preview page (home/phone.js); tablets play with on-screen buttons (home/touch.js).
const touch = matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0;
export const isPhone = touch && Math.min(screen.width, screen.height) < 600;
export const isTablet = touch && !isPhone;
