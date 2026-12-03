# Ảnh chạy backend Sổ Thu Chi trên VPS (chỉ chứa Node + mã nguồn, DB nằm ở PostgreSQL cloud/Aiven).
FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

# Cài thư viện trước để tận dụng cache của Docker: chỉ chạy lại khi package*.json đổi
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Chạy bằng user không phải root cho an toàn (app không ghi file ra đĩa)
USER node

EXPOSE 3000

# Docker/compose tự kiểm tra container còn phục vụ được không
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
