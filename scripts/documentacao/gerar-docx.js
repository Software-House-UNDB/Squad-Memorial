// Gera docs/Documentacao-Memorial-Dom-Bosco.docx a partir dos .md de docs/ e dos diagramas já renderizados em PNG.
// Uso: veja gerar.sh (renderiza os diagramas Mermaid e chama este arquivo).
// node gerar-docx.js <pasta docs> <pasta dos PNG> <arquivo .docx>
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, ImageRun, PageBreak, LevelFormat, BorderStyle, Footer, PageNumber, Header, LineRuleType,
} = require('docx');

const DOCS = process.argv[2];
const IMGS = process.argv[3];
const SAIDA = process.argv[4];
const ORDEM = ['README', '01-visao-geral', '02-arquitetura', '03-backend', '04-frontend', '05-dados-e-api',
  '06-fluxos', '07-painel-e-permissoes', '08-operacao', '09-qualidade-e-testes', '10-como-evoluir'];

const OURO = '8C6514';
const GRAFITE = '23211D';
const LARGURA = 9638; // A4 com margens de 2 cm: 11906 - 2 * 1134
const FONTE = 'Arial';
const MONO = 'Consolas';

// ---------------------------------------------------------------- texto em linha
function emLinha(texto, base = {}) {
  const runs = [];
  // links viram só o texto
  texto = texto.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/<br\/?>/g, ' / ');
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let ultimo = 0;
  for (const m of texto.matchAll(re)) {
    if (m.index > ultimo) runs.push(new TextRun({ text: texto.slice(ultimo, m.index), ...base }));
    const t = m[0];
    if (t.startsWith('**')) runs.push(...emLinha(t.slice(2, -2), { ...base, bold: true }));
    else runs.push(new TextRun({ text: t.slice(1, -1), font: MONO, size: (base.size || 21) - 2, color: '5A4A2A', ...(base.bold ? { bold: true } : {}) }));
    ultimo = m.index + t.length;
  }
  if (ultimo < texto.length) runs.push(new TextRun({ text: texto.slice(ultimo), ...base }));
  return runs;
}

