using System.Net.Http.Headers;
using Microsoft.AspNetCore.Authentication;

namespace admin.Auth;

// Adds the signed-in user's access token to every call the ProductApiClient makes
// (Chapter-16), so the Product API sees who is asking and checks their role itself.
// The token was saved in the session cookie at sign-in (SaveTokens = true).
public class AccessTokenHandler(IHttpContextAccessor httpContextAccessor) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var httpContext = httpContextAccessor.HttpContext;
        if (httpContext is not null)
        {
            var accessToken = await httpContext.GetTokenAsync("access_token");
            if (!string.IsNullOrEmpty(accessToken))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            }
        }
        return await base.SendAsync(request, cancellationToken);
    }
}
