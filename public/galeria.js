import { categories } from './categorias.js';

const gallery = document.querySelector('#fotos');
const status = document.querySelector('#galeria-status');
const covers = [...document.querySelectorAll('.hero-view img')];
const caption = document.querySelector('#legenda-capa');
const counter = document.querySelector('#contador');
const viewer = document.querySelector('#visualizador');
const filters = [...document.querySelectorAll('.filters button')];
let photos = [];
let visible = [];
let slides = [];
let selected = 0;
let slide = 0;

function photoLabel(photo) {
  return categories[photo.category];
}

function showSlide(offset) {
  slide = (slide + offset + slides.length) % slides.length;
  const photo = slides[slide];
  covers.forEach((cover, index) => {
    const next = slides[(slide + index) % slides.length];
    if (index < slides.length) {
      cover.src = next.url;
      cover.alt = next.alt;
      cover.hidden = false;
    } else cover.hidden = true;
  });
  caption.textContent = photoLabel(photo);
  counter.textContent = `${String(slide + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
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

document.querySelector('#anterior').addEventListener('click', () => showSlide(-1));
document.querySelector('#proxima').addEventListener('click', () => showSlide(1));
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
  slides = photos.slice(0, 6);
  if (slides.length) showSlide(0);
  else document.querySelector('.hero').hidden = true;
  document.querySelector('.slide-controls').hidden = slides.length < 2;
  filters.forEach(button => button.addEventListener('click', () => {
    filters.forEach(filter => filter.setAttribute('aria-pressed', String(button === filter)));
    render(button.dataset.category);
  }));
  render('');
} catch {
  status.textContent = 'O portfólio está temporariamente indisponível. Atualize a página para tentar novamente.';
}
