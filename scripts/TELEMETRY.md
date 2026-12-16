# Telemetria automática do perfil

A imagem `assets/telemetry.svg` é gerada por `scripts/update-telemetry.mjs`, usando o layout de `scripts/telemetry-template.svg`. O gerador usa Node.js 24, sem pacotes externos.

## Quando atualiza

- Envio de alterações para a branch `main` deste repositório.
- Envio de alterações para qualquer branch dos outros repositórios que tenham `.github/workflows/notify-profile-telemetry.yml` e o secret `TELEMETRY_TOKEN`.
- Execução manual em Actions → Atualizar telemetria → Run workflow.

Não há agendamento por horário. O aviso dos outros projetos usa `repository_dispatch` com o evento `telemetry-refresh`. Novos repositórios também precisam receber o workflow de aviso; copie `scripts/notify-profile.yml` para `.github/workflows/notify-profile-telemetry.yml` no novo projeto e cadastre o secret.

## Ativação entre repositórios

O token automático de um workflow fica limitado ao próprio repositório. Por isso, o aviso de outro projeto precisa de um token que possa acessar o repositório do perfil.

1. Abra [Personal access tokens](https://github.com/settings/personal-access-tokens/new).
2. Crie um token fine-grained com acesso **somente** a `medeiroslima922-cmyk/medeiroslima922-cmyk` e permissão de repositório **Contents: Read and write**. Defina uma validade e renove o segredo antes de expirar.
3. Em cada outro repositório, abra Settings → Secrets and variables → Actions → New repository secret. Nome: `TELEMETRY_TOKEN`. Valor: o token criado. Nunca coloque o token em código ou no chat.
4. Depois do cadastro, o próximo envio de alterações dispara a atualização. Para testar agora, execute manualmente “Atualizar telemetria” no repositório do perfil.

Com o GitHub CLI instalado e autenticado, o script abaixo cadastra o segredo nos repositórios do proprietário e dispara uma primeira atualização. A entrada do token fica oculta:

```powershell
gh auth login
powershell -ExecutionPolicy Bypass -File .\scripts\configure-telemetry.ps1
```

O script cadastra segredos; não instala workflows em novos repositórios. Somente projetos com o workflow de aviso conseguirão disparar a atualização.

## Repositórios privados

Sem configuração adicional, o painel usa repositórios e linguagens públicos e identifica esse recorte na imagem. As contribuições seguem o calendário que o GitHub disponibilizar ao token usado.

Para incluir repositórios privados, crie outro token fine-grained com **Contents: Read-only** nos repositórios desejados e cadastre-o **somente no repositório do perfil**, como `METRICS_TOKEN`. O gerador publica apenas contagens e percentuais agregados, sem nomes ou código dos projetos privados. Ele conta os repositórios acessíveis a esse token; não presume acesso à conta inteira.

O script de configuração também aceita esse segundo segredo:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\configure-telemetry.ps1 -IncludePrivateMetrics
```

## Dados e validação

O gerador pagina os repositórios, soma os bytes por linguagem e usa o calendário real de contribuições para construir os totais mensais do ano corrente. Os percentuais exibidos somam 100%. Os números de projetos em destaque e demonstrações são derivados do README.

As animações são apenas apresentação. Os números mudam quando o workflow consulta novamente o GitHub. A indexação do GitHub e o cache da imagem podem atrasar a exibição; um push não implica atualização instantânea dos dados de origem. Commits locais sem push não disparam workflows.

Se a API falhar, a execução falha sem publicar novos valores e preserva a última imagem no Git. A automação salva somente a imagem e seu texto alternativo no README, com o token automático do próprio perfil, evitando execuções recursivas. Em caso de conflito de commits, não há force push: corrija o conflito e execute novamente.

Execute os testes com:

```powershell
node --test scripts/update-telemetry.test.mjs
```

Documentação oficial: [GITHUB_TOKEN](https://docs.github.com/en/actions/concepts/security/github_token) e [repository_dispatch](https://docs.github.com/en/rest/repos/repos#create-a-repository-dispatch-event).
