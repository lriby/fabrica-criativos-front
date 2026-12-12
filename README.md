# Fábrica de criativos · Nutri no Front

Tela no navegador para criar anúncios estáticos do Front (feed 4:5 e stories 9:16) com o Claude, sempre na identidade da marca.

1. Escolha a **ficha** do que está sendo anunciado (o que é, quando, tema, preço: só fatos confirmados) e a **fase** da campanha (captação, remarketing, última chamada ou coringa). Escreva o pedido e, se quiser, marque estilos; a lupa mostra cada modelo.
2. A fábrica cria 4 criativos, cada um com uma ideia, e um revisor confere as regras (data fora do selo, preço na arte, promessa, clichê...). O que quebra regra volta ao Claude sozinho; o resto aparece no ⚠ do cartão.
3. Ao lado de cada um: **Editar**, **Refazer** (dá para dizer o que mudar), **+4** (2 com o mesmo design e copy nova, 2 com a mesma copy em outro design), **Baixar** e 👍 👎.
4. 👍, 👎 e as correções feitas no editor ensinam a fábrica o seu gosto: vão como exemplo nos próximos pedidos. **Baixar os 👍** salva todos os aprovados e um arquivo com as legendas, com nomes no padrão do lançamento.
5. **+ Novo modelo**: descreva o anúncio (e anexe um print, se tiver) e o Claude desenha um modelo novo na identidade, que você ajusta e salva.

O quadro fica salvo em `Documentos/Fábrica de Criativos`.

**Contexto do Front:** na primeira vez que abre, o Claude de quem usa monta um resumo do Front (o que é a mentoria, método, produtos, provas, tom de voz, objeções) com o que ele já sabe e com o site. Fica salvo só no seu Mac (`Documentos/Fábrica de Criativos/contexto.md`) e vai junto em todo pedido. Na lateral: **Ver e editar** e **Atualizar com o Claude**.

Os criativos saem da assinatura do Claude de quem usa. Não precisa de chave paga.

## Instalar (cole isto no Claude Code)

> Instale a Fábrica de criativos: clone https://github.com/lriby/fabrica-criativos-front em ~/fabrica-criativos-front, copie comando/fabrica.md para ~/.claude/commands/fabrica.md e rode bash ~/fabrica-criativos-front/iniciar.sh.

Depois, para abrir de novo, é só digitar **/fabrica** no Claude Code.

Precisa de: Claude Code, Node.js (`brew install node`) e Google Chrome (para baixar os PNGs). Quando sai versão nova, a fábrica avisa ao abrir e pergunta se quer atualizar.

## Estilos

Conversa de WhatsApp · Lado a lado · App de Notas · Post de texto · Frase de impacto · Ranking com bloqueados · Enquete de stories · Mentores com foto · Ingresso / convite · Meme · Print de resultado · Carrossel · Agenda do dia · Barra de pesquisa · Caixinha de perguntas · Encontro ao vivo, mais os que você criar.
