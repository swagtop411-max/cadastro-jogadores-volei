# Política de Menores — Banco de Dados de Atletas

## Regra: o app é exclusivo para maiores de 18 anos

O Cadastro de Atletas é uma plataforma 18+. Não há cadastro, perfil, equipe ou
apoio para menores de 18 anos. A idade mínima é verificada pela data de
nascimento informada pelo usuário, com a regra: quem completa 18 anos hoje já
é considerado maior de idade.

## Onde a regra é aplicada hoje

- **Cadastro/login (conta.js):** data de nascimento obrigatória, validação 18+
  no cadastro e bloqueio no login quando a data salva indica menos de 18 anos.
- **Cadastro de atleta (cadastro-direto.js / cadastro-atleta.html):** data de
  nascimento obrigatória, 18+ e confirmação por checkbox.
- **Cadastro de equipe (cadastro-equipe.js):** o responsável pela equipe
  informa a data de nascimento e precisa ter 18 anos ou mais.
- **Apoio (apoio.js):** é preciso estar logado e ter 18 anos ou mais para
  enviar uma solicitação de apoio (e pagar o Pix do plano).
- **Perfil (meu-perfil.js):** ao salvar o perfil, uma data de nascimento que
  resulte em menos de 18 anos é recusada — não é possível "rejuvenescer" a
  conta depois do cadastro.
- **Exclusão de conta:** a exclusão apaga os dados do usuário (ver
  `functions/index.js`, `purgeAccount`). Não há retenção especial de dados
  de menores porque menores não devem ter conta no app.

## O que acontece com contas de menores de 18 anos

- **No cadastro:** o cadastro é recusado na hora, com a mensagem de que o
  app é exclusivo para maiores de 18 anos.
- **No login:** se a data de nascimento salva indicar menos de 18 anos, o
  acesso é bloqueado com a mesma mensagem.
- **Cadastro de equipe e apoio:** a solicitação é recusada antes de ser
  enviada.
- **Conta já existente que passe a indicar menos de 18 anos:** o perfil não
  é salvo com essa data. Se um caso desses chegar ao administrador, a conta
  deve ser excluída pelo fluxo de exclusão (o próprio usuário em
  `exclusao-conta.html` ou o administrador), que apaga os dados da conta.

## Limite conhecido (follow-up recomendado)

Hoje a idade é verificada **apenas no cliente** (JavaScript das telas). As
regras do Firestore (`firestore.rules`) não validam idade — um cliente
modificado poderia gravar uma data de nascimento de menor. Recomenda-se, como
próximo passo, uma validação de idade nas regras ou em uma Cloud Function de
cadastro. Até lá, a proteção depende do código das telas.

## ⚠️ Decisão aberta — só o dono do app pode responder

**Manter o app 18+ apenas, ou permitir menores de idade com consentimento
do responsável?**

Nada neste documento decide isso. Se a resposta for permitir menores com
consentimento do responsável, será preciso definir antes de implementar:
idade mínima aceita, como o consentimento é coletado e guardado, o que um
menor pode e não pode fazer no app (publicar, comentar, receber mensagens,
aparecer no ranking), e como os dados dele são tratados e excluídos.
