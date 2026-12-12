/**
 * Testes de ponta a ponta (Playwright) contra o sistema completo, com o conteúdo de exemplo:
 *
 *   docker compose exec backend python manage.py carregar_exemplo --limpar
 *   URL=http://localhost:8080/ npm run test:e2e
 *
 * Roda em 1600 × 900 e 1920 × 1080. Cada execução faz um check-in de teste ("Teste E2E …",
 * e-mail @exemplo.invalid); apague-os no admin se quiser. O código de confirmação do check-in é lido dos
 * e-mails que o backend imprime no log (EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend, o do
 * .env.example): EMAILS_CMD é o comando que mostra esse log (padrão: docker compose logs backend). CHROME=/caminho/do/chrome usa outro
 * navegador. IGNORAR_CERT=1 aceita certificado autoassinado (teste local do docker-compose.prod.yml).
 * Capturas em .impeccable/review/e2e/.
 */
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.env.URL ?? 'http://localhost:8080/').replace(/\/?$/, '/');
const ORIGEM = new URL(BASE).origin;
const CAPTURAS = new URL('../.impeccable/review/e2e/', import.meta.url).pathname;
const TELAS = [[1600, 900], [1920, 1080]];
mkdirSync(CAPTURAS, { recursive: true });

let ok = 0;
const falhas = [];
const erros = [];
const externos = new Set();

const EMAILS_CMD = process.env.EMAILS_CMD ?? 'docker compose logs --no-log-prefix --since 10m backend';

/** O último código de confirmação enviado a `email`, lido do log do backend (espera até 15 s). */
async function codigoDoEmail(email) {
  const padrao = new RegExp(`To: ${email.replace(/[.+]/g, '\\$&')}[\\s\\S]*?confirmação é: (\\d{6})`, 'g');
  for (let i = 0; i < 30; i++) {
    const texto = execSync(EMAILS_CMD, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    const achados = [...texto.matchAll(padrao)];
    if (achados.length) return achados.at(-1)[1];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`código de confirmação não encontrado no log (${EMAILS_CMD})`);
}

function confere(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function verificar(nome, fn) {
  try {
    await fn();
    ok++;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    falhas.push(`${nome}: ${e.message.split('\n')[0]}`);
    console.log(`  ✗ ${nome}\n      ${e.message.split('\n')[0]}`);
  }
}

const navegador = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  // o service worker não registra com erro de certificado, mesmo com ignoreHTTPSErrors no contexto
  args: process.env.IGNORAR_CERT === '1' ? ['--ignore-certificate-errors'] : [],
});
const CERT = { ignoreHTTPSErrors: process.env.IGNORAR_CERT === '1' };

async function novaPagina(ctx, rotulo) {
  const p = await ctx.newPage();
  p.on('console', (m) => {
    if (m.type() !== 'error') return;
    // o 400 do código errado que o teste do check-in digita de propósito
    if (m.location().url.endsWith('/api/memorial/checkin/') && m.text().includes('status of 400')) return;
    erros.push(`[${rotulo}] ${m.text()}`);
  });
  p.on('pageerror', (e) => erros.push(`[${rotulo}] ${e.message}`));
  return p;
}

/** Abre o totem: "sala=N&..." vira /sala/N?..., como o navegador quiosque abre. */
async function abrir(p, query) {
  const m = /^sala=(\d+)&?(.*)$/.exec(query);
  await p.goto(m ? `${BASE}sala/${m[1]}?semtelacheia${m[2] ? `&${m[2]}` : ''}` : `${BASE}?semtelacheia&${query}`);
  await p.locator('.tt-h1, .tt-eyb').first().waitFor();
}

/** Espera a grade de resultados corresponder ao filtro atual (sai do estado "defasada"). */
async function resultados(p) {
  await p.locator('.tt-pessoas:not(.is-defasada)').waitFor();
}

/** Digita no teclado virtual da Sala 06 (aba Colegas), tecla por tecla. */
async function digitar(p, texto) {
  await p.locator('input[type=search]').click();
  for (const c of texto) await p.locator(`.m-teclado [aria-label="${c === ' ' ? 'Espaço' : c.toUpperCase()}"]`).click();
}

