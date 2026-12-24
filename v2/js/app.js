// Only runs when version 1's saved copy answers for this address on a phone that already has version 1.
// It fetches version 1's update, which steps aside for version 2, then opens version 2.
const reg = await navigator.serviceWorker?.getRegistration('../');
if (reg && !sessionStorage.getItem('kitchen2-moving')) {
  sessionStorage.setItem('kitchen2-moving', '1');
  document.getElementById('main').textContent = 'Opening version 2…';
  await reg.update().catch(() => {});
  const wait = reg.waiting ?? reg.installing;
  if (wait) { await new Promise((r) => { const done = () => { if (wait.state === 'installed') r(); }; done(); wait.addEventListener('statechange', done); }); navigator.serviceWorker.addEventListener('controllerchange', () => location.reload()); wait.postMessage('switch'); }
} else { sessionStorage.removeItem('kitchen2-moving'); document.getElementById('main').textContent = 'Please close the app and open it again to get version 2.'; }
