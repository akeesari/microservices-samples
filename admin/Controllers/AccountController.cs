using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace admin.Controllers;

// Sign-out and the pages around it (Chapter-16). Signing in needs no action:
// any page sends a user who isn't signed in to Keycloak.
public class AccountController : Controller
{
    // POST /Account/Logout : end the cookie session here and the session at Keycloak,
    // then come back to /Account/SignedOut
    [HttpPost]
    [ValidateAntiForgeryToken]
    [AllowAnonymous]
    public IActionResult Logout()
    {
        if (User.Identity?.IsAuthenticated != true)
        {
            return RedirectToAction(nameof(SignedOut));
        }
        return SignOut(
            new AuthenticationProperties { RedirectUri = Url.Action(nameof(SignedOut)) },
            CookieAuthenticationDefaults.AuthenticationScheme,
            OpenIdConnectDefaults.AuthenticationScheme);
    }

    // GET /Account/SignedOut
    [AllowAnonymous]
    public IActionResult SignedOut()
    {
        return View();
    }

    // GET /Account/AccessDenied : signed in, but without the "admin" role
    [AllowAnonymous]
    public IActionResult AccessDenied()
    {
        return View();
    }
}
