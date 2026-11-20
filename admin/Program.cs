using System.Globalization;
using System.Security.Claims;
using admin.Auth;
using admin.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllersWithViews();
builder.Services.AddHealthChecks();

// The Product API owns the products; the site reads and adds them through it
// (Chapter-14). PRODUCT_API_URL is its address, for example http://product-api:8080.
// Without it the site still starts and shows an error banner instead of the list.
var productApiUrl = builder.Configuration["PRODUCT_API_URL"];
var productApi = builder.Services.AddHttpClient<ProductApiClient>(client =>
{
    if (!string.IsNullOrWhiteSpace(productApiUrl))
    {
        client.BaseAddress = new Uri(productApiUrl.TrimEnd('/') + "/");
    }
    // Someone is waiting for the page: give up after 5 seconds and show the banner
    client.Timeout = TimeSpan.FromSeconds(5);
});

// Sign-in with Keycloak (Chapter-16). With Oidc__Authority set, every page needs a
// signed-in user with the realm role "admin". The site is a confidential OpenID
// Connect client: it signs the user in with the authorization code flow + PKCE,
// keeps the session in a cookie, and sends the user's access token to the Product
// API. Without the setting (the single-service lab of Chapter-6) there is no sign-in.
var oidc = builder.Configuration.GetSection("Oidc");
var signInEnabled = !string.IsNullOrWhiteSpace(oidc["Authority"]);
if (signInEnabled)
{
    builder.Services.AddAuthentication(options =>
        {
            // The session lives in a cookie; to sign in, send the user to Keycloak
            options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
        })
        .AddCookie(options =>
        {
            options.Cookie.Name = "store-admin";
            // Signed in, but not an admin: show a page instead of a bare 403
            options.AccessDeniedPath = "/Account/AccessDenied";
            // The cookie outlives the access token inside it (5 minutes in the demo realm).
            // Once the token has (almost) expired, end the cookie session: the next page
            // sends the user to Keycloak, which signs them in again without a password
            // while their Keycloak session lasts, and returns a fresh token.
            options.Events.OnValidatePrincipal = async context =>
            {
                var expiresAt = context.Properties.GetTokenValue("expires_at");
                if (DateTimeOffset.TryParse(expiresAt, CultureInfo.InvariantCulture, out var expires)
                    && expires <= DateTimeOffset.UtcNow.AddSeconds(30))
                {
                    context.RejectPrincipal();
                    await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                }
            };
        })
        .AddOpenIdConnect(options =>
        {
            // The issuer as the browser sees Keycloak: http://localhost:8081/realms/store.
            // Sign-in redirects go here.
            options.Authority = oidc["Authority"];
            // The same metadata, fetched from inside the store network:
            // http://keycloak:8080/realms/store/.well-known/openid-configuration
            options.MetadataAddress = oidc["MetadataAddress"];
            // Plain HTTP is fine on your machine only; production uses HTTPS
            options.RequireHttpsMetadata = oidc.GetValue("RequireHttpsMetadata", true);
            options.ClientId = oidc["ClientId"];
            // From the environment (.env), never from a file in Git
            options.ClientSecret = oidc["ClientSecret"];
            // Authorization code flow with PKCE (UsePkce is true by default)
            options.ResponseType = OpenIdConnectResponseType.Code;
            options.UsePkce = true;
            options.Scope.Add("email");
            // Keep the tokens in the cookie, so the site can call the Product API as the user
            options.SaveTokens = true;
            // Keep the claim names from the token (sub, preferred_username, ...)
            options.MapInboundClaims = false;
            options.TokenValidationParameters.NameClaimType = "preferred_username";
            options.TokenValidationParameters.RoleClaimType = ClaimTypes.Role;
            options.Events.OnTokenValidated = context =>
            {
                // The realm's "admin" client puts realm_access.roles into the ID token;
                // copy the roles into role claims
                KeycloakRoles.AddRoleClaims(context.Principal);
                return Task.CompletedTask;
            };
        });

    builder.Services.AddAuthorizationBuilder()
        // Every page needs an admin, unless it says [AllowAnonymous]
        .SetFallbackPolicy(new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireRole("admin")
            .Build());

    // Put the signed-in user's access token on every call to the Product API
    builder.Services.AddHttpContextAccessor();
    builder.Services.AddTransient<AccessTokenHandler>();
    productApi.AddHttpMessageHandler<AccessTokenHandler>();
}

// Behind a reverse proxy, take the original scheme and client address from
// the X-Forwarded-Proto and X-Forwarded-For headers the proxy adds.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // The proxy is another container whose address isn't known in advance.
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

var app = builder.Build();

if (signInEnabled)
{
    app.Logger.LogInformation("Sign-in: OpenID Connect with Keycloak at {Authority}, role admin required", oidc["Authority"]);
}
else
{
    app.Logger.LogWarning("Sign-in: OFF. Anyone who can reach the site can change products. Set Oidc__Authority to require sign-in.");
}

app.UseForwardedHeaders();

// PATHBASE runs the site under a sub-path, for example /admin. Not set by default.
var pathBase = app.Configuration["PATHBASE"];
if (!string.IsNullOrEmpty(pathBase))
{
    app.UsePathBase(pathBase);
}

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
}
app.UseRouting();

if (signInEnabled)
{
    app.UseAuthentication();
}
app.UseAuthorization();

// Stylesheets and scripts are not secret, and the "access denied" page needs them too
app.MapStaticAssets().AllowAnonymous();

// Liveness: answers 200 while the process is up; compose calls it without signing in
app.MapHealthChecks("/health/live").AllowAnonymous();

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}")
    .WithStaticAssets();

app.Run();
