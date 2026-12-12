export function setupBatch({ api, loadPhotos, getCategories, getUploadLimit }) {
  const dialog = document.querySelector('#lote-editor');
  const form = document.querySelector('#salvar-lote');
  const picker = form.elements.files;
  const category = form.elements.category;
  const entries = document.querySelector('#lote-fotos');
  const message = document.querySelector('#lote-status');
  const start = document.querySelector('#enviar-lote');
  const close = document.querySelector('#fechar-lote');
  const files = new Map();
  let running = false;

  const pending = () => [...files.values()].filter(photo => !photo.sent);

  function syncButtons() {
    start.disabled = running || !pending().length;
    close.disabled = running;
    picker.disabled = running;
    category.disabled = running;
    for (const item of files.values()) item.row.disabled = running || item.sent;
  }

  function field(label, value, maxLength, required = false) {
    const wrapper = document.createElement('label');
    wrapper.append(label);
    const input = document.createElement('input');
    input.maxLength = maxLength;
    input.required = required;
    input.value = value;
    wrapper.append(input);
    return { wrapper, input };
  }

  function addPhoto(file, key) {
    const titleFromName = file.name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim();
    const title = field('Título', (titleFromName || 'Foto do portfólio').slice(0, 100), 100, true);
    const alt = field('Descrição (opcional)', '', 160);
    alt.input.placeholder = 'Se ficar vazia, será usado o título';
    const row = document.createElement('fieldset');
    row.className = 'batch-photo';
    const legend = document.createElement('legend');
    legend.textContent = file.name;
    const details = document.createElement('div');
    details.className = 'batch-fields';
    details.append(title.wrapper, alt.wrapper);
    const state = document.createElement('p');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remover da seleção';
    remove.setAttribute('aria-label', `Remover ${file.name} da seleção`);
    remove.addEventListener('click', () => {
      files.delete(key);
      row.remove();
      syncButtons();
    });
    row.append(legend, details, state, remove);
    entries.append(row);
    files.set(key, { id: crypto.randomUUID(), file, row, title: title.input, alt: alt.input, state, remove, sent: false });
  }

  picker.addEventListener('change', () => {
    const rejected = [];
    for (const file of picker.files) {
      if (!file.size || file.size > getUploadLimit()) {
        rejected.push(file.name);
        continue;
      }
      const key = JSON.stringify([file.name, file.size, file.lastModified]);
      if (!files.has(key)) addPhoto(file, key);
    }
    picker.value = '';
    if (rejected.length) {
      const names = rejected.slice(0, 3).join(', ');
      const remaining = rejected.length > 3 ? ` e mais ${rejected.length - 3}` : '';
      message.textContent = `Arquivos vazios ou acima do limite de ${getUploadLimit() / (1024 * 1024)} MB por foto: ${names}${remaining}.`;
    } else message.textContent = '';
    syncButtons();
  });

  document.querySelector('#novo-lote').addEventListener('click', () => {
    category.replaceChildren(...Object.entries(getCategories()).map(([id, name]) => new Option(name, id)));
    dialog.showModal();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (running) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    files.clear();
    entries.replaceChildren();
    message.textContent = '';
    start.textContent = 'Enviar fotos';
    form.reset();
    syncButtons();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (running) return;
    const batch = pending();
    if (!batch.length) return;
    const categoryId = category.value;
    const missingTitle = batch.find(photo => !photo.title.value.trim());
    if (missingTitle) {
      message.textContent = 'Preencha o título das fotos que deseja enviar.';
      missingTitle.title.focus();
      return;
    }

    running = true;
    syncButtons();
    let sentNow = 0;
    for (const [index, photo] of batch.entries()) {
      message.textContent = `Enviando ${index + 1} de ${batch.length}…`;
      photo.state.textContent = 'Enviando…';
      const title = photo.title.value.trim();
      const data = new FormData();
      data.set('category', categoryId);
      data.set('title', title);
      data.set('alt', photo.alt.value.trim() || title);
      data.set('file', photo.file);
      data.set('uploadId', photo.id);
      try {
        await api('/api/admin/fotos', { method: 'POST', body: data });
        photo.sent = true;
        photo.remove.hidden = true;
        photo.state.textContent = 'Foto publicada.';
        sentNow++;
      } catch (error) {
        photo.state.textContent = `Falha no envio. ${error.message}`;
      }
    }

    const failed = batch.length - sentNow;
    message.textContent = `${sentNow} de ${batch.length} fotos publicadas.`;
    if (failed) message.textContent += ' Você pode reenviar as fotos que falharam.';
    start.textContent = failed ? 'Reenviar pendentes' : 'Enviar fotos';
    if (sentNow) await loadPhotos().catch(() => { message.textContent += ' Abra novamente o painel para atualizar a lista.'; });
    running = false;
    syncButtons();
  });
}
