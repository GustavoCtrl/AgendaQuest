import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const APP_DIR = join(__dirname, '..', '..', 'src', 'app');

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routeFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

it.each(routeFiles(APP_DIR).map((path) => relative(APP_DIR, path)))(
  '%s exporta a tela de erro amigável como ErrorBoundary',
  (route) => {
    const source = readFileSync(join(APP_DIR, route), 'utf8');
    expect(source).toContain(
      "export { ScreenError as ErrorBoundary } from '@/components/ScreenError';",
    );
  },
);
