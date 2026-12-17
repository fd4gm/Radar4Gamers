# Radar4Gamers — instruções para o Claude

**Antes de qualquer coisa, leia [ESTADO.md](ESTADO.md).** Ele diz o que já existe, o que falta,
as decisões tomadas e onde fica cada coisa. Só abra outros arquivos quando o ESTADO.md
apontar para eles ou quando a tarefa exigir. Não releia o projeto inteiro.

Regras do projeto:

- Ao terminar uma mudança, atualize o ESTADO.md (seções "Feito", "Falta", "Decisões") no mesmo commit.
- Commits em português, curtos. Faça commit e push ao final de cada etapa (o usuário autorizou).
- Site estático em `web/` (sem build, ES modules puros). Não introduza bundler sem motivo forte.
- Coletor em `coletor/` (Node 20+, sem dependências pesadas). Dados em `web/data/`.
- Identidade visual: cores e fontes do Manual de Marca V3 da 4Gamers (ver `web/css/tokens.css`).
- Nunca tente contornar bloqueios anti-robô (verificação de conta, CAPTCHA, Cloudflare) de nenhuma loja.
  Se uma fonte bloquear, registre no ESTADO.md e use a via oficial (API com login) ou deixe a fonte de lado.
