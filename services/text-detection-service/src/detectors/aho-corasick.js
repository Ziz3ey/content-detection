/*
 * ALUR KERJA ALGORITMA AHO-CORASICK (Text Detection Service):
 * 1. Normalisasi semua pola kata kunci dan masukkan ke pohon Trie (constructor).
 * 2. Bangun failure link + gabungan output menggunakan BFS (build).
 * 3. Pindai teks halaman satu kali lintasan / single-pass O(n + m + z) (search).
 * 4. Saring kecocokan dengan word boundary (jika aktif) lalu urutkan hasil temuan.
 */
const { assertValidCategory } = require("../config/categories");
const { normalizeText } = require("../utils/normalize-text");

// Membuat 1 simpul (node) pada pohon Trie Aho-Corasick.
function createNode() {
  return {
    children: new Map(), // Cabang karakter berikutnya
    failure: null, // Tautan mundur (failure link) jika karakter tidak cocok
    directOutputs: [], // Pola yang berakhir tepat di node ini
    outputs: [], // Semua pola yang cocok (langsung + lewat failure link)
  };
}

// Mengecek batas kata agar kata normal yang kebetulan mengandung pola tidak ikut terdeteksi (cegah false positive).
function isWordBoundary(text, start, end) {
  const hasStartBoundary = start === 0 || !/[a-z0-9]/i.test(text[start - 1]);
  const hasEndBoundary =
    end === text.length - 1 || !/[a-z0-9]/i.test(text[end + 1]);
  return hasStartBoundary && hasEndBoundary;
}

class AhoCorasick {
  // Tahap 1: Membangun pohon Trie dari seluruh daftar pola (pattern + kategori).
  constructor(patterns) {
    if (!Array.isArray(patterns)) {
      throw new TypeError("Patterns must be an array.");
    }

    this.root = createNode();
    this.root.failure = this.root;
    this.built = false;

    const registeredPatterns = new Set();

    for (const entry of patterns) {
      if (entry === null || typeof entry !== "object") {
        throw new TypeError(
          "Each pattern must include a pattern and category.",
        );
      }

      const pattern = normalizeText(entry.pattern);
      assertValidCategory(entry.category);

      // Lewati jika pola dan kategori yang sama sudah pernah didaftarkan.
      const registryKey = JSON.stringify([pattern, entry.category]);
      if (registeredPatterns.has(registryKey)) {
        continue;
      }
      registeredPatterns.add(registryKey);

      // Masukkan setiap karakter pola ke dalam Trie.
      let node = this.root;
      for (let index = 0; index < pattern.length; index += 1) {
        const character = pattern[index];
        if (!node.children.has(character)) {
          node.children.set(character, createNode());
        }
        node = node.children.get(character);
      }

      // Tandai node terakhir sebagai akhir dari pola tersebut.
      node.directOutputs.push({ pattern, category: entry.category });
    }

    // Lanjut bangun failure link setelah seluruh pola masuk ke Trie.
    this.build();
  }

  // Tahap 2: Membangun failure link menggunakan BFS agar pencarian tidak perlu mengulang dari awal teks.
  build() {
    const queue = [];
    this.root.outputs = this.root.directOutputs.slice();

    // Semua anak langsung dari root memiliki failure link yang menunjuk kembali ke root.
    for (const child of this.root.children.values()) {
      child.failure = this.root;
      child.outputs = child.directOutputs.slice();
      queue.push(child);
    }

    // Telusuri Trie lapis demi lapis (BFS) untuk menyambungkan failure link dan menggabungkan output pola.
    for (let queueIndex = 0; queueIndex < queue.length; queueIndex += 1) {
      const node = queue[queueIndex];

      for (const [character, child] of node.children) {
        let fallback = node.failure;

        // Cari ancestor terdekat lewat failure link yang punya cabang karakter yang sama.
        while (fallback !== this.root && !fallback.children.has(character)) {
          fallback = fallback.failure;
        }

        if (fallback.children.has(character)) {
          child.failure = fallback.children.get(character);
        } else {
          child.failure = this.root;
        }

        // Gabungkan output langsung dengan output dari failure link agar pola beririsan tetap tertangkap.
        child.outputs = child.directOutputs.concat(child.failure.outputs);
        queue.push(child);
      }
    }

    this.built = true;
    return this;
  }

  // Tahap 3: Pencarian multi-pattern satu kali lintasan (single-pass) dengan kompleksitas O(n + m + z).
  search(text, options = {}) {
    const normalizedText = normalizeText(text);
    if (!this.built) {
      this.build();
    }

    const matches = [];
    let node = this.root;

    // Pindai teks dari karakter pertama sampai terakhir hanya 1 kali.
    for (let index = 0; index < normalizedText.length; index += 1) {
      const character = normalizedText[index];

      // Jika cabang karakter tidak ada, ikuti failure link tanpa memundurkan indeks teks.
      while (node !== this.root && !node.children.has(character)) {
        node = node.failure;
      }

      if (node.children.has(character)) {
        node = node.children.get(character);
      }

      // Catat semua pola yang berakhir pada posisi karakter saat ini.
      for (const output of node.outputs) {
        const end = index;
        const start = end - output.pattern.length + 1;

        // Jika opsi wordBoundary aktif, abaikan kecocokan yang hanya potongan kata.
        if (
          options.wordBoundary &&
          !isWordBoundary(normalizedText, start, end)
        ) {
          continue;
        }

        matches.push({
          pattern: output.pattern,
          category: output.category,
          start,
          end,
        });
      }
    }

    // Urutkan hasil temuan berdasarkan posisi munculnya di teks agar deterministik.
    return matches.sort(
      (left, right) =>
        left.start - right.start ||
        left.end - right.end ||
        left.pattern.localeCompare(right.pattern) ||
        left.category.localeCompare(right.category),
    );
  }
}

module.exports = { AhoCorasick, isWordBoundary };

