export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fieldErrors?: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    code = 'API_ERROR',
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

let accessTokenInMemory: string | null = null;
let refreshAttemptFn: (() => Promise<string | null>) | null = null;

export function setMemoryAccessToken(token: string | null): void {
  accessTokenInMemory = token;
}

export function getMemoryAccessToken(): string | null {
  return accessTokenInMemory;
}

export function configureRefreshHandler(refreshSession: () => Promise<string | null>): void {
  refreshAttemptFn = refreshSession;
}

function resolveBearer(): string | null {
  return accessTokenInMemory;
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefreshRetry?: boolean;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { skipAuth = false, skipRefreshRetry = false, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders);
  headers.set('X-Requested-With', 'AUREA');

  if (typeof rest.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = await resolveBearer();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, {
    ...rest,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && !skipAuth && !skipRefreshRetry && refreshAttemptFn) {
    const renewed = await refreshAttemptFn();
    if (renewed) {
      return apiFetch<T>(path, { ...options, skipRefreshRetry: true });
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    payload = await response.json();
  }

  if (!response.ok) {
    const errObj = (payload && typeof payload === 'object' ? payload : {}) as {
      error?: string;
      code?: string;
      fieldErrors?: Record<string, string[]>;
    };
    throw new ApiClientError(
      response.status,
      errObj.error ?? `Request failed (${response.status})`,
      errObj.code ?? 'REQUEST_FAILED',
      errObj.fieldErrors,
    );
  }

  return payload as T;
}
