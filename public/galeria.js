import { categories } from './categorias.js';

const gallery = document.querySelector('#fotos');
const status = document.querySelector('#galeria-status');
const viewer = document.querySelector('#visualizador');
const filters = [...document.querySelectorAll('.filters button')];
let photos = [];
let visible = [];
let selected = 0;

function photoLabel(photo) {
  return categories[photo.category];
}

function showPhoto(offset) {
  selected = (selected + offset + visible.length) % visible.length;
  const photo = visible[selected];
  const image = viewer.querySelector('img');
  image.src = photo.url;
  image.alt = photo.alt;
  viewer.querySelector('p').textContent = `${photo.title} · ${photoLabel(photo)}`;
  const source = viewer.querySelector('.viewer-source');
  source.hidden = !photo.source;
  if (photo.source) source.href = photo.source;
  viewer.querySelector('.viewer-nav').hidden = visible.length < 2;
}

function render(category) {
  visible = photos.filter(photo => !category || photo.category === category);
  status.textContent = visible.length ? '' : 'Ainda não há fotos nesta seleção.';
  gallery.replaceChildren(...visible.map((photo, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'photo-card';
    const image = new Image();
    image.src = photo.url;
    image.alt = photo.alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    const title = document.createElement('strong');
    title.textContent = photo.title;
    const label = document.createElement('span');
    label.textContent = photoLabel(photo);
    button.append(image, title, label);
    button.addEventListener('click', () => {
      selected = index;
      showPhoto(0);
      viewer.showModal();
    });
    return button;
  }));
}

document.querySelector('#visual-anterior').addEventListener('click', () => showPhoto(-1));
document.querySelector('#visual-proxima').addEventListener('click', () => showPhoto(1));
viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
viewer.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') showPhoto(-1);
  if (event.key === 'ArrowRight') showPhoto(1);
});

try {
  const response = await fetch('/api/fotos');
  if (!response.ok) throw new Error();
  photos = await response.json();
  const activate = button => {
    filters.forEach(filter => filter.setAttribute('aria-pressed', String(button === filter)));
    render(button.dataset.category);
  };
  filters.forEach(button => button.addEventListener('click', () => activate(button)));
  const category = new URLSearchParams(location.search).get('categoria');
  activate(filters.find(button => button.dataset.category === category) ?? filters[0]);
} catch {
  status.textContent = 'O portfólio está temporariamente indisponível. Atualize a página para tentar novamente.';
}
