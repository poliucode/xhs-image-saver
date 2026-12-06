import type { Hono } from 'hono';

export interface ServiceModule {
  readonly name: string;
  readonly basePath: string;
  readonly description: string;
  readonly router: Hono;
}

/**
 * Mount optional feature modules under `/api/v1/<basePath>` so future tools can plug into the same server.
 */
export function mountServiceModules(app: Hono, modules: ServiceModule[]): string[] {
  const mountedNames: string[] = ['xhs-image-saver'];

  for (const mod of modules) {
    const normalizedPath = mod.basePath.startsWith('/') ? mod.basePath : `/${mod.basePath}`;
    app.route(`/api/v1${normalizedPath}`, mod.router);
    mountedNames.push(mod.name);
  }

  return mountedNames;
}
