import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { obterDiretorioBoletos } from './leitura-planilhas.js';
import { listarEmpresas, normalizarIdEmpresa } from './empresas.js';
import { parsearArquivoRemessa } from './parser-remessa.js';
import { enfileirarPagamentosPdf, enfileirarRegistrosRemessa } from './revisao-boletos.js';

/**
 * Monitoramento de pastas.
 *
 * Em vez de fs.watch (instavel em pastas de rede/OneDrive e que dispara varias
 * vezes para o mesmo arquivo), o servico faz uma varredura periodica:
 *   - .txt -> arquivo de remessa: cadastra os boletos na empresa da pasta
 *             (duplicados sao ignorados, igual ao botao "Importar Remessa");
 *   - .pdf -> titulos liquidados: marca como pago / gera pendencias de
 *             conferencia (igual ao botao "Importar Boletos Pagos").
 *
 * Cada arquivo e identificado por caminho + tamanho + data de modificacao, e
 * so e processado de novo se mudar. Os arquivos do usuario nunca sao movidos
 * nem apagados.
 */

const ARQUIVO_CONFIG = '_monitoramento.json';
const ARQUIVO_PROCESSADOS = '_monitoramento-processados.json';
const INTERVALO_PADRAO_SEGUNDOS = 60;
const INTERVALO_MINIMO_SEGUNDOS = 10;
// Um arquivo precisa ficar este tempo sem mudar antes de ser lido, para nao
// pegar um download ou copia ainda em andamento.
const TEMPO_ESTABILIDADE_MS = 5000;
const PROFUNDIDADE_MAXIMA = 5;
const LIMITE_HISTORICO = 50;

// Que arquivos a pasta recebe. Pastas criadas antes desta opcao valem como "ambos".
export type TipoPasta = 'remessas' | 'pagos' | 'ambos';

export interface PastaMonitorada {
  id: string;
  caminho: string;
  tipo: TipoPasta;
  // Empresa para os arquivos de remessa (.txt). Nos PDFs a empresa e
  // detectada pelo beneficiario; se nao for possivel, usa esta.
  empresa: string;
  ativa: boolean;
  criadaEm: string;
}

interface ConfiguracaoMonitoramento {
  intervaloSegundos: number;
  pastas: PastaMonitorada[];
}

interface RegistroArquivoProcessado {
  tamanho: number;
  modificadoEm: number;
  processadoEm: string;
}

export interface EventoHistorico {
  id: string;
  data: string;
  arquivo: string;
  tipo: 'remessa' | 'pagos';
  sucesso: boolean;
  mensagem: string;
}

export interface StatusMonitoramento {
  ativo: boolean;
  intervaloSegundos: number;
  ultimaVerificacao: string | null;
  verificando: boolean;
  pastas: (PastaMonitorada & { existe: boolean; erro?: string })[];
  historico: EventoHistorico[];
}

let configuracao: ConfiguracaoMonitoramento | null = null;
let processados: Record<string, RegistroArquivoProcessado> | null = null;
let historico: EventoHistorico[] = [];
let temporizador: NodeJS.Timeout | null = null;
let ultimaVerificacao: string | null = null;
let verificando = false;
const errosPorPasta = new Map<string, string>();

function caminhoNoDiretorioBoletos(nome: string) {
  return path.join(obterDiretorioBoletos(), nome);
}

function lerJson<T>(caminho: string, padrao: T): T {
  try {
    if (!fs.existsSync(caminho)) return padrao;
    return JSON.parse(fs.readFileSync(caminho, 'utf-8')) as T;
  } catch (erro) {
    console.error(`[monitoramento] Erro ao ler ${caminho}:`, erro);
    return padrao;
  }
}

function gravarJson(caminho: string, dados: unknown) {
  fs.mkdirSync(path.dirname(caminho), { recursive: true });
  fs.writeFileSync(caminho, JSON.stringify(dados, null, 2), 'utf-8');
}

function obterConfiguracao(): ConfiguracaoMonitoramento {
  if (!configuracao) {
    const lido = lerJson<Partial<ConfiguracaoMonitoramento>>(caminhoNoDiretorioBoletos(ARQUIVO_CONFIG), {});
    configuracao = {
      intervaloSegundos: Math.max(INTERVALO_MINIMO_SEGUNDOS, Number(lido.intervaloSegundos) || INTERVALO_PADRAO_SEGUNDOS),
      pastas: Array.isArray(lido.pastas) ? lido.pastas.map(pasta => ({ ...pasta, tipo: pasta.tipo || 'ambos' })) : [],
    };
  }
  return configuracao;
}

