// DESATIVADO (item 3 — unificação do cadastro de atleta).
//
// O modal legado de cadastro de atleta que vivia neste arquivo foi
// desativado: havia dois caminhos de cadastro divergentes (este modal e o
// formulário de cadastro-atleta.html + cadastro-direto.js). O caminho único
// agora é cadastro-atleta.html + cadastro-direto.js, que exige login e
// verificação de 18 anos (data de nascimento + confirmação), na mesma regra
// de conta.js.
//
// Este arquivo permanece apenas para não quebrar a referência de script em
// index.html: ele não abre mais nenhum modal, não lê nenhum campo e não
// envia nenhum cadastro. Qualquer chamada antiga a abrirCadastro() é
// redirecionada para o formulário único.
export function abrirCadastro() {
  window.location.assign("cadastro-atleta.html");
}
