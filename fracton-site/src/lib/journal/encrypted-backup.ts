/**
 * Password-protected Fracton backups.
 *
 * The file wraps an ordinary Fracton full backup (see import-export.ts) in the
 * same Argon2id + AES-256-GCM primitives the journal vault and sync file use,
 * so a backup left in a downloads folder or cloud drive reveals nothing
 * without its passphrase. Restoring decrypts it back to the plain backup JSON
 * and then goes through the normal import preview.
 */
import { MIN_VAULT_PASSPHRASE_LENGTH, passphraseCrypto } from '../crypto/vault';

export const ENCRYPTED_BACKUP_FORMAT = 'fracton-encrypted-backup';
export const ENCRYPTED_BACKUP_EXTENSION = '.fractonbackup';

interface EncryptedBackupFile {
	format: typeof ENCRYPTED_BACKUP_FORMAT;
	version: 1;
	createdAt: string;
	kdf: { algo: 'argon2id'; salt: string; m: number; t: number; p: number };
	cipher: { nonce: string; ciphertext: string };
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));

const parse = (input: unknown): unknown => {
	if (typeof input !== 'string') return input;
	try { return JSON.parse(input); } catch { return null; }
};

const asEncryptedFile = (input: unknown): EncryptedBackupFile | null => {
	const value = parse(input);
	if (!isRecord(value) || value.format !== ENCRYPTED_BACKUP_FORMAT) return null;
	const kdf = value.kdf;
	const cipher = value.cipher;
	if (!isRecord(kdf) || kdf.algo !== 'argon2id' || typeof kdf.salt !== 'string') return null;
	if (!isRecord(cipher) || typeof cipher.nonce !== 'string' || typeof cipher.ciphertext !== 'string') return null;
	return value as unknown as EncryptedBackupFile;
};

export const encryptedBackup = {
	format: ENCRYPTED_BACKUP_FORMAT,
	extension: ENCRYPTED_BACKUP_EXTENSION,
	minimumPassphraseLength: MIN_VAULT_PASSPHRASE_LENGTH,

	/** True when the text or object is a password-protected Fracton backup. */
	isEncrypted: (input: unknown): boolean => asEncryptedFile(input) !== null,

	/** Encrypts a Fracton full backup object with a new passphrase. */
	async encrypt(backup: unknown, passphrase: string): Promise<EncryptedBackupFile> {
		if (Array.from(passphrase).length < MIN_VAULT_PASSPHRASE_LENGTH || !passphrase.trim()) throw new Error('passphrase-too-short');
		const salt = passphraseCrypto.newSalt();
		const kdf = passphraseCrypto.kdfParams;
		const key = await passphraseCrypto.deriveKey(passphrase, salt, kdf);
		return {
			format: ENCRYPTED_BACKUP_FORMAT,
			version: 1,
			createdAt: new Date().toISOString(),
			kdf: { algo: 'argon2id', salt, ...kdf },
			cipher: await passphraseCrypto.encrypt(key, backup),
		};
	},

	/** Decrypts a password-protected backup back to the plain backup object. */
	async decrypt(input: unknown, passphrase: string): Promise<unknown> {
		const file = asEncryptedFile(input);
		if (!file) throw new Error('This is not a password-protected Fracton backup.');
		if (!passphraseCrypto.isSupportedKdf(file.kdf)) throw new Error('This backup uses unsupported encryption settings.');
		const key = await passphraseCrypto.deriveKey(passphrase, file.kdf.salt, file.kdf);
		try {
			return await passphraseCrypto.decrypt(key, file.cipher);
		} catch {
			throw new Error('wrong-passphrase');
		}
	},
};
