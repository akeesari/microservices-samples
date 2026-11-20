# SQL Server for the Product API (chapter 8).
# No password in this image: pass MSSQL_SA_PASSWORD and ACCEPT_EULA=Y when the container starts.
FROM mcr.microsoft.com/mssql/server:2022-latest

# The numbered scripts that create and seed ProductDb, and the script that runs them
COPY scripts/ /scripts/
COPY --chmod=755 entrypoint.sh /usr/config/entrypoint.sh

# The base image already runs as the non-root mssql user and exposes port 1433
ENTRYPOINT ["/usr/config/entrypoint.sh"]
