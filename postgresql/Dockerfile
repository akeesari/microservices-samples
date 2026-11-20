# PostgreSQL for the Order API (chapter 9).
# No password in this image: pass POSTGRES_PASSWORD when the container starts.
FROM postgres:17

# The user and database names are not secrets, so the image sets them.
ENV POSTGRES_USER=orders \
    POSTGRES_DB=orderdb

# The postgres image runs these once, in name order, on the first start with an empty data volume
COPY scripts/ /docker-entrypoint-initdb.d/
