/*
 * ALUR KERJA AGREGATOR (Aggregator Service):
 * 1. Terima teks, HTML, baseline (opsional), dan daftar tautan dari satu halaman.
 * 2. Panggil 3 detektor secara paralel: text-detection, defacement (jika ada baseline), dan link-detection (maks 5 URL bersamaan).
 * 3. Tunggu semua hasil dengan Promise.allSettled agar 1 detektor gagal tidak membatalkan hasil detektor lain.
 * 4. Gabungkan ketiga hasil menjadi satu respons JSON terstruktur.
 */
const { DownstreamError } = require("../clients/json-service-client");

// Batas jumlah permintaan paralel ke link-detection-service agar tidak membebani layanan.
const LINK_DETECTION_CONCURRENCY = 5;

// Membungkus hasil Promise.allSettled: jika satu layanan gagal, kembalikan status gagal tanpa mematikan hasil layanan lain.
function serviceResult(result, serviceName, logger) {
  if (result.status === "fulfilled") {
    return result.value;
  }

  const error =
    result.reason instanceof DownstreamError
      ? result.reason
      : new DownstreamError(
          "SERVICE_UNAVAILABLE",
          "Downstream service is unavailable.",
        );
  logger.warn?.(`${serviceName} request failed: ${error.code}.`);

  return {
    success: false,
    error: {
      code: error.code,
      message: error.message,
    },
  };
}

async function callDetector(serviceName, operation, logger) {
  logger.info?.(`Detector request started: ${serviceName}.`);
  try {
    const result = await operation();
    logger.info?.(`Detector response received: ${serviceName}.`);
    return result;
  } catch (error) {
    logger.warn?.(
      `Detector request failed: ${serviceName} (${error.code || "INTERNAL_ERROR"}).`,
    );
    throw error;
  }
}

// Menjalankan tugas async untuk banyak URL dengan batas jumlah proses bersamaan (concurrency limit).
async function settleWithConcurrency(values, concurrency, operation) {
  const results = new Array(values.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      try {
        results[index] = {
          status: "fulfilled",
          value: await operation(values[index]),
        };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }

  const workerCount = Math.min(concurrency, values.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

// Orkestrator utama: memanggil text-detection, defacement, dan link-detection secara paralel untuk satu halaman.
function createAggregatorService(clients, logger = console) {
  return async function analyze(input) {
    const links = Array.isArray(input.links) ? input.links : [];
    // Deteksi defacement hanya dijalankan jika halaman memiliki baseline pembanding.
    const defacementRequest = input.skipDefacement
      ? Promise.resolve(null)
      : callDetector(
          "defacement",
          () => clients.defacement.detect(input.html, input.baseline),
          logger,
        );
    // Semua tautan hasil crawling dikirim ke link-detection-service maksimal 5 URL sekaligus.
    const linkDetectionRequest = (async () => {
      const results = await settleWithConcurrency(
        links,
        LINK_DETECTION_CONCURRENCY,
        (url) =>
          callDetector(
            "linkDetection",
            () => clients.linkDetection.detect(url),
            logger,
          ),
      );
      const linkResults = results.map((result, index) => {
        if (result.status === "fulfilled") {
          const detection = result.value.data;
          return {
            url: links[index],
            detected: detection.detected,
            indicators: detection.indicators,
          };
        }

        return {
          url: links[index],
          ...serviceResult(result, "linkDetection", logger),
        };
      });

      // Halaman dianggap terindikasi tautan mencurigakan jika minimal satu URL memiliki indikator.
      return {
        success: true,
        data: {
          detected: linkResults.some(
            (link) => Array.isArray(link.indicators) && link.indicators.length > 0,
          ),
          links: linkResults,
        },
      };
    })();
    // Promise.allSettled memastikan kegagalan satu detektor tidak menggagalkan detektor lainnya (toleransi kesalahan parsial).
    const results = await Promise.allSettled([
      callDetector(
        "textDetection",
        () => clients.textDetection.detect(input.text),
        logger,
      ),
      defacementRequest,
      linkDetectionRequest,
    ]);

    return {
      url: input.url,
      textDetection: serviceResult(results[0], "textDetection", logger),
      defacementDetection: serviceResult(
        results[1],
        "defacementDetection",
        logger,
      ),
      linkDetection: serviceResult(results[2], "linkDetection", logger),
    };
  };
}

module.exports = { createAggregatorService };
