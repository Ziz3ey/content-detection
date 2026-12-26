const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 1024;

const COMMON_PASSWORDS = new Set([
  "password",
  "passw0rd",
  "p@ssword",
  "p@ssw0rd",
  "admin",
  "administrator",
  "adminadmin",
  "qwerty",
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
  "letmein",
  "welcome",
  "iloveyou",
  "monkey",
  "dragon",
  "master",
  "superman",
  "batman",
  "rahasia",
  "sandiku",
  "katasandi",
  "pengguna",
  "petugas",
  "operator",
  "sumbawa",
  "pemkab",
  "kominfosandi",
  "diskominfotik",
  "diskominfosandi",
  "indonesia",
  "merdeka",
  "bismillah",
  "alhamdulillah",
  "changeme",
  "default",
  "root",
  "test",
  "testing",
  "demo",
]);

const SEQUENTIAL_PATTERNS = [
  "0123456789",
  "9876543210",
  "abcdefghij",
  "bcdefghijk",
  "cdefghijkl",
  "defghijklm",
  "efghijklmn",
  "fghijklmno",
  "ghijklmnop",
  "hijklmnopq",
  "ijklmnopqr",
  "jklmnopqrs",
  "klmnopqrst",
  "lmnopqrstu",
  "mnopqrstuv",
  "nopqrstuvw",
  "opqrstuvwx",
  "pqrstuvwxy",
  "qrstuvwxyz",
  "zyxwvutsrq",
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
];

function countCharacterGroups(password) {
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const count = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  return { hasLower, hasUpper, hasDigit, hasSymbol, count };
}

function normalizeForCommonCheck(password) {
  return password
    .toLowerCase()
    .trim()
    .replace(/^[\d\s!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]+/, "")
    .replace(/[\d\s!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]+$/, "");
}

function isRepeatedOrSequential(password) {
  const lower = password.toLowerCase();
  const uniqueChars = new Set(lower).size;
  if (uniqueChars < 4) {
    return true;
  }
  if (/(.)\1{5,}/.test(lower)) {
    return true;
  }
  for (const seq of SEQUENTIAL_PATTERNS) {
    if (seq.length >= 6 && lower.includes(seq.slice(0, 6))) {
      return true;
    }
  }
  return false;
}

function isCommonPassword(password) {
  const lower = password.toLowerCase().trim();
  if (COMMON_PASSWORDS.has(lower)) {
    return true;
  }
  const core = normalizeForCommonCheck(password);
  if (core && COMMON_PASSWORDS.has(core)) {
    return true;
  }
  return false;
}

function containsPersonalInfo(password, { username = "", email = "" } = {}) {
  const lower = password.toLowerCase();
  const normalizedUser = typeof username === "string" ? username.trim().toLowerCase() : "";
  if (normalizedUser.length >= 3 && lower.includes(normalizedUser)) {
    return "Kata sandi tidak boleh mengandung nama pengguna.";
  }

  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const emailLocal = normalizedEmail.includes("@")
    ? normalizedEmail.split("@")[0]
    : "";
  if (emailLocal.length >= 4 && lower.includes(emailLocal)) {
    return "Kata sandi tidak boleh mengandung alamat email Anda.";
  }

  return null;
}

function validatePasswordPolicy(password, context = {}) {
  if (typeof password !== "string" || password.length === 0) {
    return {
      valid: false,
      code: "INVALID_PASSWORD",
      message: "Kata sandi baru wajib diisi.",
    };
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      code: "INVALID_PASSWORD",
      message: `Kata sandi baru harus berisi ${MIN_PASSWORD_LENGTH} sampai ${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }

  const personalInfoError = containsPersonalInfo(password, context);
  if (personalInfoError) {
    return {
      valid: false,
      code: "WEAK_PASSWORD",
      message: personalInfoError,
    };
  }

  if (isCommonPassword(password)) {
    return {
      valid: false,
      code: "WEAK_PASSWORD",
      message: "Kata sandi terlalu umum dan mudah ditebak. Gunakan kombinasi yang lebih unik.",
    };
  }

  if (isRepeatedOrSequential(password)) {
    return {
      valid: false,
      code: "WEAK_PASSWORD",
      message: "Kata sandi tidak boleh berupa karakter berulang atau urutan sederhana (seperti 123456 atau qwerty).",
    };
  }

  const groups = countCharacterGroups(password);
  if (groups.count < 3) {
    return {
      valid: false,
      code: "WEAK_PASSWORD",
      message:
        "Kata sandi harus menggabungkan minimal 3 dari 4 jenis karakter: huruf kecil, huruf besar, angka, atau simbol.",
    };
  }

  return { valid: true };
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  COMMON_PASSWORDS,
  countCharacterGroups,
  isCommonPassword,
  isRepeatedOrSequential,
  validatePasswordPolicy,
};