// ---------------------------------------------------------------- blocos
function tabela(linhas) {
  const celulas = linhas.map((l) => l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')));
  const n = celulas[0].length;
  // largura proporcional ao texto mais longo de cada coluna (com mínimo)
  const pesos = Array.from({ length: n }, (_, i) =>
    Math.max(8, Math.min(60, Math.max(...celulas.map((r) => (r[i] || '').replace(/[`*]/g, '').length)))));
  const soma = pesos.reduce((a, b) => a + b, 0);
  const larguras = pesos.map((p) => Math.floor((p / soma) * LARGURA));
  larguras[n - 1] += LARGURA - larguras.reduce((a, b) => a + b, 0);
  const borda = { style: BorderStyle.SINGLE, size: 4, color: 'D9CBA8' };
  const rows = celulas.map((r, ri) => new TableRow({
    tableHeader: ri === 0,
    cantSplit: true,
    children: Array.from({ length: n }, (_, ci) => new TableCell({
      width: { size: larguras[ci], type: WidthType.DXA },
      shading: ri === 0 ? { type: ShadingType.CLEAR, fill: 'F4E9CF', color: 'auto' } : (ri % 2 === 0 ? { type: ShadingType.CLEAR, fill: 'FBF8F2', color: 'auto' } : undefined),
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      borders: { top: borda, bottom: borda, left: borda, right: borda },
      children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: emLinha(r[ci] || '', { size: 18, bold: ri === 0 || undefined }) })],
    })),
  }));
  return [new Table({ width: { size: LARGURA, type: WidthType.DXA }, columnWidths: larguras, rows }), new Paragraph({ spacing: { after: 120 } })];
}

function codigo(linhas) {
  return linhas.map((l, i) => new Paragraph({
    spacing: { before: i === 0 ? 80 : 0, after: i === linhas.length - 1 ? 160 : 0, line: 252, lineRule: LineRuleType.AUTO },
    shading: { type: ShadingType.CLEAR, fill: 'F3F1EC', color: 'auto' },
    indent: { left: 120, right: 120 },
    children: [new TextRun({ text: l.length ? l : ' ', font: MONO, size: 17, color: '33302A' })],
  }));
}

function imagem(arquivo) {
  const buf = fs.readFileSync(arquivo);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const maxW = 620, maxH = 820; // px a 96 dpi: ~16,4 cm x 21,7 cm
  const escala = Math.min(maxW / w, maxH / h, 1);
  return new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { before: 120, after: 200, line: 240, lineRule: LineRuleType.AUTO }, keepNext: false,
    children: [new ImageRun({ type: 'png', data: buf, transformation: { width: Math.round(w * escala), height: Math.round(h * escala) } })],
  });
}

let instancia = 0;
function converter(stem, md, capitulo) {
  const out = [];
  const linhas = md.split('\n');
  let i = 0, nImg = 0;
  let anteriorEraItem = false;
  let primeiroTitulo = true;
  while (i < linhas.length) {
    const l = linhas[i];
    // qualquer bloco que não é item (título, tabela, código, parágrafo) encerra a lista: a próxima recomeça do 1
    if (l.trim() && !/^\s*([-*]|\d+\.) /.test(l)) anteriorEraItem = false;
    if (l.startsWith('```')) {
      const lang = l.slice(3).trim();
      const bloco = [];
      i++;
      while (i < linhas.length && !linhas[i].startsWith('```')) bloco.push(linhas[i++]);
      i++;
      if (lang === 'mermaid') {
        nImg++;
        const arq = path.join(IMGS, `${stem}-${nImg}.png`);
        if (fs.existsSync(arq)) out.push(imagem(arq));
      } else out.push(...codigo(bloco));
      continue;
    }
    if (/^\|/.test(l)) {
      const bloco = [];
      while (i < linhas.length && /^\|/.test(linhas[i])) bloco.push(linhas[i++]);
      out.push(...tabela(bloco.filter((b) => !/^\|[\s:|-]+\|$/.test(b))));
      continue;
    }
    const h = l.match(/^(#{1,3}) (.*)$/);
    if (h) {
      let texto = h[2];
      let nivel = h[1].length;
      if (nivel === 1) {
        if (!primeiroTitulo) { i++; continue; }
        primeiroTitulo = false;
        if (capitulo === 0) texto = 'Como usar esta documentação';
        out.push(new Paragraph({ children: [new PageBreak()] }));
        out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(texto)] }));
      } else {
        out.push(new Paragraph({ heading: nivel === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, children: emLinha(texto) }));
      }
      i++;
      continue;
    }
    if (/^---\s*$/.test(l)) { i++; continue; }
    const item = l.match(/^(\s*)([-*]|\d+\.) (\[ \] )?(.*)$/);
    if (item) {
      if (!anteriorEraItem) instancia++;
      anteriorEraItem = true;
      const nivel = item[1].length >= 2 ? 1 : 0;
      const numerado = /\d+\./.test(item[2]);
      let texto = item[4];
      i++;
      // continuação do item (linhas recuadas que não são novo item)
      while (i < linhas.length && /^\s{2,}\S/.test(linhas[i]) && !/^\s*([-*]|\d+\.) /.test(linhas[i])) texto += ' ' + linhas[i++].trim();
      out.push(new Paragraph({
        numbering: { reference: item[3] ? 'caixa' : (numerado ? 'numero' : 'bolinha'), level: nivel, instance: instancia },
        spacing: { after: 60 }, children: emLinha(texto),
      }));
      continue;
    }
    if (l.startsWith('> ')) {
      out.push(new Paragraph({ indent: { left: 360 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'C29A45', space: 8 } }, children: emLinha(l.slice(2), { italics: true }) }));
      i++;
      continue;
    }
    if (!l.trim()) { i++; continue; }
    // parágrafo: junta as linhas até a próxima em branco ou bloco
    let texto = l;
    i++;
    while (i < linhas.length && linhas[i].trim() && !/^(#|\||```|\s*[-*] |\s*\d+\. |> )/.test(linhas[i])) texto += ' ' + linhas[i++].trim();
    out.push(new Paragraph({ spacing: { after: 140 }, children: emLinha(texto) }));
  }
  return out;
}

// ---------------------------------------------------------------- documento
const filhos = [];
const hoje = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

// capa
filhos.push(
  new Paragraph({ spacing: { before: 2600 }, children: [new TextRun({ text: 'MEMORIAL DOM BOSCO', font: FONTE, size: 22, bold: true, color: OURO, characterSpacing: 60 })] }),
  new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: 'Maria Izabel Rodrigues', font: 'Georgia', size: 30, italics: true, color: GRAFITE })] }),
  new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: 'C29A45', space: 12 } }, spacing: { before: 600, after: 300 }, children: [new TextRun({ text: 'Documentação do sistema', font: 'Georgia', size: 60, bold: true, color: GRAFITE })] }),
  new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: 'Como o sistema está organizado, como funciona hoje e como adicionar funcionalidades.', font: FONTE, size: 24, color: '4A463F' })] }),
  new Paragraph({ spacing: { before: 1800 }, children: [new TextRun({ text: 'Totens das 6 salas · check-in pelo celular · painel da equipe · API · infraestrutura', font: FONTE, size: 20, color: '6B655B' })] }),
  new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: `Software House UNDB · Squad Memorial · ${hoje}`, font: FONTE, size: 20, color: '6B655B' })] }),
  new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: 'Fonte: pasta docs/ do repositório (os arquivos .md são a versão de referência).', font: FONTE, size: 18, italics: true, color: '6B655B' })] }),
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Sumário')] }),
);
ORDEM.forEach((stem, cap) => {
  const md = fs.readFileSync(path.join(DOCS, `${stem}.md`), 'utf8').replace(/```[\s\S]*?```/g, '');
  const h1 = cap === 0 ? 'Como usar esta documentação' : md.match(/^# (.*)$/m)[1];
  filhos.push(new Paragraph({ spacing: { before: 140, after: 40 }, keepNext: true, children: [new TextRun({ text: h1, bold: true, size: 22 })] }));
  const h2 = [...md.matchAll(/^## (.*)$/gm)].map((m) => m[1].replace(/`/g, ''));
  if (h2.length) filhos.push(new Paragraph({ indent: { left: 360 }, spacing: { after: 60 }, children: [new TextRun({ text: h2.join(' · '), size: 18, color: '6B655B' })] }));
});

ORDEM.forEach((stem, cap) => {
  let md = fs.readFileSync(path.join(DOCS, `${stem}.md`), 'utf8');
  if (stem === 'README') {
    // no Word a linha "o mesmo conteúdo está em Word" não faz sentido
    md = md.replace(/^O mesmo conteúdo está em Word[\s\S]*?\n\n/m, '');
  }
  filhos.push(...converter(stem, md, cap));
});

const numeracoes = [{
  reference: 'numero',
  levels: [0, 1].map((lv) => ({
    level: lv, format: LevelFormat.DECIMAL, text: `%${lv + 1}.`, alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 400 + lv * 400, hanging: 300 } } },
  })),
}];

