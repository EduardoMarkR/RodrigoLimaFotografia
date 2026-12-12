import { categories } from './categorias.js';

const grid = document.querySelector('#selecao-fotos');

try {
  const response = await fetch('/api/fotos');
  if (!response.ok) throw new Error();
  const photos = await response.json();
  const selected = Object.keys(categories).map(category => photos.find(photo => photo.category === category)).filter(Boolean);
  const previews = [...new Set([...selected, ...photos])].slice(0, 3);

  for (const photo of previews) {
    const card = document.createElement('a');
    card.className = 'home-photo';
    card.href = `/portfolio?categoria=${encodeURIComponent(photo.category)}`;
    const image = new Image();
    image.src = photo.url;
    image.alt = photo.alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    const label = document.createElement('span');
    label.textContent = categories[photo.category];
    card.append(image, label);
    grid.append(card);
  }
} catch {
  grid.hidden = true;
}
