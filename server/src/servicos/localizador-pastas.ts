import fs from 'fs';
import os from 'os';
import path from 'path';
import { extrairTextoPdf } from './importacao-pagos.js';
import { obterDiretorioBoletos } from './leitura-planilhas.js';

/**
 * Procura no computador pastas que parecem receber arquivos do banco:
 *   - remessas CNAB 400 (.txt/.rem cuja 1a linha e um header de 400 colunas);
 *   - PDFs de titulos liquidados (texto contem o cabecalho da tabela do banco).
 *
 * Roda em segundo plano (pode levar alguns minutos em discos grandes) e a
 * interface consulta o andamento. Nada e alterado: so leitura.
 */

const PROFUNDIDADE_MAXIMA = 7;
const TEMPO_MAXIMO_MS = 4 * 60 * 1000;
const MAX_PDFS_ANALISADOS = 400;
const TAMANHO_MAXIMO_PDF = 5 * 1024 * 1024;
const MARCADOR_PDF_PAGOS = 'Valor Deb./Cred.';
const MAX_RESULTADOS = 25;

const PASTAS_IGNORADAS = new Set(
  [
    'node_modules',
    'appdata',
    'windows',
    'program files',
    'program files (x86)',
    'programdata',
    'system volume information',
    'recovery',
    'perflogs',
    'msocache',
    'intel',
    'amd',
    'nvidia',
    'dist',
    'dist-electron',
    'build',
    'venv',
    '__pycache__',
    'steamapps',
    'steamlibrary',
    'epic games',
    'xboxgames',
    'windowsapps',
  ].map(nome => nome.toLowerCase())
);

export interface PastaEncontrada {
  caminho: string;
  remessas: number;
  pdfsPagos: number;
  maisRecente: string;
  exemplo: string;
}

interface EstadoBusca {
  emAndamento: boolean;
  iniciadaEm: string | null;
  concluidaEm: string | null;
  pastasVarridas: number;
  pastaAtual: string;
  interrompidaPorTempo: boolean;
  resultados: PastaEncontrada[];
  erro?: string;
}

let estado: EstadoBusca = {
  emAndamento: false,
  iniciadaEm: null,
  concluidaEm: null,
  pastasVarridas: 0,
  pastaAtual: '',
  interrompidaPorTempo: false,
  resultados: [],
};

export function obterEstadoBusca(): EstadoBusca {
  return estado;
}

function obterRaizes(): string[] {
  const raizes = new Set<string>();
  const home = os.homedir();
  const discoSistema = path.parse(home).root.toUpperCase();

  // No disco do Windows, so a pasta do usuario (o resto e sistema/programas).
  raizes.add(home);

  if (process.platform === 'win32') {
    for (let codigo = 65; codigo <= 90; codigo += 1) {
      const raiz = `${String.fromCharCode(codigo)}:\\`;
      if (raiz.toUpperCase() === discoSistema) continue;
      try {
        fs.accessSync(raiz);
        raizes.add(raiz);
      } catch {
        // letra sem disco
      }
    }
  }

  return Array.from(raizes);
}

function deveIgnorarPasta(nome: string): boolean {
  const minusculo = nome.toLowerCase();
  return minusculo.startsWith('.') || minusculo.startsWith('$') || PASTAS_IGNORADAS.has(minusculo);
}

