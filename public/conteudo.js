export async function loadContent() {
  const response = await fetch('/api/conteudo');
  if (!response.ok) throw new Error('Não foi possível carregar o conteúdo do site.');
  return response.json();
}
