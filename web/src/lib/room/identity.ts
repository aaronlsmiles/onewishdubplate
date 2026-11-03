/** The shortest salt the room accepts. A short or missing salt fails the gate closed (503): a weak salt would make the
 *  hashes guessable from a list of emails. */
export const MIN_SALT_LENGTH = 16;

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

/** HMAC-SHA256(salt, email) as lower-case hex. The email arrives already normalised (normAccessEmail), so the same
 *  person always gets the same hash. This is the only form of the email the room keeps: it is never stored, logged or
 *  returned. */
export async function emailHash(salt: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(email)));
}
