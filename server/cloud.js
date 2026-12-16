// Server adapter retained for optional self-hosting. The published website uses
// the same cloud client directly from the browser; no backend setup is required.
import { publicEncrypt, constants, createPublicKey } from 'node:crypto';
import { XBloomClient } from '../src/xbloom-core.js';
import { RSA_PUBLIC_KEY_B64 } from '../src/xbloom-schema.js';
export { cloudErrors, toCloudRecipe, validateShareUrl, assertSharedMatches } from '../src/xbloom-schema.js';
const PUBLIC_KEY = createPublicKey({ key: Buffer.from(RSA_PUBLIC_KEY_B64, 'base64'), type: 'spki', format: 'der' });
export function encryptForm(data, key = PUBLIC_KEY) {
  const input = Buffer.from(JSON.stringify(data), 'utf8');
  const chunks = [];
  for (let i = 0; i < input.length; i += 117) chunks.push(publicEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, input.subarray(i, i + 117)));
  return Buffer.concat(chunks).toString('base64');
}
export class CloudClient extends XBloomClient {
  constructor(options = {}) { super({ ...options, encryptor: encryptForm }); }
}
