import { categories } from './categorias.js';

const login = document.querySelector('#entrar');
const loginAccount = document.querySelector('#entrar-conta');
const logout = document.querySelector('#sair');
const changeButton = document.querySelector('#trocar-senha');
const passwordDialog = document.querySelector('#senha');
const passwordForm = document.querySelector('#salvar-senha');
const passwordStatus = document.querySelector('#senha-status');
const manager = document.querySelector('#gerenciar');
const status = document.querySelector('#painel-status');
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

for (const [value, label] of Object.entries(categories)) save.elements.category.add(new Option(label, value));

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
    category.textContent = categories[photo.category];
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

async function start() {
  const session = await api('/api/admin/sessao');
  login.hidden = session.active || !session.password;
  document.querySelector('#entrar-email').hidden = !session.emailRequired;
  login.elements.email.required = session.emailRequired;
  loginAccount.hidden = session.active || !session.account;
  logout.hidden = !session.active;
  changeButton.hidden = !session.active || !session.changeable;
  manager.hidden = !session.active;
  status.textContent = session.denied ? 'Entre no site com a conta autorizada para acessar o painel.' : '';
  if (!session.denied && !session.active && !session.password && !session.account) status.textContent = 'O acesso administrativo ainda precisa ser configurado.';
  if (session.active) await loadPhotos();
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
  if (file.files[0]?.size > 12 * 1024 * 1024) throw new Error('A imagem deve ter até 12 MB.');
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
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => document.getElementById(button.dataset.close).close()));
start().catch(error => { status.textContent = error.message; });
