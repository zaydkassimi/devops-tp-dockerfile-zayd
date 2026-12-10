FROM node:20-alpine
WORKDIR /app
# 1. Les dépendances, qui changent rarement
COPY package*.json ./
RUN npm install --omit=dev
# 2. Le code, qui change souvent
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
