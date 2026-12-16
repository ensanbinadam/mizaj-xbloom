import forge from 'node-forge';
import { XBloomClient } from './xbloom-core.js';
import { RSA_PUBLIC_KEY_B64 } from './xbloom-schema.js';

const publicKey = forge.pki.publicKeyFromAsn1(forge.asn1.fromDer(forge.util.decode64(RSA_PUBLIC_KEY_B64)));
export function encryptBrowserForm(data, key = publicKey) {
  if (!globalThis.crypto?.getRandomValues) throw new Error('يحتاج الاتصال سياقًا آمنًا يدعم التشفير. افتح رابط الموقع HTTPS.');
  const plain = new TextEncoder().encode(JSON.stringify(data));
  let encrypted = '';
  for (let i = 0; i < plain.length; i += 117) {
    const bytes = String.fromCharCode(...plain.subarray(i, i + 117));
    encrypted += key.encrypt(bytes, 'RSAES-PKCS1-V1_5');
  }
  return forge.util.encode64(encrypted);
}
export class BrowserCloudClient extends XBloomClient {
  constructor(options = {}) { super({ ...options, encryptor: encryptBrowserForm }); }
}
