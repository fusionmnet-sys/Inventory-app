// Runs before the app. Old phones cannot run it, so say so in plain words.
if (!window.HTMLDialogElement || !window.structuredClone) {
  document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('main').textContent = 'This phone’s software is too old for the app. Update the phone, then try again.';
  });
}
