# Fábrica de criativos do Front

Tela local (Node, sem dependências) que pede anúncios estáticos ao Claude Code do usuário (`claude -p`, sem ferramentas) e mostra num quadro em árvore. Repositório público: não colocar foto de pessoas, dados de alunos nem segredos.

- `regras.md`: regras de copy e de marca, fonte única. Vai em todo pedido e a skill `estaticos-front` do Lucas aponta para ele. Mudou uma regra: mudar aqui (e, se for regra que o revisor confere, em `publico/revisor.js`).
- `servidor.mjs`: montagem dos pedidos (pedido, semelhantes = 2 mesmo design + 2 mesma copy, refazer com direção), ficha e fase no prompt, gosto de quem usa (👍 👎 e correções, `aprendizado.json`), revisão automática dos graves, modelos criados na tela, PNG pelo Chrome headless (`/render`). Modelo do Claude: `opus`, com volta ao padrão se a assinatura não tiver (`FABRICA_MODELO` troca).
- Pasta de dados `~/Documents/Fábrica de Criativos`: `quadro.json`, `fichas.json`, `aprendizado.json`, `contexto.md`, `modelos/<id>.json` (modelos criados na tela). Nada disso vai para o repositório.
- Contexto do Front: `contexto.md` na pasta de dados, montado pelo Claude do usuário (`montarContexto`, só leitura: Read, Glob, Grep, WebFetch, WebSearch) no primeiro uso e por "Atualizar"; entra no prompt de todo pedido. Nunca vai para o repositório.
- `publico/modelos.js`: os 16 modelos de fábrica (campos que o Claude preenche + desenho) e o motor dos modelos criados na tela (HTML com marcações `{{campo}}`, CSS preso a `.m-<id>`, limpo de script). Roda no navegador e no servidor. Elemento editável = `el(ctx, campo, ...)` ou `data-campo`.
- `publico/revisor.js`: confere cada criativo contra as regras (grave = o servidor pede correção ao Claude uma vez; atenção = só avisa no cartão e no editor). Roda nos dois lados.
- `publico/modelos.css`: identidade (preto #0B0B0B, verde #b7ff06, Instrument Serif + Barlow). Tudo dentro de `.peca`; a tela da fábrica (`app.css`) não pode usar os mesmos nomes de classe.
- `publico/app.js`: quadro (árvore, arrastar, zoom) e editor (ajustes por formato: `ajustes["feed:0"]`, `ajustes["stories:0"]`).
- Ligar para testar sem mexer no quadro real: `FABRICA_DADOS=<pasta temporária> FABRICA_PORTA=4318 node servidor.mjs`.
- Atualização: a tela confere o GitHub ao abrir e pergunta se quer atualizar; a lista mostra o título dos commits. Escrever o título do commit em linguagem de uso, para o Vini entender ("Modo escuro na tela", não "refatora app.css").