const doc = new Document({
  creator: 'Software House UNDB',
  title: 'Documentação do sistema · Memorial Dom Bosco',
  features: { updateFields: true },
  styles: {
    default: { document: { run: { font: FONTE, size: 21, color: GRAFITE }, paragraph: { spacing: { line: 288, lineRule: LineRuleType.AUTO } } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: 'Georgia', size: 40, bold: true, color: GRAFITE },
        paragraph: { spacing: { before: 0, after: 240 }, keepNext: true, outlineLevel: 0,
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C29A45', space: 8 } } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONTE, size: 26, bold: true, color: OURO },
        paragraph: { spacing: { before: 300, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONTE, size: 22, bold: true, color: GRAFITE },
        paragraph: { spacing: { before: 220, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'bolinha', levels: [
        { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } },
        { level: 1, format: LevelFormat.BULLET, text: '◦', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 800, hanging: 260 } } } },
      ] },
      { reference: 'caixa', levels: [
        { level: 0, format: LevelFormat.BULLET, text: '☐', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } },
        { level: 1, format: LevelFormat.BULLET, text: '☐', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 800, hanging: 300 } } } },
      ] },
      ...numeracoes,
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'Memorial Dom Bosco · Documentação do sistema', size: 16, color: '8A8378' })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '8A8378' })] })] }) },
    children: filhos,
  }],
});

Packer.toBuffer(doc).then((b) => { fs.writeFileSync(SAIDA, b); console.log('ok', SAIDA, b.length); });
