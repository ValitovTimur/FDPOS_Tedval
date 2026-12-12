// The build supplies a newest-first list of published releases. Never treat
// the address bar as a file name or fetch an arbitrary firmware URL.
const requestedVersion = new URLSearchParams(location.search).get('firmware');
const latestRelease = publishedFirmwares[0];
const selectedRelease = publishedFirmwares.find(entry => entry.version === requestedVersion) || latestRelease;
let localImage = false;

Object.assign(strings, {
  simulator: ['Simulator', 'Симулятор', 'Simulador'],
  firmware: ['Firmware and simulator status', 'Прошивка и состояние симулятора', 'Firmware e estado do simulador'],
  version: ['Firmware version', 'Версия прошивки', 'Versão do firmware'],
  latest: ['Latest', 'Последняя', 'Mais recente'],
  running: ['Running', 'Запущено', 'Em execução'],
  startingRelease: ['Loading…', 'Загрузка…', 'Carregando…'],
  brokenRelease: ['Load failed', 'Ошибка загрузки', 'Falha ao carregar'],
  wrongRelease: ['Firmware checksum mismatch', 'Не совпадает контрольная сумма прошивки', 'A soma de verificação do firmware não confere'],
  downloadFailed: ['Could not load the firmware', 'Не удалось загрузить прошивку', 'Não foi possível carregar o firmware'],
  retry: ['Retry', 'Повторить', 'Tentar novamente'],
  localImage: ['Local image', 'Свой образ', 'Imagem local'],
  restore: ['Reload release', 'Вернуть релиз', 'Recarregar versão']
});

const head = document.querySelector('.bar');
head.querySelector('h1').insertAdjacentHTML('beforeend', ' <span data-text="simulator"></span>');
head.querySelector('.controls').insertAdjacentHTML('afterbegin', `
  <a class="project" href="https://github.com/ValitovTimur/FDPOS_Tedval">GitHub</a>
  <a class="project" href="../">Mirror &amp; Control</a>`);
head.insertAdjacentHTML('afterend', `
  <div class="bar releases">
    <div class="controls">
      <label for="version">FDPOS_Tedval</label>
      <select id="version" autocomplete="off"></select>
      <span id="releaseState" role="status"></span>
      <button id="retry" data-text="retry" hidden></button>
    </div>
    <div id="actions" class="controls"></div>
  </div>`);
for (const id of ['loadIso', 'png', 'csv', 'full']) byId('actions').append(byId(id));
byId('identity').hidden = true;
byId('loadBin').hidden = true;
const versions = byId('version');
const state = byId('releaseState');
for (const entry of publishedFirmwares) versions.add(new Option(entry.version, entry.version));
const customOption = new Option('', '');
customOption.disabled = true;
customOption.hidden = true;
versions.add(customOption);

let lastReleaseState;
function renderRelease() {
  const failed = !ready && notice.error;
  const status = failed ? 'brokenRelease' : !ready || operation ? 'startingRelease' : 'running';
  const key = [language, status, localImage, lastFrame?.isoName, lastFrame?.hasBin].join('|');
  if (key === lastReleaseState) return;
  lastReleaseState = key;
  versions.setAttribute('aria-label', tr('version'));
  versions.options[0].text = latestRelease.version + ' · ' + tr('latest');
  customOption.text = tr('localImage');
  customOption.hidden = !localImage;
  versions.value = localImage ? '' : selectedRelease.version;
  state.textContent = tr(status);
  state.dataset.state = status;
  byId('retry').hidden = !failed;
  const name = localImage ? lastFrame.isoName : selectedRelease.version;
  document.title = 'DPOS350P · ' + tr('simulator') + ' · ' + name;
}

versions.onchange = () => {
  const target = new URL(location.href);
  target.searchParams.set('firmware', versions.value);
  location.assign(target);
};
// Back/forward cache restores both the old worker and form control values.
window.addEventListener('pageshow', () => {
  versions.value = localImage ? '' : selectedRelease.version;
});
byId('retry').onclick = () => location.reload();

async function bootRelease() {
  let data;
  if (selectedRelease !== latestRelease) {
    try {
      const response = await fetch('./' + selectedRelease.file, {mode: 'same-origin'});
      if (!response.ok) throw Error('HTTP ' + response.status);
      data = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
      const digest = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
      if (digest !== selectedRelease.sha256.toLowerCase()) {
        note('wrongRelease', true, selectedRelease.version);
        return;
      }
    } catch (error) {
      note('downloadFailed', true, selectedRelease.version + ' · ' + error.message);
      return;
    }
  }
  try { startWorker(data); }
  catch (error) { note('fail', true, error.message); }
}
