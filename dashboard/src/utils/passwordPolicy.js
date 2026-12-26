export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 1024;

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

function normalizeForCommonCheck(password) {
  return password
    .toLowerCase()
    .trim()
    .replace(/^[\d\s!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]+/, "")
    .replace(/[\d\s!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]+$/, "");
}

function isRepeatedOrSequential(password) {
  const lower = password.toLowerCase();
  if (new Set(lower).size < 4) return true;
  if (/(.)\1{5,}/.test(lower)) return true;
  for (const seq of SEQUENTIAL_PATTERNS) {
    if (lower.includes(seq.slice(0, 6))) return true;
  }
  return false;
}

function isCommonPassword(password) {
  const lower = password.toLowerCase().trim();
  if (COMMON_PASSWORDS.has(lower)) return true;
  const core = normalizeForCommonCheck(password);
  return Boolean(core && COMMON_PASSWORDS.has(core));
}

export function evaluatePasswordPolicy(password) {
  const value = typeof password === "string" ? password : "";
  const hasMinLength = value.length >= MIN_PASSWORD_LENGTH;
  const hasMaxLength = value.length <= MAX_PASSWORD_LENGTH;
  const hasLower = /[a-z]/.test(value);
  const hasUpper = /[A-Z]/.test(value);
  const hasDigit = /[0-9]/.test(value);
  const hasSymbol = /[^a-zA-Z0-9]/.test(value);
  const groupCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  const hasVariety = groupCount >= 3;
  const notCommonOrSimple =
    value.length === 0 ? false : !isCommonPassword(value) && !isRepeatedOrSequential(value);

  const checks = [
    { id: "length", label: `Minimal ${MIN_PASSWORD_LENGTH} karakter`, passed: hasMinLength },
    {
      id: "variety",
      label: "Minimal 3 dari 4 jenis: huruf kecil, huruf besar, angka, simbol",
      passed: hasVariety,
    },
    {
      id: "strength",
      label: "Bukan kata sandi umum, berulang, atau urutan sederhana",
      passed: notCommonOrSimple,
    },
  ];

  let score = 0;
  if (value.length > 0) {
    if (hasMinLength) score += 1;
    if (hasVariety) score += 1;
    if (notCommonOrSimple) score += 1;
    if (value.length >= 16 && groupCount === 4 && notCommonOrSimple) score += 1;
  }

  let strengthLabel = "Belum diisi";
  let strengthTone = "idle";
  if (value.length > 0) {
    if (score <= 1) {
      strengthLabel = "Lemah";
      strengthTone = "weak";
    } else if (score === 2) {
      strengthLabel = "Cukup";
      strengthTone = "fair";
    } else if (score === 3) {
      strengthLabel = "Kuat";
      strengthTone = "strong";
    } else {
      strengthLabel = "Sangat kuat";
      strengthTone = "very-strong";
    }
  }

  let errorMessage = "";
  if (!value) {
    errorMessage = "Kata sandi baru wajib diisi.";
  } else if (!hasMinLength || !hasMaxLength) {
    errorMessage = `Kata sandi baru harus berisi ${MIN_PASSWORD_LENGTH} sampai ${MAX_PASSWORD_LENGTH} karakter.`;
  } else if (isCommonPassword(value)) {
    errorMessage =
      "Kata sandi terlalu umum dan mudah ditebak. Gunakan kombinasi yang lebih unik.";
  } else if (isRepeatedOrSequential(value)) {
    errorMessage =
      "Kata sandi tidak boleh berupa karakter berulang atau urutan sederhana (seperti 123456 atau qwerty).";
  } else if (!hasVariety) {
    errorMessage =
      "Kata sandi harus menggabungkan minimal 3 dari 4 jenis karakter: huruf kecil, huruf besar, angka, atau simbol.";
  }

  return {
    valid: errorMessage === "",
    errorMessage,
    score,
    strengthLabel,
    strengthTone,
    checks,
  };
}
