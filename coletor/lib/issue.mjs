// Lê o corpo de uma issue criada por formulário do GitHub ("### Rótulo\n\nvalor").
export function lerFormularioIssue(corpo = '') {
  const campos = {};
  const partes = String(corpo).split(/^###\s+/m).slice(1);
  for (const p of partes) {
    const [rotulo, ...resto] = p.split(/\r?\n/);
    let valor = resto.join('\n').trim();
    if (valor === '_No response_' || valor === '_Sem resposta_') valor = '';
    campos[rotulo.trim().toLowerCase()] = valor;
  }
  return campos;
}

/** Pega um campo pelo começo do rótulo (ex.: "produto" casa "produto (id)"). */
export function campo(campos, ...inicios) {
  for (const ini of inicios) {
    const k = Object.keys(campos).find((c) => c.startsWith(ini.toLowerCase()));
    if (k && campos[k]) return campos[k];
  }
  return '';
}

export function lerArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    }
  }
  return out;
}
