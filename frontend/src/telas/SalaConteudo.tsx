/**
 * Um espaço do tour: abas Apresentação, Linha do tempo, Fotos e Vídeos, com a foto
 * ampliada e o player em overlay. A Sala 06 (tipo "fechamento") ganha a aba Colegas, com a busca
 * de ex-alunos e o perfil (check-in feito pelo celular do visitante).
 */
import { useMemo, type ReactNode } from 'react';
import { VIDEOS_EM_CONSTRUCAO } from '../config/recursos';
import { OverlayCheckin } from '../componentes/OverlayCheckin';
import { OverlayFoto } from '../componentes/OverlayFoto';
import { OverlayLeitor } from '../componentes/OverlayLeitor';
import { OverlayVideo } from '../componentes/OverlayVideo';
import { useAluno, useAlunos } from '../dados/alunos';
import { apresentacaoDaSala, periodosDasFotos } from '../dados/regras';
import type { Foto, RespostaSala } from '../dados/tipos';
import { AbasSala, abaValida } from './AbasSala';
import { Apresentacao } from './Apresentacao';
import { Colegas } from './Colegas';
import { Fotos, type ItemGaleria } from './Fotos';
import { LinhaDoTempo } from './LinhaDoTempo';
import { Moldura, Titulo } from './Moldura';
import type { Aba, PropsSala } from './estado';
import { Videos } from './Videos';
import { VideosEmConstrucao } from './VideosEmConstrucao';
import { useOrientacao } from '../quiosque/Palco';
import './sala5.css';

