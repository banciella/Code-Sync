import { Component, ReactNode } from 'react';

interface Props { name: string; children: ReactNode }
interface State { error: Error | null }

// Se um painel quebrar, só ele mostra o erro — o resto da tela continua funcionando.
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error(`[CodeSync] erro no painel ${this.props.name}:`, error, info?.componentStack || '');
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="h-full p-3 text-xs text-red-300 bg-[#2a1b1b] overflow-auto">
        <div className="font-semibold mb-1">Erro no painel {this.props.name}</div>
        <pre className="whitespace-pre-wrap">{String(this.state.error.stack || this.state.error)}</pre>
        <button type="button" className="btn-ghost mt-2" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
      </div>
    );
  }
}
