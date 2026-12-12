import { categories } from './categorias.js';
import { loadContent } from './conteudo.js';
import { setupBatch } from './lote.js';

const login = document.querySelector('#entrar');
const logout = document.querySelector('#sair');
const changeButton = document.querySelector('#trocar-senha');
const passwordDialog = document.querySelector('#senha');
const passwordForm = document.querySelector('#salvar-senha');
const passwordStatus = document.querySelector('#senha-status');
const manager = document.querySelector('#gerenciar');
const contentPanel = document.querySelector('#editar-conteudo');
const contentForm = document.querySelector('#salvar-conteudo');
const categoryManager = document.querySelector('#gerenciar-categorias');
const categoryList = document.querySelector('#lista-categorias');
const categoryDialog = document.querySelector('#categoria-editor');
const categoryForm = document.querySelector('#salvar-categoria');
const categoryStatus = document.querySelector('#categoria-status');
const categoriesStatus = document.querySelector('#categorias-status');
const contentStatus = document.querySelector('#conteudo-status');
const contentPhotos = [...document.querySelectorAll('[data-content-photo]')];
const status = document.querySelector('#painel-status');
const setupGuide = document.querySelector('#guia-configuracao');
const grid = document.querySelector('#lista-admin');
const editor = document.querySelector('#editor');
const confirmation = document.querySelector('#confirmar');
const save = document.querySelector('#salvar');
const deleteForm = document.querySelector('#excluir');
const editorStatus = document.querySelector('#editor-status');
const deleteStatus = document.querySelector('#excluir-status');
const file = save.elements.file;
let currentPhoto;
let removingPhoto;
let categoryNames = categories;
let editedCategory;
let uploadLimit = 12 * 1024 * 1024;
const uploadSize = () => uploadLimit / (1024 * 1024);

async function api(path, options) {
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir a operação.');
  return result;
}

function edit(photo) {
  currentPhoto = photo;
  save.reset();
  save.elements.title.value = photo?.title || '';
  save.elements.category.value = photo?.category || 'casamentos';
  save.elements.alt.value = photo?.alt || '';
  file.required = !photo;
  document.querySelector('#arquivo-label span').textContent = photo ? 'Substituir imagem (opcional)' : 'Imagem';
  document.querySelector('#editor-titulo').textContent = photo ? 'Editar foto' : 'Adicionar foto';
  editorStatus.textContent = '';
  editor.showModal();
}

function action(label, handle) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', handle);
  return button;
}

async function loadPhotos() {
  const photos = await api('/api/admin/fotos');
  grid.replaceChildren(...photos.map(photo => {
    const item = document.createElement('article');
    item.className = 'admin-card';
    const image = new Image();
    image.src = photo.url;
    image.alt = photo.alt;
    image.loading = 'lazy';
    const name = document.createElement('h3');
    name.textContent = photo.title;
    const category = document.createElement('p');
    category.textContent = categoryNames[photo.category];
    const editButton = action('Editar', () => edit(photo));
    const remove = action('Excluir', () => {
      removingPhoto = photo;
      document.querySelector('#excluir-foto').textContent = `“${photo.title}” será retirada do portfólio público.`;
      deleteStatus.textContent = '';
      confirmation.showModal();
    });
    editButton.setAttribute('aria-label', `Editar ${photo.title}`);
    remove.setAttribute('aria-label', `Excluir ${photo.title}`);
    item.append(image, name, category, editButton, ' ', remove);
    return item;
  }));
  if (!photos.length) grid.textContent = 'Envie a primeira foto do seu portfólio.';
}

function fillContent(content) {
  uploadLimit = content.uploadLimit;
  document.querySelectorAll('[data-upload-label]').forEach(label => { label.textContent = `JPG, PNG ou WebP de até ${uploadSize()} MB por foto.`; });
  contentForm.elements.about.value = content.about;
  contentForm.elements.studio.value = content.studio;
  fillCategories(content);
}

function fillCategories(content) {
  contentForm.elements.version.value = content.version;
  categoryNames = content.categories;
  save.elements.category.replaceChildren(...Object.entries(categoryNames).map(([key, name]) => new Option(name, key)));
  categoryList.replaceChildren(...Object.entries(categoryNames).map(([key, name]) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = name;
    const editButton = action('Editar nome', () => openCategory(key));
    editButton.setAttribute('aria-label', `Editar nome de ${name}`);
    row.append(label, editButton);
    return row;
  }));
}

function openCategory(id) {
  editedCategory = id;
  categoryForm.reset();
  categoryForm.elements.namedItem('name').value = id ? categoryNames[id] : '';
  document.querySelector('#categoria-titulo').textContent = id ? 'Editar categoria' : 'Nova categoria';
  categoryStatus.textContent = '';
  categoryDialog.showModal();
}

