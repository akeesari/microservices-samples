# The store's API gateway: nginx running as a non-root user on port 8080,
# with the routes in nginx.conf (chapter 15)
FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
USER nginx
