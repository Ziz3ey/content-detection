const { isObject, DownstreamError, JsonServiceClient } = require("./json-service-client");

function isValidCrawlPayload(payload) {
  return (
    isObject(payload) &&
    payload.success === true &&
    isObject(payload.data) &&
    Array.isArray(payload.data.pages) &&
    payload.data.pages.every(
      (page) =>
        isObject(page) &&
        typeof page.url === "string" &&
        typeof page.success === "boolean",
    )
  );
}

class CrawlerClient extends JsonServiceClient {
  crawl(config) {
    return this.post("/api/v1/crawl", config, isValidCrawlPayload);
  }

  async crawlStream(config, onProgress) {
    let response;
    try {
      response = await this.fetchImpl(`${this.config.url}/api/v1/crawl-stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      const timedOut =
        error.name === "TimeoutError" || error.name === "AbortError";
      throw new DownstreamError(
        timedOut ? "SERVICE_TIMEOUT" : "SERVICE_UNAVAILABLE",
        timedOut
          ? "Downstream service timed out."
          : "Downstream service is unavailable.",
      );
    }

    if (response.status === 404) {
      try {
        await response.body?.cancel();
      } catch {
        // ignore
      }
      return this.crawl(config);
    }

    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // ignore
      }
      throw new DownstreamError(
        response.status >= 500
          ? "SERVICE_UNAVAILABLE"
          : "DOWNSTREAM_HTTP_ERROR",
        "Downstream service returned an HTTP error.",
      );
    }

    const contentType = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (contentType === "application/json") {
      const payload = await response.json();
      if (!isValidCrawlPayload(payload)) {
        throw new DownstreamError(
          "INVALID_DOWNSTREAM_RESPONSE",
          "Downstream response is invalid.",
        );
      }
      return payload;
    }

    if (!response.body || typeof response.body.getReader !== "function") {
      const rawText = await response.text();
      let completePayload = null;
      for (const line of rawText.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const evt = JSON.parse(line);
        if (evt.type === "complete") completePayload = evt;
        else if (evt.type === "error") {
          throw new DownstreamError(
            evt.error?.code || "CRAWL_FAILED",
            evt.error?.message || "Downstream crawl error.",
          );
        } else if (typeof onProgress === "function") {
          onProgress(evt);
        }
      }
      if (!isValidCrawlPayload(completePayload)) {
        throw new DownstreamError(
          "INVALID_DOWNSTREAM_RESPONSE",
          "Downstream response is invalid.",
        );
      }
      return completePayload;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let completePayload = null;

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let evt;
      try {
        evt = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (evt.type === "complete") {
        completePayload = { success: evt.success === true, data: evt.data };
      } else if (evt.type === "error") {
        throw new DownstreamError(
          evt.error?.code || "CRAWL_FAILED",
          evt.error?.message || "Downstream crawl error.",
        );
      } else if (typeof onProgress === "function") {
        onProgress(evt);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIdx;
      while ((nlIdx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        handleLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      handleLine(buffer);
    }

    if (!isValidCrawlPayload(completePayload)) {
      throw new DownstreamError(
        "INVALID_DOWNSTREAM_RESPONSE",
        "Downstream response is invalid.",
      );
    }

    return completePayload;
  }
}

module.exports = { CrawlerClient };