export function SalaConteudo({ estado: st, mudar, dados }: PropsSala & { dados: RespostaSala }) {
  const { sala, config } = dados;
  const aba = abaValida(sala, st.aba);
  const nasColegas = aba === 'colegas';
  const naBusca = nasColegas && (st.visao === 'busca' || st.perfilId === null);
  const noPerfil = nasColegas && !naBusca;

  const decadas = useMemo(() => dados.decadas ?? [], [dados.decadas]);
  const apresentacao = apresentacaoDaSala(dados);
  // a moldura provisória de uma foto sem imagem usa os ícones da linha do tempo da própria sala
  const iconeDaFoto = useMemo(() => {
    const icones = decadas.map((d) => d.icone);
    return (f: Foto) => (icones.length ? icones[Math.abs(f.id) % icones.length] : 'image');
  }, [decadas]);
  const periodos = useMemo(
    // na Sala 06 as fotos (inclusive as enviadas pelos ex-alunos) ficam por década, como a busca de colegas
    () => periodosDasFotos(dados.fotos, config.anoInicial, new Date().getFullYear(), sala.tipo === 'fechamento'),
    [dados.fotos, config.anoInicial, sala.tipo],
  );
  const periodo = periodos.find((p) => p.inicio === st.periodo) ?? periodos[0];
  // aba exclusiva Ópera (Sala de Artes): sempre por década
  const decadasOpera = useMemo(
    () => periodosDasFotos(dados.opera ?? [], config.anoInicial, new Date().getFullYear(), true),
    [dados.opera, config.anoInicial],
  );
  const decadaOpera = decadasOpera.find((p) => p.inicio === st.decadaOpera) ?? decadasOpera[0];
  // aba Informativos (Sala 01): o álbum de fundadores e diretores e os jornais em PDF, por década, com o visual
  // de Fotos. O jornal entra na grade como um item com a capa (id negativo: vem antes das fotos do mesmo ano).
  const publicacoes = useMemo(() => dados.publicacoes ?? [], [dados.publicacoes]);
  const decadasInformativos = useMemo(() => {
    const itens: ItemGaleria[] = [
      ...(dados.informativos ?? []),
      ...publicacoes.map((p) => ({
        id: -p.id, ano: p.ano, legenda: p.titulo, credito: '', alt: p.titulo, src: p.capa, miniatura: p.capa,
        largura: null, altura: null, publicacao: p,
      })),
    ];
    return periodosDasFotos(itens, config.anoInicial, new Date().getFullYear(), true);
  }, [dados.informativos, publicacoes, config.anoInicial]);
  const decadaInformativos = decadasInformativos.find((p) => p.inicio === st.decadaInformativos) ?? decadasInformativos[0];
  const itensInformativos = decadaInformativos?.fotos ?? [];
  const fotosInformativos = useMemo(() => itensInformativos.filter((i) => !i.publicacao), [itensInformativos]);
  // a foto ampliada percorre as fotos do período aberto da aba em que ela foi tocada (sem os jornais)
  const periodoAberto =
    aba === 'opera' ? decadaOpera : aba === 'informativos' ? decadaInformativos && { ...decadaInformativos, fotos: fotosInformativos } : periodo;
  const videos = dados.videos;
  const videoDestaque = videos.find((v) => v.id === st.videoId) ?? videos.find((v) => v.destaque) ?? videos[0];

  // busca de ex-alunos: só consulta o servidor quando a aba Colegas está na busca
  const busca = useAlunos(
    { q: st.q, ano: st.ano, decada: st.decada, bloco: st.blocoBusca },
    naBusca && st.overlay === null,
  );
  // perfil aberto: carregado aqui (e não no Perfil) para a foto ampliada também enxergar as fotos dele
  const aluno = useAluno(noPerfil ? st.perfilId : null);
  const urlCheckin = config.urlCheckin || `${location.origin}/check-in/`;

  const retrato = useOrientacao() === 'retrato';
  const dicas: Record<Aba, ReactNode> = {
    apresentacao: <><b>Toque em uma aba</b> para explorar este espaço</>,
    linha: <><b>Toque em um ano</b> para ver o que aconteceu</>,
    informativos: publicacoes.length
      ? <><b>Jornais, revistas e o álbum de fundadores e diretores</b> · toque para ler ou ampliar · escolha a década {retrato ? 'acima' : 'à esquerda'}</>
      : <><b>Fundadores e diretores</b> · toque em uma foto para ampliar · escolha a década {retrato ? 'acima' : 'à esquerda'}</>,
    fotos: <><b>Toque em uma foto</b> para ampliar · escolha o período na lista {retrato ? 'acima' : 'à esquerda'}</>,
    opera: <><b>Ópera</b> · toque em uma foto para ampliar · escolha a década {retrato ? 'acima' : 'à esquerda'}</>,
    videos: VIDEOS_EM_CONSTRUCAO
      ? <><b>Os vídeos deste espaço</b> estão sendo preparados</>
      : <><b>Toque em um vídeo</b> para assistir em tela cheia</>,
    colegas: naBusca
      ? <><b>Busque por parte do nome ou pela turma</b> · ex.: “joao sil” ou “301”</>
      : <><b>Toque em um colega</b> para ver o perfil dele</>,
  };

  const ov = st.overlay;
  let sobre: ReactNode = null;
  if (ov?.tipo === 'foto' && periodoAberto?.fotos.length) {
    const indice = Math.min(ov.indice, periodoAberto.fotos.length - 1);
    sobre = (
      <OverlayFoto
        fotos={periodoAberto.fotos}
        indice={indice}
        icone={aba === 'opera' ? () => 'mask' : iconeDaFoto}
        aoMudar={(i) => mudar({ overlay: { tipo: 'foto', indice: i } })}
        // ao fechar, a grade rola até a última foto vista
        aoFechar={() =>
          mudar(
            aba === 'opera'
              ? { overlay: null, fotoAVistaOpera: indice }
              : aba === 'informativos'
                ? { overlay: null, fotoAVistaInformativos: Math.max(0, itensInformativos.indexOf(fotosInformativos[indice])) }
                : { overlay: null, fotoAVista: indice },
          )
        }
      />
    );
  } else if (ov?.tipo === 'leitor' && aba === 'informativos') {
    const pub = publicacoes.find((p) => p.id === ov.id);
    if (pub?.paginas.length) {
      sobre = (
        <OverlayLeitor
          publicacao={pub}
          pagina={Math.min(ov.pagina, pub.paginas.length - 1)}
          aoMudar={(pagina) => mudar({ overlay: { tipo: 'leitor', id: pub.id, pagina } })}
          // ao fechar, a grade rola até o jornal lido
          aoFechar={() =>
            mudar({ overlay: null, fotoAVistaInformativos: Math.max(0, itensInformativos.findIndex((i) => i.publicacao?.id === pub.id)) })
          }
        />
      );
    }
  } else if (ov?.tipo === 'fotoPerfil' && noPerfil && aluno.perfil?.fotos.length) {
    const { nome, fotos: doAluno } = aluno.perfil;
    // as fotos do aluno viram Foto para usar o mesmo overlay das salas (a posição é o id)
    const fotosAluno: Foto[] = doAluno.map((f, i) => ({
      id: i,
      ano: f.ano ?? 0,
      legenda: f.legenda,
      credito: '',
      alt: f.legenda || `Foto de ${nome}`,
      src: f.src ?? f.miniatura,
      miniatura: f.miniatura,
      largura: null,
      altura: null,
    }));
    sobre = (
      <OverlayFoto
        fotos={fotosAluno}
        indice={Math.min(ov.indice, fotosAluno.length - 1)}
        icone={() => 'users'}
        aoMudar={(i) => mudar({ overlay: { tipo: 'fotoPerfil', indice: i } })}
        aoFechar={() => mudar({ overlay: null })}
      />
    );
  } else if (ov?.tipo === 'video') {
    const v = videos.find((x) => x.id === ov.id);
    if (v) sobre = <OverlayVideo video={v} comSom={config.videosComSom} aoFechar={() => mudar({ overlay: null })} />;
  } else if (ov?.tipo === 'checkin' && nasColegas) {
    sobre = <OverlayCheckin url={urlCheckin} porEmail={config.checkinPorEmail} aoFechar={() => mudar({ overlay: null })} />;
  }

  // o teclado virtual ocupa a parte de baixo: as abas saem de cena enquanto ele está aberto
  const mostrarAbas = !noPerfil && !(naBusca && st.teclado);

  return (
    <Moldura
      sala={sala}
      dica={dicas[aba]}
      aviso={naBusca && busca.offline && busca.pagina ? 'Sem conexão: mostrando o último resultado' : undefined}
      sobre={sobre}
    >
      {!nasColegas && <Titulo sala={sala} />}
      {mostrarAbas && <AbasSala sala={sala} aba={aba} aoEscolher={(a) => mudar({ aba: a, overlay: null, teclado: false })} />}
      {aba === 'apresentacao' && <Apresentacao apresentacao={apresentacao} semente={sala.numero} aoIr={(a) => mudar({ aba: a, overlay: null })} />}
      {aba === 'linha' && <LinhaDoTempo decadas={decadas} indice={st.linha} aoEscolher={(linha) => mudar({ linha })} />}
      {aba === 'fotos' && (
        <Fotos
          periodos={periodos}
          periodo={periodo}
          porDecada={sala.tipo === 'fechamento'}
          fotoAVista={st.fotoAVista}
          icone={iconeDaFoto}
          aoPeriodo={(inicio) => mudar({ periodo: inicio, fotoAVista: 0 })}
          aoAbrir={(indice) => mudar({ overlay: { tipo: 'foto', indice } })}
        />
      )}
      {aba === 'informativos' && (
        <Fotos
          nome="Informativos"
          vazio="Os informativos e o álbum de fundadores e diretores estão sendo preparados."
          porDecada
          periodos={decadasInformativos}
          periodo={decadaInformativos}
          fotoAVista={st.fotoAVistaInformativos}
          icone={iconeDaFoto}
          aoPeriodo={(inicio) => mudar({ decadaInformativos: inicio, fotoAVistaInformativos: 0 })}
          aoAbrir={(indice) => {
            const item = itensInformativos[indice];
            if (item?.publicacao) mudar({ overlay: { tipo: 'leitor', id: item.publicacao.id, pagina: 0 } });
            else if (item) mudar({ overlay: { tipo: 'foto', indice: fotosInformativos.indexOf(item) } });
          }}
        />
      )}
      {aba === 'opera' && (
        <Fotos
          variante="opera"
          periodos={decadasOpera}
          periodo={decadaOpera}
          fotoAVista={st.fotoAVistaOpera}
          icone={() => 'mask'}
          aoPeriodo={(inicio) => mudar({ decadaOpera: inicio, fotoAVistaOpera: 0 })}
          aoAbrir={(indice) => mudar({ overlay: { tipo: 'foto', indice } })}
        />
      )}
      {aba === 'videos' && VIDEOS_EM_CONSTRUCAO && <VideosEmConstrucao />}
      {aba === 'videos' && !VIDEOS_EM_CONSTRUCAO && (
        <Videos videos={videos} destaque={videoDestaque} aoAbrir={(id) => mudar({ videoId: id, overlay: { tipo: 'video', id } })} />
      )}
      {nasColegas && <Colegas estado={st} mudar={mudar} dados={dados} busca={busca} aluno={aluno} />}
    </Moldura>
  );
}