for (const [w, h] of TELAS) {
  console.log(`\n${w} × ${h}`);
  const ctx = await navegador.newContext({ ...CERT, viewport: { width: w, height: h } });
  ctx.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(ORIGEM) && !u.startsWith('data:') && !u.startsWith('blob:')) externos.add(u);
  });
  const p = await novaPagina(ctx, `${w}`);
  const foto = (n) => p.screenshot({ path: `${CAPTURAS}${w}-${n}.png` });

  // ---------------------------------------------------------------- salas pela URL
  const NOMES = ['Fundação', 'Diretores', 'Educadores', 'Artes', 'Esportes', 'Alunos'];
  for (let n = 1; n <= 6; n++) {
    await verificar(`sala ${n} abre por /sala/${n}`, async () => {
      await abrir(p, `sala=${n}`);
      confere((await p.locator('.tt-cab__n').innerText()) === `Sala 0${n} de 06`, 'percurso errado');
      confere((await p.locator('.tt-cab__sala b').innerText()) === NOMES[n - 1], 'nome da sala errado');
      confere((await p.getByRole('tab', { name: /Apresentação/ }).getAttribute('aria-selected')) === 'true', 'deveria abrir na Apresentação');
      // Sala 06 tem Colegas; a de Artes (4), a aba exclusiva Ópera; a Fundação (1), Informativos
      confere((await p.getByRole('tab').count()) === ([1, 4, 6].includes(n) ? 5 : 4), `sala ${n}: número de abas`);
      await foto(`sala${n}`);
    });
  }

  await verificar('a sala fica guardada sem a query (PWA instalado)', async () => {
    await p.goto(`${BASE}?semtelacheia`);
    await p.locator('.tt-cab__n').waitFor();
    confere((await p.locator('.tt-cab__n').innerText()) === 'Sala 06 de 06', 'não lembrou a sala');
  });

  // ---------------------------------------------------------------- linha do tempo
  await verificar('linha do tempo: 7 marcos, troca por toque e pelas setas', async () => {
    await abrir(p, 'sala=1');
    await p.getByRole('tab', { name: /Linha do tempo/ }).click();
    confere((await p.locator('.tt-dec').count()) === 7, '7 marcos esperados');
    confere((await p.locator('.tt-painel .tt-eyb').innerText()).includes('1 DE 7'), 'abre no primeiro marco');
    await p.locator('.tt-dec').nth(3).click();
    confere((await p.locator('.tt-painel .tt-eyb').innerText()).includes('4 DE 7'), 'toque no marco não mudou');
    confere((await p.locator('.tt-painel__tit').innerText()).length > 0, 'painel sem título');
    await p.getByRole('button', { name: 'Próxima década' }).click();
    confere((await p.locator('.tt-painel .tt-eyb').innerText()).includes('5 DE 7'), 'seta não avançou');
    await foto('linha-do-tempo');
  });

  await verificar('a aba Marcos não existe mais (linha do tempo e atalhos)', async () => {
    await abrir(p, 'sala=1');
    confere((await p.getByRole('tab', { name: /Marcos/ }).count()) === 0, 'aba Marcos ainda aparece');
    confere((await p.locator('.tt-atalho', { hasText: 'Marcos' }).count()) === 0, 'atalho Marcos ainda aparece');
    confere((await p.locator('.tt-atalho').count()) === 2, 'esperados 2 atalhos (Linha do tempo e Fotos)');
  });

  // ---------------------------------------------------------------- fotos
  await verificar('grade de fotos rola na vertical', async () => {
    await abrir(p, 'sala=1');
    await p.getByRole('tab', { name: /Fotos/ }).click();
    const cont = p.locator('.tt-galeria__cont');
    const grade = p.locator('.tt-galeria__grade');
    // a rolagem é animada: espera o contador chegar (ou desiste em 3 s e a asserção seguinte acusa)
    const ateMostrar = (texto) =>
      p.waitForFunction((t) => document.querySelector('.tt-galeria__cont')?.textContent.includes(t), texto, { timeout: 3000 }).catch(() => {});
    confere((await cont.innerText()).includes('mostrando 1 a 8'), `início: ${await cont.innerText()}`);
    // o bloco inteiro está na grade (o total vem do próprio contador: "21 fotos · mostrando 1 a 8")
    const total = Number.parseInt(await cont.innerText(), 10);
    confere(total > 8 && (await p.locator('.tt-galeria__grade .m-pol').count()) === total, `a grade deveria ter o bloco inteiro: ${await cont.innerText()}`);
    const rola = await grade.evaluate((g) => g.scrollHeight > g.clientHeight + 1);
    confere(rola, 'a grade não tem o que rolar');
    const saiuDoTopo = () =>
      p.waitForFunction(() => !document.querySelector('.tt-galeria__cont')?.textContent.includes('mostrando 1 a'), null, { timeout: 3000 }).catch(() => {});
    // roda do mouse
    await grade.hover();
    await p.mouse.wheel(0, 600);
    await saiuDoTopo();
    confere(!(await cont.innerText()).includes('mostrando 1 a'), `depois da roda: ${await cont.innerText()}`);
    // seta para cima volta ao topo; a de baixo desce de novo
    await p.getByRole('button', { name: 'Fotos anteriores' }).click();
    await ateMostrar('mostrando 1 a');
    confere((await cont.innerText()).includes('mostrando 1 a 8'), `seta para cima: ${await cont.innerText()}`);
    await p.getByRole('button', { name: 'Mais fotos' }).click();
    await saiuDoTopo();
    confere(!(await cont.innerText()).includes('mostrando 1 a'), `seta para baixo: ${await cont.innerText()}`);
    await p.locator('.tt-per__lista button', { hasText: '1978 – 1987' }).click();
    confere((await p.locator('.tt-galeria__cab h2').innerText()) === '1978 – 1987', 'bloco não mudou');
    confere((await grade.evaluate((g) => g.scrollTop)) === 0, 'período novo deveria começar do topo');
  });

  await verificar('foto ampliada com setas', async () => {
    await p.locator('.m-pol').nth(7).click();
    const leg = p.locator('.m-ov__leg small');
    confere(/FOTO 8 DE \d+/.test(await leg.innerText()), await leg.innerText());
    await p.getByRole('button', { name: 'Próxima foto' }).click();
    confere(/FOTO 9 DE \d+/.test(await leg.innerText()), await leg.innerText());
    await foto('foto-ampliada');
    await p.getByRole('button', { name: 'Fechar' }).click();
    await p
      .waitForFunction(() => document.querySelector('.tt-galeria__cont')?.textContent.includes('a 12'), null, { timeout: 3000 })
      .catch(() => {});
    const cont = await p.locator('.tt-galeria__cont').innerText();
    confere(cont.includes('a 12'), `a grade deveria mostrar a última foto vista: ${cont}`);
  });

  // ---------------------------------------------------------------- vídeo e inatividade
  await verificar('aba Vídeos mostra o aviso "em produção"', async () => {
    await abrir(p, 'sala=2');
    await p.getByRole('tab', { name: /Vídeos/ }).click();
    await p.locator('.tt-embreve').waitFor();
    confere((await p.locator('.tt-embreve__tit').innerText()) === 'Vídeos em produção', 'título do aviso');
    confere((await p.locator('.tt-destaque').count()) === 0, 'o player não deveria aparecer');
    await foto('videos-em-producao');
  });

  // Com VIDEOS_EM_CONSTRUCAO = false (config/recursos.ts), rode com VIDEOS_PRONTOS=1 para testar o player.
  if (process.env.VIDEOS_PRONTOS === '1') await verificar('vídeo toca no overlay e não dispara o aviso de inatividade', async () => {
    await abrir(p, 'sala=2&aviso=3&contagem=3');
    await p.getByRole('tab', { name: /Vídeos/ }).click();
    await p.locator('.tt-destaque').click();
    await p.waitForFunction(() => (document.querySelector('.m-ov video')?.currentTime ?? 0) > 0.5, null, { timeout: 8000 });
    await p.waitForTimeout(4500); // mais que o aviso de 3 s
    confere(!(await p.locator('.t-aviso').isVisible()), 'aviso apareceu com o vídeo tocando');
    confere(await p.evaluate(() => !document.querySelector('.m-ov video').paused), 'vídeo parou');
    await foto('video');
    await p.getByRole('button', { name: 'Pausar' }).click();
    await p.locator('.t-aviso').waitFor({ timeout: 6000 });
  });

  // Não depende do teste do vídeo (que só roda com VIDEOS_PRONTOS=1): abre a sala com aviso curto.
  await verificar('inatividade volta ao início da sala', async () => {
    await abrir(p, 'sala=2&aviso=3&contagem=3');
    await p.getByRole('tab', { name: /Linha do tempo/ }).click();
    await p.locator('.t-aviso').waitFor({ timeout: 8000 });
    await p.locator('.t-aviso').waitFor({ state: 'detached', timeout: 8000 });
    confere(await p.getByRole('tab', { name: /Apresentação/ }).getAttribute('aria-selected') === 'true', 'não voltou para a Apresentação');
    confere((await p.locator('.m-ov').count()) === 0, 'overlay continuou aberto');
  });

  // ---------------------------------------------------------------- Voltar do Android
  await verificar('Voltar fecha o overlay e não sai do app', async () => {
    await abrir(p, 'sala=3');
    await p.getByRole('tab', { name: /Fotos/ }).click();
    await p.locator('.m-pol').first().click();
    await p.locator('.m-ov').waitFor();
    await p.goBack();
    await p.locator('.m-ov').waitFor({ state: 'detached' });
    await p.goBack();
    await p.goBack();
    confere(p.url().startsWith(BASE), `saiu do app: ${p.url()}`);
    // espera a tela assentar depois do último Voltar (ler na hora às vezes pegava a troca no meio)
    const ficou = await p.locator('.tt-cab__n', { hasText: 'Sala 03 de 06' }).waitFor({ timeout: 5000 }).then(() => true, () => false);
    confere(ficou, 'perdeu a sala');
  });

  // ---------------------------------------------------------------- Sala 06 · aba Colegas
  await verificar('Sala 01: aba Informativos (fundadores e diretores) antes de Fotos, por década', async () => {
    await abrir(p, 'sala=2');
    confere((await p.getByRole('tab', { name: 'Informativos' }).count()) === 0, 'Informativos é só da Sala 01');
    await abrir(p, 'sala=1');
    const abas = await p.locator('.tt-abas [role=tab]').allInnerTexts();
    confere(abas.map((a) => a.trim()).join('|') === 'Apresentação|Linha do tempo|Informativos|Fotos|Vídeos', `abas: ${abas}`);
    await p.getByRole('tab', { name: 'Informativos' }).click();
    await p.locator('.tt-galeria[aria-label^="Informativos de"]').waitFor();
    confere((await p.locator('.tt-per__rot').innerText()) === 'DÉCADAS', 'Informativos é por década');
    confere((await p.locator('.tt-fotos--opera').count()) === 0, 'Informativos usa o visual de Fotos');
    const rotulos = await p.locator('.tt-per__lista button .num:not(small)').allInnerTexts();
    confere(rotulos[0] === '1958 – 1969' && rotulos.slice(1).every((r) => r.slice(3, 4) === '0'), `décadas: ${rotulos}`);
    confere(/fundadores e diretores/i.test(await p.locator('.tt-rod__dica').innerText()), 'dica do rodapé');
    await p.locator('.tt-per__lista button', { hasText: '1970 – 1979' }).click();
    await p.locator('.tt-galeria__grade .m-pol', { hasText: 'Posse da segunda diretoria' }).click();
    await p.locator('.m-ov__leg', { hasText: 'Posse da segunda diretoria' }).waitFor();
    await p.locator('.m-ov__fechar').click();
    await p.locator('.m-ov').waitFor({ state: 'detached' });
    await p.screenshot({ path: `${CAPTURAS}${w}-informativos.png` });
    // o álbum não aparece em Fotos (que continua em blocos de 10 anos)
    await p.getByRole('tab', { name: 'Fotos', exact: true }).click();
    await p.locator('.tt-galeria[aria-label^="Fotos de"]').waitFor();
    confere((await p.locator('.tt-per__rot').innerText()) === 'BLOCOS DE 10 ANOS', 'Fotos continua em blocos de 10 anos');
    const api = await p.evaluate(async () => (await (await fetch('/api/memorial/sala/1/')).json()));
    confere(!api.fotos.some((f) => /fundadores na inauguração/.test(f.legenda)) && api.informativos.length === 8, 'álbum separado de Fotos');
  });

  await verificar('Sala 01 · Informativos: jornal em PDF abre no leitor (virar, ampliar, pinça, miniaturas), no toque', async () => {
    for (const [tw, th] of [[1920, 1080], [1080, 1920]]) {
      const tctx = await navegador.newContext({ ...CERT, viewport: { width: tw, height: th }, hasTouch: true });
      const t = await novaPagina(tctx, `leitor ${tw}`);
      const pdfs = [];
      t.on('request', (r) => /\.pdf($|\?)/i.test(r.url()) && pdfs.push(r.url()));
      const deitado = tw > th;
      await abrir(t, 'sala=1');
      await t.getByRole('tab', { name: 'Informativos' }).tap();
      await t.locator('.tt-per__lista button', { hasText: '1990 – 1999' }).tap();
      await t.locator('.tt-galeria__cont', { hasText: '2 edições · 1 foto' }).waitFor();
      confere((await t.locator('.tt-per__lista button.is-ativo small').innerText()) === '3 itens', 'contagem curta na década');
      // a foto do mesmo período continua abrindo ampliada, sem os jornais no meio
      await t.locator('.tt-galeria__grade .m-pol:not(.m-pub)').first().tap();
      confere(/FOTO 1 DE 1/.test(await t.locator('.m-ov__leg small').innerText()), 'a foto ampliada conta só as fotos');
      await t.locator('.m-ov__fechar').tap();
      await t.locator('.m-ov').waitFor({ state: 'detached' });

      await t.getByRole('button', { name: /^Ler Informativo de exemplo · Outubro/ }).tap();
      const info = t.locator('.m-leitor__info small');
      await info.filter({ hasText: 'PÁGINA 1 DE 4' }).waitFor();
      confere((await t.locator('.m-leitor__folha').count()) === 1, 'a capa abre sozinha');
      await t.waitForTimeout(500); // o overlay entra com fade e a página carrega
      await t.screenshot({ path: `${CAPTURAS}leitor-${tw}x${th}-capa.png` });
      // arrastar para a esquerda vira a página (deitado, as páginas em pé vão aos pares)
      const area = await t.locator('.m-leitor__gestos').boundingBox();
      const cdp = await tctx.newCDPSession(t);
      // o Chrome descarta o primeiro toque depois de um arraste sintético (CDP), até numa página em branco:
      // um toque no título, que não faz nada, "assenta" o gesto antes do próximo toque de verdade
      const toque = async (type, pontos) => {
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pontos });
        if (type === 'touchEnd') await t.locator('.m-leitor__cab').tap();
      };
      const cx = area.x + area.width / 2;
      const cy = area.y + area.height / 2;
      await toque('touchStart', [{ x: cx + 200, y: cy, id: 1 }]);
      for (const d of [150, 50, -50, -150]) await toque('touchMove', [{ x: cx + d, y: cy, id: 1 }]);
      await toque('touchEnd', []);
      await info.filter({ hasText: deitado ? 'PÁGINAS 2–3 DE 4' : 'PÁGINA 2 DE 4' }).waitFor();
      confere((await t.locator('.m-leitor__folha').count()) === (deitado ? 2 : 1), 'revista aberta só deitado');
      await t.screenshot({ path: `${CAPTURAS}leitor-${tw}x${th}-paginas.png` });
      // dois toques ampliam; com zoom, arrastar passeia pela página em vez de virar
      await t.touchscreen.tap(cx, cy);
      await t.waitForTimeout(80);
      await t.touchscreen.tap(cx, cy);
      await t.locator('.m-leitor__zoom span', { hasText: '250%' }).waitFor();
      await toque('touchStart', [{ x: cx + 150, y: cy, id: 1 }]);
      for (const d of [100, 0, -100]) await toque('touchMove', [{ x: cx + d, y: cy, id: 1 }]);
      await toque('touchEnd', []);
      await t.waitForTimeout(300);
      confere((await info.innerText()).startsWith(deitado ? 'PÁGINAS 2–3' : 'PÁGINA 2 '), 'com zoom o arraste não vira a página');
      await t.screenshot({ path: `${CAPTURAS}leitor-${tw}x${th}-zoom.png` });
      await t.getByRole('button', { name: 'Reduzir' }).tap();
      await t.getByRole('button', { name: 'Reduzir' }).tap();
      await t.locator('.m-leitor__zoom span', { hasText: '100%' }).waitFor();
      // pinça abre o zoom
      await toque('touchStart', [{ x: cx - 40, y: cy, id: 1 }, { x: cx + 40, y: cy, id: 2 }]);
      for (const d of [80, 140, 200]) await toque('touchMove', [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }]);
      await toque('touchEnd', []);
      const escala = Number.parseInt(await t.locator('.m-leitor__zoom span').innerText(), 10);
      confere(escala > 150, `a pinça ampliou só até ${escala}%`);
      // a miniatura leva direto à página; a última não tem "próxima"
      await t.getByRole('button', { name: 'Página 4', exact: true }).tap();
      await info.filter({ hasText: 'PÁGINA 4 DE 4' }).waitFor();
      confere(await t.getByRole('button', { name: 'Próxima página' }).isDisabled(), 'última página sem próxima');
      confere((await t.locator('.m-leitor__zoom span').innerText()) === '100%', 'página nova abre sem zoom');
      // Voltar do Android fecha o leitor e fica na mesma década
      await t.goBack();
      await t.locator('.m-leitor').waitFor({ state: 'detached' });
      confere((await t.locator('.tt-per__lista button.is-ativo .num').first().innerText()) === '1990 – 1999', 'voltou para a década');
      confere(pdfs.length === 0, `o totem baixou PDF: ${pdfs}`);
      await tctx.close();
    }
  });

  await verificar('Sala de Artes: aba exclusiva Ópera, por década, ao lado de Fotos', async () => {
    await abrir(p, 'sala=1');
    confere((await p.getByRole('tab', { name: 'Ópera' }).count()) === 0, 'a Ópera é só da Sala de Artes');
    await abrir(p, 'sala=4');
    const abas = await p.locator('.tt-abas [role=tab]').allInnerTexts();
    confere(abas.map((a) => a.trim()).join('|') === 'Apresentação|Linha do tempo|Fotos|Ópera|Vídeos', `abas: ${abas}`);
    await p.getByRole('tab', { name: 'Ópera' }).click();
    await p.locator('.tt-fotos--opera .tt-opera__selo').first().waitFor();
    confere((await p.locator('.tt-per__rot').innerText()) === 'DÉCADAS', 'a Ópera é por década');
    const rotulos = await p.locator('.tt-per__lista button .num:not(small)').allInnerTexts();
    confere(rotulos[0] === '1958 – 1969' && rotulos.slice(1).every((r) => r.slice(3, 4) === '0'), `décadas: ${rotulos}`);
    await p.locator('.tt-per__lista button', { hasText: '1980 – 1989' }).click();
    await p.locator('.tt-galeria__grade .m-pol', { hasText: 'O Guarani' }).click();
    await p.locator('.m-ov__leg', { hasText: 'Trecho de O Guarani' }).waitFor();
    await p.screenshot({ path: `${CAPTURAS}${w}-opera-ampliada.png` });
    await p.locator('.m-ov__fechar').click();
    await p.locator('.m-ov').waitFor({ state: 'detached' });
    await p.screenshot({ path: `${CAPTURAS}${w}-opera.png` });
    // as fotos da Ópera não aparecem em Fotos
    await p.getByRole('tab', { name: 'Fotos', exact: true }).click();
    await p.locator('.tt-fotos:not(.tt-fotos--opera)').waitFor();
    confere((await p.locator('.tt-per__rot').innerText()) === 'BLOCOS DE 10 ANOS', 'Fotos continua em blocos de 10 anos');
    const api = await p.evaluate(async () => (await (await fetch('/api/memorial/sala/4/')).json()));
    confere(!api.fotos.some((f) => /Guarani/.test(f.legenda)) && api.opera.length > 0, 'Ópera separada de Fotos');
  });

  await verificar('Sala 06: fotos dos ex-alunos na aba Fotos, por década', async () => {
    await abrir(p, 'sala=6');
    await p.getByRole('tab', { name: /Fotos/ }).click();
    confere((await p.locator('.tt-per__rot').innerText()) === 'DÉCADAS', 'a lista deveria se chamar Décadas');
    const rotulos = await p.locator('.tt-per__lista button .num:not(small)').allInnerTexts();
    confere(rotulos.length > 0 && rotulos.every((r) => /^\d{4} – \d{4}$/.test(r)), `rótulos: ${rotulos}`);
    // décadas como os chips da busca: 1958 – 1969, depois 1970 – 1979 … (a última termina no ano atual)
    confere(rotulos.slice(1).every((r) => r.slice(3, 4) === '0'), `não são décadas: ${rotulos}`);
    // a foto que a Ana Beatriz (1998) enviou no check-in de exemplo fica nos anos 90
    await p.locator('.tt-per__lista button', { hasText: '1990 – 1999' }).click();
    await p.locator('.tt-galeria__grade .m-pol', { hasText: 'Turma do 3º A na escadaria' }).click();
    await p.locator('.m-ov__leg em', { hasText: 'Enviada por Ana Beatriz Silva Moura' }).waitFor({ timeout: 5000 });
    await p.locator('.m-ov__fechar').click();
    await p.locator('.m-ov').waitFor({ state: 'detached' });
  });

  await verificar('busca "joao sil" encontra João Pedro da Silva Sales', async () => {
    await abrir(p, 'sala=6');
    await p.getByRole('tab', { name: /Colegas/ }).click();
    await p.locator('.tt-pc').first().waitFor();
    await digitar(p, 'joao sil');
    await p.locator('.tt-rs b', { hasText: '1 pessoa com “joao sil” no nome' }).waitFor();
    confere((await p.locator('.tt-pc .tt-pc__nome').first().innerText()).startsWith('João Pedro da Silva Sales'), 'nome errado');
    confere((await p.locator('.tt-pc mark').first().innerText()) === 'João', 'realce do trecho');
    await foto('busca-teclado');
    await p.getByRole('button', { name: 'Pronto' }).click();
    confere((await p.locator('.m-teclado').count()) === 0, 'teclado não fechou');
  });

  await verificar('filtros de ano e década', async () => {
    await p.getByRole('button', { name: 'Limpar busca' }).click();
    // o ano abre uma grade por década (toque), no lugar da lista do sistema
    await p.locator('.tt-sel').click();
    await p.locator('.tt-anos').waitFor();
    confere((await p.locator('.tt-anos__ano--vazio').count()) > 0, 'anos sem ninguém deveriam aparecer apagados');
    await p.locator('button.tt-anos__ano', { hasText: '1998' }).click();
    await p.locator('.tt-anos').waitFor({ state: 'detached' });
    await p.locator('.tt-rs b', { hasText: '· 1998' }).waitFor();
    await resultados(p);
    const metas = await p.locator('.tt-pc__meta').allInnerTexts();
    confere(metas.length === 5 && metas.every((m) => m.startsWith('1998')), `ano 1998: ${metas}`);
    await p.getByRole('button', { name: '1980–1989' }).click();
    await p.locator('.tt-rs b', { hasText: '· 1980–1989' }).waitFor();
    await resultados(p);
    confere((await p.locator('.tt-sel__valor').innerText()) === 'Qualquer ano', 'escolher a década deveria zerar o ano');
    const anos = (await p.locator('.tt-pc__meta').allInnerTexts()).map((m) => Number(m.slice(0, 4)));
    confere(anos.length === 2 && anos.every((a) => a >= 1980 && a <= 1989), `década: ${anos}`);
    await p.getByRole('button', { name: 'Todos' }).click();
    await p.locator('.tt-rs b', { hasText: 'pessoas no Memorial' }).waitFor();
    await resultados(p);
    // sem páginas: a lista rola e traz o resto sozinha (12 por vez)
    confere((await p.locator('.tt-rs__pag').count()) === 0, 'não deveria haver setas de página');
    const total = Number((await p.locator('.tt-rs b').innerText()).replace(/\D/g, ''));
    confere(total > 12, `poucos ex-alunos de exemplo: ${total}`);
    for (let i = 0; i < 10 && (await p.locator('.tt-pc').count()) < total; i++) {
      await p.locator('.tt-pessoas').evaluate((e) => e.scrollTo(0, e.scrollHeight));
      await p.waitForTimeout(400);
    }
    confere((await p.locator('.tt-pc').count()) === total, `a rolagem deveria trazer todos os ${total}`);
    confere((await p.locator('.tt-bloco').count()) === 0, 'menos de 240 pessoas não tem bloco');
    await p.locator('.tt-pessoas').evaluate((e) => e.scrollTo(0, 0));
  });

  await verificar('busca pela turma com o teclado do totem', async () => {
    await digitar(p, '3a');
    await p.locator('.tt-rs b', { hasText: 'no nome ou na turma' }).waitFor();
    await resultados(p);
    const metas = await p.locator('.tt-pc__meta').allInnerTexts();
    confere(metas.length >= 5 && metas.every((m) => m.includes('Turma 3º A')), `turma 3º A: ${metas}`);
    confere((await p.locator('.tt-pc__meta mark').count()) > 0, 'realce da turma');
    await p.getByRole('button', { name: 'Pronto' }).click();
    await p.getByRole('button', { name: 'Limpar busca' }).click();
    await p.locator('.tt-rs b', { hasText: 'pessoas no Memorial' }).waitFor();
  });

  await verificar('perfil, colega da mesma turma e volta', async () => {
    await p.locator('.tt-pc', { hasText: 'Ana Beatriz Silva Moura' }).click();
    await p.locator('.tt-pid__nome', { hasText: 'Ana Beatriz Silva Moura' }).waitFor();
    confere((await p.locator('.tt-pgeral .fc-foto').count()) === 3, '3 fotos aprovadas');
    confere((await p.locator('.tt-pcard').innerText()).includes('instagram.com/anabeatriz.moura'), 'rede social');
    await foto('perfil');
    const texto = await p.locator('.tt-perfil').innerText();
    confere(!/E-mail oculto|Nenhuma foto aprovada|Nenhuma rede social|Privacidade/.test(texto), 'avisos antigos no perfil');
    await p.getByRole('tab', { name: /^Colegas/ }).last().click();
    await p.locator('.fc-colega', { hasText: 'Juliana Silva Pinheiro' }).click();
    await p.locator('.tt-pid__nome', { hasText: 'Juliana Silva Pinheiro' }).waitFor();
    await p.getByRole('button', { name: 'Voltar à busca' }).click();
    await p.locator('input[type=search]').waitFor();
  });

  await verificar('Voltar do Android volta do perfil para a busca', async () => {
    await p.locator('.tt-pc').first().click();
    await p.locator('.tt-pcard').waitFor();
    await p.goBack();
    await p.locator('input[type=search]').waitFor();
    confere(p.url().startsWith(BASE), 'saiu do app');
  });

  await verificar('QR Code do check-in na Sala 06', async () => {
    await p.getByRole('button', { name: 'Ainda não fez check-in?' }).click();
    const qr = p.locator('svg.m-qr');
    await qr.waitFor();
    const caixa = await qr.boundingBox();
    confere(caixa && caixa.width > 250, 'QR pequeno demais');
    confere((await p.locator('.m-ck__url b').innerText()).endsWith('/check-in'), 'endereço do check-in');
    await foto('qr');
    await p.getByRole('button', { name: 'Fechar' }).click();
  });

  await verificar('check-in pelo celular aparece na Sala 06 sem recarregar', async () => {
    // só letras: o servidor descarta palavras sem letra no nome
    const nome = `Teste E2E ${w === 1600 ? 'Palco' : 'Tela'} ${Date.now().toString(36).replace(/\d/g, '')}`;
    const cel = await novaPagina(await navegador.newContext({ ...CERT, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), 'celular');
    await cel.goto(`${ORIGEM}/check-in/`);
    await cel.locator('[name=nome]').fill('Maria');
    await cel.getByRole('button', { name: 'Fazer check-in' }).click();
    await cel.getByText('Escreva nome e sobrenome.').waitFor();
    await cel.locator('[name=nome]').fill(nome);
    await cel.locator('[name=ano]').selectOption('2007');
    await cel.locator('[name=turma]').fill('2º B');
    const email = `e2e-${Date.now()}@exemplo.invalid`;
    await cel.locator('[name=email]').fill(email);
    // uma rede que não é Instagram viaja no campo facebook, com prefixo (tiktok/e2e.teste)
    await cel.getByRole('button', { name: 'TikTok' }).click();
    await cel.locator('[name=rede]').fill('e2e.teste');
    await cel.locator('[name=consentimento]').check();
    // o modo vem do painel ("Aceite de check-ins"): direto (o padrão) ou por e-mail, com código
    const porEmail = await cel.evaluate(async () => (await (await fetch('/api/memorial/checkin/')).json()).confirmacaoEmail);
    await cel.getByRole('button', { name: 'Fazer check-in' }).click();
    if (porEmail) {
      // segunda etapa: nada aparece na Sala 06 antes do código do e-mail
      await cel.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor();
      const codigo = await codigoDoEmail(email);
      const errado = String((Number(codigo) + 1) % 1_000_000).padStart(6, '0');
      await cel.locator('[name=codigo]').fill(errado);
      await cel.getByRole('button', { name: 'Confirmar check-in' }).click();
      await cel.getByText('Código incorreto. Confira o e-mail e tente de novo.').waitFor();
      await cel.screenshot({ path: `${CAPTURAS}${w}-checkin-codigo.png` });
      await cel.locator('[name=codigo]').fill(codigo);
      await cel.getByRole('button', { name: 'Confirmar check-in' }).click();
    }
    await cel.getByText(/Check-in feito, Teste!/).waitFor();
    await cel.screenshot({ path: `${CAPTURAS}${w}-checkin-celular.png` });
    await cel.context().close();
    // a aba Colegas já está aberta na busca: a lista se atualiza sozinha (~10 s)
    const cartao = p.locator('.tt-pc', { hasText: nome });
    await cartao.waitFor({ timeout: 15_000 });
    confere((await cartao.locator('.tt-novo').count()) === 1, 'selo NOVO');
    await cartao.click();
    await p.locator('.tt-pid__meta', { hasText: 'Check-in feito agora' }).waitFor();
    confere((await p.locator('.tt-capa__tag').innerText()).toUpperCase().includes('2º B'), 'turma no perfil');
    confere((await p.locator('.tt-pcard').innerText()).includes('tiktok.com/@e2e.teste'), 'rede social (TikTok) no perfil');
  });

  await verificar('visitante faz check-in com papel e ano de ingresso e aparece em Colegas com a tag', async () => {
    const nome = `Visita E2E ${w === 1600 ? 'Palco' : 'Tela'} ${Date.now().toString(36).replace(/\d/g, '')}`;
    const cel = await novaPagina(await navegador.newContext({ ...CERT, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), 'celular');
    await cel.goto(`${ORIGEM}/check-in/`);
    await cel.locator('[name=nome]').fill(nome);
    await cel.locator('.ck-visitante').tap();
    confere((await cel.locator('[name=turma]').count()) === 0, 'visitante não deveria ver a turma');
    const email = `e2e-visita-${Date.now()}@exemplo.invalid`;
    await cel.locator('[name=email]').fill(email);
    await cel.locator('[name=consentimento]').check();
    // sem papel e sem ano de ingresso: os dois erros, e o foco vai para o papel
    await cel.getByRole('button', { name: 'Fazer check-in' }).tap();
    await cel.getByText('Escolha o que você foi no Dom Bosco.').waitFor();
    await cel.getByText('Escolha o ano em que entrou no Grupo Dom Bosco.').waitFor();
    confere(await cel.evaluate(() => document.activeElement?.getAttribute('name') === 'papel'), 'o foco deveria ir para o papel');
    // "Outros" abre o campo de texto
    await cel.locator('.ck-papel__op', { hasText: 'Outros' }).tap();
    await cel.locator('[name=papelOutro]').fill('Treinador do time de futsal');
    await cel.locator('[name=ano]').selectOption('1994');
    await cel.screenshot({ path: `${CAPTURAS}${w}-checkin-visitante.png`, fullPage: true });
    const porEmail = await cel.evaluate(async () => (await (await fetch('/api/memorial/checkin/')).json()).confirmacaoEmail);
    await cel.getByRole('button', { name: 'Fazer check-in' }).tap();
    if (porEmail) {
      await cel.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor();
      await cel.locator('[name=codigo]').fill(await codigoDoEmail(email));
      await cel.getByRole('button', { name: 'Confirmar check-in' }).tap();
    }
    await cel.getByText(/Check-in feito, Visita!/).waitFor();
    confere(!(await cel.getByText('Obrigado pela visita').count()), 'visitante agora aparece na Sala 06');
    await cel.context().close();
    // na Sala 06, misturado com os ex-alunos, com a tag Visitante (e o filtro por ano o encontra)
    await abrir(p, 'sala=6');
    await p.getByRole('tab', { name: /Colegas/ }).click();
    await resultados(p);
    const cartao = p.locator('.tt-pc', { hasText: nome });
    await cartao.waitFor({ timeout: 15_000 });
    confere((await cartao.locator('.tt-tag--visitante').innerText()).toUpperCase() === 'VISITANTE', 'tag Visitante no cartão');
    confere((await cartao.locator('.tt-pc__meta').innerText()) === 'Ingresso em 1994', 'ano de ingresso no cartão');
    confere((await p.locator('.tt-pc .tt-tag--aluno').count()) > 0, 'ex-alunos com a tag Aluno na mesma lista');
    const de1994 = await p.evaluate(async () => (await (await fetch('/api/memorial/alunos/?ano=1994')).json()).resultados.map((a) => a.nome));
    confere(de1994.includes(nome), `filtro por ano: ${de1994}`);
    await p.screenshot({ path: `${CAPTURAS}${w}-colegas-tags.png` });
    await cartao.click();
    await p.locator('.tt-pid__nome .tt-tag--visitante').waitFor();
    confere((await p.locator('.tt-capa__tag').innerText()).toUpperCase().includes('TREINADOR DO TIME DE FUTSAL · 1994'), 'papel na capa do perfil');
    confere((await p.locator('.tt-pid__meta').innerText()).includes('Ingresso em 1994'), 'ano de ingresso no perfil');
    const abasPerfil = await p.locator('.tt-ptabs [role=tab]').allInnerTexts();
    confere(abasPerfil.length === 3 && !abasPerfil.some((a) => /Colegas/i.test(a)), `visitante não tem Colegas da turma: ${abasPerfil}`);
    await p.screenshot({ path: `${CAPTURAS}${w}-perfil-visitante.png` });
  });

  await verificar('tocar no campo de busca só abre o teclado (não filtra a década)', async () => {
    for (const [tw, th] of [[1080, 1920], [1920, 1080]]) {
      const tctx = await navegador.newContext({ ...CERT, viewport: { width: tw, height: th }, hasTouch: true });
      const t = await novaPagina(tctx, `toque ${tw}`);
      await abrir(t, 'sala=6');
      await t.getByRole('tab', { name: /Colegas/ }).tap();
      await resultados(t);
      const caixa = await t.locator('input[type=search]').boundingBox();
      const cdp = await tctx.newCDPSession(t);
      const ponto = [{ x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: ponto });
      await t.waitForTimeout(120);
      // com o dedo ainda na tela nada pode se mexer: se o teclado abrisse aqui, a barra subiria e o fim do
      // toque cairia nos chips de década (era o que filtrava 2010–2019 no totem em pé)
      const durante = await t.locator('input[type=search]').boundingBox();
      confere(Math.abs(durante.y - caixa.y) < 1 && !(await t.locator('.m-teclado').count()), `${tw}×${th}: a tela mudou no meio do toque`);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await t.locator('.m-teclado').waitFor();
      await t.waitForTimeout(500);
      const ativo = await t.locator('.tt-chip[aria-pressed=true]').innerText();
      confere(ativo === 'Todos', `${tw}×${th}: o toque no campo filtrou "${ativo}"`);
      confere((await t.locator('.tt-rs b').innerText()).includes('pessoas no Memorial'), `${tw}×${th}: resumo mudou`);
      for (const c of 'JOAO') await t.locator(`.m-teclado [aria-label="${c}"]`).tap();
      await t.locator('.tt-rs b', { hasText: /“joao”/i }).waitFor();
      await resultados(t);
      confere((await t.locator('.tt-pc', { hasText: 'João Pedro da Silva Sales' }).count()) === 1, `${tw}×${th}: busca por toque`);
      await t.screenshot({ path: `${CAPTURAS}toque-${tw}x${th}-busca.png` });
      await tctx.close();
    }
  });

  await verificar('a API nunca devolve e-mail', async () => {
    // pelo fetch do próprio navegador: mesma origem, mesmo DNS e certificado que o totem usa
    const texto = (url) => p.evaluate(async (u) => (await fetch(u)).text(), url);
    const lista = await texto(`${ORIGEM}/api/memorial/alunos/?q=teste`);
    const id = JSON.parse(lista).resultados[0]?.id;
    const perfil = await texto(`${ORIGEM}/api/memorial/alunos/${id}/`);
    for (const corpo of [lista, perfil]) {
      confere(!corpo.includes('@') && !/"e-?mail"/i.test(corpo), 'e-mail na resposta');
    }
  });

  await ctx.close();
}

await navegador.close();

console.log('');
await verificar('nenhum erro no console', async () => confere(!erros.length, erros.slice(0, 5).join(' | ')));
await verificar('nenhuma requisição a outro domínio (CDN)', async () => confere(!externos.size, [...externos].slice(0, 5).join(', ')));

console.log(`\n${ok} verificações ok, ${falhas.length} falha(s).`);
if (falhas.length) {
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
