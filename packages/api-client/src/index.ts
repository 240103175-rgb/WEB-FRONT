// Typed client generated from docs/specs/openapi.yaml (single source of truth).
// Regenerate with `pnpm gen:api`; CI fails if src/schema.ts drifts from the spec.
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type { paths, components };
export type Schemas = components['schemas'];
export type PublicPage = Schemas['PublicPage'];
export type PublicProduct = Schemas['PublicProduct'];
export type Order = Schemas['Order'];
export type OrderStatus = Schemas['OrderStatus'];
export type CheckoutInput = Schemas['CheckoutInput'];
export type CheckoutResult = Schemas['CheckoutResult'];
export type Money = Schemas['Money'];

export function createApiClient(baseUrl: string, getToken?: () => string | null | undefined) {
  const client = createClient<paths>({ baseUrl });
  if (getToken) {
    client.use({
      onRequest({ request }) {
        const token = getToken();
        if (token) request.headers.set('Authorization', `Bearer ${token}`);
        return request;
      },
    });
  }
  return client;
}

export type ApiClient = ReturnType<typeof createApiClient>;
