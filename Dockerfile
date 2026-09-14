# ── Build stage ─────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS build
WORKDIR /src

# Copy project file and restore
COPY backend/TanaadCollege.Api/TanaadCollege.Api.csproj backend/TanaadCollege.Api/
RUN dotnet restore backend/TanaadCollege.Api/TanaadCollege.Api.csproj

# Copy the rest and publish
COPY backend/TanaadCollege.Api/ backend/TanaadCollege.Api/
RUN dotnet publish backend/TanaadCollege.Api/TanaadCollege.Api.csproj \
    -c Release -o /app/publish --no-restore

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble AS runtime
WORKDIR /app

COPY --from=build /app/publish .

# Render injects PORT automatically (e.g. 10000)
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 5000

ENTRYPOINT ["dotnet", "TanaadCollege.Api.dll"]
