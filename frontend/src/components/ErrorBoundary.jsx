import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import Button from './Button';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary]', error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="min-h-screen bg-kb-bg text-kb-text flex items-center justify-center p-6"
        >
          <div className="w-full max-w-md rounded-2xl bg-kb-card border border-kb-border p-8 shadow-card text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-kb-danger/15 text-kb-danger border border-kb-danger/30">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-kb-text">Something went wrong</h1>
            <p className="mt-2 text-sm text-kb-secondary">
              {this.state.error?.message ||
                'An unexpected interface error occurred. Please reload the page.'}
            </p>
            <div className="mt-6 flex justify-center">
              <Button onClick={this.handleReload}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reload Application
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
