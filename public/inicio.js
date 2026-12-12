import { categories } from './categorias.js';
import { loadContent } from './conteudo.js';

const grid = document.querySelector('#selecao-fotos');
const content = loadContent().then(settings => {
  const portrait = document.querySelector('#retrato-rodrigo');
  if (portrait.getAttribute('src') !== settings.portraitPhoto) portrait.src = settings.portraitPhoto;
  const paragraphs = settings.about.split(/\n{2,}/).map(text => {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    return paragraph;
  });
  document.querySelector('#texto-rodrigo').replaceChildren(...paragraphs);
  document.querySelector('#texto-estudio').textContent = settings.studio;
  if (settings.studioPhoto && !settings.studioPhotoIllustrative) {
    const studio = document.querySelector('#foto-estudio');
    studio.src = settings.studioPhoto;
    studio.alt = 'Estúdio de fotografia Rodrigo Lima';
    document.querySelector('#legenda-estudio').hidden = true;
  }
  return settings;
}).catch(() => null);

try {
  const [response, settings] = await Promise.all([fetch('/api/fotos'), content]);
  if (!response.ok) throw new Error();
  const photos = await response.json();
  const names = settings?.categories ?? categories;
  const selected = Object.keys(names).map(category => photos.find(photo => photo.category === category)).filter(Boolean);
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
    label.textContent = names[photo.category];
    card.append(image, label);
    grid.append(card);
  }
} catch {
  grid.hidden = true;
}