function salvarConfiguracao() {
  gravarJson(caminhoNoDiretorioBoletos(ARQUIVO_CONFIG), obterConfiguracao());
}

function obterProcessados(): Record<string, RegistroArquivoProcessado> {
  if (!processados) {
    processados = lerJson<Record<string, RegistroArquivoProcessado>>(caminhoNoDiretorioBoletos(ARQUIVO_PROCESSADOS), {});
  }
  return processados;
}

function salvarProcessados() {
  gravarJson(caminhoNoDiretorioBoletos(ARQUIVO_PROCESSADOS), obterProcessados());
}

function chaveArquivo(caminho: string) {
  return path.resolve(caminho).toLowerCase();
}

function registrarHistorico(evento: Omit<EventoHistorico, 'id' | 'data'>) {
  const completo: EventoHistorico = { id: randomUUID(), data: new Date().toISOString(), ...evento };
  historico = [completo, ...historico].slice(0, LIMITE_HISTORICO);
  console.log(`[monitoramento] ${completo.sucesso ? 'OK' : 'ERRO'} ${completo.arquivo}: ${completo.mensagem}`);
}

function tipoDoArquivo(nome: string): 'remessa' | 'pagos' | null {
  const minusculo = nome.toLowerCase();
  if (minusculo.endsWith('.txt')) return 'remessa';
  if (minusculo.endsWith('.pdf')) return 'pagos';
  return null;
}

function aceitaArquivo(tipoPasta: TipoPasta, nome: string): boolean {
  const tipo = tipoDoArquivo(nome);
  if (!tipo) return false;
  if (tipoPasta === 'ambos') return true;
  return tipoPasta === 'remessas' ? tipo === 'remessa' : tipo === 'pagos';
}

function listarArquivosRecursivo(diretorio: string, tipoPasta: TipoPasta, profundidade = 0): string[] {
  if (profundidade > PROFUNDIDADE_MAXIMA) return [];

  const resultado: string[] = [];
  for (const entrada of fs.readdirSync(diretorio, { withFileTypes: true })) {
    if (entrada.name.startsWith('.') || entrada.name.startsWith('~$')) continue;
    const caminho = path.join(diretorio, entrada.name);
    if (entrada.isDirectory()) {
      resultado.push(...listarArquivosRecursivo(caminho, tipoPasta, profundidade + 1));
    } else if (entrada.isFile() && aceitaArquivo(tipoPasta, entrada.name)) {
      resultado.push(caminho);
    }
  }
  return resultado;
}

// Arquivos de banco costumam vir em Latin-1; se o conteudo nao for UTF-8
// valido, decodifica como Latin-1 para nao corromper nomes acentuados nem
// deslocar as posicoes fixas do layout.
function decodificarTexto(buffer: Buffer): string {
  const utf8 = buffer.toString('utf-8');
  return utf8.includes('�') ? buffer.toString('latin1') : utf8;
}

async function processarArquivo(caminho: string, pasta: PastaMonitorada) {
  const tipo = tipoDoArquivo(caminho)!;
  const nomeExibicao = path.relative(pasta.caminho, caminho) || path.basename(caminho);
  const buffer = fs.readFileSync(caminho);

  if (tipo === 'remessa') {
    if (!pasta.empresa) {
      registrarHistorico({ arquivo: nomeExibicao, tipo, sucesso: false, mensagem: 'Pasta sem empresa definida para remessas.' });
      return;
    }

    const { registros, linhasInvalidas } = parsearArquivoRemessa(decodificarTexto(buffer));
    if (registros.length === 0) {
      registrarHistorico({ arquivo: nomeExibicao, tipo, sucesso: false, mensagem: 'Nenhum registro de remessa valido.' });
      return;
    }

    // Nao grava direto: os boletos novos vao para a fila de revisao e o
    // usuario confirma no modal de boas-vindas.
    const r = enfileirarRegistrosRemessa(pasta.empresa, registros, nomeExibicao);
    const partes = [`${r.novos} novo(s) aguardando revisao`, `${r.jaCadastrados} ja cadastrado(s)`];
    if (r.jaNaFila > 0) partes.push(`${r.jaNaFila} ja estava(m) na revisao`);
    if (linhasInvalidas > 0) partes.push(`${linhasInvalidas} linha(s) invalida(s)`);
    registrarHistorico({ arquivo: nomeExibicao, tipo, sucesso: true, mensagem: `${pasta.empresa}: ${partes.join(', ')}.` });
    return;
  }

  // Tambem nao da baixa direto: os pagamentos que batem vao para a fila de
  // revisao; valor divergente ou boleto inexistente vao para a Conferencia.
  const r = await enfileirarPagamentosPdf(buffer, pasta.empresa, nomeExibicao);
  const partes = [`${r.novos} pagamento(s) aguardando revisao`];
  if (r.jaPagos > 0) partes.push(`${r.jaPagos} ja estava(m) pago(s)`);
  if (r.jaNaFila > 0) partes.push(`${r.jaNaFila} ja estava(m) na revisao`);
  if (r.conferencia > 0) partes.push(`${r.conferencia} para conferencia`);
  registrarHistorico({ arquivo: nomeExibicao, tipo, sucesso: true, mensagem: `${r.empresa}: ${partes.join(', ')}.` });
}

