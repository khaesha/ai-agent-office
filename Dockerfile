FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json server.mjs office.mjs ./
COPY --chown=node:node public ./public
RUN mkdir /app/data && chown node:node /app/data
USER node
ENV HOST=0.0.0.0 PORT=4173 OFFICE_DATA_DIR=/app/data
EXPOSE 4173
CMD ["node", "server.mjs"]
