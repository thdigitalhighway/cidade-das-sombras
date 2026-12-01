# Cidade das Sombras

MVP de RPG social vampírico inspirado em *Mafia Wars* e no universo de *World of Darkness*.  
Crie um Cainita, escolha facção e clã, dispute distritos da cidade com sangue, influência e recursos.

Tudo roda **no navegador**, sem servidor de backend. O progresso é salvo no `localStorage`.

## Como rodar localmente

### Opção 1 — Abrir o arquivo (sem servidor)

1. Clone ou baixe este repositório.
2. Abra o arquivo `index.html` no navegador (duplo clique ou arraste para a janela).
3. Pronto — o jogo funciona via `file://`.

### Opção 2 — Servidor estático simples

Se preferir um servidor local:

```bash
# Python 3
python3 -m http.server 8765

# ou Node (se tiver npx)
npx --yes serve -p 8765
```

Depois acesse `http://localhost:8765` no navegador.

## Como publicar no GitHub Pages

1. Crie um repositório no GitHub e faça push deste projeto para a branch `main`.
2. No GitHub, abra o repositório → **Settings** → **Pages**.
3. Em **Build and deployment** → **Source**, escolha **Deploy from a branch**.
4. Em **Branch**, selecione `main` e a pasta `/ (root)`.
5. Clique em **Save**.
6. Aguarde alguns minutos. O site ficará em:

   `https://<seu-usuario>.github.io/<nome-do-repositorio>/`

> Dica: o arquivo principal precisa se chamar `index.html` na raiz (já está assim).

## Estrutura do projeto

```
/
├── index.html      # Página principal (UI)
├── css/style.css   # Tema gótico escuro + responsivo
├── js/game.js      # Mecânicas, save e tutorial
└── README.md       # Este arquivo
```

## Mecânicas do MVP

- Tela inicial só com o nome + **Entrar Rápido (Teste)**
- Após o tutorial: apresentação de cada facção e de cada clã (com bônus), depois a escolha de lealdade
- Sangue que regenera sozinho (com teto de catch-up offline)
- Ações: caçar, aumentar influência (com cooldown)
- Distritos com dono de facção e ataques (sucesso/falha com custo)
- **Rivais NPC**: facções rivais atacam/reconquistam distritos periodicamente (alerta no mapa + log)
- Bônus passivos por clã
- Renda passiva dos distritos controlados
- Log de eventos (Crônicas da Noite)
- Salvamento automático no `localStorage`
- Botão **Recomeçar** para limpar o progresso
- Tutorial guiado em passos + meta de conquistar 1 distrito

## Créditos / aviso

Projeto fan-made para fins educacionais e de diversão.  
*World of Darkness*, Camarilla, Sabbat, Anarch e nomes de clãs são marcas/propriedade de seus respectivos detentores. Este jogo não é afiliado oficialmente.
