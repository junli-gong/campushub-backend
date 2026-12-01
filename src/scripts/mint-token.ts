import { readJwtSecret } from '../config/environment';
import { issueToken } from '../services/token.service';

async function main(): Promise<void> {
  const userId = process.argv[2];
  if (userId === undefined)
    throw new Error('Usage: npm run auth:token -- USER_ID');
  console.log(await issueToken(userId, readJwtSecret()));
}

void main().catch((error: unknown): void => {
  console.error(error);
  process.exitCode = 1;
});
