import fs from 'fs';
import path from 'path';
import { ItemConferenciaPagamento } from '../tipos/boletos.js';
import { obterDiretorioBoletos } from './leitura-planilhas.js';

const NOME_ARQUIVO = '_conferencia-pagamentos.json';

function obterCaminhoArquivo(): string {
  return path.join(obterDiretorioBoletos(), NOME_ARQUIVO);
}

function lerTodasPendencias(): ItemConferenciaPagamento[] {
  const caminho = obterCaminhoArquivo();
  if (!fs.existsSync(caminho)) {
    return [];
  }

  try {
    const conteudo = fs.readFileSync(caminho, 'utf-8');
    const dados = JSON.parse(conteudo);
    return Array.isArray(dados) ? dados : [];
  } catch (erro) {
    console.error('Erro ao ler pendencias de conferencia de pagamentos:', erro);
    return [];
  }
}

function salvarTodasPendencias(itens: ItemConferenciaPagamento[]) {
  const diretorio = obterDiretorioBoletos();
  if (!fs.existsSync(diretorio)) {
    fs.mkdirSync(diretorio, { recursive: true });
  }

  fs.writeFileSync(obterCaminhoArquivo(), JSON.stringify(itens, null, 2), 'utf-8');
}

export function montarIdPendencia(empresa: string, nossoNumero: string): string {
  return `${empresa}_${nossoNumero.replace(/[.\-\s]/g, '')}`;
}

export function listarPendencias(empresa?: string): ItemConferenciaPagamento[] {
  const todas = lerTodasPendencias();
  const filtradas = empresa ? todas.filter(item => item.empresa === empresa) : todas;
  return filtradas.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

export function obterPendenciaPorId(id: string): ItemConferenciaPagamento | undefined {
  return lerTodasPendencias().find(item => item.id === id);
}

export function salvarPendencias(itensNovos: ItemConferenciaPagamento[]) {
  const todas = lerTodasPendencias();
  const mapa = new Map(todas.map(item => [item.id, item]));

  for (const item of itensNovos) {
    mapa.set(item.id, item);
  }

  salvarTodasPendencias(Array.from(mapa.values()));
}

export function removerPendencia(id: string): boolean {
  const todas = lerTodasPendencias();
  const restantes = todas.filter(item => item.id !== id);

  if (restantes.length === todas.length) {
    return false;
  }

  salvarTodasPendencias(restantes);
  return true;
}
