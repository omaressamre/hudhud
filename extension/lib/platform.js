// اسم ملف التسطيب حسب نظام التشغيل (للرسايل اللي بتظهر للمستخدم)
let os = 'win';
const ready = (async () => {
  try { os = (await chrome.runtime.getPlatformInfo()).os; } catch {}
})();

export function platformReady() { return ready; }
export function currentOs() { return os; }
export function installer() {
  if (os === 'mac') return 'install.command';
  if (os === 'win') return 'install.bat';
  return 'install.sh';
}

// Which browser we run in. Firefox has runtime.getBrowserInfo; Chrome/Edge/Brave don't.
export const IS_FIREFOX = typeof globalThis.browser !== 'undefined' && typeof globalThis.browser.runtime?.getBrowserInfo === 'function';

// The id Hudhud has when installed from its own download (the manifest's "key").
export const GITHUB_ID = 'gdcallopdofegjbibhflneideofehmpk';
// Installed from a store (Edge Add-ons, or Firefox): the browser keeps the extension up to date, so a
// one-click update replaces only the helper. A store install has the store's update_url and its own id.
const mf = globalThis.chrome?.runtime?.getManifest?.() || {};
export const FROM_STORE = !IS_FIREFOX && (!!mf.update_url || (!!globalThis.chrome?.runtime?.id && globalThis.chrome.runtime.id !== GITHUB_ID));
export const STORE_UPDATES = IS_FIREFOX || FROM_STORE;
