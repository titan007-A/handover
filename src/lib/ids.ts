import { randomInt } from "node:crypto";

// Crockford base32 without I, L, O, U: easy to read out and type.
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

function pick(length: number, alphabet = ALPHABET) {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

export const publicId = () => pick(10);

export const verifyCode = () => {
  const upper = ALPHABET.toUpperCase();
  return `HND-${pick(4, upper)}-${pick(2, upper)}`;
};
