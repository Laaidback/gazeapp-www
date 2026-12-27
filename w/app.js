// „Otwórz w gaze” tylko na telefonie z Androidem; bez aplikacji link nic nie robi, więc mówimy to wprost.
(() => {
  const button = document.querySelector('.app');
  if (!button || !/Android/i.test(navigator.userAgent)) return;
  // Strona 404: wystawa jest w aplikacji, a jej strony jeszcze nie ma.
  if (!button.getAttribute('href')) {
    const id = location.pathname.match(/^\/w\/([A-Za-z0-9_-]+)\/?$/);
    if (!id) return;
    button.href = 'gaze://exhibition/' + id[1];
  }
  button.hidden = false;
  button.addEventListener('click', () => setTimeout(() => {
    if (!document.hidden) document.querySelector('.missing').textContent = 'Na tym telefonie nie ma aplikacji gaze.';
  }, 1500));
})();
