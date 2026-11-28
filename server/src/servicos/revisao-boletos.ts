import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { obterDiretorioBoletos } from './leitura-planilhas.js';
import { registrarNovoBoleto } from './escrita-planilhas.js';
import { invalidarCache, normalizarNossoNumero, obterBoletos } from './repositorio-boletos.js';
import { RegistroRemessa } from './parser-remessa.js';

/**
 * Fila de revisao: boletos encontrados pelo monitoramento de pastas que ainda
 * nao estao nas planilhas. Nada e gravado no Excel ate o usuario aceitar
 * (no modal de boas-vindas ou pelo aviso na tela).
 *
 * "Novo" segue a mesma regra do cadastro: o nosso numero nao existe em
 * nenhum ano da empresa. Ao aceitar, quem grava e o proprio
 * registrarNovoBoleto, que confere a duplicidade de novo.
 */

const ARQUIVO_REVISAO = '_revisao-boletos.json';

export interface BoletoEmRevisao {
  id: string;
  empresa: string;
  cliente: string;
  nossoNumero: string;
  valor: number;
  emissao: string;
  vencimento: string;
  arquivoOrigem: string;
  detectadoEm: string;
}

export interface ResultadoDecisao {
  aceitos: number;
  duplicados: number;
  rejeitados: number;
  descartados: number;
  erros: { id: string; nossoNumero: string; erro: string }[];
}

function caminhoArquivo() {
  return path.join(obterDiretorioBoletos(), ARQUIVO_REVISAO);
}

function lerFila(): BoletoEmRevisao[] {
  try {
    if (!fs.existsSync(caminhoArquivo())) return [];
    const dados = JSON.parse(fs.readFileSync(caminhoArquivo(), 'utf-8'));
    return Array.isArray(dados) ? dados : [];
  } catch (erro) {
    console.error('[revisao] Erro ao ler fila de revisao:', erro);
    return [];
  }
}

function gravarFila(itens: BoletoEmRevisao[]) {
  fs.mkdirSync(obterDiretorioBoletos(), { recursive: true });
  fs.writeFileSync(caminhoArquivo(), JSON.stringify(itens, null, 2), 'utf-8');
}

function chave(empresa: string, nossoNumero: string) {
  return `${empresa}|${normalizarNossoNumero(nossoNumero)}`;
}

export function listarFilaRevisao(): BoletoEmRevisao[] {
  return lerFila().sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

/**
 * Coloca na fila os registros da remessa que ainda nao existem.
 * Retorna quantos entraram e quantos ja estavam cadastrados ou na fila.
 */
export function enfileirarRegistrosRemessa(
  empresa: string,
  registros: RegistroRemessa[],
  arquivoOrigem: string
): { novos: number; jaCadastrados: number; jaNaFila: number } {
  const cadastrados = new Set(obterBoletos().filter(b => b.empresa === empresa).map(b => chave(empresa, b.nossoNumero)));
  const fila = lerFila();
  const naFila = new Set(fila.map(item => chave(item.empresa, item.nossoNumero)));
  const agora = new Date().toISOString();
  let novos = 0;
  let jaCadastrados = 0;
  let jaNaFila = 0;

  for (const registro of registros) {
    const k = chave(empresa, registro.nossoNumero);
    if (cadastrados.has(k)) {
      jaCadastrados += 1;
      continue;
    }
    if (naFila.has(k)) {
      jaNaFila += 1;
      continue;
    }
    naFila.add(k);
    fila.push({
      id: randomUUID(),
      empresa,
      cliente: registro.cliente.trim(),
      nossoNumero: registro.nossoNumero.trim(),
      valor: registro.valor,
      emissao: registro.emissao,
      vencimento: registro.vencimento,
      arquivoOrigem,
      detectadoEm: agora,
    });
    novos += 1;
  }

  if (novos > 0) gravarFila(fila);
  return { novos, jaCadastrados, jaNaFila };
}

/** Aceita os itens indicados (ou todos, se ids nao for informado). */
export function aceitarItens(ids?: string[]): ResultadoDecisao {
  const fila = lerFila();
  const alvo = ids ? new Set(ids) : null;
  const restantes: BoletoEmRevisao[] = [];
  const resultado: ResultadoDecisao = { aceitos: 0, duplicados: 0, rejeitados: 0, descartados: 0, erros: [] };

  for (const item of fila) {
    if (alvo && !alvo.has(item.id)) {
      restantes.push(item);
      continue;
    }

    const r = registrarNovoBoleto({
      empresa: item.empresa,
      cliente: item.cliente,
      nossoNumero: item.nossoNumero,
      valor: item.valor,
      emissao: item.emissao,
      vencimento: item.vencimento,
    });

    if (r.sucesso) {
      resultado.aceitos += 1;
    } else if (r.codigo === 'DUPLICADO') {
      // Foi cadastrado por outro caminho enquanto esperava revisao: sai da fila.
      resultado.duplicados += 1;
    } else {
      resultado.rejeitados += 1;
      resultado.erros.push({ id: item.id, nossoNumero: item.nossoNumero, erro: r.erro });
      restantes.push(item);
    }
  }

  gravarFila(restantes);
  if (resultado.aceitos > 0) invalidarCache();
  return resultado;
}

export function descartarItens(ids: string[]): ResultadoDecisao {
  const alvo = new Set(ids);
  const fila = lerFila();
  const restantes = fila.filter(item => !alvo.has(item.id));
  gravarFila(restantes);
  return { aceitos: 0, duplicados: 0, rejeitados: 0, descartados: fila.length - restantes.length, erros: [] };
}
