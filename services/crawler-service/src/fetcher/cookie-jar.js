function resolveTimestamp(now) {
  if (typeof now === "function") {
    return now();
  }
  return Number.isFinite(now) ? now : Date.now();
}

class CookieJar {
  constructor() {
    // Map<hostname, Map<cookieName, { value, path, expiresAt, domain }>>
    this.cookiesByHost = new Map();
  }

  setCookie(rawHeader, requestUrl, now = Date.now) {
    if (typeof rawHeader !== "string" || !rawHeader.trim()) {
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(requestUrl);
    } catch {
      return;
    }

    const host = parsedUrl.hostname.toLowerCase();
    const parts = rawHeader.split(";").map((p) => p.trim());
    if (parts.length === 0 || !parts[0]) {
      return;
    }

    const firstEqual = parts[0].indexOf("=");
    if (firstEqual === -1) {
      return;
    }

    const name = parts[0].slice(0, firstEqual).trim();
    const value = parts[0].slice(firstEqual + 1).trim();
    if (!name) {
      return;
    }

    const currentMs = resolveTimestamp(now);
    let path = "/";
    let expiresAt = null;
    let domain = host;

    for (let i = 1; i < parts.length; i += 1) {
      const part = parts[i];
      const eqIdx = part.indexOf("=");
      const attrKey = (eqIdx === -1 ? part : part.slice(0, eqIdx)).trim().toLowerCase();
      const attrVal = eqIdx === -1 ? "" : part.slice(eqIdx + 1).trim();

      if (attrKey === "path" && attrVal) {
        path = attrVal.startsWith("/") ? attrVal : `/${attrVal}`;
      } else if (attrKey === "max-age") {
        const seconds = parseInt(attrVal, 10);
        if (!Number.isNaN(seconds)) {
          expiresAt = currentMs + seconds * 1000;
        }
      } else if (attrKey === "expires" && expiresAt === null) {
        const timestamp = Date.parse(attrVal);
        if (!Number.isNaN(timestamp)) {
          expiresAt = timestamp;
        }
      } else if (attrKey === "domain" && attrVal) {
        let cleanDomain = attrVal.startsWith(".") ? attrVal.slice(1) : attrVal;
        cleanDomain = cleanDomain.toLowerCase();
        // Hanya izinkan domain yang sama atau suffix dari host saat ini
        if (host === cleanDomain || host.endsWith(`.${cleanDomain}`)) {
          domain = cleanDomain;
        }
      }
    }

    // Jika sudah expired (Max-Age <= 0 atau expires masa lalu), hapus cookie
    if (expiresAt !== null && expiresAt <= currentMs) {
      const hostMap = this.cookiesByHost.get(domain);
      if (hostMap) {
        hostMap.delete(name);
      }
      return;
    }

    if (!this.cookiesByHost.has(domain)) {
      this.cookiesByHost.set(domain, new Map());
    }

    this.cookiesByHost.get(domain).set(name, {
      value,
      path,
      expiresAt,
      domain,
    });
  }

  setCookiesFromHeaders(headers, requestUrl, now = Date.now) {
    if (!headers) return;

    let setCookieHeaders = [];
    if (typeof headers.getSetCookie === "function") {
      setCookieHeaders = headers.getSetCookie();
    } else if (typeof headers.get === "function") {
      const val = headers.get("set-cookie");
      if (val) {
        setCookieHeaders = [val];
      }
    } else if (Array.isArray(headers["set-cookie"])) {
      setCookieHeaders = headers["set-cookie"];
    } else if (typeof headers["set-cookie"] === "string") {
      setCookieHeaders = [headers["set-cookie"]];
    }

    for (const raw of setCookieHeaders) {
      this.setCookie(raw, requestUrl, now);
    }
  }

  getCookieHeader(requestUrl, now = Date.now) {
    let parsedUrl;
    try {
      parsedUrl = new URL(requestUrl);
    } catch {
      return "";
    }

    const currentMs = resolveTimestamp(now);
    const host = parsedUrl.hostname.toLowerCase();
    const pathname = parsedUrl.pathname || "/";
    const matchedCookies = [];

    for (const [domain, cookieMap] of this.cookiesByHost.entries()) {
      // Domain matching: exact match atau suffix
      if (host === domain || host.endsWith(`.${domain}`)) {
        for (const [name, cookie] of cookieMap.entries()) {
          // Check expiry
          if (cookie.expiresAt !== null && cookie.expiresAt <= currentMs) {
            cookieMap.delete(name);
            continue;
          }

          // Path matching
          const cookiePath = cookie.path.endsWith("/")
            ? cookie.path
            : `${cookie.path}/`;
          const reqPath = pathname.endsWith("/") ? pathname : `${pathname}/`;
          if (pathname === cookie.path || reqPath.startsWith(cookiePath)) {
            matchedCookies.push(`${name}=${cookie.value}`);
          }
        }
      }
    }

    return matchedCookies.join("; ");
  }
}

module.exports = { CookieJar };