function showContentPhoto(form, content) {
  const source = form.dataset.contentPhoto === 'retrato' ? content.portraitPhoto : content.studioPhoto;
  const image = form.querySelector('img');
  if (source) image.src = source;
  else image.removeAttribute('src');
  image.hidden = !source;
  const empty = form.querySelector('.photo-empty');
  if (empty) empty.hidden = !content.studioPhotoIllustrative;
}

async function start() {
  const session = await api('/api/admin/sessao');
  login.hidden = session.active || !session.password;
  document.querySelector('#entrar-email').hidden = !session.emailRequired;
  login.elements.email.required = session.emailRequired;
  logout.hidden = !session.active;
  changeButton.hidden = !session.active || !session.changeable;
  manager.hidden = !session.active;
  contentPanel.hidden = true;
  categoryManager.hidden = true;
  const setupMessages = {
    storage: 'Falta conectar o armazenamento do portfólio no ambiente do Vercel.',
    credentials: 'Falta configurar o e-mail ou as credenciais do painel no ambiente do Vercel.',
  };
  setupGuide.hidden = !session.setup;
  status.textContent = session.active || session.password ? '' : setupMessages[session.setup] || 'O acesso administrativo ainda precisa ser configurado.';
  if (session.active) {
    const content = await loadContent();
    fillContent(content);
    contentPhotos.forEach(form => showContentPhoto(form, content));
    contentPanel.hidden = false;
    categoryManager.hidden = false;
    await loadPhotos();
  }
}

function submit(form, message, operation) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    message.textContent = '';
    try { await operation(new FormData(form)); }
    catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

submit(login, status, async data => {
  await api('/api/admin/sessao', { method: 'POST', body: data });
  login.reset();
  await start();
});
submit(contentForm, contentStatus, async data => {
  const content = await api('/api/admin/conteudo', { method: 'PUT', body: data });
  fillContent(content);
  contentStatus.textContent = 'Textos publicados.';
});
document.querySelector('#nova-categoria').addEventListener('click', () => openCategory());
submit(categoryForm, categoryStatus, async data => {
  const id = editedCategory;
  data.set('version', contentForm.elements.version.value);
  const path = id ? `/api/admin/categorias/${id}` : '/api/admin/categorias';
  const content = await api(path, { method: id ? 'PUT' : 'POST', body: data });
  categoryDialog.close();
  fillCategories(content);
  categoriesStatus.textContent = id ? 'Nome da categoria atualizado.' : 'Categoria criada.';
  await loadPhotos().catch(error => { categoriesStatus.textContent += ` ${error.message}`; });
});
for (const form of contentPhotos) {
  const message = form.querySelector('.upload-status');
  submit(form, message, async data => {
    if (data.get('file')?.size > uploadLimit) throw new Error(`A imagem deve ter até ${uploadSize()} MB.`);
    const content = await api(`/api/admin/conteudo/${form.dataset.contentPhoto}`, { method: 'PUT', body: data });
    form.reset();
    showContentPhoto(form, content);
    message.textContent = 'Foto publicada na Home.';
  });
}
changeButton.addEventListener('click', () => {
  passwordForm.reset();
  passwordStatus.textContent = '';
  passwordDialog.showModal();
});
passwordDialog.addEventListener('close', () => passwordForm.reset());
submit(passwordForm, passwordStatus, async data => {
  await api('/api/admin/senha', { method: 'POST', body: data });
  passwordDialog.close();
  status.textContent = 'Senha atualizada.';
});
submit(save, editorStatus, async data => {
  if (file.files[0]?.size > uploadLimit) throw new Error(`A imagem deve ter até ${uploadSize()} MB.`);
  const path = currentPhoto ? `/api/admin/fotos/${currentPhoto.id}` : '/api/admin/fotos';
  if (currentPhoto) data.set('version', currentPhoto.version);
  await api(path, { method: currentPhoto ? 'PUT' : 'POST', body: data });
  editor.close();
  status.textContent = 'Foto salva no portfólio.';
  await loadPhotos().catch(error => { status.textContent += ` ${error.message}`; });
});
submit(deleteForm, deleteStatus, async () => {
  await api(`/api/admin/fotos/${removingPhoto.id}`, { method: 'DELETE', headers: { 'If-Match': removingPhoto.version } });
  confirmation.close();
  status.textContent = 'Foto excluída do portfólio.';
  await loadPhotos().catch(error => { status.textContent += ` ${error.message}`; });
});
logout.addEventListener('click', async () => {
  try {
    await api('/api/admin/sessao', { method: 'DELETE' });
    await start();
  } catch (error) { status.textContent = error.message; }
});
document.querySelector('#nova').addEventListener('click', () => edit());
setupBatch({ api, loadPhotos, getCategories: () => categoryNames, getUploadLimit: () => uploadLimit });
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => document.getElementById(button.dataset.close).close()));
start().catch(error => { status.textContent = error.message; });