async function ehRemessaCnab(caminho: string, tamanho: number): Promise<boolean> {
  if (tamanho < 800 || tamanho > 20 * 1024 * 1024) return false;
  let handle: fs.promises.FileHandle | null = null;
  try {
    handle = await fs.promises.open(caminho, 'r');
    const buffer = Buffer.alloc(1200);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const linhas = buffer.subarray(0, bytesRead).toString('latin1').split(/\r?\n/);
    const header = linhas[0] || '';
    const segunda = linhas[1] || '';
    return header.startsWith('0') && header.length >= 398 && header.length <= 402 && /^[1-9]/.test(segunda);
  } catch {
    return false;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

async function ehPdfDePagos(caminho: string, tamanho: number): Promise<boolean> {
  if (tamanho > TAMANHO_MAXIMO_PDF) return false;
  try {
    const texto = await extrairTextoPdf(await fs.promises.readFile(caminho));
    return texto.includes(MARCADOR_PDF_PAGOS);
  } catch {
    return false;
  }
}

async function executarBusca() {
  const inicio = Date.now();
  const diretorioInterno = path.resolve(obterDiretorioBoletos()).toLowerCase();
  const porPasta = new Map<string, PastaEncontrada & { recenteMs: number }>();
  let pdfsAnalisados = 0;

  // PDFs sao caros de ler: guarda os candidatos e analisa os mais recentes no fim.
  const candidatosPdf: { caminho: string; pasta: string; tamanho: number; mtimeMs: number }[] = [];

  const registrar = (pasta: string, arquivo: string, mtimeMs: number, tipo: 'remessa' | 'pdf') => {
    const atual = porPasta.get(pasta) || {
      caminho: pasta,
      remessas: 0,
      pdfsPagos: 0,
      maisRecente: '',
      exemplo: '',
      recenteMs: 0,
    };
    if (tipo === 'remessa') atual.remessas += 1;
    else atual.pdfsPagos += 1;
    if (mtimeMs > atual.recenteMs) {
      atual.recenteMs = mtimeMs;
      atual.maisRecente = new Date(mtimeMs).toISOString();
      atual.exemplo = path.basename(arquivo);
    }
    porPasta.set(pasta, atual);
  };

  const fila: { caminho: string; profundidade: number }[] = obterRaizes().map(caminho => ({ caminho, profundidade: 0 }));

  while (fila.length > 0) {
    if (Date.now() - inicio > TEMPO_MAXIMO_MS) {
      estado.interrompidaPorTempo = true;
      break;
    }

    const { caminho: diretorio, profundidade } = fila.shift()!;
    if (path.resolve(diretorio).toLowerCase() === diretorioInterno) continue;

    estado.pastaAtual = diretorio;
    estado.pastasVarridas += 1;

    let entradas: fs.Dirent[];
    try {
      entradas = await fs.promises.readdir(diretorio, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entrada of entradas) {
      const caminho = path.join(diretorio, entrada.name);

      if (entrada.isDirectory()) {
        if (profundidade < PROFUNDIDADE_MAXIMA && !deveIgnorarPasta(entrada.name)) {
          fila.push({ caminho, profundidade: profundidade + 1 });
        }
        continue;
      }

      if (!entrada.isFile()) continue;
      const nome = entrada.name.toLowerCase();
      const ehTexto = nome.endsWith('.txt') || nome.endsWith('.rem');
      const ehPdf = nome.endsWith('.pdf');
      if (!ehTexto && !ehPdf) continue;

      let info: fs.Stats;
      try {
        info = await fs.promises.stat(caminho);
      } catch {
        continue;
      }

      if (ehTexto) {
        if (await ehRemessaCnab(caminho, info.size)) registrar(diretorio, caminho, info.mtimeMs, 'remessa');
      } else {
        candidatosPdf.push({ caminho, pasta: diretorio, tamanho: info.size, mtimeMs: info.mtimeMs });
      }
    }
  }

  candidatosPdf.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const candidato of candidatosPdf) {
    if (pdfsAnalisados >= MAX_PDFS_ANALISADOS || Date.now() - inicio > TEMPO_MAXIMO_MS + 60000) break;
    pdfsAnalisados += 1;
    estado.pastaAtual = `Analisando PDFs (${pdfsAnalisados}/${Math.min(candidatosPdf.length, MAX_PDFS_ANALISADOS)})`;
    if (await ehPdfDePagos(candidato.caminho, candidato.tamanho)) {
      registrar(candidato.pasta, candidato.caminho, candidato.mtimeMs, 'pdf');
    }
  }

  estado.resultados = Array.from(porPasta.values())
    .sort((a, b) => b.recenteMs - a.recenteMs)
    .slice(0, MAX_RESULTADOS)
    .map(({ recenteMs: _ignorado, ...resto }) => resto);
}

export function iniciarBusca(): EstadoBusca {
  if (estado.emAndamento) return estado;

  estado = {
    emAndamento: true,
    iniciadaEm: new Date().toISOString(),
    concluidaEm: null,
    pastasVarridas: 0,
    pastaAtual: '',
    interrompidaPorTempo: false,
    resultados: [],
  };

  executarBusca()
    .catch(erro => {
      console.error('[localizador] Erro na busca de pastas:', erro);
      estado.erro = erro instanceof Error ? erro.message : String(erro);
    })
    .finally(() => {
      estado.emAndamento = false;
      estado.concluidaEm = new Date().toISOString();
      estado.pastaAtual = '';
    });

  return estado;
}
