using System.Security.Claims;
using System.Text.Json;

namespace productapi.Auth;

// Keycloak puts a user's realm roles in a nested claim:
//   "realm_access": { "roles": [ "customer", "default-roles-store" ] }
// ASP.NET Core checks roles (User.IsInRole, [Authorize(Roles = ...)]) against
// flat claims of type ClaimTypes.Role, so copy each role into one (Chapter-16).
public static class KeycloakRoles
{
    public static void AddRoleClaims(ClaimsPrincipal? principal)
    {
        if (principal?.Identity is not ClaimsIdentity identity)
        {
            return;
        }

        var realmAccess = identity.FindFirst("realm_access")?.Value;
        if (string.IsNullOrEmpty(realmAccess))
        {
            return;
        }

        using var json = JsonDocument.Parse(realmAccess);
        if (!json.RootElement.TryGetProperty("roles", out var roles) || roles.ValueKind != JsonValueKind.Array)
        {
            return;
        }

        foreach (var role in roles.EnumerateArray())
        {
            if (role.GetString() is { Length: > 0 } name && !identity.HasClaim(ClaimTypes.Role, name))
            {
                identity.AddClaim(new Claim(ClaimTypes.Role, name));
            }
        }
    }
}
