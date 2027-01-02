import { test } from "node:test";
import assert from "node:assert/strict";
import { decryptSecret, encryptSecret } from "../src/lib/secret-box.ts";

const SECRET = "test-secret-that-is-long-enough";

test("round trips and uses a fresh IV each time", async () => {
  const first = await encryptSecret("bot-token-value", SECRET);
  const second = await encryptSecret("bot-token-value", SECRET);
  assert.notEqual(first, second);
  assert.ok(!first.includes("bot-token-value"));
  assert.equal(await decryptSecret(first, SECRET), "bot-token-value");
});

test("rejects tampering, a wrong key and unknown formats", async () => {
  const boxed = await encryptSecret("value", SECRET);
  const [version, iv, ciphertext] = boxed.split(".");
  const bytes = Buffer.from(ciphertext, "base64");
  bytes[0] ^= 1;
  await assert.rejects(
    decryptSecret(`${version}.${iv}.${bytes.toString("base64")}`, SECRET)
  );
  await assert.rejects(decryptSecret(boxed, "another-secret-long-enough"));
  await assert.rejects(decryptSecret("plaintext", SECRET));
  await assert.rejects(encryptSecret("value", "short"));
});
