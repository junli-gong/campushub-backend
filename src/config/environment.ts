export interface Environment {
  port: number;
  mongodbUri: string;
  databaseTimeoutMs: number;
}

export function readEnvironment(): Environment {
  const rawPort = process.env['PORT'] ?? '3000';
  const port = Number(rawPort);
  if (
    !/^\d+$/.test(rawPort) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const mongodbUri = process.env['MONGODB_URI'];
  if (!mongodbUri || !/^mongodb(?:\+srv)?:\/\//.test(mongodbUri)) {
    throw new Error('MONGODB_URI must be set to a MongoDB connection string');
  }
  return { port, mongodbUri, databaseTimeoutMs: 5000 };
}

export function readTestDatabaseUri(): string {
  const uri = process.env['TEST_MONGODB_URI'];
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error(
      'Set TEST_MONGODB_URI to a MongoDB replica set for integration tests',
    );
  }
  return uri;
}

export function readJwtSecret(): string {
  const secret = process.env['JWT_SECRET'];
  if (!secret || new TextEncoder().encode(secret).length < 32)
    throw new Error('JWT_SECRET must be a random secret of at least 32 bytes');
  return secret;
}

export function readClientOrigin(): string | undefined {
  const origin = process.env['CLIENT_ORIGIN'];
  if (origin === undefined || origin === '') return undefined;
  try {
    const url = new URL(origin);
    const localHttp =
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (url.origin !== origin || (url.protocol !== 'https:' && !localHttp))
      throw new Error('Invalid origin');
    return origin;
  } catch {
    throw new Error(
      'CLIENT_ORIGIN must be a single HTTPS origin or local HTTP origin',
    );
  }
}