async function verificarPasta(pasta: PastaMonitorada) {
  if (!fs.existsSync(pasta.caminho)) {
    errosPorPasta.set(pasta.id, 'Pasta nao encontrada (desconectada ou renomeada?).');
    return;
  }
  errosPorPasta.delete(pasta.id);

  const mapa = obterProcessados();
  const agora = Date.now();

  for (const caminho of listarArquivosRecursivo(pasta.caminho, pasta.tipo)) {
    let info: fs.Stats;
    try {
      info = fs.statSync(caminho);
    } catch {
      continue;
    }

    const chave = chaveArquivo(caminho);
    const anterior = mapa[chave];
    if (anterior && anterior.tamanho === info.size && anterior.modificadoEm === info.mtimeMs) continue;
    if (agora - info.mtimeMs < TEMPO_ESTABILIDADE_MS) continue;

    try {
      await processarArquivo(caminho, pasta);
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      // Arquivo travado (aberto em outro programa): tenta na proxima varredura.
      if (/EBUSY|EPERM|EACCES/.test(mensagem)) continue;
      registrarHistorico({
        arquivo: path.relative(pasta.caminho, caminho),
        tipo: tipoDoArquivo(caminho)!,
        sucesso: false,
        mensagem,
      });
    }

    // Marca como visto mesmo em caso de erro de conteudo, para nao repetir o
    // mesmo erro a cada minuto. Se o arquivo for substituido, sera lido de novo.
    mapa[chave] = { tamanho: info.size, modificadoEm: info.mtimeMs, processadoEm: new Date().toISOString() };
    salvarProcessados();
  }
}

// Varredura em andamento. Quem pede uma nova enquanto outra roda espera a
// atual terminar e depois roda de novo (pode ter chegado arquivo ou pasta nova).
let varreduraAtual: Promise<void> | null = null;
let novaVarreduraPedida = false;

export async function verificarAgora(): Promise<void> {
  if (varreduraAtual) {
    novaVarreduraPedida = true;
    await varreduraAtual;
    if (novaVarreduraPedida) {
      novaVarreduraPedida = false;
      return verificarAgora();
    }
    // outra chamada que tambem esperava ja disparou a nova varredura
    if (varreduraAtual) await varreduraAtual;
    return;
  }
  varreduraAtual = executarVarredura().finally(() => {
    varreduraAtual = null;
  });
  return varreduraAtual;
}

async function executarVarredura(): Promise<void> {
  verificando = true;
  try {
    for (const pasta of obterConfiguracao().pastas.filter(item => item.ativa)) {
      try {
        await verificarPasta(pasta);
      } catch (erro) {
        console.error(`[monitoramento] Erro ao verificar ${pasta.caminho}:`, erro);
        errosPorPasta.set(pasta.id, erro instanceof Error ? erro.message : String(erro));
      }
    }
  } finally {
    ultimaVerificacao = new Date().toISOString();
    verificando = false;
    verificacaoInicialConcluida = true;
  }
}

// true depois da primeira varredura apos o app abrir. O modal de boas-vindas
// espera isso para mostrar o resultado completo (e nao uma lista pela metade).
let verificacaoInicialConcluida = false;
export function obterVerificacaoInicialConcluida() {
  return verificacaoInicialConcluida || !obterConfiguracao().pastas.some(item => item.ativa);
}

function agendar() {
  if (temporizador) clearInterval(temporizador);
  temporizador = setInterval(() => {
    void verificarAgora();
  }, obterConfiguracao().intervaloSegundos * 1000);
}

