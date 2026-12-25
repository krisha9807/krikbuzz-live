import { Link } from 'react-router-dom';
import Card from '../components/Card';
import Button from '../components/Button';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg py-16">
      <Card className="text-center space-y-4">
        <p className="font-mono text-sm font-semibold text-kb-accent">404</p>
        <h1 className="text-2xl font-bold text-kb-text">Page not found</h1>
        <p className="text-sm text-kb-secondary">
          The page you are looking for does not exist in Krikbuzz Live.
        </p>
        <div className="pt-2 flex justify-center">
          <Link to="/">
            <Button>Back to Match Centre</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default NotFoundPage;
