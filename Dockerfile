# syntax=docker/dockerfile:1

# ---- 1. build the React UI
FROM node:24-alpine AS web
WORKDIR /src/web
COPY VERSION /src/VERSION
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ---- 2. publish the C# server
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
WORKDIR /src/server
COPY VERSION /src/VERSION
COPY server/IsyConsole.Server.csproj ./
RUN dotnet restore
COPY server/ ./
RUN dotnet publish -c Release -o /app --no-restore

# ---- 3. runtime: one process serves the UI and the API
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=server /app ./
COPY --from=web /src/web/dist ./wwwroot
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ISY_DATA_DIR=/app/data
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "IsyConsole.Server.dll"]
