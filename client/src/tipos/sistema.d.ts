export interface EstadoInicializacaoWindows {
  disponivel: boolean;
  ativo: boolean;
}

export interface ApiSistema {
  escolherPasta: () => Promise<string | null>;
  obterInicializacaoComWindows: () => Promise<EstadoInicializacaoWindows>;
  definirInicializacaoComWindows: (ativo: boolean) => Promise<EstadoInicializacaoWindows>;
}

declare global {
  interface Window {
    sistema?: ApiSistema;
  }
}
