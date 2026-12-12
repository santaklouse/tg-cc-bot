FROM node:22-slim

ARG P2P_NC_VERSION=v0.7.0
ARG TARGETARCH

ENV PNC_BIN=/usr/local/bin/p2p-nc \
    HOME=/config \
    NODE_ENV=production

RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates curl tar python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    case "${TARGETARCH}" in \
      amd64) P2P_ARCH=amd64 ;; \
      arm64) P2P_ARCH=arm64 ;; \
      *) echo "Unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    P2P_BASE_URL="https://github.com/santaklouse/go-p2p-netcat/releases/download/${P2P_NC_VERSION}"; \
    P2P_ARCHIVE="p2p-nc-linux-${P2P_ARCH}.tar.gz"; \
    curl --fail --location --output "/tmp/${P2P_ARCHIVE}" "${P2P_BASE_URL}/${P2P_ARCHIVE}"; \
    curl --fail --location --output /tmp/SHA256SUMS "${P2P_BASE_URL}/SHA256SUMS"; \
    cd /tmp; \
    grep "  ${P2P_ARCHIVE}$" SHA256SUMS | sha256sum --check -; \
    tar -xzf "/tmp/${P2P_ARCHIVE}" -C /tmp; \
    install -m 0755 "/tmp/p2p-nc-linux-${P2P_ARCH}/p2p-nc" /usr/local/bin/p2p-nc; \
    install -m 0755 "/tmp/p2p-nc-linux-${P2P_ARCH}/pnc" /usr/local/bin/pnc 2>/dev/null || ln -sf /usr/local/bin/p2p-nc /usr/local/bin/pnc; \
    rm -rf /tmp/p2p-nc-linux-* "/tmp/${P2P_ARCHIVE}" /tmp/SHA256SUMS

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY README.md ROADMAP.md AGENTS.md ./

RUN mkdir -p /config && chown -R node:node /config /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
