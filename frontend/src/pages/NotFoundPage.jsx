import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg py-16 animate-fade-up">
      <Card className="text-center space-y-4 p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-kb-primary/30 bg-kb-primary/10 text-kb-primary">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-kb-primary">
          404 — Out of Bounds
        </p>
        <h1 className="font-display text-2xl font-bold text-kb-text">Page not found</h1>
        <p className="text-sm text-kb-secondary">
          The page you are looking for does not exist in Krikbuzz Live.
        </p>
        <div className="pt-2 flex justify-center">
          <Link to="/">
            <Button>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Match Centre
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default NotFoundPage;