export function iniciarMonitoramento() {
  agendar();
  // Primeira varredura logo apos subir, para pegar o que chegou com o PC desligado.
  void verificarAgora();
}

export function obterStatus(): StatusMonitoramento {
  const config = obterConfiguracao();
  return {
    ativo: config.pastas.some(item => item.ativa),
    intervaloSegundos: config.intervaloSegundos,
    ultimaVerificacao,
    verificando,
    pastas: config.pastas.map(pasta => ({
      ...pasta,
      existe: fs.existsSync(pasta.caminho),
      erro: errosPorPasta.get(pasta.id),
    })),
    historico,
  };
}

export function adicionarPasta(dados: { caminho: string; empresa: string; tipo: TipoPasta; importarExistentes: boolean }):
  | { sucesso: true; pasta: PastaMonitorada }
  | { sucesso: false; erro: string } {
  const caminho = path.resolve(dados.caminho.trim());
  if (!dados.caminho.trim() || !fs.existsSync(caminho) || !fs.statSync(caminho).isDirectory()) {
    return { sucesso: false, erro: 'Pasta nao encontrada.' };
  }

  if (path.resolve(caminho).toLowerCase() === path.resolve(obterDiretorioBoletos()).toLowerCase()) {
    return { sucesso: false, erro: 'Escolha uma pasta diferente da pasta interna das planilhas.' };
  }

  const empresa = normalizarIdEmpresa(dados.empresa || '');
  if (empresa && !listarEmpresas().some(item => item.id === empresa)) {
    return { sucesso: false, erro: 'Empresa invalida.' };
  }

  const tipo: TipoPasta = ['remessas', 'pagos', 'ambos'].includes(dados.tipo) ? dados.tipo : 'ambos';
  if (tipo === 'remessas' && !empresa) {
    return { sucesso: false, erro: 'Escolha a empresa das remessas desta pasta.' };
  }

  const config = obterConfiguracao();
  const existente = config.pastas.find(item => chaveArquivo(item.caminho) === chaveArquivo(caminho));
  if (existente && (existente.tipo === tipo || existente.tipo === 'ambos')) {
    return { sucesso: false, erro: 'Esta pasta ja esta sendo monitorada.' };
  }

  // Sem "importar existentes", os arquivos que ja estao la viram a linha de
  // base: so o que chegar ou mudar dai em diante sera importado.
  if (!dados.importarExistentes) {
    const mapa = obterProcessados();
    for (const arquivo of listarArquivosRecursivo(caminho, tipo)) {
      const info = fs.statSync(arquivo);
      mapa[chaveArquivo(arquivo)] = { tamanho: info.size, modificadoEm: info.mtimeMs, processadoEm: new Date().toISOString() };
    }
    salvarProcessados();
  }

  // Mesma pasta ja cadastrada para o outro tipo: passa a receber os dois.
  if (existente) {
    existente.tipo = 'ambos';
    if (!existente.empresa) existente.empresa = empresa;
    salvarConfiguracao();
    void verificarAgora();
    return { sucesso: true, pasta: existente };
  }

  const pasta: PastaMonitorada = { id: randomUUID(), caminho, tipo, empresa, ativa: true, criadaEm: new Date().toISOString() };
  config.pastas.push(pasta);
  salvarConfiguracao();
  void verificarAgora();
  return { sucesso: true, pasta };
}

export function atualizarPasta(id: string, dados: { ativa?: boolean; empresa?: string }): boolean {
  const pasta = obterConfiguracao().pastas.find(item => item.id === id);
  if (!pasta) return false;
  if (typeof dados.ativa === 'boolean') pasta.ativa = dados.ativa;
  if (typeof dados.empresa === 'string') pasta.empresa = normalizarIdEmpresa(dados.empresa);
  salvarConfiguracao();
  return true;
}

export function removerPasta(id: string): boolean {
  const config = obterConfiguracao();
  const antes = config.pastas.length;
  config.pastas = config.pastas.filter(item => item.id !== id);
  if (config.pastas.length === antes) return false;
  errosPorPasta.delete(id);
  salvarConfiguracao();
  return true;
}

export function definirIntervalo(segundos: number) {
  obterConfiguracao().intervaloSegundos = Math.max(INTERVALO_MINIMO_SEGUNDOS, Math.round(segundos));
  salvarConfiguracao();
  agendar();
}
