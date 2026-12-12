# Fábrica de criativos · Nutri no Front

Tela no navegador para criar anúncios estáticos do Front (feed 4:5 e stories 9:16) com o Claude, sempre na identidade da marca.

1. Escreva o pedido e, se quiser, marque um ou mais estilos (sem marcar, o Claude escolhe).
2. A fábrica cria 4 criativos, cada um com um estilo e um ângulo.
3. Ao lado de cada um: **Editar** (texto, posição, tamanho), **Refazer** (troca só aquele), **+4** (mesma ideia, 4 criativos bem diferentes, saindo daquele como galhos) e **Baixar** (PNG de feed e de stories).
4. Dá para abrir galhos sem limite. O quadro fica salvo em `Documentos/Fábrica de Criativos`.

**Contexto do Front:** na primeira vez que abre, o Claude de quem usa monta um resumo do Front (o que é a mentoria, método, produtos, provas, tom de voz, objeções) com o que ele já sabe e com o site. Fica salvo só no seu Mac (`Documentos/Fábrica de Criativos/contexto.md`) e vai junto em todo pedido. Na lateral: **Ver e editar** e **Atualizar com o Claude**.

Os criativos saem da assinatura do Claude de quem usa. Não precisa de chave paga.

## Instalar (cole isto no Claude Code)

> Instale a Fábrica de criativos: clone https://github.com/lriby/fabrica-criativos-front em ~/fabrica-criativos-front, copie comando/fabrica.md para ~/.claude/commands/fabrica.md e rode bash ~/fabrica-criativos-front/iniciar.sh.

Depois, para abrir de novo, é só digitar **/fabrica** no Claude Code.

Precisa de: Claude Code, Node.js (`brew install node`) e Google Chrome (para baixar os PNGs). Quando sai versão nova, a fábrica avisa ao abrir e pergunta se quer atualizar.

## Estilos

Conversa de WhatsApp · Lado a lado · App de Notas · Post de texto · Frase de impacto · Ranking com bloqueados · Enquete de stories · Mentores com foto · Ingresso / convite · Meme · Print de resultado · Carrossel
