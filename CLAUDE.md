# Fábrica de criativos do Front

Tela local (Node, sem dependências) que pede anúncios estáticos ao Claude Code do usuário (`claude -p`, sem ferramentas) e mostra num quadro em árvore. Repositório público: não colocar foto de pessoas, dados de alunos nem segredos.

- `servidor.mjs`: tela, regras de copy enviadas ao Claude (REGRAS), montagem dos pedidos (pedido, semelhantes, refazer), quadro salvo em `~/Documents/Fábrica de Criativos/quadro.json`, PNG pelo Chrome headless (`/render`).
- Contexto do Front: `contexto.md` na pasta de dados, montado pelo Claude do usuário (`montarContexto`, só leitura: Read, Glob, Grep, WebFetch, WebSearch) no primeiro uso e por "Atualizar"; entra no prompt de todo pedido. Nunca vai para o repositório.
- `publico/modelos.js`: os 12 modelos (campos que o Claude preenche + desenho). Roda no navegador e no servidor. Elemento editável = `el(ctx, campo, ...)`.
- `publico/modelos.css`: identidade (preto #0B0B0B, verde #b7ff06, Instrument Serif + Barlow). Tudo dentro de `.peca`; a tela da fábrica (`app.css`) não pode usar os mesmos nomes de classe.
- `publico/app.js`: quadro (árvore, arrastar, zoom) e editor (ajustes por formato: `ajustes["feed:0"]`, `ajustes["stories:0"]`).
- Ligar para testar sem mexer no quadro real: `FABRICA_DADOS=<pasta temporária> FABRICA_PORTA=4318 node servidor.mjs`.
- Regras de marca e boas práticas vêm da skill `estaticos-front` do Lucas; ao mudar uma, conferir a outra.
- Atualização: a tela confere o GitHub ao abrir e pergunta se quer atualizar; a lista mostra o título dos commits. Escrever o título do commit em linguagem de uso, para o Vini entender ("Modo escuro na tela", não "refatora app.css").
