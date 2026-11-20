using System.Diagnostics;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using admin.Models;
using admin.Services;

namespace admin.Controllers;

public class HomeController(ProductApiClient productApi) : Controller
{
    // GET / : the product list, from the Product API
    public async Task<IActionResult> Index(CancellationToken cancellationToken)
    {
        try
        {
            var products = await productApi.GetProductsAsync(cancellationToken);
            return View(new ProductListPage(products, ApiUnavailable: false));
        }
        catch (ProductApiUnavailableException)
        {
            return View(new ProductListPage([], ApiUnavailable: true));
        }
    }

    // GET /Home/Create : the "New product" form
    public IActionResult Create()
    {
        return View(new ProductInput());
    }

    // POST /Home/Create : send the new product to the Product API
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Create(ProductInput input, CancellationToken cancellationToken)
    {
        if (!ModelState.IsValid)
        {
            return View(input);
        }

        try
        {
            var (created, problem) = await productApi.CreateProductAsync(input, cancellationToken);
            if (created is not null)
            {
                TempData["Message"] = $"Added product {created.Id}: {created.Name}.";
                return RedirectToAction(nameof(Index));
            }

            // The API refused the product: show its reasons next to the fields
            // (400 validation errors) or above the form (409 duplicate SKU).
            foreach (var (field, messages) in problem!.Errors)
            {
                foreach (var message in messages)
                {
                    ModelState.AddModelError(field, message);
                }
            }
            if (problem.Errors.Count == 0)
            {
                ModelState.AddModelError(string.Empty, problem.Title ?? "The Product API refused the product.");
            }
        }
        catch (ProductApiUnavailableException)
        {
            ViewData["ApiUnavailable"] = true;
        }
        return View(input);
    }

    // GET /Home/Runtime : details of the machine or container the site runs on
    public IActionResult Runtime()
    {
        return View();
    }

    // The error page must work for everyone, signed in or not
    [AllowAnonymous]
    [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
    public IActionResult Error()
    {
        return View(new ErrorViewModel { RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier });
    }
}
