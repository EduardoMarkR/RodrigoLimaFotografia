# Rodrigo Lima Fotografia

O site apresenta os quatro tipos de fotografia, o endereço do estúdio, o WhatsApp e os perfis do Rodrigo no Instagram. A galeria exibe primeiro as fotos mais recentes.

## Administrar o portfólio

1. Abra `/admin` e entre com o e-mail e a senha do painel.
2. Clique em **Adicionar foto** e preencha o título, a categoria e uma breve descrição da imagem. O painel aceita JPG, PNG e WebP de até 12 MB.
3. Use **Editar** para alterar os dados ou substituir o arquivo. Use **Excluir** para remover a foto do site.
4. Abra **Conteúdo da Home** para editar as apresentações e publicar ou trocar as fotos do Rodrigo e do estúdio.
5. Em **Categorias do portfólio**, use **Nova categoria** ou **Editar nome**. As fotos continuam associadas à categoria após a renomeação. Para mudar a categoria de uma foto, abra **Editar** no cartão dela e use o campo **Categoria**.
6. Use **Enviar em lote** para selecionar várias fotos e publicar em uma categoria comum. É possível ajustar o título e a descrição de cada arquivo. Se um envio falhar, use **Reenviar pendentes**.

## Prévia local

Execute `npm start` com Node.js 20 ou mais recente e abra `http://127.0.0.1:4173`. A variável `PREVIEW_PASSWORD` habilita o acesso local por senha. Os arquivos enviados ficam em `.local/fotos/`.

## Hospedagem

`npm run build` gera o Worker em `dist/server/index.js`. O manifesto do Sites declara a conexão `PHOTOS` com o armazenamento R2. Configure `ADMIN_EMAIL`, `ADMIN_SESSION_KEY` e `ADMIN_INITIAL_CREDENTIAL` no ambiente do Sites. A política de compartilhamento do ChatGPT Sites controla quem pode abrir um site privado. O formulário dentro do painel usa seu próprio e-mail e senha.

## Deploy no Vercel

1. Em **Add New → Project**, importe `EduardoMarkR/RodrigoLimaFotografia`. O projeto está na raiz do repositório. O `vercel.json` já define o build. Use Node.js 22.
2. Crie um bucket privado no Cloudflare R2 e uma credencial de leitura e escrita restrita a esse bucket. Em **Settings → Environment Variables** no Vercel, configure `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY`. `R2_ENDPOINT` é o endereço S3 mostrado pelo painel do R2. Use [`.env.example`](.env.example) como lista de referência e selecione **Production** para o domínio principal do projeto.
3. Configure `ADMIN_EMAIL` com o e-mail do Rodrigo. Em PowerShell 7, execute `(Read-Host 'Senha inicial escolhida' -MaskInput) | npm run --silent criar-acesso`. Salve os dois valores retornados no Vercel como `ADMIN_SESSION_KEY` e `ADMIN_INITIAL_CREDENTIAL`. Trate ambos como segredos. No Vercel, o Rodrigo entra diretamente com e-mail e senha em `/admin`.
4. Clique em **Deploy**. A Home e o Portfólio já incluem as fotos iniciais dentro do projeto. O bucket guarda as alterações feitas a partir do painel. Um novo bucket começa com as fotos iniciais do código e as duas hospedagens têm configurações e armazenamento independentes. No Vercel, o painel aceita arquivos de até 4 MB para ficar dentro do limite padrão da função.

`npm ci` instala as dependências e `npm run build:vercel` gera `.vercel/output`. A galeria de exemplo abre sem credenciais de armazenamento. O painel fica disponível quando o bucket e o acesso estiverem configurados.

Se o `/admin` indicar que falta configurar o armazenamento, confira as quatro variáveis `R2_*`. Se indicar falta de credenciais, confira `ADMIN_EMAIL`, `ADMIN_SESSION_KEY` e `ADMIN_INITIAL_CREDENTIAL`. Neste último, cole apenas o objeto JSON que aparece depois de `=`. Cada alteração nas variáveis precisa de um novo deploy para valer. Depois de salvar, faça **Redeploy** do deploy de produção em **Deployments**.

As fotos iniciais em `public/fotos/` vêm das miniaturas públicas dos perfis `@rodrigolima.ph` e `@studio.rodrigolima`. O visualizador aponta para cada publicação. Essas fotos também podem ser substituídas ou removidas pelo painel. A categoria Eventos recebe fotos quando houver material publicado nela.
