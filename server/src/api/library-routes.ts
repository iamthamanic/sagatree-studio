/**
 * Library HTTP adapters — composition barrel mounting domain route groups.
 * Location: server/src/api/library-routes.ts
 *
 * Solo loopback may fall back to the host solo actor only when auth is not
 * configured (Local Admin). Plain UNAUTHENTICATED remote sessions stay 401.
 * CSRF stays fail-closed for ORIGIN_DENIED / HOST_DENIED / forged identity.
 */
import type { Hono } from 'hono';
import type { LibraryHttpDeps } from './library/shared.ts';
import { mountLibraryCharacterRoutes } from './library/characters-routes.ts';
import { mountLibraryWorldRoutes } from './library/worlds-routes.ts';
import { mountLibraryNpcRoutes } from './library/npcs-routes.ts';
import { mountLibraryLookRoutes } from './library/looks-routes.ts';
import { mountLibraryItemAndProjectRoutes } from './library/items-projects-routes.ts';

export type { LibraryHttpDeps };

export function mountLibraryHttpRoutes(app: Hono, deps: LibraryHttpDeps): void {
  mountLibraryCharacterRoutes(app, deps);
  mountLibraryWorldRoutes(app, deps);
  mountLibraryNpcRoutes(app, deps);
  mountLibraryLookRoutes(app, deps);
  mountLibraryItemAndProjectRoutes(app, deps);
}
