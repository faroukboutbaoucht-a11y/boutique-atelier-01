import './site.mjs?v=10';

const player = document.getElementById('lookbook-video');
const title = document.getElementById('current-film-title');
const caption = document.getElementById('current-film-caption');
const file = document.getElementById('current-film-file');
const source = player.querySelector('source');
const playlist = [...document.querySelectorAll('[data-film]')];

let active;

function selectFilm(link) {
  if (link === active) return;
  if (active) {
    active.removeAttribute('aria-current');
    active.querySelector('.film-current').hidden = true;
  }
  active = link;
  link.setAttribute('aria-current', 'true');
  link.querySelector('.film-current').hidden = false;
  title.textContent = link.dataset.title;
  caption.textContent = link.dataset.caption;
  file.href = link.href;
  player.poster = link.querySelector('img').src;
  if (source.src !== link.href) {
    source.src = link.href;
    player.load();
  }
}

function fromUrl() {
  const film = new URL(location.href).searchParams.get('film');
  selectFilm(playlist.find(link => link.dataset.film === film) ?? playlist[0]);
}

fromUrl();
window.addEventListener('popstate', fromUrl);

for (const link of playlist) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (active !== link) {
      const url = new URL(location.href);
      url.searchParams.set('film', link.dataset.film);
      history.pushState(null, '', url);
      selectFilm(link);
    }
    player.scrollIntoView({ block: 'start' });
    player.focus({ preventScroll: true });
    player.play().catch(() => {
      // Les commandes du lecteur et le lien MP4 restent disponibles.
    });
  });
}
