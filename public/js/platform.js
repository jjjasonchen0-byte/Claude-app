// Which phone's look Meet wears, decided before anything is drawn: Android's (Material 3 Expressive, as on
// a Pixel: css/android.css) on Android, the iPhone's (Liquid Glass) everywhere else. ?look=android or
// ?look=ios picks one and keeps it on this device; ?look=auto goes back to the phone's own.
(() => {
  let look = null;
  try {
    const q = new URLSearchParams(location.search).get('look');
    if (q === 'android' || q === 'ios') localStorage.setItem('meet-look', q);
    else if (q === 'auto') localStorage.removeItem('meet-look');
    look = localStorage.getItem('meet-look');
  } catch { /* (storage blocked: the phone's own look) */ }
  const android = look ? look === 'android' : /Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android';
  document.documentElement.classList.toggle('android', android);
  if (!android) return;
  // Google Sans Flex: Android's own typeface (on a Pixel it is the phone's; elsewhere from Google Fonts).
  const font = document.createElement('link');
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@6..144,400..700&display=swap';
  document.head.appendChild(font);
})();
