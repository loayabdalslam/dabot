import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * AES-256-GCM local credential vault.
 * Keeps secrets encrypted at rest on disk; bots receive masked references
 * and only inject decrypted values inside isolated runtime execution.
 */
export class LocalVault {
  private key: Buffer;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    const keyFile = path.join(dataDir, ".vault.key");
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, "utf8").trim();
      this.key = Buffer.from(hex, "hex");
    } else {
      this.key = crypto.randomBytes(32);
      fs.writeFileSync(keyFile, this.key.toString("hex"), { mode: 0o600 });
    }
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
  }

  decrypt(payload: string): string {
    if (!payload || !payload.includes(":")) return "";
    const parts = payload.split(":");
    if (parts.length !== 3) return "";
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      this.key,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  }

  static mask(secret: string): string {
    if (!secret) return "";
    if (secret.length <= 6) return "••••••";
    return `${secret.slice(0, 3)}••••${secret.slice(-3)}`;
  }
}
