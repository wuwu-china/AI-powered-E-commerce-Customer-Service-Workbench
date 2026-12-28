FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4174 \
    STATIC_DIR=/app/public

WORKDIR /app

COPY ["deepseek-proxy.cjs", "./deepseek-proxy.cjs"]
COPY ["格外快时尚客服-v4.html", "./public/index.html"]

USER node

EXPOSE 4174

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4174) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "deepseek-proxy.cjs"]
