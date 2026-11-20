using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using productapi.Auth;
using productapi.Data;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllers();
builder.Services.AddProblemDetails();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
var healthChecks = builder.Services.AddHealthChecks();

// Where the products live. With a connection string (environment variable
// ConnectionStrings__ProductDb), they live in the API's own SQL Server database;
// without one, the API keeps the in-memory list from Chapter-4.
var connectionString = builder.Configuration.GetConnectionString("ProductDb");
if (!string.IsNullOrWhiteSpace(connectionString))
{
    builder.Services.AddDbContext<ProductDbContext>(options =>
        // Retry short network or start-up failures instead of failing the request
        options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));
    builder.Services.AddScoped<IProductRepository, SqlProductRepository>();
    // Readiness now includes a real check: can we connect to the database?
    healthChecks.AddCheck("database", new DatabaseHealthCheck(connectionString));
}
else
{
    // One product list shared by every request
    builder.Services.AddSingleton<IProductRepository, InMemoryProductRepository>();
}

// Who may change the catalog (Chapter-16). With Auth__Authority set, the API
// accepts a JWT access token from Keycloak in the Authorization header, checks it
// itself, and only users with the realm role "admin" may add, change or delete
// products. Reading products stays public. Without the setting (the single-service
// labs of Chapter-4 and Chapter-12) the API runs without sign-in, as before.
var auth = builder.Configuration.GetSection("Auth");
var authEnabled = !string.IsNullOrWhiteSpace(auth["Authority"]);
if (authEnabled)
{
    builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
        .AddJwtBearer(options =>
        {
            // Where the API fetches Keycloak's metadata and signing keys: the address
            // inside the store network, for example http://keycloak:8080/realms/store
            options.Authority = auth["Authority"];
            // Plain HTTP is fine on your machine only; production uses HTTPS
            options.RequireHttpsMetadata = auth.GetValue("RequireHttpsMetadata", true);
            // Keep the claim names from the token (sub, preferred_username, ...)
            options.MapInboundClaims = false;
            options.TokenValidationParameters = new TokenValidationParameters
            {
                // The issuer as the browser sees Keycloak: http://localhost:8081/realms/store
                ValidIssuer = auth["ValidIssuer"],
                // Only tokens meant for this API
                ValidAudience = auth["Audience"],
                ValidateIssuer = true,
                ValidateAudience = true,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                // Allow 30 seconds of clock difference instead of the default 5 minutes
                ClockSkew = TimeSpan.FromSeconds(30),
                NameClaimType = "preferred_username",
                RoleClaimType = ClaimTypes.Role,
            };
            options.Events = new JwtBearerEvents
            {
                // Copy Keycloak's realm_access.roles into role claims
                OnTokenValidated = context =>
                {
                    KeycloakRoles.AddRoleClaims(context.Principal);
                    return Task.CompletedTask;
                },
            };
        });
}

builder.Services.AddAuthorizationBuilder()
    .AddPolicy("CatalogAdmin", policy =>
    {
        if (authEnabled)
        {
            policy.AddAuthenticationSchemes(JwtBearerDefaults.AuthenticationScheme)
                .RequireAuthenticatedUser()
                .RequireRole("admin");
        }
        else
        {
            // No sign-in configured: everyone may change products (single-service labs only)
            policy.RequireAssertion(_ => true);
        }
    });

var app = builder.Build();

app.Logger.LogInformation("Product store: {Store}",
    string.IsNullOrWhiteSpace(connectionString) ? "in-memory list" : "SQL Server database");
if (authEnabled)
{
    app.Logger.LogInformation("Sign-in: JWT access tokens from {Issuer}, audience {Audience}",
        auth["ValidIssuer"], auth["Audience"]);
}
else
{
    app.Logger.LogWarning("Sign-in: OFF. Anyone can change products. Set Auth__Authority to require tokens.");
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// One log line per request with the caller's X-Request-Id (Chapter-14), so a call
// from the Order API can be matched with the Order API's own log line.
// Health checks run every few seconds, so they are left out.
var requestLog = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Requests");
app.Use(async (context, next) =>
{
    var started = System.Diagnostics.Stopwatch.GetTimestamp();
    await next(context);
    if (context.Request.Path.StartsWithSegments("/health")) return;
    var requestId = context.Request.Headers["X-Request-Id"].ToString();
    requestLog.LogInformation("{Method} {Path} {StatusCode} {Elapsed:0}ms requestId={RequestId}",
        context.Request.Method, context.Request.Path, context.Response.StatusCode,
        System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds,
        string.IsNullOrEmpty(requestId) ? "-" : requestId);
});

// Return errors as JSON problem details instead of empty responses,
// including the 401 and 403 answers of the authorization checks below
app.UseExceptionHandler();
app.UseStatusCodePages();

// Read the token from the Authorization header, then apply the policies
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Liveness: the process is up, so it runs no checks.
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
// Readiness: runs every registered check (the database check, when there is a database).
app.MapHealthChecks("/health/ready");

app.Run();
